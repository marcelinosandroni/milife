-- 0003 - Areas hierarquicas (Trabalho > BEES/NTT).
--
-- Adds `areas.parent_id` (same owner self-reference), replaces the flat
-- `(owner_id, slug)` unique with a per-parent slug unique, and blocks
-- self-parent / cycles with a trigger. Idempotent: safe to re-run.
--
-- The 6 seeded pillars stay as roots (`parent_id is null`).

set search_path = milife, public;

alter table milife.areas
  add column if not exists parent_id uuid;

-- Flat slug uniqueness goes away: `bees` may exist under Trabalho and under
-- Consultoria. Siblings (same owner + same parent) still cannot collide; the
-- nil uuid stands in for the root bucket because NULLs are distinct in a
-- unique index.
alter table milife.areas drop constraint if exists areas_owner_slug_key;

create unique index if not exists areas_owner_parent_slug_key
  on milife.areas (
    owner_id,
    coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid),
    slug
  );

-- A parent must belong to the same owner as the child; deleting a parent
-- detaches its children (they become roots).
alter table milife.areas drop constraint if exists areas_parent_fkey;
alter table milife.areas
  add constraint areas_parent_fkey foreign key (owner_id, parent_id)
  references milife.areas (owner_id, id) on delete set null (parent_id);

alter table milife.areas drop constraint if exists areas_parent_not_self;
alter table milife.areas
  add constraint areas_parent_not_self check (parent_id is null or parent_id <> id);

create index if not exists areas_owner_parent_idx
  on milife.areas (owner_id, parent_id);

-- Cycles: moving a node under one of its own descendants would make the tree
-- unreadable. Walk up from the proposed parent to the root and reject any
-- path back to the row being written.
create or replace function milife.areas_prevent_cycle()
returns trigger
language plpgsql
set search_path = milife, pg_temp
as $$
declare
  ancestor uuid := new.parent_id;
  hops int := 0;
begin
  if new.parent_id is null then
    return new;
  end if;
  while ancestor is not null loop
    if ancestor = new.id then
      raise exception 'area cycle: % cannot descend from itself', new.id
        using errcode = '23514';
    end if;
    hops := hops + 1;
    if hops > 64 then
      raise exception 'area hierarchy too deep or cyclic at %', new.id
        using errcode = '23514';
    end if;
    select parent_id into ancestor
      from milife.areas
     where id = ancestor and owner_id = new.owner_id;
  end loop;
  return new;
end;
$$;

drop trigger if exists areas_prevent_cycle on milife.areas;
create trigger areas_prevent_cycle
  before insert or update of parent_id on milife.areas
  for each row execute function milife.areas_prevent_cycle();

revoke all on function milife.areas_prevent_cycle() from public;
grant execute on function milife.areas_prevent_cycle() to authenticated, service_role;
