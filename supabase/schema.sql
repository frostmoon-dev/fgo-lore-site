-- MoonPaper cloud sync schema for Supabase (Postgres + Row-Level Security).
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query → Run.

create table if not exists public.mp_records (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  store      text        not null check (store in ('bots', 'personas', 'chats', 'lore', 'kv')),
  record_id  text        not null,
  data       jsonb,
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
