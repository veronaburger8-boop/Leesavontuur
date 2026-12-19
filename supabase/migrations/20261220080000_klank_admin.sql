-- Klankavontuur step 5: admin tools.
--
-- 1. Recordings and pictures uploaded in the admin area are kept in the
--    database (like Leesavontuur's word-card pictures). A row with data
--    replaces the file of the same name that came with the website. Each new
--    upload raises "version", so phones that kept the old copy fetch the new one.
-- 2. Words a child builds in "Beat the Clock" that are not on the word list.
--    Only the word, language and level are kept: nothing about the child.

alter table public.klank_media
  add column data text check (data is null or char_length(data) <= 4000000),
  add column mime text check (mime is null or mime in ('audio/mpeg', 'audio/mp4', 'image/webp')),
  add column version integer not null default 1 check (version >= 1),
  add column uploaded_at timestamptz,
  add constraint klank_media_upload_complete check ((data is null) = (mime is null) and (data is null) = (uploaded_at is null));

create table public.klank_unknown_words (
  language public.language not null,
  level smallint not null check (level between 1 and 9),
  word text not null check (word ~ '^[a-zàáâäèéêëìíîïòóôöùúûü''-]{2,20}$'),
  times integer not null default 1 check (times >= 1),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'ignored', 'added')),
  primary key (language, level, word)
);

-- Only staff see and manage the list; children's devices add to it through
-- record_klank_unknown below, never directly.
alter table public.klank_unknown_words enable row level security;
revoke all on public.klank_unknown_words from anon;
revoke all on public.klank_unknown_words from authenticated;
grant select, update, delete on public.klank_unknown_words to authenticated;
create policy "Staff see unknown words" on public.klank_unknown_words for select to authenticated using ((select public.is_staff()));
create policy "Staff mark unknown words" on public.klank_unknown_words for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Admin removes unknown words" on public.klank_unknown_words for delete to authenticated using ((select public.is_admin()));

-- Saves the unknown words of one game (at most 20, each 2 to 20 letters).
-- Any signed-in family may add words; a word seen again counts up.
create function public.record_klank_unknown(p_language public.language, p_level smallint, p_words text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  if p_level is null or p_level not between 1 and 9 or p_words is null then
    return;
  end if;
  insert into public.klank_unknown_words (language, level, word)
  select p_language, p_level, w
  from (select distinct lower(btrim(x)) as w from unnest(p_words[1:20]) as x) s
  where w ~ '^[a-zàáâäèéêëìíîïòóôöùúûü''-]{2,20}$'
  on conflict (language, level, word)
  do update set times = public.klank_unknown_words.times + 1, last_seen = now();
end;
$$;

revoke all on function public.record_klank_unknown(public.language, smallint, text[]) from public, anon;
grant execute on function public.record_klank_unknown(public.language, smallint, text[]) to authenticated;
