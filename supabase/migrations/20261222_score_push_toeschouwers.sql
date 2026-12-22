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
