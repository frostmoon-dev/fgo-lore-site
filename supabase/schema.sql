-- MoonPaper multi-user cloud sync + bot creator community schema for Supabase
-- (Postgres + Row-Level Security).
-- Safe to run on both fresh and existing MoonPaper Supabase projects:
-- Dashboard -> SQL Editor -> New query -> Paste & Run.

-- ============================================================================
-- 1. Private per-user cloud sync records (IndexedDB <-> Supabase)
-- ============================================================================
create table if not exists public.mp_records (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  store      text        not null check (store in ('bots', 'personas', 'chats', 'lore', 'kv')),
  record_id  text        not null check (char_length(record_id) between 1 and 160),
  data       jsonb       check (data is null or pg_column_size(data) <= 4500000),
  updated_at bigint      not null,
  deleted_at bigint,
  primary key (user_id, store, record_id)
);

create index if not exists mp_records_user_updated_idx
  on public.mp_records (user_id, updated_at);

alter table public.mp_records enable row level security;

drop policy if exists "Users manage their own records" on public.mp_records;
create policy "Users manage their own records"
  on public.mp_records
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- 2. Public creator profiles
-- ============================================================================
create table if not exists public.mp_profiles (
  user_id      uuid        primary key references auth.users(id) on delete cascade,
  handle       text        not null unique check (handle ~ '^[a-z0-9][a-z0-9_-]{1,28}[a-z0-9]$'),
  display_name text        not null check (char_length(display_name) between 1 and 60),
  bio          text        not null default '' check (char_length(bio) <= 320),
  avatar       text        not null default '' check (char_length(avatar) <= 700000 and (avatar = '' or avatar ~ '^(data:image/(webp|png|jpeg|jpg|gif);base64,|https://)')),
  banner       text        not null default '' check (char_length(banner) <= 1000000 and (banner = '' or banner ~ '^(data:image/(webp|png|jpeg|jpg|gif);base64,|https://)')),
  pronouns     text        not null default '' check (char_length(pronouns) <= 32),
  website      text        not null default '' check (char_length(website) <= 200 and (website = '' or website ~ '^https?://')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists mp_profiles_handle_idx
  on public.mp_profiles (handle);

alter table public.mp_profiles enable row level security;

drop policy if exists "Public profiles are viewable by everyone" on public.mp_profiles;
create policy "Public profiles are viewable by everyone"
  on public.mp_profiles
  for select
  using (true);

drop policy if exists "Users insert their own profile" on public.mp_profiles;
create policy "Users insert their own profile"
  on public.mp_profiles
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update their own profile" on public.mp_profiles;
create policy "Users update their own profile"
  on public.mp_profiles
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete their own profile" on public.mp_profiles;
create policy "Users delete their own profile"
  on public.mp_profiles
  for delete
  using (auth.uid() = user_id);

-- ============================================================================
-- 3. Published community characters (Bot Creator Hub)
-- ============================================================================
create table if not exists public.mp_published_bots (
  id                 uuid        primary key default gen_random_uuid(),
  slug               text        not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,80}$'),
  creator_id         uuid        not null references auth.users(id) on delete cascade,
  source_bot_id      text        not null check (char_length(source_bot_id) between 1 and 80),
  name               text        not null check (char_length(name) between 1 and 80),
  tagline            text        not null default '' check (char_length(tagline) <= 220),
  series             text        not null default '' check (char_length(series) <= 80),
  tags               text[]      not null default '{}' check (array_length(tags, 1) is null or array_length(tags, 1) <= 12),
  avatar             text        not null default '' check (char_length(avatar) <= 700000 and (avatar = '' or avatar ~ '^(data:image/(webp|png|jpeg|jpg|gif);base64,|https://)')),
  content_rating     text        not null default 'sfw' check (content_rating in ('sfw', 'mature', 'explicit')),
  visibility         text        not null default 'public' check (visibility in ('public', 'unlisted')),
  definition_visible boolean     not null default true,
  creator_notes      text        not null default '' check (char_length(creator_notes) <= 4000),
  token_count        integer     not null default 0 check (token_count >= 0),
  lore_count         integer     not null default 0 check (lore_count >= 0),
  card               jsonb       not null check (pg_column_size(card) <= 3500000),
  likes_count        integer     not null default 0 check (likes_count >= 0),
  imports_count      integer     not null default 0 check (imports_count >= 0),
  published_at       timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (creator_id, source_bot_id)
);

create index if not exists mp_published_bots_public_recent_idx
  on public.mp_published_bots (visibility, published_at desc);

create index if not exists mp_published_bots_public_likes_idx
  on public.mp_published_bots (visibility, likes_count desc, published_at desc);

create index if not exists mp_published_bots_public_imports_idx
  on public.mp_published_bots (visibility, imports_count desc, published_at desc);

create index if not exists mp_published_bots_creator_idx
  on public.mp_published_bots (creator_id, updated_at desc);

create index if not exists mp_published_bots_tags_idx
  on public.mp_published_bots using gin (tags);

alter table public.mp_published_bots enable row level security;

drop policy if exists "Published bots are viewable" on public.mp_published_bots;
create policy "Published bots are viewable"
  on public.mp_published_bots
  for select
  using (visibility in ('public', 'unlisted') or auth.uid() = creator_id);

drop policy if exists "Creators publish their own bots" on public.mp_published_bots;
create policy "Creators publish their own bots"
  on public.mp_published_bots
  for insert
  with check (auth.uid() = creator_id);

drop policy if exists "Creators update their own bots" on public.mp_published_bots;
create policy "Creators update their own bots"
  on public.mp_published_bots
  for update
  using (auth.uid() = creator_id)
  with check (auth.uid() = creator_id);

drop policy if exists "Creators delete their own bots" on public.mp_published_bots;
create policy "Creators delete their own bots"
  on public.mp_published_bots
  for delete
  using (auth.uid() = creator_id);

-- ============================================================================
-- 4. Likes / stars on published characters (with atomic counter trigger)
-- ============================================================================
create table if not exists public.mp_bot_likes (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  bot_id     uuid        not null references public.mp_published_bots(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, bot_id)
);

create index if not exists mp_bot_likes_bot_idx
  on public.mp_bot_likes (bot_id);

alter table public.mp_bot_likes enable row level security;

drop policy if exists "Likes are readable" on public.mp_bot_likes;
create policy "Likes are readable"
  on public.mp_bot_likes
  for select
  using (true);

drop policy if exists "Users toggle their own likes" on public.mp_bot_likes;
create policy "Users toggle their own likes"
  on public.mp_bot_likes
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users remove their own likes" on public.mp_bot_likes;
create policy "Users remove their own likes"
  on public.mp_bot_likes
  for delete
  using (auth.uid() = user_id);

create or replace function public.mp_sync_bot_likes_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    update public.mp_published_bots
      set likes_count = likes_count + 1
      where id = new.bot_id;
    return new;
  elsif (tg_op = 'DELETE') then
    update public.mp_published_bots
      set likes_count = greatest(0, likes_count - 1)
      where id = old.bot_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists mp_bot_likes_count_trigger on public.mp_bot_likes;
create trigger mp_bot_likes_count_trigger
  after insert or delete on public.mp_bot_likes
  for each row execute function public.mp_sync_bot_likes_count();

-- ============================================================================
-- 5. Creator follows
-- ============================================================================
create table if not exists public.mp_creator_follows (
  follower_id uuid        not null references auth.users(id) on delete cascade,
  creator_id  uuid        not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, creator_id),
  check (follower_id <> creator_id)
);

create index if not exists mp_creator_follows_creator_idx
  on public.mp_creator_follows (creator_id);

alter table public.mp_creator_follows enable row level security;

drop policy if exists "Follows are readable" on public.mp_creator_follows;
create policy "Follows are readable"
  on public.mp_creator_follows
  for select
  using (true);

drop policy if exists "Users follow creators" on public.mp_creator_follows;
create policy "Users follow creators"
  on public.mp_creator_follows
  for insert
  with check (auth.uid() = follower_id);

drop policy if exists "Users unfollow creators" on public.mp_creator_follows;
create policy "Users unfollow creators"
  on public.mp_creator_follows
  for delete
  using (auth.uid() = follower_id);

-- ============================================================================
-- 6. Community comments (with creator moderation)
-- ============================================================================
create table if not exists public.mp_bot_comments (
  id         uuid        primary key default gen_random_uuid(),
  bot_id     uuid        not null references public.mp_published_bots(id) on delete cascade,
  user_id    uuid        not null references auth.users(id) on delete cascade,
  body       text        not null check (char_length(body) between 1 and 1200),
  created_at timestamptz not null default now()
);

create index if not exists mp_bot_comments_bot_created_idx
  on public.mp_bot_comments (bot_id, created_at desc);

alter table public.mp_bot_comments enable row level security;

drop policy if exists "Comments are readable" on public.mp_bot_comments;
create policy "Comments are readable"
  on public.mp_bot_comments
  for select
  using (true);

drop policy if exists "Signed-in users post comments" on public.mp_bot_comments;
create policy "Signed-in users post comments"
  on public.mp_bot_comments
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Authors and bot creators delete comments" on public.mp_bot_comments;
create policy "Authors and bot creators delete comments"
  on public.mp_bot_comments
  for delete
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.mp_published_bots b
      where b.id = bot_id and b.creator_id = auth.uid()
    )
  );

-- ============================================================================
-- 7. Safety / abuse reports
-- ============================================================================
create table if not exists public.mp_bot_reports (
  id          uuid        primary key default gen_random_uuid(),
  bot_id      uuid        not null references public.mp_published_bots(id) on delete cascade,
  reporter_id uuid        references auth.users(id) on delete set null,
  reason      text        not null check (reason in ('underage', 'harassment', 'stolen', 'spam', 'untagged_nsfw', 'other')),
  details     text        not null default '' check (char_length(details) <= 1000),
  created_at  timestamptz not null default now()
);

alter table public.mp_bot_reports enable row level security;

drop policy if exists "Signed-in users submit reports" on public.mp_bot_reports;
create policy "Signed-in users submit reports"
  on public.mp_bot_reports
  for insert
  with check (auth.uid() = reporter_id);

-- ============================================================================
-- 8. Atomic import counter RPC (callable by anon + authenticated)
-- ============================================================================
create or replace function public.mp_record_bot_import(target_bot_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  next_count integer;
begin
  update public.mp_published_bots
    set imports_count = imports_count + 1
    where id = target_bot_id
    returning imports_count into next_count;
  return coalesce(next_count, 0);
end;
$$;

grant execute on function public.mp_record_bot_import(uuid) to anon, authenticated;
