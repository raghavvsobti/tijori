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

-- ---------------------------------------------------------------------------------------------------------
-- Audit log: who did what, and when, in each family Tijori. The database writes it itself, from triggers, so
-- no app (and no Claude session) can change data without leaving a line. Lines are only ever added.
-- It records that a row changed, which row and who did it. It never holds what the row says: that stays sealed.
-- ---------------------------------------------------------------------------------------------------------
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  vault_id uuid not null references public.vaults (id) on delete cascade,
  user_id uuid,
  -- The person's name as it was then, so the line still reads right after they leave.
  actor text not null default '',
  -- Where it came from: the phone app, the web app, or a Claude session through the Tijori MCP server.
  via text not null default 'app' check (via in ('app', 'web', 'claude')),
  action text not null check (length(action) between 1 and 60),
  target_kind text not null default '',
  target_id text not null default '',
  -- How many rows one line stands for. A first upload of thousands of entries is one line, not thousands.
  count integer not null default 1,
  detail text not null default '' check (length(detail) <= 300),
  at timestamptz not null default now()
);
create index if not exists audit_vault on public.audit_log (vault_id, id desc);
create index if not exists audit_vault_user on public.audit_log (vault_id, user_id, id desc);

-- Which app is asking. The apps say so in the X-Client-Info header. Anything unknown counts as the phone app.
create or replace function public.tj_via() returns text
language plpgsql stable set search_path = public as $$
declare
  h text;
begin
  begin
    h := lower(coalesce(current_setting('request.headers', true)::json ->> 'x-client-info', ''));
  exception when others then
    h := '';
  end;
  if h like '%claude%' then return 'claude'; end if;
  if h like '%web%' then return 'web'; end if;
  return 'app';
end
$$;

create or replace function public.tj_actor(v uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(m.name, ''), nullif(m.email, ''), '') from public.vault_members m where m.vault_id = v and m.user_id = auth.uid()
$$;

-- Rows added. More than 20 in one save becomes one line per kind.
create or replace function public.tj_audit_rows_added() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  select count(*) into n from added;
  if n = 0 then return null; end if;
  if n > 20 then
    insert into public.audit_log (vault_id, user_id, actor, via, action, target_kind, count)
    select a.vault_id, auth.uid(), coalesce(public.tj_actor(a.vault_id), ''), public.tj_via(), 'bulk.add', a.kind, count(*) from added a group by a.vault_id, a.kind;
  else
    insert into public.audit_log (vault_id, user_id, actor, via, action, target_kind, target_id)
    select a.vault_id, auth.uid(), coalesce(public.tj_actor(a.vault_id), ''), public.tj_via(), a.kind || case when a.deleted then '.delete' else '.add' end, a.kind, a.id from added a;
  end if;
  return null;
end
$$;

-- Rows changed, deleted or brought back.
create or replace function public.tj_audit_rows_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  select count(*) into n from after_rows;
  if n = 0 then return null; end if;
  if n > 20 then
    insert into public.audit_log (vault_id, user_id, actor, via, action, target_kind, count)
    select a.vault_id, auth.uid(), coalesce(public.tj_actor(a.vault_id), ''), public.tj_via(),
      case when a.deleted and not b.deleted then 'bulk.delete' when b.deleted and not a.deleted then 'bulk.restore' else 'bulk.change' end, a.kind, count(*)
    from after_rows a join before_rows b on b.vault_id = a.vault_id and b.kind = a.kind and b.id = a.id
    group by 1, 5, a.kind;
  else
    insert into public.audit_log (vault_id, user_id, actor, via, action, target_kind, target_id)
    select a.vault_id, auth.uid(), coalesce(public.tj_actor(a.vault_id), ''), public.tj_via(),
      a.kind || case when a.deleted and not b.deleted then '.delete' when b.deleted and not a.deleted then '.restore' else '.change' end, a.kind, a.id
    from after_rows a join before_rows b on b.vault_id = a.vault_id and b.kind = a.kind and b.id = a.id;
  end if;
  return null;
end
$$;

drop trigger if exists records_audit_added on public.records;
create trigger records_audit_added after insert on public.records
referencing new table as added for each statement execute function public.tj_audit_rows_added();
drop trigger if exists records_audit_changed on public.records;
create trigger records_audit_changed after update on public.records
referencing old table as before_rows new table as after_rows for each statement execute function public.tj_audit_rows_changed();

-- Family matters: someone joins, leaves, is removed or changes role. An invite is made. The passphrase or the name changes.
create or replace function public.tj_audit_member() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who text;
begin
  if tg_op = 'INSERT' then
    insert into public.audit_log (vault_id, user_id, actor, via, action, target_kind, target_id, detail)
    values (new.vault_id, new.user_id, coalesce(nullif(new.name, ''), nullif(new.email, ''), ''), public.tj_via(), case when new.role = 'owner' then 'vault.create' else 'member.join' end, 'member', new.user_id::text, new.role);
    return null;
  end if;
  -- when the whole Tijori is deleted its members go with it, and there is no log left to write to
  if not exists (select 1 from public.vaults where id = old.vault_id) then return null; end if;
  who := coalesce(nullif(old.name, ''), nullif(old.email, ''), '');
  if tg_op = 'DELETE' then
    insert into public.audit_log (vault_id, user_id, actor, via, action, target_kind, target_id, detail)
    values (old.vault_id, auth.uid(), case when auth.uid() = old.user_id then who else coalesce(public.tj_actor(old.vault_id), '') end, public.tj_via(), case when auth.uid() = old.user_id then 'member.leave' else 'member.remove' end, 'member', old.user_id::text, who);
  elsif new.role is distinct from old.role then
    insert into public.audit_log (vault_id, user_id, actor, via, action, target_kind, target_id, detail)
    values (old.vault_id, auth.uid(), coalesce(public.tj_actor(old.vault_id), ''), public.tj_via(), 'member.role', 'member', old.user_id::text, left(who || ': ' || new.role, 300));
  end if;
  return null;
end
$$;
drop trigger if exists members_audit on public.vault_members;
create trigger members_audit after insert or update or delete on public.vault_members
for each row execute function public.tj_audit_member();

create or replace function public.tj_audit_invite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (vault_id, user_id, actor, via, action, target_kind, detail)
  values (new.vault_id, auth.uid(), coalesce(public.tj_actor(new.vault_id), ''), public.tj_via(), 'invite.create', 'invite', new.role);
  return null;
end
$$;
drop trigger if exists invites_audit on public.vault_invites;
create trigger invites_audit after insert on public.vault_invites
for each row execute function public.tj_audit_invite();

create or replace function public.tj_audit_vault() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.key_wrap is distinct from old.key_wrap then
    insert into public.audit_log (vault_id, user_id, actor, via, action, target_kind)
    values (new.id, auth.uid(), coalesce(public.tj_actor(new.id), ''), public.tj_via(), 'passphrase.change', 'vault');
  end if;
  if new.name is distinct from old.name then
    insert into public.audit_log (vault_id, user_id, actor, via, action, target_kind, detail)
    values (new.id, auth.uid(), coalesce(public.tj_actor(new.id), ''), public.tj_via(), 'vault.rename', 'vault', left(new.name, 300));
  end if;
  return null;
end
$$;
drop trigger if exists vaults_audit on public.vaults;
create trigger vaults_audit after update on public.vaults
for each row execute function public.tj_audit_vault();

-- Things only the app knows happened: a device opened the Tijori, someone signed out, a Claude session connected
-- or read something. Members only, and only these actions: an app cannot write a made-up line about data.
create or replace function public.log_event(p_vault uuid, p_action text, p_detail text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.tj_is_member(p_vault) then
    raise exception 'You are not in this Tijori.' using errcode = '42501';
  end if;
  if p_action not in ('device.open', 'device.signout', 'claude.connect', 'claude.read') then
    raise exception 'That is not something the log takes.';
  end if;
  insert into public.audit_log (vault_id, user_id, actor, via, action, target_kind, detail)
  values (p_vault, auth.uid(), coalesce(public.tj_actor(p_vault), ''), public.tj_via(), p_action, 'event', left(coalesce(p_detail, ''), 300));
end
$$;

alter table public.audit_log enable row level security;
-- Everyone in the family reads the family's log. Nobody writes, changes or deletes a line by hand.
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated using (public.tj_is_member(vault_id));
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
revoke all on function public.tj_audit_rows_added(), public.tj_audit_rows_changed(), public.tj_audit_member(), public.tj_audit_invite(), public.tj_audit_vault() from public, anon, authenticated;
revoke all on function public.tj_actor(uuid), public.log_event(uuid, text, text) from public, anon;
grant execute on function public.tj_actor(uuid), public.log_event(uuid, text, text), public.tj_via() to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- SplitMoney: groups for splitting bills with friends. Kept apart from family Tijoris: a friend in a split
-- group never reaches your family data, and your family never sees your split groups.
-- Each group has its own data key. It travels only inside the join link, after the #, so the server never
-- sees it. The server knows who is in which group and holds sealed rows. Names, amounts and bills stay sealed.
-- ---------------------------------------------------------------------------------------------------------
create table if not exists public.split_groups (
  id text primary key check (length(id) between 1 and 100),
  created_by uuid not null,
  created_at timestamptz not null default now()
);

create table if not exists public.split_members (
  group_id text not null references public.split_groups (id) on delete cascade,
  user_id uuid not null,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists split_members_user on public.split_members (user_id);

-- Join links. Only the fingerprint is kept. One link works for many friends, up to max_uses, for 30 days.
create table if not exists public.split_invites (
  token_hash text primary key,
  group_id text not null references public.split_groups (id) on delete cascade,
  created_by uuid not null,
  expires_at timestamptz not null,
  uses integer not null default 0,
  max_uses integer not null default 50 check (max_uses between 1 and 500)
);

create sequence if not exists public.split_records_seq;

create table if not exists public.split_records (
  group_id text not null references public.split_groups (id) on delete cascade,
  kind text not null check (kind in ('split_group', 'split_member', 'split_expense', 'split_payment')),
  id text not null check (length(id) between 1 and 200),
  body text not null default '' check (length(body) <= 200000),
  deleted boolean not null default false,
  seq bigint not null default 0,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (group_id, kind, id)
);
create index if not exists split_records_group_seq on public.split_records (group_id, seq);

create or replace function public.tj_split_member(g text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.split_members where group_id = g and user_id = auth.uid())
$$;

-- Same numbering as family rows: a phone asks for "everything after number N".
create or replace function public.tj_stamp_split_record() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('split:' || new.group_id, 0));
  new.seq := nextval('public.split_records_seq');
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end
$$;

drop trigger if exists split_records_stamp on public.split_records;
create trigger split_records_stamp before insert or update on public.split_records
for each row execute function public.tj_stamp_split_record();

-- Puts a group made on a phone in the cloud, with the caller as its first member. Calling it again is fine.
create or replace function public.create_split_group(p_id text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if p_id is null or length(p_id) not between 1 and 100 then
    raise exception 'That group id is not valid.';
  end if;
  if exists (select 1 from public.split_groups where id = p_id) then
    if public.tj_split_member(p_id) then
      return p_id;
    end if;
    raise exception 'This group already exists. Join it with a link.' using errcode = '42501';
  end if;
  insert into public.split_groups (id, created_by) values (p_id, auth.uid());
  insert into public.split_members (group_id, user_id) values (p_id, auth.uid());
  return p_id;
end
$$;

-- Any member: a join link for friends. Returns the link token. It is shown once and never stored.
create or replace function public.create_split_invite(p_group text) returns text
language plpgsql security definer set search_path = public as $$
declare
  t text;
begin
  if not public.tj_split_member(p_group) then
    raise exception 'You are not in this group.' using errcode = '42501';
  end if;
  t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.split_invites (token_hash, group_id, created_by, expires_at)
  values (encode(sha256(convert_to(t, 'UTF8')), 'hex'), p_group, auth.uid(), now() + interval '30 days');
  return t;
end
$$;

-- Joins a group with a link token. Someone already in the group just gets the group back.
create or replace function public.join_split_group(p_token text) returns text
language plpgsql security definer set search_path = public as $$
declare
  inv public.split_invites;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select * into inv from public.split_invites
  where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') for update;
  if not found or inv.expires_at < now() then
    raise exception 'This link has expired. Ask for a new one.';
  end if;
  if public.tj_split_member(inv.group_id) then
    return inv.group_id;
  end if;
  if inv.uses >= inv.max_uses then
    raise exception 'This link was used too many times. Ask for a new one.';
  end if;
  insert into public.split_members (group_id, user_id) values (inv.group_id, auth.uid());
  update public.split_invites set uses = uses + 1 where token_hash = inv.token_hash;
  return inv.group_id;
end
$$;

alter table public.split_groups enable row level security;
alter table public.split_members enable row level security;
alter table public.split_invites enable row level security;
alter table public.split_records enable row level security;

drop policy if exists split_groups_read on public.split_groups;
create policy split_groups_read on public.split_groups for select to authenticated using (public.tj_split_member(id));
drop policy if exists split_members_read on public.split_members;
create policy split_members_read on public.split_members for select to authenticated using (public.tj_split_member(group_id));
-- Anyone may leave a group. Nobody removes someone else: a person leaves by themselves.
drop policy if exists split_members_leave on public.split_members;
create policy split_members_leave on public.split_members for delete to authenticated using (user_id = auth.uid());
-- No rules on split_invites: nobody reads or changes them by hand, only through the functions above.
drop policy if exists split_records_read on public.split_records;
create policy split_records_read on public.split_records for select to authenticated using (public.tj_split_member(group_id));
drop policy if exists split_records_add on public.split_records;
create policy split_records_add on public.split_records for insert to authenticated with check (public.tj_split_member(group_id));
drop policy if exists split_records_change on public.split_records;
create policy split_records_change on public.split_records for update to authenticated using (public.tj_split_member(group_id)) with check (public.tj_split_member(group_id));
-- No delete rule on split_records: a deleted bill stays as a sealed marked row, so other phones learn it is gone.

revoke all on public.split_groups, public.split_members, public.split_invites, public.split_records from anon, authenticated;
grant select on public.split_groups to authenticated;
grant select, delete on public.split_members to authenticated;
grant select, insert (group_id, kind, id, body, deleted), update (group_id, kind, id, body, deleted) on public.split_records to authenticated;
revoke all on sequence public.split_records_seq from anon, authenticated;

revoke all on function public.tj_split_member(text) from public, anon;
grant execute on function public.tj_split_member(text) to authenticated;
revoke all on function public.create_split_group(text), public.create_split_invite(text), public.join_split_group(text) from public, anon;
grant execute on function public.create_split_group(text), public.create_split_invite(text), public.join_split_group(text) to authenticated;
revoke all on function public.tj_stamp_split_record() from public, anon, authenticated;
