-- Tijori cloud sync: tables, rules and functions for one Supabase project.
-- Run this whole file once in the Supabase SQL editor. Running it again is safe.
--
-- What the server holds: who belongs to which family Tijori, and sealed rows.
-- Every row body is encrypted on the phone. The server never sees a key or a passphrase.

create table if not exists public.vaults (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  -- The data key, locked with the family's passphrase. Useless without the passphrase.
  key_salt text not null,
  key_wrap text not null,
  key_rounds integer not null check (key_rounds >= 1000),
  created_by uuid not null,
  created_at timestamptz not null default now()
);

create table if not exists public.vault_members (
  vault_id uuid not null references public.vaults (id) on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('owner', 'member', 'viewer')),
  email text,
  name text,
  joined_at timestamptz not null default now(),
  primary key (vault_id, user_id)
);
create index if not exists vault_members_user on public.vault_members (user_id);

create table if not exists public.vault_invites (
  -- Only the fingerprint of the invite is kept, so reading this table gives no usable invite.
  token_hash text primary key,
  vault_id uuid not null references public.vaults (id) on delete cascade,
  role text not null check (role in ('member', 'viewer')),
  created_by uuid not null,
  expires_at timestamptz not null,
  used_by uuid,
  used_at timestamptz
);

create sequence if not exists public.records_seq;

create table if not exists public.records (
  vault_id uuid not null references public.vaults (id) on delete cascade,
  kind text not null check (kind in ('entry', 'account', 'category', 'rule', 'setting')),
  id text not null check (length(id) between 1 and 200),
  body text not null default '' check (length(body) <= 400000),
  deleted boolean not null default false,
  seq bigint not null default 0,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (vault_id, kind, id)
);
create index if not exists records_vault_seq on public.records (vault_id, seq);

-- Membership checks. They run as the table owner so the rules below can use them without looping.
create or replace function public.tj_role(v uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.vault_members where vault_id = v and user_id = auth.uid()
$$;

create or replace function public.tj_is_member(v uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.tj_role(v) is not null
$$;

create or replace function public.tj_can_write(v uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.tj_role(v) in ('owner', 'member'), false)
$$;

create or replace function public.tj_is_owner(v uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.tj_role(v) = 'owner', false)
$$;

-- Every saved row gets the next number, so a phone can ask for "everything after number N".
-- Writers to one Tijori take turns, so numbers are handed out in the order the saves finish.
create or replace function public.tj_stamp_record() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.vault_id::text, 0));
  new.seq := nextval('public.records_seq');
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end
$$;

drop trigger if exists records_stamp on public.records;
create trigger records_stamp before insert or update on public.records
for each row execute function public.tj_stamp_record();

-- Makes a family Tijori and puts the caller in it as owner.
create or replace function public.create_vault(p_name text, p_key_salt text, p_key_wrap text, p_key_rounds integer) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  insert into public.vaults (name, key_salt, key_wrap, key_rounds, created_by)
  values (p_name, p_key_salt, p_key_wrap, p_key_rounds, auth.uid())
  returning id into v;
  insert into public.vault_members (vault_id, user_id, role, email, name)
  values (v, auth.uid(), 'owner', auth.jwt() ->> 'email', auth.jwt() -> 'user_metadata' ->> 'full_name');
  return v;
end
$$;

-- Owner only: a one-time invite, good for seven days. Returns the invite. It is shown once and never stored.
create or replace function public.create_invite(p_vault uuid, p_role text) returns text
language plpgsql security definer set search_path = public as $$
declare
  t text;
begin
  if not public.tj_is_owner(p_vault) then
    raise exception 'Only the owner can invite.' using errcode = '42501';
  end if;
  if p_role not in ('member', 'viewer') then
    raise exception 'Unknown role.';
  end if;
  t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.vault_invites (token_hash, vault_id, role, created_by, expires_at)
  values (encode(sha256(convert_to(t, 'UTF8')), 'hex'), p_vault, p_role, auth.uid(), now() + interval '7 days');
  return t;
end
$$;

-- Owner only: a new lock on the family key, for a new passphrase. The data stays as it is. Phones already linked keep working.
create or replace function public.set_vault_lock(p_vault uuid, p_key_salt text, p_key_wrap text, p_key_rounds integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.tj_is_owner(p_vault) then
    raise exception 'Only the owner can change the passphrase.' using errcode = '42501';
  end if;
  if coalesce(p_key_salt, '') = '' or coalesce(p_key_wrap, '') = '' or coalesce(p_key_rounds, 0) < 1000 then
    raise exception 'That lock is not complete.';
  end if;
  update public.vaults set key_salt = p_key_salt, key_wrap = p_key_wrap, key_rounds = p_key_rounds where id = p_vault;
end
$$;

-- Uses an invite once. The same person may come back with it. Someone already in the Tijori keeps their role and the invite stays unused.
create or replace function public.join_vault(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  inv public.vault_invites;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select * into inv from public.vault_invites
  where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') for update;
  -- The person who used it may use it again (a mistyped passphrase after joining), nobody else.
  if not found or inv.expires_at < now() or (inv.used_by is not null and inv.used_by <> auth.uid()) then
    raise exception 'This invite is used or expired. Ask for a new one.';
  end if;
  if public.tj_is_member(inv.vault_id) then
    return inv.vault_id;
  end if;
  insert into public.vault_members (vault_id, user_id, role, email, name)
  values (inv.vault_id, auth.uid(), inv.role, auth.jwt() ->> 'email', auth.jwt() -> 'user_metadata' ->> 'full_name');
  update public.vault_invites set used_by = auth.uid(), used_at = now() where token_hash = inv.token_hash;
  return inv.vault_id;
end
$$;

-- Row rules. With these on, a signed-in person reaches only the Tijoris they belong to.
alter table public.vaults enable row level security;
alter table public.vault_members enable row level security;
alter table public.vault_invites enable row level security;
alter table public.records enable row level security;

drop policy if exists vaults_read on public.vaults;
create policy vaults_read on public.vaults for select to authenticated using (public.tj_is_member(id));
drop policy if exists vaults_rename on public.vaults;
create policy vaults_rename on public.vaults for update to authenticated using (public.tj_is_owner(id)) with check (public.tj_is_owner(id));
drop policy if exists vaults_delete on public.vaults;
create policy vaults_delete on public.vaults for delete to authenticated using (public.tj_is_owner(id));

drop policy if exists members_read on public.vault_members;
create policy members_read on public.vault_members for select to authenticated using (public.tj_is_member(vault_id));
-- The owner removes others. Anyone but the owner may leave.
drop policy if exists members_remove on public.vault_members;
create policy members_remove on public.vault_members for delete to authenticated
using (role <> 'owner' and (public.tj_is_owner(vault_id) or user_id = auth.uid()));
-- The owner changes roles, never to or from owner.
drop policy if exists members_role on public.vault_members;
create policy members_role on public.vault_members for update to authenticated
using (public.tj_is_owner(vault_id) and role <> 'owner') with check (public.tj_is_owner(vault_id) and role in ('member', 'viewer'));

drop policy if exists invites_read on public.vault_invites;
create policy invites_read on public.vault_invites for select to authenticated using (public.tj_is_owner(vault_id));
drop policy if exists invites_delete on public.vault_invites;
create policy invites_delete on public.vault_invites for delete to authenticated using (public.tj_is_owner(vault_id));

drop policy if exists records_read on public.records;
create policy records_read on public.records for select to authenticated using (public.tj_is_member(vault_id));
drop policy if exists records_add on public.records;
create policy records_add on public.records for insert to authenticated with check (public.tj_can_write(vault_id));
drop policy if exists records_change on public.records;
create policy records_change on public.records for update to authenticated using (public.tj_can_write(vault_id)) with check (public.tj_can_write(vault_id));
-- No delete rule on records: a deleted item stays as an empty marked row, so other phones learn it is gone.

-- Table rights. Nobody signed out gets anything. Members and vaults are made only through the functions above.
-- Signed-in people may use the public schema. Supabase grants this by default. Stated here so the file stands alone.
grant usage on schema public to authenticated;
revoke all on public.vaults, public.vault_members, public.vault_invites, public.records from anon, authenticated;
grant select, update (name), delete on public.vaults to authenticated;
grant select, update (role), delete on public.vault_members to authenticated;
grant select, delete on public.vault_invites to authenticated;
-- An upsert rewrites every column it sends, so the key columns need the update right too. The row rules still check the Tijori.
grant select, insert (vault_id, kind, id, body, deleted), update (vault_id, kind, id, body, deleted) on public.records to authenticated;
revoke all on sequence public.records_seq from anon, authenticated;

revoke all on function public.tj_role(uuid), public.tj_is_member(uuid), public.tj_can_write(uuid), public.tj_is_owner(uuid) from public, anon;
grant execute on function public.tj_role(uuid), public.tj_is_member(uuid), public.tj_can_write(uuid), public.tj_is_owner(uuid) to authenticated;
revoke all on function public.create_vault(text, text, text, integer), public.create_invite(uuid, text), public.join_vault(text), public.set_vault_lock(uuid, text, text, integer) from public, anon;
grant execute on function public.create_vault(text, text, text, integer), public.create_invite(uuid, text), public.join_vault(text), public.set_vault_lock(uuid, text, text, integer) to authenticated;
revoke all on function public.tj_stamp_record() from public, anon, authenticated;
