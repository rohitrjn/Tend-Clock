-- Tend: one-time setup for syncing between devices.
-- Paste this whole file into Supabase → SQL Editor → New query, then press Run.

create table if not exists public.tend_state (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

-- Every signed-in person can read and write only their own row.
alter table public.tend_state enable row level security;

drop policy if exists "tend: read own"   on public.tend_state;
drop policy if exists "tend: insert own" on public.tend_state;
drop policy if exists "tend: update own" on public.tend_state;

create policy "tend: read own"   on public.tend_state for select to authenticated using (auth.uid() = user_id);
create policy "tend: insert own" on public.tend_state for insert to authenticated with check (auth.uid() = user_id);
create policy "tend: update own" on public.tend_state for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update on public.tend_state to authenticated;

-- Live updates: push changes to the user's other open devices within seconds.
do $$ begin
  alter publication supabase_realtime add table public.tend_state;
exception when duplicate_object then null; end $$;
