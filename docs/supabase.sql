-- GiỏNhớ household sync (Supabase). Apply in the SQL editor, then:
--   1. Authentication > Providers > enable "Allow anonymous sign-ins" (each device signs in anonymously).
--   2. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY for the build.
--
-- Access model: a device is a member of a household or it sees nothing.
--   * households / household_members / household_invites are written only by the three RPCs below.
--   * sync_ops rows are readable and insertable only by members of the row's household.
--   * the pull cursor is `seq`, assigned by the server, not by any client clock.
-- Invites are server-issued tokens: random, single use by default, expiring, revocable.

create table if not exists public.households (
  id text primary key,
  name text not null default '',
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id text not null references public.households (id) on delete cascade,
  user_id uuid not null,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table if not exists public.household_invites (
  token text primary key,
  household_id text not null references public.households (id) on delete cascade,
  created_by uuid not null,
  expires_at timestamptz not null,
  max_uses int not null default 1,
  used_count int not null default 0,
  revoked boolean not null default false
);

create table if not exists public.sync_ops (
  seq bigint generated always as identity primary key,
  op_id text not null unique,
  household_id text not null references public.households (id) on delete cascade,
  author uuid not null default auth.uid(),
  device_id text not null,
  entity text not null,
  entity_id text not null,
  updated_at timestamptz not null,
  kind text not null check (kind in ('upsert', 'delete', 'restore')),
  payload jsonb not null,
  fields jsonb
);

create index if not exists sync_ops_household_seq on public.sync_ops (household_id, seq);

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security; -- no policies: RPC only
alter table public.sync_ops enable row level security;

create or replace function public.is_member(h text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = h and m.user_id = auth.uid()
  );
$$;

drop policy if exists households_select on public.households;
create policy households_select on public.households
  for select to authenticated using (public.is_member(id));

drop policy if exists members_select on public.household_members;
create policy members_select on public.household_members
  for select to authenticated using (public.is_member(household_id));

drop policy if exists sync_ops_select on public.sync_ops;
create policy sync_ops_select on public.sync_ops
  for select to authenticated using (public.is_member(household_id));

drop policy if exists sync_ops_insert on public.sync_ops;
create policy sync_ops_insert on public.sync_ops
  for insert to authenticated
  with check (public.is_member(household_id) and author = auth.uid());

-- Create a household and become its first member. Idempotent for its own members.
create or replace function public.create_household(p_id text, p_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.households where id = p_id)
     and not public.is_member(p_id) then
    raise exception 'household id is taken';
  end if;
  insert into public.households (id, name, created_by) values (p_id, p_name, auth.uid())
    on conflict (id) do nothing;
  insert into public.household_members (household_id, user_id) values (p_id, auth.uid())
    on conflict do nothing;
  return p_id;
end;
$$;

-- A member mints a 7-day, single-use invite token.
create or replace function public.create_invite(p_household text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare t text := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
begin
  if not public.is_member(p_household) then raise exception 'not a member'; end if;
  insert into public.household_invites (token, household_id, created_by, expires_at)
    values (t, p_household, auth.uid(), now() + interval '7 days');
  return t;
end;
$$;

-- Redeem a token: add the caller to the household and count the use.
create or replace function public.join_household(p_token text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare inv public.household_invites;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into inv from public.household_invites where token = p_token for update;
  if not found or inv.revoked or inv.expires_at < now() or inv.used_count >= inv.max_uses then
    raise exception 'invite is not valid';
  end if;
  update public.household_invites set used_count = used_count + 1 where token = p_token;
  insert into public.household_members (household_id, user_id) values (inv.household_id, auth.uid())
    on conflict do nothing;
  return inv.household_id;
end;
$$;

revoke all on function public.create_household(text, text) from public, anon;
revoke all on function public.create_invite(text) from public, anon;
revoke all on function public.join_household(text) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.create_invite(text) to authenticated;
grant execute on function public.join_household(text) to authenticated;

-- Table privileges (Supabase grants broadly by default; be explicit so RLS is the only gate).
revoke all on public.households, public.household_members, public.household_invites, public.sync_ops from anon, authenticated;
grant select on public.households, public.household_members to authenticated;
grant select, insert on public.sync_ops to authenticated;
