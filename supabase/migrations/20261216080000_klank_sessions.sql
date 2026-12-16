-- Klankavontuur step 3: each child's level per language (set by the parent),
-- and the finished sessions with what the parent report needs (handover
-- sections 3, 5 and 7). Only the child's own parent can see or change these;
-- staff have no access to children's data, as in Leesavontuur.

-- The level per child and language. No row = Level 1.
create table public.klank_child_levels (
  learner_id uuid not null references public.learners (id) on delete cascade,
  language public.language not null,
  level smallint not null default 1 check (level between 1 and 9),
  -- The number of sessions at this level when the parent last said "not yet"
  -- to moving up, so the suggestion waits for three new sessions.
  suggestion_snoozed_at integer not null default 0 check (suggestion_snoozed_at >= 0),
  updated_at timestamptz not null default now(),
  primary key (learner_id, language)
);

create trigger klank_child_levels_touch before update on public.klank_child_levels
  for each row execute function public.touch_updated_at();

alter table public.klank_child_levels enable row level security;
revoke all on public.klank_child_levels from anon;
grant select, insert, update, delete on public.klank_child_levels to authenticated;

create policy "Parents manage their own children's Klankavontuur levels"
  on public.klank_child_levels for all to authenticated
  using (exists (select 1 from public.learners l where l.id = learner_id and l.parent_id = (select auth.uid())))
  with check (exists (select 1 from public.learners l where l.id = learner_id and l.parent_id = (select auth.uid())));

-- A finished session: warm-up, three games, fun finish.
create table public.klank_sessions (
  id bigint generated always as identity primary key,
  learner_id uuid not null references public.learners (id) on delete cascade,
  language public.language not null,
  level smallint not null check (level between 1 and 9),
  finished_at timestamptz not null default now(),
  -- Per game: {"id": "train", "rounds": 4, "first": 3, "secs": 95, "miss": ["kat"]}
  games jsonb not null check (jsonb_typeof(games) = 'array' and jsonb_array_length(games) between 1 and 10),
  rounds integer not null check (rounds >= 0),
  first_try integer not null check (first_try between 0 and rounds),
  -- "Right first time" over the whole session, 0–100.
  pct smallint not null check (pct between 0 and 100),
  seconds integer not null check (seconds >= 0),
  -- Sounds and words to practise (missed in this session).
  practise text[] not null default '{}' check (cardinality(practise) <= 60)
);

create index klank_sessions_learner_idx on public.klank_sessions (learner_id, language, level, finished_at desc);

alter table public.klank_sessions enable row level security;
revoke all on public.klank_sessions from anon;
-- Sessions are saved only through record_klank_session() and never changed.
revoke insert, update, delete on public.klank_sessions from authenticated;
grant select on public.klank_sessions to authenticated;

create policy "Parents read their own children's Klankavontuur sessions"
  on public.klank_sessions for select to authenticated
  using (exists (select 1 from public.learners l where l.id = learner_id and l.parent_id = (select auth.uid())));

-- Saves a finished session for the caller's own child. The totals are worked
-- out here from the games, so the report can't be given wrong numbers.
create function public.record_klank_session(p_learner_id uuid, p_language public.language, p_level smallint, p_games jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_rounds integer := 0;
  v_first integer := 0;
  v_secs integer := 0;
  v_practise text[] := '{}';
  g jsonb;
begin
  if not exists (select 1 from public.learners l where l.id = p_learner_id and l.parent_id = auth.uid()) then
    raise exception 'not_your_child';
  end if;
  if jsonb_typeof(p_games) <> 'array' or jsonb_array_length(p_games) not between 1 and 10 then
    raise exception 'bad_games';
  end if;
  for g in select * from jsonb_array_elements(p_games) loop
    if not exists (select 1 from public.klank_games kg where kg.id = g ->> 'id')
       or coalesce((g ->> 'rounds')::integer, -1) not between 0 and 100
       or coalesce((g ->> 'first')::integer, -1) not between 0 and coalesce((g ->> 'rounds')::integer, 0)
       or coalesce((g ->> 'secs')::integer, -1) not between 0 and 7200
       or jsonb_typeof(coalesce(g -> 'miss', '[]'::jsonb)) <> 'array' then
      raise exception 'bad_game';
    end if;
    v_rounds := v_rounds + (g ->> 'rounds')::integer;
    v_first := v_first + (g ->> 'first')::integer;
    v_secs := v_secs + (g ->> 'secs')::integer;
    v_practise := v_practise || array(
      select left(m, 40) from jsonb_array_elements_text(coalesce(g -> 'miss', '[]'::jsonb)) m where m <> '' limit 20
    );
  end loop;
  select coalesce(array_agg(distinct x), '{}') into v_practise from (select unnest(v_practise) x limit 60) s;
  insert into public.klank_sessions (learner_id, language, level, games, rounds, first_try, pct, seconds, practise)
  values (
    p_learner_id, p_language, p_level, p_games, v_rounds, v_first,
    case when v_rounds = 0 then 100 else round(v_first * 100.0 / v_rounds) end,
    v_secs, v_practise
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.record_klank_session(uuid, public.language, smallint, jsonb) from public, anon;
grant execute on function public.record_klank_session(uuid, public.language, smallint, jsonb) to authenticated;
