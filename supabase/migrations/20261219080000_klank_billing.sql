-- Klankavontuur step 4: payments (handover section 2, owner's decisions of
-- December 2026).
--   - Plans: Leesavontuur R99, Klankavontuur R99, both together R169 a month,
--     each for up to two children. One subscription per family.
--   - Klankavontuur: one free session per child, then a subscription.
--   - Pilot families get Leesavontuur free, not Klankavontuur.
--   - Klankavontuur opens to parents only when the owner switches it on.

insert into public.app_settings (key, value, description) values
  ('klank_open', 0, 'Klankavontuur open to parents (1), or only to staff (0)');

-- Which product the family pays for. Existing subscriptions are Leesavontuur's.
alter table public.subscriptions
  add column product text not null default 'lees' check (product in ('lees', 'klank', 'bundle'));

-- Leesavontuur: charging off, a pilot family, or paid for Leesavontuur or both.
create or replace function public.family_has_access(p_parent uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select value from public.app_settings where key = 'billing_on'), 0) = 0
    or exists (
      select 1 from public.subscriptions s
      where s.parent_id = p_parent and (s.pilot or (s.paid_until > now() and s.product in ('lees', 'bundle')))
    );
$$;

-- Klankavontuur: charging off, or paid for Klankavontuur or both (pilot families don't count).
create function public.klank_family_access(p_parent uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select value from public.app_settings where key = 'billing_on'), 0) = 0
    or exists (
      select 1 from public.subscriptions s
      where s.parent_id = p_parent and s.paid_until > now() and s.product in ('klank', 'bundle')
    );
$$;

revoke execute on function public.klank_family_access(uuid) from public, anon, authenticated;

-- May this child play Klankavontuur? Only the caller's own child, and only
-- once Klankavontuur is open (staff can always try it); then with access, or
-- while the child hasn't finished the free session yet.
create function public.klank_may_play(p_learner_id uuid)
returns table (may_play boolean, has_access boolean, trial boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with child as (
    select l.parent_id,
      (select count(*) from public.klank_sessions k where k.learner_id = l.id) as sessions
    from public.learners l
    where l.id = p_learner_id and l.parent_id = (select auth.uid())
  ),
  rule as (
    select c.sessions,
      public.klank_family_access(c.parent_id) as paid,
      (coalesce((select value from public.app_settings where key = 'klank_open'), 0) = 1 or public.is_staff()) as open
    from child c
  )
  select
    coalesce(bool_or(r.open and (r.paid or r.sessions = 0)), false),
    coalesce(bool_or(r.paid), false),
    coalesce(bool_or(r.open and not r.paid and r.sessions = 0), false)
  from rule r;
$$;

revoke execute on function public.klank_may_play(uuid) from public, anon;
grant execute on function public.klank_may_play(uuid) to authenticated;

-- The parent's own situation, now with the product and Klankavontuur's.
drop function public.my_access();
create function public.my_access()
returns table (
  billing_on boolean, has_access boolean, pilot boolean, status public.subscription_status, paid_until timestamptz, free_lessons integer,
  product text, klank_access boolean, klank_open boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce((select value from public.app_settings where key = 'billing_on'), 0) = 1,
    public.family_has_access((select auth.uid())),
    coalesce(s.pilot, false),
    coalesce(s.status, 'none'),
    s.paid_until,
    coalesce((select value from public.app_settings where key = 'free_lessons'), 1)::integer,
    s.product,
    public.klank_family_access((select auth.uid())),
    coalesce((select value from public.app_settings where key = 'klank_open'), 0) = 1
  from (select 1) one
  left join public.subscriptions s on s.parent_id = (select auth.uid());
$$;

revoke execute on function public.my_access() from public, anon;
grant execute on function public.my_access() to authenticated;

-- Saving a session now also checks the free session / subscription rule.
create or replace function public.record_klank_session(p_learner_id uuid, p_language public.language, p_level smallint, p_games jsonb)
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
  if not (select may_play from public.klank_may_play(p_learner_id)) then
    raise exception 'subscription_needed';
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
