-- Capsa Public space schema (Supabase Postgres).
-- All tables live in the public schema with the capsa_ prefix so this project
-- can be shared with other data. Row level security is on and no client
-- policies exist: only the Express API (service role) reads or writes rows.

create extension if not exists pgcrypto;

create table if not exists public.capsa_pdfs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  owner_name text not null default 'User',
  title text not null,
  description text not null default '',
  category text not null check (category in ('Study', 'Research', 'Guides', 'Fiction', 'Other')),
  tags text[] not null default '{}',
  pdf_key text not null,
  file_name text not null default '',
  size_bytes bigint not null default 0,
  page_count int,
  listed boolean not null default true,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists capsa_pdfs_created_idx on public.capsa_pdfs (created_at desc);
create index if not exists capsa_pdfs_owner_idx on public.capsa_pdfs (owner_id);

create table if not exists public.capsa_playlists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  owner_name text not null default 'User',
  title text not null,
  description text not null default '',
  category text not null check (category in ('Study', 'Research', 'Guides', 'Fiction', 'Other')),
  tags text[] not null default '{}',
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists capsa_playlists_created_idx on public.capsa_playlists (created_at desc);
create index if not exists capsa_playlists_owner_idx on public.capsa_playlists (owner_id);

create table if not exists public.capsa_playlist_items (
  playlist_id uuid not null references public.capsa_playlists(id) on delete cascade,
  pdf_id uuid not null references public.capsa_pdfs(id) on delete cascade,
  position int not null default 0,
  primary key (playlist_id, pdf_id)
);

create table if not exists public.capsa_votes (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null check (item_type in ('pdf', 'playlist')),
  item_id uuid not null,
  value smallint not null check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

create index if not exists capsa_votes_item_idx on public.capsa_votes (item_type, item_id);

create table if not exists public.capsa_category_votes (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null check (item_type in ('pdf', 'playlist')),
  item_id uuid not null,
  category text not null check (category in ('Study', 'Research', 'Guides', 'Fiction', 'Other')),
  created_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

create index if not exists capsa_category_votes_item_idx on public.capsa_category_votes (item_type, item_id);

create table if not exists public.capsa_reports (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null check (item_type in ('pdf', 'playlist')),
  item_id uuid not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

create index if not exists capsa_reports_item_idx on public.capsa_reports (item_type, item_id);

create or replace view public.capsa_item_stats as
select
  item_type,
  item_id,
  coalesce(sum(case when value = 1 then 1 else 0 end), 0)::int as up_votes,
  coalesce(sum(case when value = -1 then 1 else 0 end), 0)::int as down_votes,
  coalesce(sum(value), 0)::int as score,
  max(updated_at) as last_vote_at
from public.capsa_votes
group by item_type, item_id;

create or replace view public.capsa_category_stats as
select
  item_type,
  item_id,
  category,
  count(*)::int as votes
from public.capsa_category_votes
group by item_type, item_id, category;

-- Lock everything: only the service role (the API server) may touch these.
revoke all on table public.capsa_pdfs from anon, authenticated;
revoke all on table public.capsa_playlists from anon, authenticated;
revoke all on table public.capsa_playlist_items from anon, authenticated;
revoke all on table public.capsa_votes from anon, authenticated;
revoke all on table public.capsa_category_votes from anon, authenticated;
revoke all on table public.capsa_reports from anon, authenticated;
revoke all on table public.capsa_item_stats from anon, authenticated;
revoke all on table public.capsa_category_stats from anon, authenticated;

grant select on table public.capsa_item_stats to service_role;
grant select on table public.capsa_category_stats to service_role;

alter table public.capsa_pdfs enable row level security;
alter table public.capsa_playlists enable row level security;
alter table public.capsa_playlist_items enable row level security;
alter table public.capsa_votes enable row level security;
alter table public.capsa_category_votes enable row level security;
alter table public.capsa_reports enable row level security;
