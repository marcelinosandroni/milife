-- SQL verification for migration 0004_areas_hierarchy.sql.
-- Runs inside psql against the local Supabase database; exits non-zero on any
-- failed assertion (RAISE EXCEPTION with ON_ERROR_STOP). Rolls back at the end.

\set ON_ERROR_STOP on
begin;

set search_path = milife, public;

-- 1. Shape: parent_id column, per-parent unique index, index and cycle trigger.
do $$
declare
  n int;
begin
  select count(*) into n
  from information_schema.columns
  where table_schema = 'milife' and table_name = 'areas'
    and column_name = 'parent_id' and is_nullable = 'YES';
  if n <> 1 then
    raise exception 'milife.areas.parent_id (nullable) missing';
  end if;

  select count(*) into n
  from pg_constraint
  where conname = 'areas_owner_slug_key' and conrelid = 'milife.areas'::regclass;
  if n <> 0 then
    raise exception 'flat unique areas_owner_slug_key must be dropped';
  end if;

  select count(*) into n
  from pg_indexes
  where schemaname = 'milife' and indexname = 'areas_owner_parent_slug_key';
  if n <> 1 then
    raise exception 'per-parent unique areas_owner_parent_slug_key missing';
  end if;

  select count(*) into n
  from pg_indexes
  where schemaname = 'milife' and indexname = 'areas_owner_parent_idx';
  if n <> 1 then
    raise exception 'areas_owner_parent_idx missing';
  end if;

  select count(*) into n
  from pg_trigger
  where tgname = 'areas_prevent_cycle' and tgrelid = 'milife.areas'::regclass;
  if n <> 1 then
    raise exception 'areas_prevent_cycle trigger missing';
  end if;

  select count(*) into n
  from pg_constraint
  where conname = 'areas_parent_not_self' and conrelid = 'milife.areas'::regclass;
  if n <> 1 then
    raise exception 'areas_parent_not_self check missing';
  end if;
end $$;

-- 2. Behaviour: hierarchy, per-parent slug, cycles, owner scoping, detach.
do $$
declare
  v_owner constant uuid := '77777777-7777-4777-8777-777777777777';
  v_other constant uuid := '88888888-8888-4888-8888-888888888888';
  v_trabalho constant uuid := '70000000-0000-4000-8000-000000000001';
  v_bees constant uuid := '70000000-0000-4000-8000-000000000002';
  v_consult constant uuid := '70000000-0000-4000-8000-000000000003';
  v_bees_consult constant uuid := '70000000-0000-4000-8000-000000000004';
  v_bees_root constant uuid := '70000000-0000-4000-8000-000000000005';
  v_squad constant uuid := '70000000-0000-4000-8000-000000000006';
  v_foreign constant uuid := '70000000-0000-4000-8000-000000000007';
  v_other_root constant uuid := '70000000-0000-4000-8000-000000000008';
  n_dummy int;
begin
  insert into milife.areas (id, owner_id, slug, name_pt, name_en, intention_pt, intention_en)
  values
    (v_trabalho, v_owner, 'trabalho', 'Trabalho', 'Work', 'Foco', 'Focus'),
    (v_consult, v_owner, 'consultoria', 'Consultoria', 'Consulting', 'Foco', 'Focus'),
    (v_other_root, v_other, 'trabalho', 'Trabalho B', 'Work B', 'Foco', 'Focus');

  -- Children under Trabalho and Consultoria; root reuses the same slug too.
  insert into milife.areas (id, owner_id, slug, name_pt, name_en, intention_pt, intention_en, parent_id)
  values
    (v_bees, v_owner, 'bees', 'BEES', 'BEES', 'Foco', 'Focus', v_trabalho),
    (v_bees_consult, v_owner, 'bees', 'BEES', 'BEES', 'Foco', 'Focus', v_consult),
    (v_bees_root, v_owner, 'bees', 'BEES raiz', 'BEES root', 'Foco', 'Focus', null);

  -- Same slug under the same parent is rejected.
  begin
    insert into milife.areas (id, owner_id, slug, name_pt, name_en, intention_pt, intention_en, parent_id)
    values (gen_random_uuid(), v_owner, 'bees', 'BEES dup', 'BEES', 'Foco', 'Focus', v_trabalho);
    raise exception 'duplicate slug under the same parent accepted';
  exception when unique_violation then null;
  end;

  -- Self-parent is rejected by the check constraint.
  begin
    update milife.areas set parent_id = id where id = v_bees;
    raise exception 'self-parent accepted';
  exception when check_violation then null;
  end;

  -- 2-cycle: Trabalho cannot become a child of its own child.
  begin
    update milife.areas set parent_id = v_bees where id = v_trabalho;
    raise exception '2-cycle accepted';
  exception when check_violation then null;
  end;

  -- Deeper cycle: Trabalho under a grandchild.
  insert into milife.areas (id, owner_id, slug, name_pt, name_en, intention_pt, intention_en, parent_id)
  values (v_squad, v_owner, 'squad', 'Squad', 'Squad', 'Foco', 'Focus', v_bees);
  begin
    update milife.areas set parent_id = v_squad where id = v_trabalho;
    raise exception 'grandchild cycle accepted';
  exception when check_violation then null;
  end;

  -- Parent from another owner is rejected by the composite FK.
  begin
    insert into milife.areas (id, owner_id, slug, name_pt, name_en, intention_pt, intention_en, parent_id)
    values (v_foreign, v_other, 'bees', 'BEES B', 'BEES B', 'Foco', 'Focus', v_trabalho);
    raise exception 'cross-owner parent accepted';
  exception when foreign_key_violation then null;
  end;

  -- A legitimate move works.
  update milife.areas set parent_id = v_consult where id = v_bees_consult;
  if (select parent_id from milife.areas where id = v_bees_consult) <> v_consult then
    raise exception 'legitimate parent update failed';
  end if;

  -- Deleting the parent detaches its children (on delete set null (parent_id)).
  delete from milife.areas where id = v_bees;
  if (select parent_id from milife.areas where id = v_squad) is not null then
    raise exception 'child not detached after parent delete';
  end if;

  -- Second owner sees only their own tree (RLS smoke run as postgres is not
  -- RLS, so just assert owner scoping of the rows written above).
  select count(*) into n_dummy from milife.areas where owner_id = v_other;
  if n_dummy <> 1 then raise exception 'expected 1 area for second owner, found %', n_dummy; end if;
end $$;

rollback;
