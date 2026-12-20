-- TASK-4.1 — Migration 0002: milife content, telemetry, AI, gamification and MCP.
--
-- 14 tables in schema `milife`: plans, milestones, skills, experiences, habits,
-- habit_logs, reviews, xp_events, achievements, daily_missions, ai_messages,
-- insights_snapshots, mcp_tokens, audit_log.
--
-- Every table has RLS enabled with the single-user policy `owner_all`
-- (owner_id = auth.uid()). Same-owner composite FKs prevent cross-tenant refs.
-- mcp_tokens stores only the sha256 hex digest of a token, never the token.
-- Idempotent: safe to re-run.

set search_path = milife, public;

-- --------------------------------------------------------------------- plans

create table if not exists milife.plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  title text not null
    constraint plans_title_check check (length(trim(title)) > 0),
  area_id uuid,
  horizon text,
  due_on date,
  status text not null default 'active'
    constraint plans_status_check check (status in ('active', 'done', 'paused')),
  created_at timestamptz not null default now(),
  constraint plans_owner_id_key unique (owner_id, id),
  constraint plans_area_fkey foreign key (owner_id, area_id)
    references milife.areas (owner_id, id) on delete set null (area_id)
);

create index if not exists plans_owner_status_idx on milife.plans (owner_id, status);

-- ---------------------------------------------------------------- milestones

create table if not exists milife.milestones (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null,
  owner_id uuid not null default auth.uid(),
  title text not null
    constraint milestones_title_check check (length(trim(title)) > 0),
  done boolean not null default false,
  done_at timestamptz,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  constraint milestones_plan_fkey foreign key (owner_id, plan_id)
    references milife.plans (owner_id, id) on delete cascade
);

create index if not exists milestones_owner_plan_idx
  on milife.milestones (owner_id, plan_id, sort);

-- -------------------------------------------------------------------- skills

create table if not exists milife.skills (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  name text not null
    constraint skills_name_check check (length(trim(name)) > 0),
  level smallint not null default 1
    constraint skills_level_check check (level between 1 and 5),
  description text,
  evidence text,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists skills_owner_sort_idx on milife.skills (owner_id, sort);

-- --------------------------------------------------------------- experiences

create table if not exists milife.experiences (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  role text not null
    constraint experiences_role_check check (length(trim(role)) > 0),
  company text not null
    constraint experiences_company_check check (length(trim(company)) > 0),
  start_year int not null
    constraint experiences_start_year_check check (start_year between 1950 and 2100),
  end_year int,
  impact text,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  constraint experiences_end_year_check
    check (end_year is null or (end_year between start_year and 2100))
);

create index if not exists experiences_owner_sort_idx
  on milife.experiences (owner_id, sort);

-- -------------------------------------------------------------------- habits

create table if not exists milife.habits (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  name text not null
    constraint habits_name_check check (length(trim(name)) > 0),
  area_id uuid,
  cadence text not null default 'daily'
    constraint habits_cadence_check check (cadence in ('daily', 'weekly')),
  target_per_week int not null default 7
    constraint habits_target_per_week_check check (target_per_week between 1 and 7),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  constraint habits_owner_id_key unique (owner_id, id),
  constraint habits_area_fkey foreign key (owner_id, area_id)
    references milife.areas (owner_id, id) on delete set null (area_id)
);

create index if not exists habits_owner_active_idx on milife.habits (owner_id, active);

-- ---------------------------------------------------------------- habit_logs

create table if not exists milife.habit_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  habit_id uuid not null,
  on_date date not null default current_date,
  done boolean not null default true,
  created_at timestamptz not null default now(),
  constraint habit_logs_habit_date_key unique (habit_id, on_date),
  constraint habit_logs_habit_fkey foreign key (owner_id, habit_id)
    references milife.habits (owner_id, id) on delete cascade
);

create index if not exists habit_logs_owner_date_idx
  on milife.habit_logs (owner_id, on_date);

-- ------------------------------------------------------------------- reviews

create table if not exists milife.reviews (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  week_start date not null,
  advances jsonb not null default '[]'
    constraint reviews_advances_check check (jsonb_typeof(advances) = 'array'),
  blockers text,
  drops text,
  next_week text,
  ai_audit text,
  status text not null default 'draft'
    constraint reviews_status_check check (status in ('draft', 'done')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint reviews_owner_week_key unique (owner_id, week_start)
);

-- ----------------------------------------------------------------- xp_events

create table if not exists milife.xp_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  kind text not null
    constraint xp_events_kind_check
      check (kind in ('capture', 'triage', 'task_completed', 'habit_done',
                      'idea_promoted', 'mission_done', 'review_done', 'achievement')),
  points int not null
    constraint xp_events_points_check check (points > 0),
  ref_id uuid,
  on_date date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists xp_events_owner_date_idx
  on milife.xp_events (owner_id, on_date);

create index if not exists xp_events_owner_kind_idx
  on milife.xp_events (owner_id, kind);

-- --------------------------------------------------------------- achievements

create table if not exists milife.achievements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  code text not null
    constraint achievements_code_check check (length(trim(code)) > 0),
  unlocked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint achievements_owner_code_key unique (owner_id, code)
);

-- -------------------------------------------------------------- daily_missions

create table if not exists milife.daily_missions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  on_date date not null default current_date,
  code text not null
    constraint daily_missions_code_check check (length(trim(code)) > 0),
  title text not null
    constraint daily_missions_title_check check (length(trim(title)) > 0),
  xp int not null default 0
    constraint daily_missions_xp_check check (xp >= 0),
  done boolean not null default false,
  created_at timestamptz not null default now(),
  constraint daily_missions_owner_date_key unique (owner_id, on_date)
);

-- ---------------------------------------------------------------- ai_messages

create table if not exists milife.ai_messages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  role text not null
    constraint ai_messages_role_check check (role in ('user', 'assistant')),
  content text not null,
  context jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ai_messages_owner_created_idx
  on milife.ai_messages (owner_id, created_at);

-- ---------------------------------------------------------- insights_snapshots

create table if not exists milife.insights_snapshots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  computed_on date not null default current_date,
  window_days int not null default 30
    constraint insights_snapshots_window_days_check check (window_days > 0),
  metrics jsonb not null default '{}'
    constraint insights_snapshots_metrics_check check (jsonb_typeof(metrics) = 'object'),
  created_at timestamptz not null default now(),
  constraint insights_snapshots_owner_day_window_key
    unique (owner_id, computed_on, window_days)
);

-- ----------------------------------------------------------------- mcp_tokens

create table if not exists milife.mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  name text not null
    constraint mcp_tokens_name_check check (length(trim(name)) > 0),
  -- sha256 hex digest only: 64 lowercase hex chars. The raw token is never stored.
  token_hash text not null
    constraint mcp_tokens_token_hash_check check (token_hash ~ '^[0-9a-f]{64}$'),
  scopes text[] not null default array['read']::text[]
    constraint mcp_tokens_scopes_check
      check (cardinality(scopes) >= 1 and scopes <@ array['read', 'write']::text[]),
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  constraint mcp_tokens_token_hash_key unique (token_hash),
  constraint mcp_tokens_owner_id_key unique (owner_id, id)
);

create index if not exists mcp_tokens_owner_idx on milife.mcp_tokens (owner_id);

-- ------------------------------------------------------------------ audit_log

create table if not exists milife.audit_log (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  tool text not null
    constraint audit_log_tool_check check (length(trim(tool)) > 0),
  params jsonb not null default '{}',
  result jsonb not null default '{}',
  token_id uuid,
  idempotency_key text
    constraint audit_log_idempotency_key_check
      check (idempotency_key is null or length(trim(idempotency_key)) > 0),
  created_at timestamptz not null default now(),
  constraint audit_log_token_fkey foreign key (owner_id, token_id)
    references milife.mcp_tokens (owner_id, id) on delete set null (token_id)
);

create index if not exists audit_log_owner_created_idx
  on milife.audit_log (owner_id, created_at);

create unique index if not exists audit_log_token_idempotency_idx
  on milife.audit_log (token_id, idempotency_key)
  where idempotency_key is not null;

-- ----------------------------------------------------------------------- RLS

alter table milife.plans enable row level security;
alter table milife.milestones enable row level security;
alter table milife.skills enable row level security;
alter table milife.experiences enable row level security;
alter table milife.habits enable row level security;
alter table milife.habit_logs enable row level security;
alter table milife.reviews enable row level security;
alter table milife.xp_events enable row level security;
alter table milife.achievements enable row level security;
alter table milife.daily_missions enable row level security;
alter table milife.ai_messages enable row level security;
alter table milife.insights_snapshots enable row level security;
alter table milife.mcp_tokens enable row level security;
alter table milife.audit_log enable row level security;

drop policy if exists owner_all on milife.plans;
create policy owner_all on milife.plans
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.milestones;
create policy owner_all on milife.milestones
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.skills;
create policy owner_all on milife.skills
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.experiences;
create policy owner_all on milife.experiences
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.habits;
create policy owner_all on milife.habits
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.habit_logs;
create policy owner_all on milife.habit_logs
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.reviews;
create policy owner_all on milife.reviews
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.xp_events;
create policy owner_all on milife.xp_events
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.achievements;
create policy owner_all on milife.achievements
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.daily_missions;
create policy owner_all on milife.daily_missions
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.ai_messages;
create policy owner_all on milife.ai_messages
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.insights_snapshots;
create policy owner_all on milife.insights_snapshots
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.mcp_tokens;
create policy owner_all on milife.mcp_tokens
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists owner_all on milife.audit_log;
create policy owner_all on milife.audit_log
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- -------------------------------------------------------------------- grants

-- Owner tables: authenticated gets CRUD (RLS filters by owner). anon gets
-- SELECT only so RLS answers 0 rows instead of a permission error.
grant select, insert, update, delete on milife.plans to authenticated;
grant select, insert, update, delete on milife.milestones to authenticated;
grant select, insert, update, delete on milife.skills to authenticated;
grant select, insert, update, delete on milife.experiences to authenticated;
grant select, insert, update, delete on milife.habits to authenticated;
grant select, insert, update, delete on milife.habit_logs to authenticated;
grant select, insert, update, delete on milife.reviews to authenticated;
grant select, insert, update, delete on milife.xp_events to authenticated;
grant select, insert, update, delete on milife.achievements to authenticated;
grant select, insert, update, delete on milife.daily_missions to authenticated;
grant select, insert, update, delete on milife.ai_messages to authenticated;
grant select, insert, update, delete on milife.insights_snapshots to authenticated;
grant select, insert, update, delete on milife.mcp_tokens to authenticated;
grant select, insert, update, delete on milife.audit_log to authenticated;

grant select on milife.plans to anon;
grant select on milife.milestones to anon;
grant select on milife.skills to anon;
grant select on milife.experiences to anon;
grant select on milife.habits to anon;
grant select on milife.habit_logs to anon;
grant select on milife.reviews to anon;
grant select on milife.xp_events to anon;
grant select on milife.achievements to anon;
grant select on milife.daily_missions to anon;
grant select on milife.ai_messages to anon;
grant select on milife.insights_snapshots to anon;
grant select on milife.mcp_tokens to anon;
grant select on milife.audit_log to anon;

grant all on all tables in schema milife to service_role;
