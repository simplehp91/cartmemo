-- GiỏNhớ household sync. Apply in the Supabase SQL editor, then set
-- EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.
-- Do not ship the anon key in a public build until membership RLS is on.
-- This table is the transport log. Tombstones live inside payload.deletedAt.
-- A later upsert must not clear a delete; the client enforces that in syncMerge.

create table if not exists public.sync_ops (
  op_id text primary key,
  household_id text not null,
  device_id text not null,
  entity text not null,
  entity_id text not null,
  updated_at timestamptz not null,
  kind text not null check (kind in ('upsert', 'delete', 'restore')),
  payload jsonb not null
);

create index if not exists sync_ops_household_updated
  on public.sync_ops (household_id, updated_at);

alter table public.sync_ops enable row level security;

-- Replace this open policy before a real pilot. It lets anyone with the anon
-- key read and write every household.
create policy "pilot placeholder, replace with household membership"
  on public.sync_ops
  for all
  using (false)
  with check (false);
