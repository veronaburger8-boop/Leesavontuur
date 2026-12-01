-- Klankavontuur (the phonics companion to Leesavontuur): its content, kept
-- as data so levels, words, rounds, recordings and pictures can be added later
-- without changing the code (handover, section 13, step 1).
--
-- Every content row has a status, as Leesavontuur's lessons do. Children (and
-- their parents) only ever see "published" rows; staff see everything. The
-- rows themselves are added by the next migration (made by
-- scripts/import-klank.ts from content/klankavontuur/data).

-- The levels per language (Level 3 can be added later as a row).
create table public.klank_levels (
  language public.language not null,
  level smallint not null check (level between 1 and 9),
  name text not null check (char_length(name) between 1 and 80),
  description text check (char_length(description) <= 500),
  status public.content_status not null default 'draft',
  updated_at timestamptz not null default now(),
  primary key (language, level)
);

-- The 19 games. Names and skills in both languages; which levels have the
-- game; and its place in a session (warm-up, main pool, fun finish).
create table public.klank_games (
  id text primary key check (id ~ '^[a-z0-9]{2,20}$'),
  icon text not null default '',
  name jsonb not null check (jsonb_typeof(name) = 'object'),
  skill jsonb not null check (jsonb_typeof(skill) = 'object'),
  levels smallint[] not null default '{1}',
  session_role text not null default 'menu' check (session_role in ('warmup', 'main', 'finish', 'main_finish', 'menu')),
  sort smallint not null default 0,
  status public.content_status not null default 'draft',
  updated_at timestamptz not null default now()
);

-- Letter sounds and sound chunks (aa, sh, bl …) taught at each level.
create table public.klank_sounds (
  id bigint generated always as identity primary key,
  language public.language not null,
  level smallint not null,
  sound text not null check (char_length(sound) between 1 and 8),
  sort smallint not null default 0,
  status public.content_status not null default 'draft',
  updated_at timestamptz not null default now(),
  unique (language, level, sound)
);

-- Words with their chunks (one chunk = one tile, one carriage, one sound) and picture.
create table public.klank_words (
  id bigint generated always as identity primary key,
  language public.language not null,
  level smallint not null,
  word text not null check (char_length(word) between 1 and 40),
  chunks text[] not null check (cardinality(chunks) between 1 and 12),
  image text check (image ~ '^[a-z0-9_-]+\.(webp|png|jpg)$'),
  sort smallint not null default 0,
  status public.content_status not null default 'draft',
  -- Why an item waits for the owner (from the import check), shown in the admin area.
  review_note text check (char_length(review_note) <= 1000),
  updated_at timestamptz not null default now(),
  unique (language, level, word)
);

-- Sight words (shown in purple to children).
create table public.klank_sight_words (
  id bigint generated always as identity primary key,
  language public.language not null,
  level smallint not null,
  word text not null check (char_length(word) between 1 and 40),
  sort smallint not null default 0,
  status public.content_status not null default 'draft',
  review_note text check (char_length(review_note) <= 1000),
  updated_at timestamptz not null default now(),
  unique (language, level, word)
);

-- Fixed rounds and other game content, kept exactly in the shape of the
-- owner's data files (data). language or level empty = for all of them
-- (the story pictures, for example, have no words).
create table public.klank_rounds (
  id bigint generated always as identity primary key,
  language public.language,
  level smallint,
  game text not null references public.klank_games (id) on update cascade,
  kind text not null check (kind ~ '^[a-z0-9_-]{2,30}$'),
  data jsonb not null,
  sort smallint not null default 0,
  status public.content_status not null default 'draft',
  review_note text check (char_length(review_note) <= 1000),
  -- Which data file and place it came from, for the import report.
  source text check (char_length(source) <= 200),
  updated_at timestamptz not null default now()
);

create index klank_rounds_lookup_idx on public.klank_rounds (game, language, level, status);

-- The children's on-screen words (instructions, praise …), per language.
create table public.klank_ui_text (
  language public.language not null,
  key text not null check (key ~ '^[A-Za-z0-9_]{1,40}$'),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (language, key)
);

-- Recordings and pictures. The originals are files served with the website
-- (public/klank/…); later the admin can add new ones. clip_id is the
-- recording's name without ".mp3" (for example af-wrd-kat), as the prototype
-- names them.
create table public.klank_media (
  path text primary key check (path ~ '^(audio/(af|en)/[a-z0-9_-]+\.mp3|images/[a-z0-9_-]+\.(webp|png|jpg))$'),
  kind text not null check (kind in ('audio', 'image')),
  language public.language,
  clip_id text,
  bytes integer not null default 0 check (bytes >= 0),
  status public.content_status not null default 'published',
  created_at timestamptz not null default now(),
  check ((kind = 'audio') = (clip_id is not null))
);

create index klank_media_clip_idx on public.klank_media (clip_id) where clip_id is not null;

-- ------------------------------------------------------------------ access rules
-- Signed-in users (parents, and children on a parent's device) read only
-- published content; staff read and write everything. Visitors read nothing.

do $$
declare t text;
begin
  foreach t in array array['klank_levels', 'klank_games', 'klank_sounds', 'klank_words', 'klank_sight_words', 'klank_rounds', 'klank_media'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy "Published %1$s for everyone signed in; all for staff" on public.%1$I for select to authenticated
      using (status = 'published' or (select public.is_staff()))$p$, t);
    execute format($p$create policy "Staff add %1$s" on public.%1$I for insert to authenticated with check ((select public.is_staff()))$p$, t);
    execute format($p$create policy "Staff change %1$s" on public.%1$I for update to authenticated
      using ((select public.is_staff())) with check ((select public.is_staff()))$p$, t);
    execute format($p$create policy "Admin removes %1$s" on public.%1$I for delete to authenticated using ((select public.is_admin()))$p$, t);
    if t <> 'klank_media' then
      execute format('create trigger %1$s_touch before update on public.%1$I for each row execute function public.touch_updated_at()', t);
    end if;
  end loop;
end $$;

-- The on-screen words have no status: they are interface text, not lesson content.
alter table public.klank_ui_text enable row level security;
revoke all on public.klank_ui_text from anon;
grant select, insert, update, delete on public.klank_ui_text to authenticated;
create policy "Everyone signed in reads the Klankavontuur screen text"
  on public.klank_ui_text for select to authenticated using (true);
create policy "Staff add Klankavontuur screen text"
  on public.klank_ui_text for insert to authenticated with check ((select public.is_staff()));
create policy "Staff change Klankavontuur screen text"
  on public.klank_ui_text for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Admin removes Klankavontuur screen text"
  on public.klank_ui_text for delete to authenticated using ((select public.is_admin()));
create trigger klank_ui_text_touch before update on public.klank_ui_text for each row execute function public.touch_updated_at();
