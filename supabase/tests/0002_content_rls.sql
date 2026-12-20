-- SQL verification for migration 0002_content.sql.
-- Runs inside psql against the local Supabase database; exits non-zero on any
-- failed assertion (RAISE EXCEPTION with ON_ERROR_STOP). Everything happens in
-- one transaction that is rolled back at the end.

\set ON_ERROR_STOP on
begin;

set search_path = milife, public;

-- 1. RLS enabled on all 14 tables; owner_all policy on each; grants in place.
do $$
declare
  t text;
  n int;
  tables text[] := array[
    'plans', 'milestones', 'skills', 'experiences', 'habits', 'habit_logs',
    'reviews', 'xp_events', 'achievements', 'daily_missions', 'ai_messages',
    'insights_snapshots', 'mcp_tokens', 'audit_log'
  ];
begin
  foreach t in array tables loop
    select count(*) into n
    from pg_class c
    join pg_namespace ns on ns.oid = c.relnamespace
    where ns.nspname = 'milife' and c.relname = t and c.relrowsecurity;
    if n <> 1 then
      raise exception 'relrowsecurity is not true on milife.%', t;
    end if;

    select count(*) into n
    from pg_policies
    where schemaname = 'milife' and tablename = t and policyname = 'owner_all';
    if n <> 1 then
      raise exception 'milife.% must have one owner_all policy, found %', t, n;
    end if;

    if not has_table_privilege('authenticated', format('milife.%I', t), 'SELECT, INSERT, UPDATE, DELETE') then
      raise exception 'authenticated must have CRUD on milife.%', t;
    end if;
    if not has_table_privilege('anon', format('milife.%I', t), 'SELECT') then
      raise exception 'anon must have SELECT on milife.%', t;
    end if;
    if has_table_privilege('anon', format('milife.%I', t), 'INSERT') then
      raise exception 'anon must not have INSERT on milife.%', t;
    end if;
  end loop;

  select count(*) into n
  from pg_policies
  where schemaname = 'milife' and policyname = 'owner_all';
  if n <> 19 then
    raise exception 'expected 19 owner_all policies in milife (5 from 0001 + 14 from 0002), found %', n;
  end if;
end $$;

-- 2. Constraints reject invalid values.
do $$
declare
  v_owner constant uuid := '44444444-4444-4444-4444-444444444444';
  v_plan uuid;
  v_habit uuid;
  v_token uuid;
  n_dummy int;
begin
  -- plans.status
  begin
    insert into milife.plans (owner_id, title, status)
    values (v_owner, 'bad', 'archived');
    raise exception 'plans.status accepted invalid value';
  exception when check_violation then null; end;

  begin
    insert into milife.plans (owner_id, title) values (v_owner, '   ');
    raise exception 'plans.title accepted blank';
  exception when check_violation then null; end;

  -- skills.level
  begin
    insert into milife.skills (owner_id, name, level) values (v_owner, 'Go', 0);
    raise exception 'skills.level accepted 0';
  exception when check_violation then null; end;

  begin
    insert into milife.skills (owner_id, name, level) values (v_owner, 'Go', 6);
    raise exception 'skills.level accepted 6';
  exception when check_violation then null; end;

  -- experiences.end_year < start_year
  begin
    insert into milife.experiences (owner_id, role, company, start_year, end_year)
    values (v_owner, 'Dev', 'Acme', 2022, 2020);
    raise exception 'experiences accepted end_year before start_year';
  exception when check_violation then null; end;

  -- habits.cadence / target_per_week
  begin
    insert into milife.habits (owner_id, name, cadence) values (v_owner, 'Ler', 'monthly');
    raise exception 'habits.cadence accepted invalid value';
  exception when check_violation then null; end;

  begin
    insert into milife.habits (owner_id, name, target_per_week) values (v_owner, 'Ler', 8);
    raise exception 'habits.target_per_week accepted 8';
  exception when check_violation then null; end;

  begin
    insert into milife.habits (owner_id, name, target_per_week) values (v_owner, 'Ler', 0);
    raise exception 'habits.target_per_week accepted 0';
  exception when check_violation then null; end;

  -- reviews.status / advances must be a JSON array
  begin
    insert into milife.reviews (owner_id, week_start, status)
    values (v_owner, '2026-12-14', 'published');
    raise exception 'reviews.status accepted invalid value';
  exception when check_violation then null; end;

  begin
    insert into milife.reviews (owner_id, week_start, advances)
    values (v_owner, '2026-12-14', '{}'::jsonb);
    raise exception 'reviews.advances accepted a JSON object';
  exception when check_violation then null; end;

  -- xp_events.kind / points > 0
  begin
    insert into milife.xp_events (owner_id, kind, points) values (v_owner, 'nap', 5);
    raise exception 'xp_events.kind accepted invalid value';
  exception when check_violation then null; end;

  begin
    insert into milife.xp_events (owner_id, kind, points) values (v_owner, 'capture', 0);
    raise exception 'xp_events.points accepted 0';
  exception when check_violation then null; end;

  begin
    insert into milife.xp_events (owner_id, kind, points) values (v_owner, 'capture', -10);
    raise exception 'xp_events.points accepted a negative value';
  exception when check_violation then null; end;

  -- ai_messages.role
  begin
    insert into milife.ai_messages (owner_id, role, content) values (v_owner, 'system', 'hi');
    raise exception 'ai_messages.role accepted invalid value';
  exception when check_violation then null; end;

  -- insights_snapshots.window_days / metrics object
  begin
    insert into milife.insights_snapshots (owner_id, computed_on, window_days)
    values (v_owner, '2026-12-20', 0);
    raise exception 'insights_snapshots.window_days accepted 0';
  exception when check_violation then null; end;

  begin
    insert into milife.insights_snapshots (owner_id, computed_on, metrics)
    values (v_owner, '2026-12-20', '[]'::jsonb);
    raise exception 'insights_snapshots.metrics accepted a JSON array';
  exception when check_violation then null; end;

  -- mcp_tokens: sha256 hex hash only, valid scopes
  begin
    insert into milife.mcp_tokens (owner_id, name, token_hash) values (v_owner, 'hermes', 'plain-token');
    raise exception 'mcp_tokens.token_hash accepted a non-digest value';
  exception when check_violation then null; end;

  begin
    insert into milife.mcp_tokens (owner_id, name, token_hash)
    values (v_owner, 'hermes', repeat('A', 64));
    raise exception 'mcp_tokens.token_hash accepted uppercase non-hex digest';
  exception when check_violation then null; end;

  begin
    insert into milife.mcp_tokens (owner_id, name, token_hash, scopes)
    values (v_owner, 'hermes', repeat('a', 64), array['admin']);
    raise exception 'mcp_tokens.scopes accepted unknown scope';
  exception when check_violation then null; end;

  begin
    insert into milife.mcp_tokens (owner_id, name, token_hash, scopes)
    values (v_owner, 'hermes', repeat('b', 64), array[]::text[]);
    raise exception 'mcp_tokens.scopes accepted empty array';
  exception when check_violation then null; end;

  -- audit_log: tool required; idempotency_key non-blank
  begin
    insert into milife.audit_log (owner_id, tool) values (v_owner, '  ');
    raise exception 'audit_log.tool accepted blank';
  exception when check_violation then null; end;

  begin
    insert into milife.audit_log (owner_id, tool, idempotency_key)
    values (v_owner, 'capture', '   ');
    raise exception 'audit_log.idempotency_key accepted blank';
  exception when check_violation then null; end;

  -- Valid fixtures for uniqueness / cascade checks.
  insert into milife.plans (id, owner_id, title)
  values ('e0000000-0000-0000-0000-000000000001', v_owner, 'Plano A')
  returning id into v_plan;
  insert into milife.milestones (owner_id, plan_id, title)
  values (v_owner, v_plan, 'Marco 1');

  insert into milife.habits (id, owner_id, name)
  values ('e0000000-0000-0000-0000-000000000002', v_owner, 'Ler')
  returning id into v_habit;
  insert into milife.habit_logs (owner_id, habit_id, on_date)
  values (v_owner, v_habit, '2026-12-20');

  insert into milife.reviews (owner_id, week_start)
  values (v_owner, '2026-12-14');
  insert into milife.achievements (owner_id, code) values (v_owner, 'first_capture');
  insert into milife.daily_missions (owner_id, on_date, code, title)
  values (v_owner, '2026-12-20', 'deep_work', '1h deep work');
  insert into milife.insights_snapshots (owner_id, computed_on, window_days)
  values (v_owner, '2026-12-20', 30);
  insert into milife.mcp_tokens (id, owner_id, name, token_hash)
  values ('e0000000-0000-0000-0000-000000000003', v_owner, 'hermes', repeat('c', 64))
  returning id into v_token;

  -- unique(habit_id, on_date)
  begin
    insert into milife.habit_logs (owner_id, habit_id, on_date)
    values (v_owner, v_habit, '2026-12-20');
    raise exception 'habit_logs accepted duplicate (habit_id, on_date)';
  exception when unique_violation then null; end;

  -- unique(owner_id, week_start)
  begin
    insert into milife.reviews (owner_id, week_start)
    values (v_owner, '2026-12-14');
    raise exception 'reviews accepted duplicate (owner_id, week_start)';
  exception when unique_violation then null; end;

  -- unique(owner_id, code)
  begin
    insert into milife.achievements (owner_id, code) values (v_owner, 'first_capture');
    raise exception 'achievements accepted duplicate (owner_id, code)';
  exception when unique_violation then null; end;

  -- unique(owner_id, on_date)
  begin
    insert into milife.daily_missions (owner_id, on_date, code, title)
    values (v_owner, '2026-12-20', 'other', 'Other');
    raise exception 'daily_missions accepted duplicate (owner_id, on_date)';
  exception when unique_violation then null; end;

  -- unique(owner_id, computed_on, window_days)
  begin
    insert into milife.insights_snapshots (owner_id, computed_on, window_days)
    values (v_owner, '2026-12-20', 30);
    raise exception 'insights_snapshots accepted duplicate (owner_id, computed_on, window_days)';
  exception when unique_violation then null; end;

  -- mcp_tokens.token_hash unique
  begin
    insert into milife.mcp_tokens (owner_id, name, token_hash)
    values (v_owner, 'dup', repeat('c', 64));
    raise exception 'mcp_tokens accepted duplicate token_hash';
  exception when unique_violation then null; end;

  -- audit_log partial unique (token_id, idempotency_key) where key is not null
  insert into milife.audit_log (owner_id, tool, token_id, idempotency_key)
  values (v_owner, 'capture', v_token, 'idem-1');
  begin
    insert into milife.audit_log (owner_id, tool, token_id, idempotency_key)
    values (v_owner, 'capture', v_token, 'idem-1');
    raise exception 'audit_log accepted duplicate (token_id, idempotency_key)';
  exception when unique_violation then null; end;

  -- Null keys are not deduplicated (partial index ignores null idempotency_key).
  insert into milife.audit_log (owner_id, tool, token_id, idempotency_key)
  values (v_owner, 'capture', v_token, null);
  insert into milife.audit_log (owner_id, tool, token_id, idempotency_key)
  values (v_owner, 'capture', v_token, null);

  -- Cascade: plan -> milestones; habit -> habit_logs.
  delete from milife.plans where id = v_plan;
  select count(*) into n_dummy from milife.milestones where plan_id = v_plan;
  if n_dummy <> 0 then
    raise exception 'deleting a plan did not cascade to milestones';
  end if;

  delete from milife.habits where id = v_habit;
  select count(*) into n_dummy from milife.habit_logs where habit_id = v_habit;
  if n_dummy <> 0 then
    raise exception 'deleting a habit did not cascade to habit_logs';
  end if;

  -- Clean the fixture rows for the RLS section.
  delete from milife.audit_log where owner_id = v_owner;
  delete from milife.mcp_tokens where owner_id = v_owner;
  delete from milife.achievements where owner_id = v_owner;
  delete from milife.daily_missions where owner_id = v_owner;
  delete from milife.reviews where owner_id = v_owner;
  delete from milife.insights_snapshots where owner_id = v_owner;
end $$;

-- 3. Owner isolation as authenticated (RLS applies to non-superuser roles).
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111',
        'authenticated', 'authenticated', 'owner@example.com', now(), now());

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

insert into milife.areas (id, slug, name_pt, name_en)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'carreira', 'Carreira', 'Career');
insert into milife.plans (id, title, area_id)
values ('e1000000-0000-0000-0000-000000000001', 'Plano A', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1');
insert into milife.milestones (id, plan_id, title)
values ('e1000000-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-000000000001', 'Marco A');
insert into milife.skills (id, name, level) values ('e1000000-0000-0000-0000-000000000003', 'TypeScript', 4);
insert into milife.experiences (id, role, company, start_year)
values ('e1000000-0000-0000-0000-000000000004', 'Dev', 'Acme', 2020);
insert into milife.habits (id, name, area_id)
values ('e1000000-0000-0000-0000-000000000005', 'Ler', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1');
insert into milife.habit_logs (id, habit_id, on_date)
values ('e1000000-0000-0000-0000-000000000006', 'e1000000-0000-0000-0000-000000000005', '2026-12-20');
insert into milife.reviews (id, week_start)
values ('e1000000-0000-0000-0000-000000000007', '2026-12-14');
insert into milife.xp_events (id, kind, points)
values ('e1000000-0000-0000-0000-000000000008', 'task_completed', 10);
insert into milife.achievements (id, code) values ('e1000000-0000-0000-0000-000000000009', 'first_capture');
insert into milife.daily_missions (id, code, title) values ('e1000000-0000-0000-0000-00000000000a', 'deep_work', '1h deep work');
insert into milife.ai_messages (id, role, content) values ('e1000000-0000-0000-0000-00000000000b', 'user', 'oi');
insert into milife.insights_snapshots (id, metrics) values ('e1000000-0000-0000-0000-00000000000c', '{"focus": 80}');
insert into milife.mcp_tokens (id, name, token_hash, scopes)
values ('e1000000-0000-0000-0000-00000000000d', 'hermes', repeat('d', 64), array['read', 'write']);
insert into milife.audit_log (id, tool, token_id, idempotency_key)
values ('e1000000-0000-0000-0000-00000000000e', 'capture', 'e1000000-0000-0000-0000-00000000000d', 'idem-a');

do $$
declare
  t text;
  n int;
  tables text[] := array[
    'plans', 'milestones', 'skills', 'experiences', 'habits', 'habit_logs',
    'reviews', 'xp_events', 'achievements', 'daily_missions', 'ai_messages',
    'insights_snapshots', 'mcp_tokens', 'audit_log'
  ];
begin
  foreach t in array tables loop
    execute format('select count(*) from milife.%I', t) into n;
    if n <> 1 then raise exception 'owner A expected 1 row in milife.%, found %', t, n; end if;
    execute format('select count(*) from milife.%I where owner_id <> auth.uid()', t) into n;
    if n <> 0 then raise exception 'milife.% row owned by someone else', t; end if;
  end loop;
end $$;

-- User B sees none of A's rows, cannot update/delete them, cannot spoof owner.
select set_config('request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

do $$
declare
  t text;
  n int;
  tables text[] := array[
    'plans', 'milestones', 'skills', 'experiences', 'habits', 'habit_logs',
    'reviews', 'xp_events', 'achievements', 'daily_missions', 'ai_messages',
    'insights_snapshots', 'mcp_tokens', 'audit_log'
  ];
begin
  foreach t in array tables loop
    execute format('select count(*) from milife.%I', t) into n;
    if n <> 0 then raise exception 'user B sees % rows of user A in milife.%', n, t; end if;

    execute format(
      'delete from milife.%I where owner_id = %L',
      t, '11111111-1111-1111-1111-111111111111'
    );
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'user B deleted % rows of user A in milife.%', n, t; end if;
  end loop;

  begin
    insert into milife.xp_events (owner_id, kind, points)
    values ('11111111-1111-1111-1111-111111111111', 'capture', 5);
    raise exception 'user B inserted an xp_event owned by user A';
  exception when insufficient_privilege then null; end;

  begin
    insert into milife.mcp_tokens (owner_id, name, token_hash)
    values ('11111111-1111-1111-1111-111111111111', 'spoof', repeat('e', 64));
    raise exception 'user B inserted an mcp_token owned by user A';
  exception when insufficient_privilege then null; end;

  begin
    insert into milife.milestones (title, plan_id)
    values ('cross-owner', 'e1000000-0000-0000-0000-000000000001');
    raise exception 'cross-owner plan_id accepted';
  exception when foreign_key_violation then null; end;

  begin
    insert into milife.habit_logs (habit_id, on_date)
    values ('e1000000-0000-0000-0000-000000000005', '2026-12-21');
    raise exception 'cross-owner habit_id accepted';
  exception when foreign_key_violation then null; end;
end $$;

-- 4. Anon reads 0 rows from every new table and cannot insert.
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);

do $$
declare
  t text;
  n int;
  tables text[] := array[
    'plans', 'milestones', 'skills', 'experiences', 'habits', 'habit_logs',
    'reviews', 'xp_events', 'achievements', 'daily_missions', 'ai_messages',
    'insights_snapshots', 'mcp_tokens', 'audit_log'
  ];
begin
  foreach t in array tables loop
    execute format('select count(*) from milife.%I', t) into n;
    if n <> 0 then
      raise exception 'anon reads % rows from milife.%', n, t;
    end if;
  end loop;

  begin
    insert into milife.xp_events (kind, points) values ('capture', 5);
    raise exception 'anon inserted an xp_event';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
rollback;
