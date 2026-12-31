-- LOL CUP 2027: scoreflow, pushmeldingen en toeschouwers
-- Uitvoeren in Supabase Dashboard > SQL Editor (één keer, daarna
-- opnieuw uitvoeren kan geen kwaad: alles is idempotent opgezet).
--
-- Flow: kapitein van de uitdagende ploeg (thuisploeg, tenzij
-- challenger_team_id anders zegt) geeft de score in; kapitein van
-- de uitgedaagde ploeg bevestigt of betwist. Meldingen gaan via
-- notification_events -> Edge Function "send-push".

-- ---------- Matches: scorevelden ----------
alter table public.matches
  add column if not exists challenger_team_id uuid references public.teams(id),
  add column if not exists score_status text not null default 'planned',
  add column if not exists home_score int,
  add column if not exists away_score int,
  add column if not exists score_submitted_by uuid,
  add column if not exists score_submitted_at timestamptz,
  add column if not exists score_confirmed_by uuid,
  add column if not exists score_confirmed_at timestamptz,
  add column if not exists score_disputed_at timestamptz,
  add column if not exists dispute_reason text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'matches_score_status_check') then
    alter table public.matches add constraint matches_score_status_check
      check (score_status in ('planned', 'submitted', 'confirmed', 'disputed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'matches_score_value_check') then
    alter table public.matches add constraint matches_score_value_check
      check (
        (home_score is null and away_score is null)
        or (home_score = 13 and away_score between 0 and 12)
        or (away_score = 13 and home_score between 0 and 12)
      );
  end if;
end $$;

-- ---------- Kapiteins aan een login koppelen ----------
alter table public.players
  add column if not exists user_id uuid references auth.users(id) on delete set null;

create index if not exists players_user_id_idx on public.players(user_id);

-- ---------- Profielen (weergavenaam) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (auth.uid() = id);
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert with check (auth.uid() = id);
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- ---------- Push-abonnementen per toestel ----------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  notify_planned boolean not null default true,
  notify_final boolean not null default true,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_all_own on public.push_subscriptions;
create policy push_all_own on public.push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------- Toeschouwers: inschrijven per wedstrijd ----------
create table if not exists public.match_attendees (
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);
alter table public.match_attendees enable row level security;
drop policy if exists attendees_select_public on public.match_attendees;
create policy attendees_select_public on public.match_attendees
  for select using (true);
drop policy if exists attendees_insert_own on public.match_attendees;
create policy attendees_insert_own on public.match_attendees
  for insert with check (auth.uid() = user_id);
drop policy if exists attendees_delete_own on public.match_attendees;
create policy attendees_delete_own on public.match_attendees
  for delete using (auth.uid() = user_id);

-- ---------- Toeschouwers: commentaar per wedstrijd ----------
create table if not exists public.match_comments (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text,
  body text not null check (char_length(body) between 1 and 500),
  is_deleted boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.match_comments enable row level security;
drop policy if exists comments_select_public on public.match_comments;
create policy comments_select_public on public.match_comments
  for select using (is_deleted = false or auth.uid() = user_id or public.is_lol_cup_admin());
drop policy if exists comments_insert_own on public.match_comments;
create policy comments_insert_own on public.match_comments
  for insert with check (auth.uid() = user_id);
drop policy if exists comments_update_own_or_admin on public.match_comments;
create policy comments_update_own_or_admin on public.match_comments
  for update using (auth.uid() = user_id or public.is_lol_cup_admin())
  with check (auth.uid() = user_id or public.is_lol_cup_admin());

-- ---------- Meldingen-wachtrij (alleen server-side) ----------
create table if not exists public.notification_events (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  match_id uuid references public.matches(id) on delete cascade,
  audience text not null, -- planned | attendees_captains | target_captain | final | captains
  target_team_id uuid,
  home_team_id uuid,
  away_team_id uuid,
  title text not null,
  body text not null,
  url text not null default './#kalender',
  sent_at timestamptz,
  sent_count int,
  created_at timestamptz not null default now()
);
alter table public.notification_events enable row level security;
-- Geen policies: alleen de Edge Function (service role) en de
-- trigger hieronder (security definer) raken deze tabel aan.

-- ---------- Hulpfunctie: ben ik kapitein van dit team? ----------
create or replace function public.is_captain_of(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.players
    where team_id = p_team_id
      and is_captain = true
      and user_id = auth.uid()
  );
$$;

-- ---------- Score ingeven (uitdagende kapitein) ----------
create or replace function public.submit_lol_cup_score(
  p_match_id uuid, p_home_score int, p_away_score int
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_challenger uuid;
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found then raise exception 'Wedstrijd niet gevonden.'; end if;
  v_challenger := coalesce(v_match.challenger_team_id, v_match.home_team_id);
  if not public.is_captain_of(v_challenger) then
    raise exception 'Alleen de kapitein van de uitdagende ploeg kan de score ingeven.';
  end if;
  if v_match.score_status not in ('planned', 'disputed') then
    raise exception 'Deze score kan nu niet (opnieuw) ingegeven worden.';
  end if;
  if not ((p_home_score = 13 and p_away_score between 0 and 12)
       or (p_away_score = 13 and p_home_score between 0 and 12)) then
    raise exception 'Ongeldige score: de winnaar haalt 13, de verliezer hoogstens 12.';
  end if;
  update public.matches set
    home_score = p_home_score,
    away_score = p_away_score,
    score_status = 'submitted',
    score_submitted_by = auth.uid(),
    score_submitted_at = now(),
    score_confirmed_by = null,
    score_confirmed_at = null,
    dispute_reason = null
  where id = p_match_id;
end;
$$;

-- ---------- Score bevestigen / betwisten (uitgedaagde kapitein) ----------
create or replace function public.confirm_lol_cup_score(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_challenger uuid;
  v_challenged uuid;
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found then raise exception 'Wedstrijd niet gevonden.'; end if;
  v_challenger := coalesce(v_match.challenger_team_id, v_match.home_team_id);
  v_challenged := case when v_challenger = v_match.home_team_id
                       then v_match.away_team_id else v_match.home_team_id end;
  if not public.is_captain_of(v_challenged) then
    raise exception 'Alleen de kapitein van de uitgedaagde ploeg kan bevestigen.';
  end if;
  if v_match.score_status <> 'submitted' then
    raise exception 'Er wacht geen score op bevestiging.';
  end if;
  update public.matches set
    score_status = 'confirmed',
    score_confirmed_by = auth.uid(),
    score_confirmed_at = now()
  where id = p_match_id;
end;
$$;

create or replace function public.dispute_lol_cup_score(
  p_match_id uuid, p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_challenger uuid;
  v_challenged uuid;
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found then raise exception 'Wedstrijd niet gevonden.'; end if;
  v_challenger := coalesce(v_match.challenger_team_id, v_match.home_team_id);
  v_challenged := case when v_challenger = v_match.home_team_id
                       then v_match.away_team_id else v_match.home_team_id end;
  if not public.is_captain_of(v_challenged) then
    raise exception 'Alleen de kapitein van de uitgedaagde ploeg kan betwisten.';
  end if;
  if v_match.score_status <> 'submitted' then
    raise exception 'Er wacht geen score op bevestiging.';
  end if;
  update public.matches set
    score_status = 'disputed',
    score_disputed_at = now(),
    dispute_reason = p_reason
  where id = p_match_id;
end;
$$;

-- ---------- Organisatie kan altijd corrigeren ----------
create or replace function public.admin_lol_cup_set_score(
  p_match_id uuid, p_home_score int, p_away_score int, p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_lol_cup_admin() then
    raise exception 'Alleen beheerders kunnen dit.';
  end if;
  update public.matches set
    home_score = p_home_score,
    away_score = p_away_score,
    score_status = p_status
  where id = p_match_id;
end;
$$;

grant execute on function public.submit_lol_cup_score(uuid, int, int) to authenticated;
grant execute on function public.confirm_lol_cup_score(uuid) to authenticated;
grant execute on function public.dispute_lol_cup_score(uuid, text) to authenticated;
grant execute on function public.admin_lol_cup_set_score(uuid, int, int, text) to authenticated;

-- ---------- Meldingen aanmaken bij plannen/verplaatsen/score ----------
create or replace function public.queue_lol_cup_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_home text;
  v_away text;
  v_venue text;
  v_when text;
  v_challenger uuid;
  v_challenged uuid;
  v_score text;
begin
  select name into v_home from public.teams where id = new.home_team_id;
  select name into v_away from public.teams where id = new.away_team_id;
  select v.name into v_venue
    from public.courts c join public.venues v on v.id = c.venue_id
    where c.id = new.court_id;
  v_when := case when new.scheduled_at is null then ''
    else to_char(new.scheduled_at at time zone 'Europe/Brussels', 'DD/MM om HH24:MI') end;
  v_challenger := coalesce(new.challenger_team_id, new.home_team_id);
  v_challenged := case when v_challenger = new.home_team_id
                       then new.away_team_id else new.home_team_id end;
  v_score := coalesce(new.home_score::text, '?') || '–' || coalesce(new.away_score::text, '?');

  if tg_op = 'INSERT' and new.scheduled_at is not null then
    insert into public.notification_events
      (type, match_id, audience, home_team_id, away_team_id, title, body)
    values ('match_planned', new.id, 'planned', new.home_team_id, new.away_team_id,
      'Nieuwe wedstrijd gepland',
      v_home || ' tegen ' || v_away || ' op ' || v_when ||
      coalesce(' · ' || v_venue, '') || '. Kom kijken!');
  elsif tg_op = 'UPDATE' then
    if new.score_status is distinct from old.score_status then
      if new.score_status = 'submitted' then
        insert into public.notification_events
          (type, match_id, audience, target_team_id, home_team_id, away_team_id, title, body)
        values ('score_submitted', new.id, 'target_captain', v_challenged,
          new.home_team_id, new.away_team_id,
          'Score wacht op jouw bevestiging',
          v_home || ' ' || v_score || ' ' || v_away ||
          '. Bevestig of betwist de score in de app.');
      elsif new.score_status = 'confirmed' then
        insert into public.notification_events
          (type, match_id, audience, home_team_id, away_team_id, title, body)
        values ('score_confirmed', new.id, 'final', new.home_team_id, new.away_team_id,
          'Definitieve score',
          v_home || ' ' || v_score || ' ' || v_away);
      elsif new.score_status = 'disputed' then
        insert into public.notification_events
          (type, match_id, audience, home_team_id, away_team_id, title, body)
        values ('score_disputed', new.id, 'captains', new.home_team_id, new.away_team_id,
          'Score betwist',
          'De score ' || v_home || ' ' || v_score || ' ' || v_away ||
          ' werd betwist. De organisatie beslist.');
      end if;
    elsif (new.scheduled_at is distinct from old.scheduled_at
        or new.court_id is distinct from old.court_id)
        and old.scheduled_at is not null
        and new.score_status = 'planned' then
      insert into public.notification_events
        (type, match_id, audience, home_team_id, away_team_id, title, body)
      values ('match_changed', new.id, 'attendees_captains',
        new.home_team_id, new.away_team_id,
        'Wedstrijd verplaatst',
        v_home || ' tegen ' || v_away || ' speelt nu op ' || v_when ||
        coalesce(' · ' || v_venue, '') || '.');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists matches_queue_notification on public.matches;
create trigger matches_queue_notification
  after insert or update of scheduled_at, court_id, score_status
  on public.matches
  for each row execute function public.queue_lol_cup_notification();

-- ============================================================
-- A tot Z (22 december 2026, later): ploegen inschrijven,
-- goedkeuren door de beheerder, kapitein plant zelf wedstrijden.
-- Zelfde migratiebestand, idempotent: opnieuw uitvoeren kan.
-- ============================================================

alter table public.teams
  add column if not exists street text,
  add column if not exists contact_email text,
  add column if not exists created_at timestamptz not null default now();

-- ---------- Ploeg inschrijven (publiek formulier) ----------
-- Maakt de ploeg aan met status 'pending' en alle deelnemers,
-- waarvan één kapitein. De beheerder keurt daarna goed.
create or replace function public.register_lol_cup_team(
  p_name text,
  p_street text,
  p_captain_email text,
  p_players jsonb,
  p_captain_index int
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_competition uuid;
  v_team uuid;
  v_aantal int;
  v_speler jsonb;
  v_index int := 0;
begin
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Geef de ploeg een naam.';
  end if;
  if coalesce(trim(p_captain_email), '') = '' or position('@' in p_captain_email) = 0 then
    raise exception 'Vul een geldig e-mailadres van de kapitein in.';
  end if;
  v_aantal := jsonb_array_length(coalesce(p_players, '[]'::jsonb));
  if v_aantal < 3 or v_aantal > 6 then
    raise exception 'Een ploeg heeft 3 tot 6 deelnemers nodig.';
  end if;
  if p_captain_index is null or p_captain_index < 0 or p_captain_index >= v_aantal then
    raise exception 'Duid een kapitein aan.';
  end if;

  select id into v_competition
  from public.competitions where season_year = 2027 limit 1;
  if v_competition is null then
    raise exception 'De competitie van 2027 bestaat nog niet.';
  end if;

  if exists (
    select 1 from public.teams
    where competition_id = v_competition
      and lower(name) = lower(trim(p_name))
      and coalesce(status, 'approved') in ('approved', 'pending')
  ) then
    raise exception 'Er bestaat al een ploeg met die naam.';
  end if;

  insert into public.teams (competition_id, name, street, contact_email, status)
  values (v_competition, trim(p_name), nullif(trim(coalesce(p_street, '')), ''),
          lower(trim(p_captain_email)), 'pending')
  returning id into v_team;

  for v_speler in select * from jsonb_array_elements(p_players) loop
    if coalesce(trim(v_speler ->> 'first_name'), '') = '' then
      raise exception 'Elke deelnemer heeft minstens een voornaam nodig.';
    end if;
    insert into public.players (team_id, first_name, last_name, is_captain, is_active)
    values (
      v_team,
      trim(v_speler ->> 'first_name'),
      nullif(trim(coalesce(v_speler ->> 'last_name', '')), ''),
      v_index = p_captain_index,
      true
    );
    v_index := v_index + 1;
  end loop;

  return v_team;
end;
$$;

grant execute on function public.register_lol_cup_team(text, text, text, jsonb, int)
  to anon, authenticated;

-- ---------- Beheerder keurt inschrijving goed/af ----------
-- Bij goedkeuring wordt de kapitein meteen aan zijn login
-- gekoppeld als er al een account met dat e-mailadres bestaat.
-- Bestaat het account nog niet, dan koppelt de organisatie na de
-- eerste login (zie INSTALLATIE.md).
create or replace function public.admin_lol_cup_set_team_status(
  p_team_id uuid, p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_user uuid;
begin
  if not public.is_lol_cup_admin() then
    raise exception 'Alleen de beheerder kan inschrijvingen goedkeuren.';
  end if;
  if p_status not in ('approved', 'rejected', 'pending') then
    raise exception 'Ongeldige status.';
  end if;
  update public.teams set status = p_status where id = p_team_id;
  if not found then
    raise exception 'Ploeg niet gevonden.';
  end if;
  if p_status = 'approved' then
    select contact_email into v_email from public.teams where id = p_team_id;
    if v_email is not null then
      select id into v_user from auth.users where lower(email) = lower(v_email) limit 1;
      if v_user is not null then
        update public.players set user_id = v_user
        where team_id = p_team_id and is_captain = true;
      end if;
    end if;
  end if;
end;
$$;

grant execute on function public.admin_lol_cup_set_team_status(uuid, text)
  to authenticated;

-- ---------- Kapitein plant zelf een wedstrijd ----------
-- Uitdagende ploeg = thuisploeg. Kiest automatisch een vrij
-- speelplein op de locatie (wedstrijd duurt 90 minuten). De
-- bestaande trigger zet de push naar toeschouwers klaar.
create or replace function public.captain_plan_lol_cup_match(
  p_challenger_team_id uuid,
  p_opponent_team_id uuid,
  p_scheduled_at timestamptz,
  p_venue_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_competition uuid;
  v_court uuid;
  v_match uuid;
begin
  if not public.is_captain_of(p_challenger_team_id) then
    raise exception 'Alleen de kapitein van de uitdagende ploeg kan deze wedstrijd plannen.';
  end if;
  if p_challenger_team_id = p_opponent_team_id then
    raise exception 'Een ploeg kan niet tegen zichzelf spelen.';
  end if;
  if p_scheduled_at is null or p_scheduled_at <= now() then
    raise exception 'Kies een datum en uur in de toekomst.';
  end if;
  if exists (
    select 1 from public.teams
    where id in (p_challenger_team_id, p_opponent_team_id)
      and coalesce(status, 'approved') <> 'approved'
  ) then
    raise exception 'Beide ploegen moeten goedgekeurd zijn voor er gespeeld wordt.';
  end if;

  select competition_id into v_competition
  from public.teams where id = p_challenger_team_id;

  select c.id into v_court
  from public.courts c
  where c.venue_id = p_venue_id
    and c.is_active = true
    and not exists (
      select 1 from public.matches m
      where m.court_id = c.id
        and m.scheduled_at is not null
        and m.scheduled_at < p_scheduled_at + interval '90 minutes'
        and m.scheduled_at + interval '90 minutes' > p_scheduled_at
    )
  order by c.name
  limit 1;

  if v_court is null then
    raise exception 'Geen speelpleinen beschikbaar op deze locatie en dit tijdstip. Kies een ander uur of een andere locatie.';
  end if;

  insert into public.matches (
    competition_id, home_team_id, away_team_id, challenger_team_id,
    scheduled_at, court_id, score_status
  ) values (
    v_competition, p_challenger_team_id, p_opponent_team_id,
    p_challenger_team_id, p_scheduled_at, v_court, 'planned'
  )
  returning id into v_match;

  return v_match;
end;
$$;

grant execute on function public.captain_plan_lol_cup_match(uuid, uuid, timestamptz, uuid)
  to authenticated;

-- ============================================================
-- Deelnemers: voor- en achternaam apart verplicht, e-mail per
-- deelnemer voor een uitnodiging met QR-code om de app te
-- installeren. E-mailadressen staan in een aparte tabel zonder
-- publieke leesrechten (players is publiek leesbaar voor namen,
-- e-mailadressen mogen dat niet zijn).
-- ============================================================

create table if not exists public.player_contacts (
  player_id uuid primary key references public.players(id) on delete cascade,
  email text not null,
  invite_sent_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.player_contacts enable row level security;
-- Alleen de beheerder kan contacten lezen; schrijven gebeurt via
-- register_lol_cup_team (security definer).
drop policy if exists player_contacts_admin_select on public.player_contacts;
create policy player_contacts_admin_select on public.player_contacts
  for select using (public.is_lol_cup_admin());

create or replace function public.register_lol_cup_team(
  p_name text,
  p_street text,
  p_captain_email text,
  p_players jsonb,
  p_captain_index int
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_competition uuid;
  v_team uuid;
  v_aantal int;
  v_speler jsonb;
  v_player uuid;
  v_index int := 0;
begin
  if exists (
    select 1 from public.lol_cup_settings
    where id = 1
      and (registration_closed
           or (registration_deadline is not null and now() > registration_deadline))
  ) then
    raise exception 'De inschrijvingen voor LOL CUP 2027 zijn afgesloten.';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Geef de ploeg een naam.';
  end if;
  if coalesce(trim(p_captain_email), '') = '' or position('@' in p_captain_email) = 0 then
    raise exception 'Vul een geldig e-mailadres van de kapitein in.';
  end if;
  v_aantal := jsonb_array_length(coalesce(p_players, '[]'::jsonb));
  if v_aantal < 3 or v_aantal > 6 then
    raise exception 'Een ploeg heeft 3 tot 6 deelnemers nodig.';
  end if;
  if p_captain_index is null or p_captain_index < 0 or p_captain_index >= v_aantal then
    raise exception 'Duid een kapitein aan.';
  end if;

  select id into v_competition
  from public.competitions where season_year = 2027 limit 1;
  if v_competition is null then
    raise exception 'De competitie van 2027 bestaat nog niet.';
  end if;

  if exists (
    select 1 from public.teams
    where competition_id = v_competition
      and lower(name) = lower(trim(p_name))
      and coalesce(status, 'approved') in ('approved', 'pending')
  ) then
    raise exception 'Er bestaat al een ploeg met die naam.';
  end if;

  insert into public.teams (competition_id, name, street, contact_email, status)
  values (v_competition, trim(p_name), nullif(trim(coalesce(p_street, '')), ''),
          lower(trim(p_captain_email)), 'pending')
  returning id into v_team;

  for v_speler in select * from jsonb_array_elements(p_players) loop
    if coalesce(trim(v_speler ->> 'first_name'), '') = ''
       or coalesce(trim(v_speler ->> 'last_name'), '') = '' then
      raise exception 'Elke deelnemer heeft een voornaam én een achternaam nodig.';
    end if;
    insert into public.players (team_id, first_name, last_name, is_captain, is_active)
    values (
      v_team,
      trim(v_speler ->> 'first_name'),
      trim(v_speler ->> 'last_name'),
      v_index = p_captain_index,
      true
    )
    returning id into v_player;

    if coalesce(trim(v_speler ->> 'email'), '') <> '' then
      if position('@' in (v_speler ->> 'email')) = 0 then
        raise exception 'Ongeldig e-mailadres bij een deelnemer.';
      end if;
      insert into public.player_contacts (player_id, email)
      values (v_player, lower(trim(v_speler ->> 'email')))
      on conflict (player_id) do update set email = excluded.email;
    end if;
    v_index := v_index + 1;
  end loop;

  return v_team;
end;
$$;

grant execute on function public.register_lol_cup_team(text, text, text, jsonb, int)
  to anon, authenticated;

-- Beheerder moet ook ploegen zien die nog op goedkeuring wachten
-- (publiek ziet alleen goedgekeurde ploegen).
drop policy if exists teams_admin_select on public.teams;
create policy teams_admin_select on public.teams
  for select using (public.is_lol_cup_admin());

drop policy if exists players_admin_select on public.players;
create policy players_admin_select on public.players
  for select using (public.is_lol_cup_admin());

-- Kapitein automatisch koppelen zodra hij inlogt, ook als het
-- account pas na de goedkeuring van de ploeg is aangemaakt.
-- Koppeling op basis van het e-mailadres van de ploeginschrijving.
create or replace function public.link_lol_cup_captain()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_aantal int;
begin
  select email into v_email from auth.users where id = auth.uid();
  if v_email is null then
    return 0;
  end if;
  update public.players p
  set user_id = auth.uid()
  from public.teams t
  where p.team_id = t.id
    and p.is_captain
    and lower(t.contact_email) = lower(v_email)
    and (p.user_id is null or p.user_id = auth.uid());
  get diagnostics v_aantal = row_count;
  return v_aantal;
end;
$$;
grant execute on function public.link_lol_cup_captain() to authenticated;

-- Melding aan de beheerders zodra een ploeg wacht op goedkeuring.
create or replace function public.teams_queue_admin_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.status, 'approved') = 'pending' then
    insert into public.notification_events (type, audience, title, body, url)
    values (
      'team_pending',
      'admins',
      'Nieuwe ploeg wacht op goedkeuring',
      'Ploeg "' || new.name || '" heeft zich ingeschreven. Keur ze goed of af in Wedstrijdbeheer.',
      './#matches'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists teams_queue_admin_notification on public.teams;
create trigger teams_queue_admin_notification
  after insert on public.teams
  for each row execute function public.teams_queue_admin_notification();

-- Deelnemer automatisch koppelen aan zijn spelersrij zodra hij
-- inlogt met het e-mailadres dat bij de inschrijving is opgegeven
-- (kapitein via teams.contact_email, andere deelnemers via
-- player_contacts). Zo kent de app ieders rol.
create or replace function public.link_lol_cup_player()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_aantal int := 0;
  v_extra int;
begin
  select email into v_email from auth.users where id = auth.uid();
  if v_email is null then
    return 0;
  end if;
  update public.players p
  set user_id = auth.uid()
  from public.teams t
  where p.team_id = t.id
    and p.is_captain
    and lower(t.contact_email) = lower(v_email)
    and (p.user_id is null or p.user_id = auth.uid());
  get diagnostics v_aantal = row_count;
  update public.players p
  set user_id = auth.uid()
  from public.player_contacts c
  where c.player_id = p.id
    and lower(c.email) = lower(v_email)
    and (p.user_id is null or p.user_id = auth.uid());
  get diagnostics v_extra = row_count;
  return v_aantal + v_extra;
end;
$$;
grant execute on function public.link_lol_cup_player() to authenticated;

-- Alleen de kapitein van een betrokken ploeg of de beheerder kan
-- een geplande wedstrijd wijzigen of verwijderen. De controle
-- gebeurt in de database, niet alleen in de app.
create or replace function public.mag_wedstrijd_beheren(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_lol_cup_admin()
      or exists (
        select 1
        from public.matches m
        join public.players p
          on p.team_id in (m.home_team_id, m.away_team_id)
        where m.id = p_match_id
          and p.is_captain
          and p.user_id = auth.uid()
      );
$$;

create or replace function public.update_lol_cup_match(
  p_match_id uuid,
  p_scheduled_at timestamptz,
  p_venue_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_court uuid;
begin
  select * into v_match from public.matches where id = p_match_id;
  if v_match.id is null then
    raise exception 'Wedstrijd niet gevonden.';
  end if;
  if not public.mag_wedstrijd_beheren(p_match_id) then
    raise exception 'Alleen de kapitein van een betrokken ploeg of de beheerder kan deze wedstrijd wijzigen.';
  end if;
  if coalesce(v_match.score_status, 'planned') <> 'planned' then
    raise exception 'Alleen een geplande wedstrijd zonder score kan gewijzigd worden.';
  end if;
  if p_scheduled_at is null or p_scheduled_at <= now() then
    raise exception 'Kies een datum en uur in de toekomst.';
  end if;

  select c.id into v_court
  from public.courts c
  where c.venue_id = p_venue_id
    and coalesce(c.is_active, true)
    and not exists (
      select 1 from public.matches m
      where m.court_id = c.id
        and m.id <> p_match_id
        and m.scheduled_at is not null
        and m.scheduled_at < p_scheduled_at + interval '90 minutes'
        and m.scheduled_at + interval '90 minutes' > p_scheduled_at
    )
  order by c.name
  limit 1;
  if v_court is null then
    raise exception 'Geen vrij plein op die locatie op dat moment. Kies een ander uur of een andere locatie.';
  end if;

  update public.matches
  set scheduled_at = p_scheduled_at, court_id = v_court
  where id = p_match_id;
  return p_match_id;
end;
$$;
grant execute on function public.update_lol_cup_match(uuid, timestamptz, uuid) to authenticated;

create or replace function public.delete_lol_cup_match(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_home text;
  v_away text;
  v_when text;
begin
  select * into v_match from public.matches where id = p_match_id;
  if v_match.id is null then
    raise exception 'Wedstrijd niet gevonden.';
  end if;
  if not public.mag_wedstrijd_beheren(p_match_id) then
    raise exception 'Alleen de kapitein van een betrokken ploeg of de beheerder kan deze wedstrijd verwijderen.';
  end if;
  if coalesce(v_match.score_status, 'planned') <> 'planned' then
    raise exception 'Alleen een geplande wedstrijd zonder score kan verwijderd worden.';
  end if;

  select name into v_home from public.teams where id = v_match.home_team_id;
  select name into v_away from public.teams where id = v_match.away_team_id;
  v_when := case when v_match.scheduled_at is null then ''
    else to_char(v_match.scheduled_at at time zone 'Europe/Brussels', 'DD/MM om HH24:MI') end;

  -- Melding zonder match_id, anders verdwijnt ze mee met de wedstrijd.
  insert into public.notification_events
    (type, audience, home_team_id, away_team_id, title, body)
  values ('match_cancelled', 'captains', v_match.home_team_id, v_match.away_team_id,
    'Wedstrijd geannuleerd',
    coalesce(v_home, 'Thuisploeg') || ' tegen ' || coalesce(v_away, 'uitploeg') ||
    coalesce(' op ' || v_when, '') || ' gaat niet door.');

  delete from public.match_comments where match_id = p_match_id;
  delete from public.match_attendees where match_id = p_match_id;
  delete from public.notification_events where match_id = p_match_id;
  delete from public.matches where id = p_match_id;
end;
$$;
grant execute on function public.delete_lol_cup_match(uuid) to authenticated;

-- ============================================================
-- Inschrijfdeadline, kapiteinsmail bij start planning,
-- herinnering 1 dag vooraf.
-- E-mails gaan in een wachtrij (email_queue) tot er een echte
-- maildienst gekoppeld is; pushmeldingen werken meteen.
-- ============================================================

create table if not exists public.lol_cup_settings (
  id int primary key default 1 check (id = 1),
  registration_deadline timestamptz,
  registration_closed boolean not null default false,
  planning_open boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.lol_cup_settings (id) values (1) on conflict (id) do nothing;
alter table public.lol_cup_settings enable row level security;
drop policy if exists settings_public_select on public.lol_cup_settings;
create policy settings_public_select on public.lol_cup_settings
  for select using (true);

create table if not exists public.email_queue (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  subject text not null,
  body text not null,
  kind text not null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.email_queue enable row level security;
drop policy if exists email_queue_admin_select on public.email_queue;
create policy email_queue_admin_select on public.email_queue
  for select using (public.is_lol_cup_admin());

alter table public.matches
  add column if not exists reminder_sent_at timestamptz;

create or replace function public.admin_lol_cup_set_registration(
  p_deadline timestamptz,
  p_closed boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_lol_cup_admin() then
    raise exception 'Alleen de beheerder kan dit instellen.';
  end if;
  update public.lol_cup_settings
  set registration_deadline = p_deadline,
      registration_closed = coalesce(p_closed, false),
      updated_at = now()
  where id = 1;
end;
$$;
grant execute on function public.admin_lol_cup_set_registration(timestamptz, boolean) to authenticated;

-- Inschrijvingen afsluiten en alle kapiteins melden dat plannen kan.
create or replace function public.admin_lol_cup_open_planning()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_aantal int := 0;
  v_kapitein record;
begin
  if not public.is_lol_cup_admin() then
    raise exception 'Alleen de beheerder kan de planning openen.';
  end if;
  update public.lol_cup_settings
  set registration_closed = true, planning_open = true, updated_at = now()
  where id = 1;

  for v_kapitein in
    select t.name as team_name, t.contact_email
    from public.teams t
    join public.competitions c on c.id = t.competition_id
    where c.season_year = 2027
      and coalesce(t.status, 'approved') = 'approved'
      and t.contact_email is not null
  loop
    insert into public.email_queue (to_email, subject, body, kind)
    values (
      v_kapitein.contact_email,
      'LOL CUP 2027: wedstrijden plannen kan vanaf nu',
      'Dag kapitein van ' || v_kapitein.team_name || ',' || chr(10) || chr(10) ||
      'Alle ploegen zijn ingeschreven. Je kan vanaf nu wedstrijden inplannen in de LOL CUP-app: ' ||
      'https://liven81.github.io/lol-a-boules/#mijn' || chr(10) ||
      'Daar zie je alle mogelijke wedstrijden van je ploeg. Koppel er een datum, uur en locatie aan en de tegenstander en toeschouwers krijgen automatisch een melding.' || chr(10) || chr(10) ||
      'Veel speelplezier!' || chr(10) || 'De organisatie',
      'planning_open'
    );
    v_aantal := v_aantal + 1;
  end loop;

  insert into public.notification_events (type, audience, title, body, url)
  values ('planning_open', 'captains_all', 'Wedstrijden plannen kan vanaf nu',
          'Alle ploegen zijn ingeschreven. Plan de wedstrijden van je ploeg in de app.',
          './#mijn');
  return v_aantal;
end;
$$;
grant execute on function public.admin_lol_cup_open_planning() to authenticated;

-- Herinneringen klaarzetten voor wedstrijden binnen 24 uur.
-- Wordt aangeroepen door de Edge Function send-push, die de app
-- bij elke actie porret; zo is er geen aparte cron nodig.
create or replace function public.queue_lol_cup_reminders()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_aantal int := 0;
  v_match record;
  v_deelnemer record;
begin
  for v_match in
    select m.*, ht.name as home_name, at.name as away_name, v.name as venue_name
    from public.matches m
    join public.teams ht on ht.id = m.home_team_id
    join public.teams at on at.id = m.away_team_id
    left join public.courts c on c.id = m.court_id
    left join public.venues v on v.id = c.venue_id
    where m.scheduled_at > now()
      and m.scheduled_at <= now() + interval '24 hours'
      and coalesce(m.score_status, 'planned') = 'planned'
      and m.reminder_sent_at is null
  loop
    insert into public.notification_events
      (type, match_id, audience, home_team_id, away_team_id, title, body)
    values ('match_reminder', v_match.id, 'participants',
      v_match.home_team_id, v_match.away_team_id,
      'Herinnering: morgen wedstrijd',
      v_match.home_name || ' tegen ' || v_match.away_name || ' op ' ||
      to_char(v_match.scheduled_at at time zone 'Europe/Brussels', 'DD/MM om HH24:MI') ||
      coalesce(' · ' || v_match.venue_name, '') || '.');

    for v_deelnemer in
      select distinct pc.email
      from public.players p
      join public.player_contacts pc on pc.player_id = p.id
      where p.team_id in (v_match.home_team_id, v_match.away_team_id)
    loop
      insert into public.email_queue (to_email, subject, body, kind)
      values (
        v_deelnemer.email,
        'Herinnering: morgen ' || v_match.home_name || ' tegen ' || v_match.away_name,
        'Dag,' || chr(10) || chr(10) ||
        'Morgen speelt ' || v_match.home_name || ' tegen ' || v_match.away_name || ' om ' ||
        to_char(v_match.scheduled_at at time zone 'Europe/Brussels', 'HH24:MI') ||
        coalesce(' aan ' || v_match.venue_name, '') || '.' || chr(10) ||
        'Alle info in de app: https://liven81.github.io/lol-a-boules/#kalender' || chr(10) || chr(10) ||
        'Tot morgen!' || chr(10) || 'De organisatie',
        'match_reminder'
      );
    end loop;

    update public.matches set reminder_sent_at = now() where id = v_match.id;
    v_aantal := v_aantal + 1;
  end loop;
  return v_aantal;
end;
$$;
grant execute on function public.queue_lol_cup_reminders() to anon, authenticated;

-- Kapitein mag de e-mailadressen van zijn eigen ploeg zien
-- (beheerder mocht dat al). Publiek ziet ze nooit.
drop policy if exists player_contacts_captain_select on public.player_contacts;
create policy player_contacts_captain_select on public.player_contacts
  for select using (
    exists (
      select 1
      from public.players speler
      join public.players kapitein on kapitein.team_id = speler.team_id
      where speler.id = player_contacts.player_id
        and kapitein.is_captain
        and kapitein.user_id = auth.uid()
    )
  );

-- Alles terug openzetten voor de echte inschrijvingen na een test.
create or replace function public.admin_lol_cup_reset_registration()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_lol_cup_admin() then
    raise exception 'Alleen de beheerder kan dit terug openzetten.';
  end if;
  update public.lol_cup_settings
  set registration_deadline = null,
      registration_closed = false,
      planning_open = false,
      updated_at = now()
  where id = 1;
end;
$$;
grant execute on function public.admin_lol_cup_reset_registration() to authenticated;

-- Wedstrijden kunnen pas gepland worden eens de inschrijfdeadline
-- gepasseerd is (of de beheerder de planning geopend heeft).
create or replace function public.matches_planning_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.lol_cup_settings
    where id = 1
      and (planning_open
           or registration_closed
           or (registration_deadline is not null and now() > registration_deadline))
  ) then
    raise exception 'Wedstrijden plannen kan pas na de inschrijfdeadline.';
  end if;
  return new;
end;
$$;

drop trigger if exists matches_planning_gate on public.matches;
create trigger matches_planning_gate
  before insert on public.matches
  for each row execute function public.matches_planning_gate();

-- Wedstrijden waren wel gepland maar onzichtbaar: geen publieke
-- leespolicy op matches. Kalender en matrix moeten voor iedereen
-- zichtbaar zijn (scores en planning zijn publiek).
alter table public.matches enable row level security;
drop policy if exists matches_public_select on public.matches;
create policy matches_public_select on public.matches
  for select using (true);

-- Zelfde wedstrijd geen tweede keer plannen.
create or replace function public.captain_plan_lol_cup_match(
  p_challenger_team_id uuid,
  p_opponent_team_id uuid,
  p_scheduled_at timestamptz,
  p_venue_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_competition uuid;
  v_court uuid;
  v_match uuid;
begin
  if not public.is_captain_of(p_challenger_team_id) then
    raise exception 'Alleen de kapitein van de uitdagende ploeg kan deze wedstrijd plannen.';
  end if;
  if p_challenger_team_id = p_opponent_team_id then
    raise exception 'Een ploeg kan niet tegen zichzelf spelen.';
  end if;
  if p_scheduled_at is null or p_scheduled_at <= now() then
    raise exception 'Kies een datum en uur in de toekomst.';
  end if;
  if exists (
    select 1 from public.teams
    where id in (p_challenger_team_id, p_opponent_team_id)
      and coalesce(status, 'approved') <> 'approved'
  ) then
    raise exception 'Beide ploegen moeten goedgekeurd zijn voor er gespeeld wordt.';
  end if;
  if exists (
    select 1 from public.matches
    where (home_team_id = p_challenger_team_id and away_team_id = p_opponent_team_id)
       or (home_team_id = p_opponent_team_id and away_team_id = p_challenger_team_id)
  ) then
    raise exception 'Deze wedstrijd is al gepland. Wijzigen kan via de kalender.';
  end if;

  select competition_id into v_competition
  from public.teams where id = p_challenger_team_id;

  select c.id into v_court
  from public.courts c
  where c.venue_id = p_venue_id
    and c.is_active = true
    and not exists (
      select 1 from public.matches m
      where m.court_id = c.id
        and m.scheduled_at is not null
        and m.scheduled_at < p_scheduled_at + interval '90 minutes'
        and m.scheduled_at + interval '90 minutes' > p_scheduled_at
    )
  order by c.name
  limit 1;

  if v_court is null then
    raise exception 'Geen speelpleinen beschikbaar op deze locatie en dit tijdstip. Kies een ander uur of een andere locatie.';
  end if;

  insert into public.matches (
    competition_id, home_team_id, away_team_id, challenger_team_id,
    scheduled_at, court_id, score_status
  ) values (
    v_competition, p_challenger_team_id, p_opponent_team_id,
    p_challenger_team_id, p_scheduled_at, v_court, 'planned'
  )
  returning id into v_match;

  return v_match;
end;
$$;
grant execute on function public.captain_plan_lol_cup_match(uuid, uuid, timestamptz, uuid)
  to authenticated;


-- Heen- en terugwedstrijden als beheerderinstelling (1 of 2 rondes).
alter table public.lol_cup_settings
  add column if not exists rounds int not null default 1;

create or replace function public.admin_lol_cup_set_rounds(p_rounds int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_lol_cup_admin() then
    raise exception 'Alleen de beheerder kan het aantal rondes instellen.';
  end if;
  if p_rounds not in (1, 2) then
    raise exception 'Kies 1 ronde (enkel) of 2 rondes (heen en terug).';
  end if;
  update public.lol_cup_settings
  set rounds = p_rounds, updated_at = now()
  where id = 1;
end;
$$;
grant execute on function public.admin_lol_cup_set_rounds(int) to authenticated;

-- Kapitein van een van beide ploegen plant; thuisploeg = uitdagende ploeg.
-- Per paar maximaal het ingestelde aantal rondes, nooit tweemaal
-- dezelfde thuisploeg.
create or replace function public.captain_plan_lol_cup_match(
  p_challenger_team_id uuid,
  p_opponent_team_id uuid,
  p_scheduled_at timestamptz,
  p_venue_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_competition uuid;
  v_court uuid;
  v_match uuid;
  v_rounds int;
begin
  if not (public.is_captain_of(p_challenger_team_id)
          or public.is_captain_of(p_opponent_team_id)) then
    raise exception 'Alleen een kapitein van een van beide ploegen kan deze wedstrijd plannen.';
  end if;
  if p_challenger_team_id = p_opponent_team_id then
    raise exception 'Een ploeg kan niet tegen zichzelf spelen.';
  end if;
  if p_scheduled_at is null or p_scheduled_at <= now() then
    raise exception 'Kies een datum en uur in de toekomst.';
  end if;
  if exists (
    select 1 from public.teams
    where id in (p_challenger_team_id, p_opponent_team_id)
      and coalesce(status, 'approved') <> 'approved'
  ) then
    raise exception 'Beide ploegen moeten goedgekeurd zijn voor er gespeeld wordt.';
  end if;

  select coalesce(rounds, 1) into v_rounds
  from public.lol_cup_settings where id = 1;

  if exists (
    select 1 from public.matches
    where home_team_id = p_challenger_team_id
      and away_team_id = p_opponent_team_id
  ) then
    raise exception 'Deze wedstrijd is al gepland. Wijzigen kan via de kalender.';
  end if;
  if (select count(*) from public.matches
      where (home_team_id = p_challenger_team_id and away_team_id = p_opponent_team_id)
         or (home_team_id = p_opponent_team_id and away_team_id = p_challenger_team_id)
     ) >= coalesce(v_rounds, 1) then
    raise exception 'Alle wedstrijden tussen deze ploegen zijn al gepland.';
  end if;

  select competition_id into v_competition
  from public.teams where id = p_challenger_team_id;

  select c.id into v_court
  from public.courts c
  where c.venue_id = p_venue_id
    and c.is_active = true
    and not exists (
      select 1 from public.matches m
      where m.court_id = c.id
        and m.scheduled_at is not null
        and m.scheduled_at < p_scheduled_at + interval '90 minutes'
        and m.scheduled_at + interval '90 minutes' > p_scheduled_at
    )
  order by c.name
  limit 1;

  if v_court is null then
    raise exception 'Geen speelpleinen beschikbaar op deze locatie en dit tijdstip. Kies een ander uur of een andere locatie.';
  end if;

  insert into public.matches (
    competition_id, home_team_id, away_team_id, challenger_team_id,
    scheduled_at, court_id, score_status
  ) values (
    v_competition, p_challenger_team_id, p_opponent_team_id,
    p_challenger_team_id, p_scheduled_at, v_court, 'planned'
  )
  returning id into v_match;

  return v_match;
end;
$$;
grant execute on function public.captain_plan_lol_cup_match(uuid, uuid, timestamptz, uuid)
  to authenticated;

-- Oude check constraint botste met de scoreflow (submitted/confirmed).
-- Vervang door een controle die bij onze flow past: scores zijn leeg
-- of een geldige petanque-uitslag (winnaar 13, verliezer 0-12).
alter table public.matches
  drop constraint if exists result_fields_consistent;
alter table public.matches
  add constraint result_fields_consistent check (
    (home_score is null and away_score is null)
    or (home_score between 0 and 13 and away_score between 0 and 13)
  );

-- Beschikbaarheidskalender per ploeg (25 december 2026):
-- deelnemers geven per dag aan of ze kunnen, zodat de kapitein
-- makkelijker een wedstrijddatum kiest.
create table if not exists public.player_availability (
    player_id uuid not null references public.players(id) on delete cascade,
    team_id uuid not null references public.teams(id) on delete cascade,
    day date not null,
    status text not null check (status in ('kan', 'kan_niet', 'misschien')),
    updated_at timestamptz not null default now(),
    primary key (player_id, day)
);

alter table public.player_availability enable row level security;

drop policy if exists "beschikbaarheid lezen eigen ploeg" on public.player_availability;
create policy "beschikbaarheid lezen eigen ploeg"
    on public.player_availability for select to authenticated
    using (
        public.is_lol_cup_admin()
        or exists (
            select 1 from public.players p
            where p.team_id = player_availability.team_id
              and p.user_id = auth.uid()
        )
    );

create or replace function public.set_lol_cup_availability(
    p_team_id uuid,
    p_day date,
    p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_player_id uuid;
begin
    select id into v_player_id
    from public.players
    where team_id = p_team_id and user_id = auth.uid()
    limit 1;
    if v_player_id is null then
        raise exception 'Je bent geen deelnemer van deze ploeg.';
    end if;
    if p_status is null then
        delete from public.player_availability
        where player_id = v_player_id and day = p_day;
    else
        if p_status not in ('kan', 'kan_niet', 'misschien') then
            raise exception 'Ongeldige status.';
        end if;
        insert into public.player_availability (player_id, team_id, day, status, updated_at)
        values (v_player_id, p_team_id, p_day, p_status, now())
        on conflict (player_id, day)
        do update set status = excluded.status, updated_at = now();
    end if;
end;
$$;

revoke all on function public.set_lol_cup_availability(uuid, date, text) from public;
grant execute on function public.set_lol_cup_availability(uuid, date, text) to authenticated;

-- Beschikbaarheid-aantallen van een ploeg voor kapiteins (29 december 2026):
-- alleen aantallen, geen namen, zodat kapiteins datums kunnen vergelijken.
create or replace function public.lol_cup_availability_counts(p_team_id uuid)
returns table (day date, kan bigint, misschien bigint, kan_niet bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
    if not (public.is_lol_cup_admin() or exists (
        select 1 from public.players p
        where p.user_id = auth.uid() and p.is_captain
    )) then
        raise exception 'Alleen kapiteins kunnen beschikbaarheid vergelijken.';
    end if;
    return query
    select a.day,
           count(*) filter (where a.status = 'kan'),
           count(*) filter (where a.status = 'misschien'),
           count(*) filter (where a.status = 'kan_niet')
    from public.player_availability a
    where a.team_id = p_team_id and a.day >= current_date
    group by a.day
    order by a.day;
end;
$$;

revoke all on function public.lol_cup_availability_counts(uuid) from public;
grant execute on function public.lol_cup_availability_counts(uuid) to authenticated;

-- Nieuwe locatie: Rusthuis Molenkouter, 2 pleinen (29 december 2026)
insert into public.venues (name, is_active)
select 'Rusthuis Molenkouter', true
where not exists (select 1 from public.venues where name = 'Rusthuis Molenkouter');

insert into public.courts (venue_id, name, is_active)
select v.id, 'Plein ' || n, true
from public.venues v
cross join generate_series(1, 2) as n
where v.name = 'Rusthuis Molenkouter'
  and not exists (
    select 1 from public.courts c
    where c.venue_id = v.id and c.name = 'Plein ' || n
  );

-- Best-of-3 (beslist 29 december 2026): wie eerst 2 sets wint, wint de
-- wedstrijd. Elke set tot 13. home_score/away_score = gewonnen sets,
-- set_scores bewaart de setstanden, bv. [[13,8],[9,13],[13,11]].
alter table public.matches add column if not exists set_scores jsonb;

alter table public.matches drop constraint if exists result_fields_consistent;
alter table public.matches add constraint result_fields_consistent check (
    (home_score is null and away_score is null)
    or (home_score = 2 and away_score in (0, 1))
    or (away_score = 2 and home_score in (0, 1))
    or (home_score = 13 and away_score between 0 and 12)
    or (away_score = 13 and home_score between 0 and 12)
);

create or replace function public.submit_lol_cup_sets(
  p_match_id uuid, p_sets jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_challenger uuid;
  v_set jsonb;
  v_thuis int := 0;
  v_uit int := 0;
  v_aantal int;
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found then raise exception 'Wedstrijd niet gevonden.'; end if;
  v_challenger := coalesce(v_match.challenger_team_id, v_match.home_team_id);
  if not public.is_captain_of(v_challenger) then
    raise exception 'Alleen de kapitein van de uitdagende ploeg kan de score ingeven.';
  end if;
  if v_match.score_status not in ('planned', 'disputed') then
    raise exception 'Deze score kan nu niet (opnieuw) ingegeven worden.';
  end if;
  v_aantal := jsonb_array_length(coalesce(p_sets, '[]'::jsonb));
  if v_aantal not in (2, 3) then
    raise exception 'Best-of-3: geef 2 of 3 sets in.';
  end if;
  for v_set in select * from jsonb_array_elements(p_sets) loop
    if not ((v_set->>0)::int = 13 and (v_set->>1)::int between 0 and 12)
        and not ((v_set->>1)::int = 13 and (v_set->>0)::int between 0 and 12) then
      raise exception 'Ongeldige set: de winnaar haalt 13, de verliezer hoogstens 12.';
    end if;
    if (v_set->>0)::int = 13 then v_thuis := v_thuis + 1; else v_uit := v_uit + 1; end if;
  end loop;
  if greatest(v_thuis, v_uit) <> 2 then
    raise exception 'Best-of-3: de winnaar moet 2 sets winnen.';
  end if;
  if v_aantal = 3 and least(v_thuis, v_uit) <> 1 then
    raise exception 'Bij 2-0 wordt geen derde set gespeeld.';
  end if;
  update public.matches set
    home_score = v_thuis,
    away_score = v_uit,
    set_scores = p_sets,
    score_status = 'submitted',
    score_submitted_by = auth.uid(),
    score_submitted_at = now(),
    score_confirmed_by = null,
    score_confirmed_at = null,
    dispute_reason = null
  where id = p_match_id;
end;
$$;

revoke all on function public.submit_lol_cup_sets(uuid, jsonb) from public;
grant execute on function public.submit_lol_cup_sets(uuid, jsonb) to authenticated;

-- Gastreacties (29 december 2026): zonder account reageren mag, met
-- verplichte naam. Bv. een buur die meldt dat het plein bezet is.
alter table public.match_comments alter column user_id drop not null;
drop policy if exists comments_insert_own on public.match_comments;
create policy comments_insert_own on public.match_comments
  for insert with check (
    auth.uid() = user_id
    or (user_id is null and display_name is not null
        and char_length(trim(display_name)) between 2 and 60)
  );
grant insert on public.match_comments to anon, authenticated;

-- Oude score-constraint weg: home_score/away_score zijn nu gewonnen
-- sets (2-0 of 2-1), geen punten meer.
alter table public.matches drop constraint if exists matches_score_value_check;
alter table public.matches add constraint matches_score_value_check check (
    (home_score is null or home_score between 0 and 13)
    and (away_score is null or away_score between 0 and 13)
);

-- Alle oude score-constraints op matches weg (valid_score enz.):
-- de set-functie valideert zelf, home/away zijn gewonnen sets.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.matches'::regclass and contype = 'c'
      and conname like '%score%'
  loop
    execute format('alter table public.matches drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.matches add constraint matches_score_value_check check (
    (home_score is null or home_score between 0 and 13)
    and (away_score is null or away_score between 0 and 13)
);

-- Vaste bezetting van pleinen door andere verenigingen (29 dec 2026):
-- bv. Rusthuis Molenkouter elke maandagnamiddag tot 18u bezet.
create table if not exists public.venue_blocks (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  weekday int not null check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null,
  note text,
  created_at timestamptz not null default now()
);
alter table public.venue_blocks enable row level security;
drop policy if exists venue_blocks_select_public on public.venue_blocks;
create policy venue_blocks_select_public on public.venue_blocks
  for select using (true);
grant select on public.venue_blocks to anon, authenticated;

create or replace function public.admin_lol_cup_add_venue_block(
  p_venue_id uuid, p_weekday int, p_start time, p_end time, p_note text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_lol_cup_admin() then raise exception 'Alleen de beheerder kan bezetting ingeven.'; end if;
  insert into public.venue_blocks (venue_id, weekday, start_time, end_time, note)
  values (p_venue_id, p_weekday, p_start, p_end, nullif(trim(p_note), ''));
end; $$;
revoke all on function public.admin_lol_cup_add_venue_block(uuid,int,time,time,text) from public;
grant execute on function public.admin_lol_cup_add_venue_block(uuid,int,time,time,text) to authenticated;

create or replace function public.admin_lol_cup_delete_venue_block(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_lol_cup_admin() then raise exception 'Alleen de beheerder kan bezetting verwijderen.'; end if;
  delete from public.venue_blocks where id = p_id;
end; $$;
revoke all on function public.admin_lol_cup_delete_venue_block(uuid) from public;
grant execute on function public.admin_lol_cup_delete_venue_block(uuid) to authenticated;

insert into public.venue_blocks (venue_id, weekday, start_time, end_time, note)
select id, 1, '12:00', '18:00', 'Bezet door andere vereniging'
from public.venues where name = 'Rusthuis Molenkouter'
and not exists (select 1 from public.venue_blocks b
  join public.venues v on v.id = b.venue_id
  where v.name = 'Rusthuis Molenkouter' and b.weekday = 1);

-- Ook gewone deelnemers mogen scores ingeven/bevestigen (tip van een
-- andere stratencompetitie, 30 december 2026): als de kapitein er
-- die avond niet is, hoeft de wedstrijd niet te wachten.
create or replace function public.is_member_of(p_team_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.players
    where team_id = p_team_id and user_id = auth.uid() and is_active
  );
$$;
revoke all on function public.is_member_of(uuid) from public;
grant execute on function public.is_member_of(uuid) to authenticated;

do $$
declare f record; def text;
begin
  for f in
    select p.oid from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('submit_lol_cup_sets', 'confirm_lol_cup_score', 'dispute_lol_cup_score')
  loop
    def := pg_get_functiondef(f.oid);
    def := replace(def, 'public.is_captain_of', 'public.is_member_of');
    def := replace(def, 'Alleen de kapitein van de uitdagende ploeg kan de score ingeven.',
                        'Alleen een deelnemer van de uitdagende ploeg kan de score ingeven.');
    execute def;
  end loop;
end $$;

-- Inschrijven optimaliseren (30 december 2026): gsmnummer optioneel
-- per deelnemer (alleen beheer/kapiteins zien contacten), en bij
-- goedkeuring een uitnodigingsmail in de wachtrij per deelnemer.
-- Geen gegenereerd wachtwoord per mail: het lid activeert via de
-- link en kiest zelf een wachtwoord.
alter table public.player_contacts add column if not exists phone text;

do $$
declare def text;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'register_lol_cup_team' limit 1;
  def := replace(def,
    'insert into public.player_contacts (player_id, email)',
    'insert into public.player_contacts (player_id, email, phone)');
  def := replace(def,
    'values (v_player, lower(trim(v_speler ->> ''email'')))',
    'values (v_player, lower(trim(v_speler ->> ''email'')), nullif(trim(coalesce(v_speler ->> ''phone'', '''')), ''''))');
  def := replace(def,
    'on conflict (player_id) do update set email = excluded.email;',
    'on conflict (player_id) do update set email = excluded.email, phone = excluded.phone;');
  execute def;
end $$;

create or replace function public.queue_lol_cup_invites()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and coalesce(old.status, '') <> 'approved' then
    insert into public.email_queue (to_email, subject, body, kind)
    select c.email,
      'Je speelt mee in de LOL CUP 2027',
      'Dag ' || p.first_name || E',\n\nJe kapitein heeft je ingeschreven bij ' || new.name ||
      ' voor de LOL CUP 2027, de petanque-stratencompetitie van Wichelen.' ||
      E'\n\nActiveer je account via https://liven81.github.io/lol-a-boules/#mijn' ||
      E'\nMaak een account met dit e-mailadres en kies zelf een wachtwoord. ' ||
      'Daarna zie je je ploeg, kan je je beschikbaarheid doorgeven en scores ingeven.' ||
      E'\n\nTot op het plein!',
      'invite'
    from public.players p
    join public.player_contacts c on c.player_id = p.id
    where p.team_id = new.id and c.invite_sent_at is null;
    update public.player_contacts c set invite_sent_at = now()
    from public.players p
    where p.id = c.player_id and p.team_id = new.id and c.invite_sent_at is null;
  end if;
  return new;
end; $$;
drop trigger if exists teams_invites on public.teams;
create trigger teams_invites after update of status on public.teams
  for each row execute function public.queue_lol_cup_invites();

-- Beschikbaarheid wijzigen op een wedstrijddag (30 december 2026):
-- wie van 'kan' naar misschien/kan niet/leeg gaat terwijl er die dag
-- een wedstrijd van zijn ploeg gepland is, waarschuwt de kapitein.
create or replace function public.availability_match_warning()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_match record;
  v_naam text;
begin
  if tg_op = 'INSERT' then
    return new;
  end if;
  if coalesce(old.status, '') <> 'kan' then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.status = 'kan' then
    return new;
  end if;
  select m.id, m.scheduled_at, t.name as team_name
    into v_match
  from public.matches m
  join public.teams t on t.id = old.team_id
  where (m.home_team_id = old.team_id or m.away_team_id = old.team_id)
    and (m.scheduled_at at time zone 'Europe/Brussels')::date = old.day
    and coalesce(m.score_status, 'planned') = 'planned'
  limit 1;
  if v_match.id is not null then
    select first_name || ' ' || last_name into v_naam
    from public.players where id = old.player_id;
    insert into public.notification_events
      (type, audience, match_id, target_team_id, title, body, url)
    values (
      'availability_changed', 'target_captain', v_match.id, old.team_id,
      'Beschikbaarheid gewijzigd',
      coalesce(v_naam, 'Een teamlid') || ' kan mogelijk niet meer op ' ||
        to_char(v_match.scheduled_at at time zone 'Europe/Brussels', 'DD/MM om HH24:MI') ||
        ' (' || v_match.team_name || '). Regel eventueel een reserve.',
      './#mijn'
    );
  end if;
  return coalesce(new, old);
end; $$;
drop trigger if exists availability_warning on public.player_availability;
create trigger availability_warning
  after update or delete on public.player_availability
  for each row execute function public.availability_match_warning();

-- Geen dubbele boeking (30 december 2026): een ploeg kan geen twee
-- wedstrijden tegelijk spelen (90 minuten per wedstrijd).
create or replace function public.matches_no_team_overlap()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_ploeg text;
begin
  if new.scheduled_at is null then return new; end if;
  select t.name into v_ploeg
  from public.matches m
  join public.teams t on t.id in (new.home_team_id, new.away_team_id)
  where m.id <> new.id
    and m.scheduled_at is not null
    and m.scheduled_at < new.scheduled_at + interval '90 minutes'
    and m.scheduled_at + interval '90 minutes' > new.scheduled_at
    and t.id in (m.home_team_id, m.away_team_id)
  limit 1;
  if v_ploeg is not null then
    raise exception '% speelt op dat moment al een andere wedstrijd. Kies een ander uur.', v_ploeg;
  end if;
  return new;
end; $$;
drop trigger if exists matches_team_overlap on public.matches;
create trigger matches_team_overlap
  before insert or update of scheduled_at, home_team_id, away_team_id on public.matches
  for each row execute function public.matches_no_team_overlap();

-- Hulpvragen aan de organisatie (30 december 2026)
create table if not exists public.help_questions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text,
  question text not null,
  answered boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.help_questions enable row level security;
drop policy if exists help_questions_insert on public.help_questions;
create policy help_questions_insert on public.help_questions
  for insert with check (char_length(trim(name)) >= 2 and char_length(trim(question)) >= 5);
drop policy if exists help_questions_admin on public.help_questions;
create policy help_questions_admin on public.help_questions
  for all using (public.is_lol_cup_admin()) with check (public.is_lol_cup_admin());
grant insert on public.help_questions to anon, authenticated;
grant select, update, delete on public.help_questions to authenticated;

create or replace function public.help_question_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notification_events (type, audience, title, body, url)
  values ('help_question', 'admins', 'Nieuwe hulpvraag',
    new.name || ': ' || left(new.question, 120), './#matches');
  return new;
end; $$;
drop trigger if exists help_questions_notify on public.help_questions;
create trigger help_questions_notify after insert on public.help_questions
  for each row execute function public.help_question_notify();

-- Wedstrijd voorstellen en laten bevestigen (30 december 2026).
-- Kapitein plant = voorstel. Tegenkapitein bevestigt of weigert.
-- Geen reactie binnen 72 uur = automatisch definitief.
alter table public.matches add column if not exists plan_status text not null default 'confirmed';
alter table public.matches add column if not exists proposed_at timestamptz;
alter table public.matches add column if not exists proposer_team_id uuid references public.teams(id);

create or replace function public.captain_confirm_plan(p_match_id uuid, p_bevestig boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_match public.matches%rowtype; v_tegen uuid;
begin
  select * into v_match from public.matches where id = p_match_id;
  if v_match.id is null then raise exception 'Wedstrijd niet gevonden.'; end if;
  if v_match.plan_status <> 'proposed' then
    raise exception 'Deze wedstrijd is al definitief gepland.';
  end if;
  v_tegen := case when v_match.proposer_team_id = v_match.home_team_id
    then v_match.away_team_id else v_match.home_team_id end;
  if not public.is_captain_of(v_tegen) and not public.is_lol_cup_admin() then
    raise exception 'Alleen de kapitein van de tegenploeg kan dit voorstel bevestigen of weigeren.';
  end if;
  if p_bevestig then
    update public.matches set plan_status = 'confirmed' where id = p_match_id;
    insert into public.notification_events (type, audience, match_id, target_team_id, title, body, url)
    values ('plan_confirmed', 'target_captain', p_match_id, v_match.proposer_team_id,
      'Wedstrijd bevestigd',
      'Je voorgestelde wedstrijd op ' ||
        to_char(v_match.scheduled_at at time zone 'Europe/Brussels', 'DD/MM om HH24:MI') ||
        ' is bevestigd door de tegenploeg.', './#mijn');
  else
    insert into public.notification_events (type, audience, match_id, target_team_id, title, body, url)
    values ('plan_declined', 'target_captain', null, v_match.proposer_team_id,
      'Wedstrijdvoorstel geweigerd',
      'Je voorstel voor ' ||
        to_char(v_match.scheduled_at at time zone 'Europe/Brussels', 'DD/MM om HH24:MI') ||
        ' is geweigerd. Stel een andere datum voor.', './#mijn');
    delete from public.matches where id = p_match_id;
  end if;
end; $$;
grant execute on function public.captain_confirm_plan(uuid, boolean) to authenticated;

create or replace function public.auto_confirm_plans()
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.matches set plan_status = 'confirmed'
  where plan_status = 'proposed' and proposed_at < now() - interval '72 hours';
end; $$;
grant execute on function public.auto_confirm_plans() to anon, authenticated;


do $$
declare def text;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'captain_plan_lol_cup_match' limit 1;
  if position('plan_status' in def) = 0 then
    def := replace(def,
      'scheduled_at, court_id, score_status',
      'scheduled_at, court_id, score_status, plan_status, proposed_at, proposer_team_id');
    def := replace(def,
      'p_challenger_team_id, p_scheduled_at, v_court, ''planned''',
      'p_challenger_team_id, p_scheduled_at, v_court, ''planned'', ''proposed'', now(), p_challenger_team_id');
    execute def;
  end if;
end $$;

-- Vergadering 30 december 2026: altijd 3 sets spelen en ingeven.
do $$
declare def text;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'submit_lol_cup_sets' limit 1;
  def := replace(def, 'if v_aantal not in (2, 3) then', 'if v_aantal <> 3 then');
  def := replace(def, 'raise exception ''Best-of-3: geef 2 of 3 sets in.'';',
                      'raise exception ''Er worden altijd 3 sets gespeeld: geef alle 3 de sets in.'';');
  def := replace(def, 'if greatest(v_thuis, v_uit) <> 2 then',
                      'if greatest(v_thuis, v_uit) < 2 then');
  def := replace(def, 'raise exception ''Best-of-3: de winnaar moet 2 sets winnen.'';',
                      'raise exception ''De winnaar wint minstens 2 van de 3 sets.'';');
  def := replace(def, 'if v_aantal = 3 and least(v_thuis, v_uit) <> 1 then
    raise exception ''Bij 2-0 wordt geen derde set gespeeld.'';
  end if;', '');
  execute def;
end $$;

-- Alternatieve locatie bij een wedstrijdvoorstel
alter table public.matches add column if not exists alt_venue_id uuid references public.venues(id);

-- Alleenstaande inschrijvingen
create table if not exists public.solo_registrations (
  id uuid primary key default gen_random_uuid(),
  first_name text not null, last_name text not null,
  email text not null, phone text, note text,
  placed_team_id uuid references public.teams(id),
  created_at timestamptz not null default now()
);
alter table public.solo_registrations enable row level security;
drop policy if exists solo_insert on public.solo_registrations;
create policy solo_insert on public.solo_registrations for insert
  with check (char_length(trim(first_name)) >= 2 and position('@' in email) > 0);
drop policy if exists solo_admin on public.solo_registrations;
create policy solo_admin on public.solo_registrations for all
  using (public.is_lol_cup_admin()) with check (public.is_lol_cup_admin());
grant insert on public.solo_registrations to anon, authenticated;
grant select, update, delete on public.solo_registrations to authenticated;

-- Alternatieve locatie meegeven bij voorstel
create or replace function public.captain_plan_lol_cup_match_alt(
  p_challenger_team_id uuid, p_opponent_team_id uuid,
  p_scheduled_at timestamptz, p_venue_id uuid, p_alt_venue_id uuid
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_match uuid;
begin
  v_match := public.captain_plan_lol_cup_match(
    p_challenger_team_id, p_opponent_team_id, p_scheduled_at, p_venue_id);
  update public.matches set alt_venue_id = p_alt_venue_id where id = v_match;
  return v_match;
end; $$;
grant execute on function public.captain_plan_lol_cup_match_alt(uuid, uuid, timestamptz, uuid, uuid)
  to authenticated;

-- Beschikbaarheid per 2 uur (31 december 2026)
alter table public.player_availability add column if not exists slot int not null default 8;
alter table public.player_availability drop constraint if exists player_availability_pkey;
alter table public.player_availability add primary key (player_id, day, slot);
create or replace function public.set_lol_cup_availability_slot(
  p_team_id uuid, p_day date, p_slot int, p_status text
) returns void language plpgsql security definer set search_path = public as $$
declare v_player uuid;
begin
  select id into v_player from public.players
   where user_id = auth.uid() and team_id = p_team_id limit 1;
  if v_player is null then raise exception 'Je bent geen deelnemer van deze ploeg.'; end if;
  if p_status is null then
    delete from public.player_availability
     where player_id = v_player and day = p_day and slot = p_slot;
  else
    insert into public.player_availability (player_id, team_id, day, slot, status)
    values (v_player, p_team_id, p_day, p_slot, p_status)
    on conflict (player_id, day, slot)
    do update set status = excluded.status, updated_at = now();
  end if;
end; $$;
grant execute on function public.set_lol_cup_availability_slot(uuid, date, int, text)
  to authenticated;

-- Opmerking bij beschikbaarheid per dag
create table if not exists public.availability_notes (
  player_id uuid not null references public.players(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  day date not null, note text not null,
  primary key (player_id, day)
);
alter table public.availability_notes enable row level security;
drop policy if exists avail_notes_select on public.availability_notes;
create policy avail_notes_select on public.availability_notes for select
  using (public.is_member_of(team_id) or public.is_lol_cup_admin());
grant select on public.availability_notes to authenticated;
create or replace function public.set_availability_note(
  p_team_id uuid, p_day date, p_note text
) returns void language plpgsql security definer set search_path = public as $$
declare v_player uuid;
begin
  select id into v_player from public.players
   where user_id = auth.uid() and team_id = p_team_id limit 1;
  if v_player is null then raise exception 'Je bent geen deelnemer van deze ploeg.'; end if;
  if coalesce(trim(p_note), '') = '' then
    delete from public.availability_notes where player_id = v_player and day = p_day;
  else
    insert into public.availability_notes (player_id, team_id, day, note)
    values (v_player, p_team_id, p_day, left(trim(p_note), 120))
    on conflict (player_id, day) do update set note = excluded.note;
  end if;
end; $$;
grant execute on function public.set_availability_note(uuid, date, text) to authenticated;
