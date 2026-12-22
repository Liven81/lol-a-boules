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
