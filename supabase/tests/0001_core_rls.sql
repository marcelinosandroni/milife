-- SQL verification for migration 0001_core.sql.
-- Runs inside psql against the local Supabase database; exits non-zero on any
-- failed assertion (RAISE EXCEPTION with ON_ERROR_STOP). Everything happens in
-- one transaction that is rolled back at the end.

\set ON_ERROR_STOP on
begin;

-- 1. RLS enabled on all 6 tables; 5 owner_all policies; allowed_emails has none.
do $$
declare
  t text;
  n int;
begin
  foreach t in array array['profiles', 'allowed_emails', 'areas', 'tasks', 'inbox_items', 'ideas'] loop
    select count(*) into n
    from pg_class c
    join pg_namespace ns on ns.oid = c.relnamespace
    where ns.nspname = 'milife' and c.relname = t and c.relrowsecurity;
    if n <> 1 then
      raise exception 'relrowsecurity is not true on milife.%', t;
    end if;
  end loop;

  -- Scope to the 0001 tables: later migrations add more owner_all policies.
  select count(*) into n
  from pg_policies
  where schemaname = 'milife' and policyname = 'owner_all'
    and tablename in ('profiles', 'allowed_emails', 'areas', 'tasks', 'inbox_items', 'ideas');
  if n <> 5 then
    raise exception 'expected 5 owner_all policies on 0001 tables, found %', n;
  end if;

  select count(*) into n
  from pg_policies
  where schemaname = 'milife' and tablename = 'allowed_emails';
  if n <> 0 then
    raise exception 'allowed_emails must have no policy, found %', n;
  end if;

  if not has_table_privilege('anon', 'milife.tasks', 'SELECT') then
    raise exception 'anon must have SELECT on milife.tasks (RLS answers 0 rows)';
  end if;
  if has_table_privilege('anon', 'milife.tasks', 'INSERT') then
    raise exception 'anon must not have INSERT on milife.tasks';
  end if;
  if has_table_privilege('anon', 'milife.allowed_emails', 'SELECT') then
    raise exception 'anon must not have SELECT on milife.allowed_emails';
  end if;
  if has_table_privilege('authenticated', 'milife.allowed_emails', 'SELECT') then
    raise exception 'authenticated must not have SELECT on milife.allowed_emails';
  end if;
end $$;

-- 2. Constraints reject invalid status / energy / priority / pulse / locale / kind.
do $$
begin
  begin
    insert into milife.tasks (owner_id, title, status) values ('33333333-3333-3333-3333-333333333333', 'bad', 'invalido');
    raise exception 'tasks.status accepted invalid value';
  exception when check_violation then null; end;

  begin
    insert into milife.tasks (owner_id, title, energy) values ('33333333-3333-3333-3333-333333333333', 'bad', 'extrema');
    raise exception 'tasks.energy accepted invalid value';
  exception when check_violation then null; end;

  begin
    insert into milife.tasks (owner_id, title, priority) values ('33333333-3333-3333-3333-333333333333', 'bad', 'p4');
    raise exception 'tasks.priority accepted invalid value';
  exception when check_violation then null; end;

  begin
    insert into milife.areas (owner_id, slug, name_pt, name_en, pulse) values ('33333333-3333-3333-3333-333333333333', 'x', 'X', 'X', 'caido');
    raise exception 'areas.pulse accepted invalid value';
  exception when check_violation then null; end;

  begin
    insert into milife.profiles (id, locale) values ('99999999-9999-9999-9999-999999999999', 'es-ES');
    raise exception 'profiles.locale accepted invalid value';
  exception when check_violation then null; end;

  begin
    insert into milife.ideas (owner_id, title, kind) values ('33333333-3333-3333-3333-333333333333', 'bad', 'musica');
    raise exception 'ideas.kind accepted invalid value';
  exception when check_violation then null; end;

  begin
    insert into milife.ideas (owner_id, title, status) values ('33333333-3333-3333-3333-333333333333', 'bad', 'feito');
    raise exception 'ideas.status accepted invalid value';
  exception when check_violation then null; end;

  begin
    insert into milife.inbox_items (owner_id, raw_text, status) values ('33333333-3333-3333-3333-333333333333', 'bad', 'done');
    raise exception 'inbox_items.status accepted invalid value';
  exception when check_violation then null; end;
end $$;

-- 3. updated_at trigger fires on UPDATE.
insert into milife.tasks (id, owner_id, title)
values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbb01', '33333333-3333-3333-3333-333333333333', 'trigger check');

update milife.tasks
set updated_at = '2000-01-01 00:00:00+00', title = 'trigger check updated'
where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbb01';

do $$
begin
  if (select updated_at from milife.tasks
      where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbb01') <= '2000-01-01 00:00:00+00'::timestamptz then
    raise exception 'updated_at trigger did not advance updated_at';
  end if;
end $$;

-- 4. Owner isolation as authenticated (RLS applies to non-superuser roles).
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111',
        'authenticated', 'authenticated', 'owner@example.com', now(), now());

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

insert into milife.profiles (id, display_name)
values ('11111111-1111-1111-1111-111111111111', 'Owner');
insert into milife.areas (id, slug, name_pt, name_en)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'carreira', 'Carreira', 'Career');
insert into milife.tasks (id, title, area_id)
values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbb02', 'Tarefa A', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1');
insert into milife.inbox_items (id, raw_text)
values ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'captura A');
insert into milife.ideas (id, title)
values ('dddddddd-dddd-dddd-dddd-ddddddddddd1', 'ideia A');

do $$
declare
  n int;
begin
  select count(*) into n from milife.tasks where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbb02';
  if n <> 1 then raise exception 'owner cannot read own task'; end if;
  if (select owner_id from milife.tasks where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbb02')
     <> '11111111-1111-1111-1111-111111111111' then
    raise exception 'owner_id default did not use auth.uid()';
  end if;
  select count(*) into n from milife.inbox_items where owner_id = '11111111-1111-1111-1111-111111111111';
  if n <> 1 then raise exception 'owner cannot read own inbox item'; end if;
  select count(*) into n from milife.ideas where owner_id = '11111111-1111-1111-1111-111111111111';
  if n <> 1 then raise exception 'owner cannot read own idea'; end if;
  select count(*) into n from milife.areas where owner_id = '11111111-1111-1111-1111-111111111111';
  if n <> 1 then raise exception 'owner cannot read own area'; end if;
end $$;

-- User B sees none of A's rows, cannot update/delete them, cannot spoof owner.
select set_config('request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

do $$
declare
  n int;
begin
  select count(*) into n from milife.tasks;
  if n <> 0 then raise exception 'user B sees % tasks of user A', n; end if;
  select count(*) into n from milife.areas;
  if n <> 0 then raise exception 'user B sees % areas of user A', n; end if;
  select count(*) into n from milife.profiles;
  if n <> 0 then raise exception 'user B sees % profiles of user A', n; end if;
  select count(*) into n from milife.inbox_items;
  if n <> 0 then raise exception 'user B sees % inbox items of user A', n; end if;
  select count(*) into n from milife.ideas;
  if n <> 0 then raise exception 'user B sees % ideas of user A', n; end if;

  update milife.tasks set title = 'hacked' where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbb02';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'user B updated % rows of user A', n; end if;

  delete from milife.tasks where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbb02';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'user B deleted % rows of user A', n; end if;

  begin
    insert into milife.tasks (owner_id, title)
    values ('11111111-1111-1111-1111-111111111111', 'spoof');
    raise exception 'user B inserted a task owned by user A';
  exception when insufficient_privilege then null; end;

  begin
    insert into milife.tasks (title, area_id)
    values ('cross-owner', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1');
    raise exception 'cross-owner area_id accepted';
  exception when foreign_key_violation then null; end;
end $$;

-- 5. Anon reads 0 rows from every owner table and cannot touch allowed_emails.
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);

do $$
declare
  t text;
  n int;
begin
  foreach t in array array['profiles', 'areas', 'tasks', 'inbox_items', 'ideas'] loop
    execute format('select count(*) from milife.%I', t) into n;
    if n <> 0 then
      raise exception 'anon reads % rows from milife.%', n, t;
    end if;
  end loop;

  begin
    perform 1 from milife.allowed_emails limit 1;
    raise exception 'anon read allowed_emails';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
rollback;
