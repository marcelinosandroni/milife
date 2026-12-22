-- TASK-3.1 — Migration 0001: milife core (profiles, allowed_emails, areas,
-- tasks, inbox_items, ideas).
--
-- milife lives in the `plataforma` Supabase project under its own schema
-- (`milife`). Every table has RLS enabled; the five owner tables get the
-- single-user policy `owner_all` (owner_id = auth.uid(), profiles uses
-- id = auth.uid()). `allowed_emails` has no policy: service_role only.
--
-- Idempotent: safe to re-run.

create schema if not exists milife;
set search_path = milife, public;

-- ------------------------------------------------------------------ profiles

create table if not exists milife.profiles (
  id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name text not null default '',
  locale text not null default 'pt-BR'
    constraint profiles_locale_check check (locale in ('pt-BR', 'en-US')),
  timezone text not null default 'America/Sao_Paulo',
  streak_current int not null default 0
    constraint profiles_streak_current_check check (streak_current >= 0),
  streak_longest int not null default 0
    constraint profiles_streak_longest_check check (streak_longest >= 0),
  last_active_on date,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------ allowed_emails

create table if not exists milife.allowed_emails (
  email text primary key
    constraint allowed_emails_email_check check (email = lower(email) and position('@' in email) > 1),
  created_at timestamptz not null default now()
);

-- --------------------------------------------------------------------- areas

create table if not exists milife.areas (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  slug text not null
    constraint areas_slug_check check (length(trim(slug)) > 0),
  name_pt text not null,
  name_en text not null,
  intention_pt text,
  intention_en text,
  pulse text not null default 'estavel'
    constraint areas_pulse_check check (pulse in ('em_alta', 'atencao', 'estavel')),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  constraint areas_owner_slug_key unique (owner_id, slug),
  constraint areas_owner_id_key unique (owner_id, id)
);

-- --------------------------------------------------------------------- tasks

create table if not exists milife.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  title text not null
    constraint tasks_title_check check (length(trim(title)) > 0),
  notes text,
  area_id uuid,
  energy text not null default 'media'
    constraint tasks_energy_check check (energy in ('alta', 'media', 'baixa')),
  status text not null default 'pendente'
    constraint tasks_status_check
      check (status in ('foco', 'adiada', 'pendente', 'backlog', 'concluida')),
  priority text
    constraint tasks_priority_check check (priority in ('p1', 'p2', 'p3')),
  due_on date,
  postponed_count int not null default 0
    constraint tasks_postponed_count_check check (postponed_count >= 0),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_area_fkey foreign key (owner_id, area_id)
    references milife.areas (owner_id, id) on delete set null (area_id)
);

create index if not exists tasks_owner_status_idx on milife.tasks (owner_id, status);
create index if not exists tasks_owner_due_on_idx on milife.tasks (owner_id, due_on);
create index if not exists tasks_owner_priority_idx on milife.tasks (owner_id, priority);

-- --------------------------------------------------------------- inbox_items

create table if not exists milife.inbox_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  raw_text text not null
    constraint inbox_items_raw_text_check check (length(trim(raw_text)) > 0),
  area_id uuid,
  status text not null default 'pending'
    constraint inbox_items_status_check check (status in ('pending', 'triaged', 'archived')),
  triaged_kind text
    constraint inbox_items_triaged_kind_check check (triaged_kind in ('task', 'idea')),
  triaged_id uuid,
  created_at timestamptz not null default now(),
  triaged_at timestamptz,
  constraint inbox_items_area_fkey foreign key (owner_id, area_id)
    references milife.areas (owner_id, id) on delete set null (area_id)
);

create index if not exists inbox_items_owner_status_idx on milife.inbox_items (owner_id, status);

-- --------------------------------------------------------------------- ideas

create table if not exists milife.ideas (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  title text not null
    constraint ideas_title_check check (length(trim(title)) > 0),
  body text,
  area_id uuid,
  kind text not null default 'outro'
    constraint ideas_kind_check check (kind in ('produto', 'conteudo', 'carreira', 'estudo', 'outro')),
  status text not null default 'incubating'
    constraint ideas_status_check check (status in ('incubating', 'promoted', 'tasked', 'archived')),
  created_at timestamptz not null default now(),
  constraint ideas_area_fkey foreign key (owner_id, area_id)
    references milife.areas (owner_id, id) on delete set null (area_id)
);

create index if not exists ideas_owner_status_idx on milife.ideas (owner_id, status);

-- --------------------------------------------------------------- updated_at

create or replace function milife.set_updated_at()
returns trigger
language plpgsql
set search_path = milife, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists tasks_set_updated_at on milife.tasks;
create trigger tasks_set_updated_at
  before update on milife.tasks
  for each row execute function milife.set_updated_at();

-- ----------------------------------------------------------------------- RLS

alter table milife.profiles enable row level security;
alter table milife.allowed_emails enable row level security;
alter table milife.areas enable row level security;
alter table milife.tasks enable row level security;
alter table milife.inbox_items enable row level security;
alter table milife.ideas enable row level security;

drop policy if exists owner_all on milife.profiles;
create policy owner_all on milife.profiles
  for all to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists owner_all on milife.areas;
create policy owner_all on milife.areas
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.tasks;
create policy owner_all on milife.tasks
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.inbox_items;
create policy owner_all on milife.inbox_items
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.ideas;
create policy owner_all on milife.ideas
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- `allowed_emails` deliberately has NO policy: only service_role reads it.

-- -------------------------------------------------------------------- grants

-- Schema USAGE already exists on plataforma; keep the migration self-sufficient.
grant usage on schema milife to anon, authenticated, service_role;

revoke all on all tables in schema milife from public;
revoke all on all tables in schema milife from anon;
revoke all on all tables in schema milife from authenticated;

-- Owner tables: authenticated gets CRUD (RLS filters by owner). anon gets
-- SELECT only so RLS answers 0 rows instead of a permission error.
grant select, insert, update, delete on milife.profiles to authenticated;
grant select, insert, update, delete on milife.areas to authenticated;
grant select, insert, update, delete on milife.tasks to authenticated;
grant select, insert, update, delete on milife.inbox_items to authenticated;
grant select, insert, update, delete on milife.ideas to authenticated;

grant select on milife.profiles to anon;
grant select on milife.areas to anon;
grant select on milife.tasks to anon;
grant select on milife.inbox_items to anon;
grant select on milife.ideas to anon;

-- service_role bypasses RLS (admin client); allowed_emails is service-only.
grant all on all tables in schema milife to service_role;

revoke all on function milife.set_updated_at() from public;
grant execute on function milife.set_updated_at() to authenticated, service_role;
