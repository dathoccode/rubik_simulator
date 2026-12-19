-- CubeZero 3D — Supabase Cloud Database Schema
-- Run this entire script in Supabase Dashboard -> SQL Editor -> New Query

-- 1. User Profiles (linked to Supabase Auth where passwords are securely hashed via bcrypt)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (char_length(username) between 3 and 24),
  email text not null,
  elo integer not null default 1000,
  wins integer not null default 0,
  losses integer not null default 0,
  best_ms integer,
  solves_count integer not null default 0,
  keybinds jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Profiles are readable by everyone (leaderboard & matches)"
  on public.profiles for select using (true);

create policy "Users can insert their own profile"
  on public.profiles for insert with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update using (auth.uid() = id);

-- Automatically create profile row on Supabase Auth signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
as $$
declare
  desired_username text;
begin
  desired_username := coalesce(
    nullif(trim(new.raw_user_meta_data->>'username'), ''),
    split_part(new.email, '@', 1) || '_' || substr(new.id::text, 1, 4)
  );
  insert into public.profiles (id, username, email)
  values (new.id, desired_username, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Allow signing in using either Username or Email
create or replace function public.get_email_by_username(p_username text)
returns text
language sql
security definer
stable
as $$
  select email from public.profiles
  where lower(username) = lower(trim(p_username))
  limit 1;
$$;

-- 2. Saved Scrambles (Resume solving from any device)
create table if not exists public.saved_scrambles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  scramble_notation text not null,
  moves_done jsonb not null default '[]'::jsonb,
  elapsed_ms integer not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists idx_saved_scrambles_user on public.saved_scrambles(user_id, updated_at desc);
alter table public.saved_scrambles enable row level security;

create policy "Users manage their own saved scrambles"
  on public.saved_scrambles for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Solve Records History
create table if not exists public.solve_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  time_ms integer not null,
  moves integer not null,
  tps numeric(6,2) not null,
  scramble text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_solve_records_user on public.solve_records(user_id, created_at desc);
alter table public.solve_records enable row level security;

create policy "Users manage their own solve records"
  on public.solve_records for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Online 1v1 Matches & Ranked ELO History
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  mode text not null check (mode in ('ranked', 'private')),
  scramble text not null,
  player1_id uuid references auth.users(id) on delete set null,
  player2_id uuid references auth.users(id) on delete set null,
  winner_id uuid references auth.users(id) on delete set null,
  player1_time_ms integer,
  player2_time_ms integer,
  elo_delta integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.matches enable row level security;

create policy "Matches are viewable by participants or public"
  on public.matches for select using (true);

create policy "Authenticated users can record their matches"
  on public.matches for insert with check (auth.uid() = player1_id or auth.uid() = player2_id);

-- 5. RPC to apply Ranked ELO update cleanly for the authenticated user
create or replace function public.apply_ranked_result(
  p_won boolean,
  p_elo_delta integer,
  p_time_ms integer
)
returns public.profiles
language plpgsql
security definer
as $$
declare
  updated_row public.profiles;
begin
  update public.profiles
  set
    elo = greatest(100, elo + p_elo_delta),
    wins = wins + case when p_won then 1 else 0 end,
    losses = losses + case when p_won then 0 else 1 end,
    solves_count = solves_count + 1,
    best_ms = case
      when p_time_ms is not null and (best_ms is null or p_time_ms < best_ms) then p_time_ms
      else best_ms
    end,
    updated_at = now()
  where id = auth.uid()
  returning * into updated_row;

  return updated_row;
end;
$$;
