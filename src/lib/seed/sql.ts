/**
 * Renders the demo dataset as an idempotent SQL script for the local Supabase
 * `milife` schema. Pure string builder: no I/O. `supabase/seed.sql` is the
 * generated artifact and `tests/unit/seed.test.ts` fails if it drifts.
 */
import {
  SEED_BASE_CREATED_AT,
  SEED_OWNER_PASSWORD,
  SEED_REVIEW_CREATED_AT,
  type SeedDataset,
} from "./dataset";
import { computeSeedInsights } from "./golden";

type Sql = string;

const NULL: Sql = "null";

function s(value: string | null | undefined): Sql {
  if (value === null || value === undefined) return NULL;
  return `'${value.replaceAll("'", "''")}'`;
}

function n(value: number | null | undefined): Sql {
  if (value === null || value === undefined) return NULL;
  return String(value);
}

function b(value: boolean): Sql {
  return value ? "true" : "false";
}

function ts(value: Date | null | undefined): Sql {
  if (value === null || value === undefined) return NULL;
  return s(value.toISOString());
}

function tsLiteral(value: string | null | undefined): Sql {
  return s(value ?? null);
}

function json(value: unknown): Sql {
  return `${s(JSON.stringify(value))}::jsonb`;
}

function insert(table: string, columns: string[], rows: Sql[][]): string {
  if (rows.length === 0) return "";
  const body = rows.map((row) => `  (${row.join(", ")})`).join(",\n");
  return `insert into milife.${table} (${columns.join(", ")}) values\n${body};\n`;
}

const CLEANUP_TABLES = [
  "achievements",
  "ai_messages",
  "audit_log",
  "daily_missions",
  "insights_snapshots",
  "milestones",
  "plans",
  "habit_logs",
  "habits",
  "reviews",
  "tasks",
  "areas",
  "ideas",
  "inbox_items",
  "skills",
  "experiences",
  "mcp_tokens",
  "xp_events",
] as const;

function ownerCleanup(dataset: SeedDataset): string {
  const owner = s(dataset.ownerId);
  const deletes = CLEANUP_TABLES.map(
    (table) => `delete from milife.${table} where owner_id = ${owner};`,
  ).join("\n");
  return `${deletes}
delete from milife.profiles where id = ${owner};
delete from auth.identities where user_id = ${owner};
delete from auth.users where id = ${owner};
`;
}

function ownerAuthInsert(dataset: SeedDataset): string {
  const owner = s(dataset.ownerId);
  const email = s(dataset.email);
  const createdAt = tsLiteral(SEED_BASE_CREATED_AT);
  const identityId = s(dataset.identityId);
  const identityData = s(
    JSON.stringify({ sub: dataset.ownerId, email: dataset.email, email_verified: true }),
  );
  return `-- Demo owner (local only): password login + magic link on ${dataset.email}.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  is_sso_user, is_anonymous
) values (
  '00000000-0000-0000-0000-000000000000',
  ${owner},
  'authenticated',
  'authenticated',
  ${email},
  extensions.crypt(${s(SEED_OWNER_PASSWORD)}, extensions.gen_salt('bf')),
  ${createdAt},
  '{"provider":"email","providers":["email"]}'::jsonb,
  ${s(JSON.stringify({ display_name: dataset.profile.displayName }))}::jsonb,
  ${createdAt},
  ${createdAt},
  '',
  '',
  '',
  '',
  false,
  false
);

insert into auth.identities (
  id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
) values (
  ${identityId},
  ${owner},
  ${owner},
  ${identityData}::jsonb,
  'email',
  ${createdAt},
  ${createdAt},
  ${createdAt}
);
`;
}

function profileInsert(dataset: SeedDataset): string {
  const profile = dataset.profile;
  return insert(
    "profiles",
    [
      "id",
      "display_name",
      "locale",
      "timezone",
      "streak_current",
      "streak_longest",
      "last_active_on",
      "created_at",
    ],
    [
      [
        s(profile.id),
        s(profile.displayName),
        s(profile.locale),
        s(profile.timezone),
        n(profile.streakCurrent),
        n(profile.streakLongest),
        s(profile.lastActiveOn),
        ts(profile.createdAt),
      ],
    ],
  );
}

function areaInsert(dataset: SeedDataset): string {
  return insert(
    "areas",
    [
      "id",
      "owner_id",
      "slug",
      "name_pt",
      "name_en",
      "intention_pt",
      "intention_en",
      "pulse",
      "sort",
      "created_at",
    ],
    dataset.areas.map((area) => [
      s(area.id),
      s(dataset.ownerId),
      s(area.slug),
      s(area.namePt),
      s(area.nameEn),
      s(area.intentionPt),
      s(area.intentionEn),
      s(area.pulse),
      n(area.sort),
      tsLiteral(SEED_BASE_CREATED_AT),
    ]),
  );
}

function taskInsert(dataset: SeedDataset): string {
  return insert(
    "tasks",
    [
      "id",
      "owner_id",
      "title",
      "notes",
      "area_id",
      "energy",
      "status",
      "priority",
      "due_on",
      "postponed_count",
      "completed_at",
      "created_at",
      "updated_at",
    ],
    dataset.tasks.map((task) => [
      s(task.id),
      s(dataset.ownerId),
      s(task.title),
      s(task.notes),
      s(task.areaId),
      s(task.energy),
      s(task.status),
      s(task.priority),
      s(task.dueOn),
      n(task.postponedCount),
      ts(task.completedAt),
      ts(task.createdAt),
      ts(task.updatedAt),
    ]),
  );
}

function inboxInsert(dataset: SeedDataset): string {
  return insert(
    "inbox_items",
    ["id", "owner_id", "raw_text", "area_id", "status", "created_at"],
    dataset.inboxItems.map((item) => [
      s(item.id),
      s(dataset.ownerId),
      s(item.rawText),
      s(item.areaId),
      s(item.status),
      ts(item.createdAt),
    ]),
  );
}

function ideaInsert(dataset: SeedDataset): string {
  return insert(
    "ideas",
    ["id", "owner_id", "title", "body", "area_id", "kind", "status", "created_at"],
    dataset.ideas.map((idea) => [
      s(idea.id),
      s(dataset.ownerId),
      s(idea.title),
      s(idea.body),
      s(idea.areaId),
      s(idea.kind),
      s(idea.status),
      ts(idea.createdAt),
    ]),
  );
}

function skillInsert(dataset: SeedDataset): string {
  return insert(
    "skills",
    ["id", "owner_id", "name", "level", "description", "evidence", "sort", "created_at"],
    dataset.skills.map((skill) => [
      s(skill.id),
      s(dataset.ownerId),
      s(skill.name),
      n(skill.level),
      s(skill.description),
      s(skill.evidence),
      n(skill.sort),
      tsLiteral(SEED_BASE_CREATED_AT),
    ]),
  );
}

function experienceInsert(dataset: SeedDataset): string {
  return insert(
    "experiences",
    [
      "id",
      "owner_id",
      "role",
      "company",
      "start_year",
      "end_year",
      "impact",
      "sort",
      "created_at",
    ],
    dataset.experiences.map((experience) => [
      s(experience.id),
      s(dataset.ownerId),
      s(experience.role),
      s(experience.company),
      n(experience.startYear),
      n(experience.endYear),
      s(experience.impact),
      n(experience.sort),
      tsLiteral(SEED_BASE_CREATED_AT),
    ]),
  );
}

function planInsert(dataset: SeedDataset): string {
  return insert(
    "plans",
    ["id", "owner_id", "title", "area_id", "horizon", "due_on", "status", "created_at"],
    dataset.plans.map((plan) => [
      s(plan.id),
      s(dataset.ownerId),
      s(plan.title),
      s(plan.areaId),
      s(plan.horizon),
      s(plan.dueOn),
      s(plan.status),
      tsLiteral(SEED_BASE_CREATED_AT),
    ]),
  );
}

function milestoneInsert(dataset: SeedDataset): string {
  return insert(
    "milestones",
    ["id", "plan_id", "owner_id", "title", "done", "done_at", "sort", "created_at"],
    dataset.milestones.map((milestone) => [
      s(milestone.id),
      s(milestone.planId),
      s(dataset.ownerId),
      s(milestone.title),
      b(milestone.done),
      ts(milestone.doneAt),
      n(milestone.sort),
      tsLiteral(SEED_BASE_CREATED_AT),
    ]),
  );
}

function habitInsert(dataset: SeedDataset): string {
  return insert(
    "habits",
    [
      "id",
      "owner_id",
      "name",
      "area_id",
      "cadence",
      "target_per_week",
      "active",
      "sort",
      "created_at",
    ],
    dataset.habits.map((habit) => [
      s(habit.id),
      s(dataset.ownerId),
      s(habit.name),
      s(habit.areaId),
      s(habit.cadence),
      n(habit.targetPerWeek),
      b(habit.active),
      n(habit.sort),
      tsLiteral(SEED_BASE_CREATED_AT),
    ]),
  );
}

function habitLogInsert(dataset: SeedDataset): string {
  return insert(
    "habit_logs",
    ["id", "owner_id", "habit_id", "on_date", "done", "created_at"],
    dataset.habitLogs.map((log) => [
      s(log.id),
      s(dataset.ownerId),
      s(log.habitId),
      s(log.onDate),
      b(log.done),
      ts(log.createdAt),
    ]),
  );
}

function reviewInsert(dataset: SeedDataset): string {
  const review = dataset.review;
  return insert(
    "reviews",
    [
      "id",
      "owner_id",
      "week_start",
      "advances",
      "blockers",
      "drops",
      "next_week",
      "ai_audit",
      "status",
      "completed_at",
      "created_at",
    ],
    [
      [
        s(review.id),
        s(dataset.ownerId),
        s(review.weekStart),
        json(review.advances),
        s(review.blockers),
        s(review.drops),
        s(review.nextWeek),
        s(review.aiAudit),
        s(review.status),
        ts(review.completedAt),
        tsLiteral(SEED_REVIEW_CREATED_AT),
      ],
    ],
  );
}

function xpEventInsert(dataset: SeedDataset): string {
  return insert(
    "xp_events",
    ["id", "owner_id", "kind", "points", "ref_id", "on_date", "created_at"],
    dataset.xpEvents.map((event) => [
      s(event.id),
      s(dataset.ownerId),
      s(event.kind),
      n(event.points),
      s(event.refId),
      s(event.onDate),
      ts(event.createdAt),
    ]),
  );
}

function insightsSnapshotInsert(dataset: SeedDataset): string {
  const metrics = computeSeedInsights(dataset);
  return insert(
    "insights_snapshots",
    ["id", "owner_id", "computed_on", "window_days", "metrics", "created_at"],
    [
      [
        s(dataset.snapshot.id),
        s(dataset.ownerId),
        s(dataset.snapshot.computedOn),
        n(dataset.snapshot.windowDays),
        json(metrics),
        ts(dataset.snapshot.createdAt),
      ],
    ],
  );
}

/**
 * Full idempotent seed script: wipes the demo owner (auth + every owned row)
 * and re-inserts the deterministic dataset inside one transaction.
 */
export function renderSeedSql(dataset: SeedDataset): string {
  return [
    "-- GENERATED by scripts/seed.ts --write-sql — do not edit by hand.",
    "-- Demo owner: demo@milife.local / milife-demo (local stack only).",
    "-- Content mirrors the Stitch design; the numbers are computed by the",
    "-- domain from these facts (see tests/unit/seed.test.ts + golden live test).",
    "-- Focus telemetry has no table in migrations 0001/0002; its weekly",
    "-- aggregate lives in insights_snapshots.metrics.focus (14h20m).",
    "",
    "set search_path = milife, public, extensions;",
    "",
    "begin;",
    "",
    ownerCleanup(dataset),
    ownerAuthInsert(dataset),
    profileInsert(dataset),
    areaInsert(dataset),
    taskInsert(dataset),
    inboxInsert(dataset),
    ideaInsert(dataset),
    skillInsert(dataset),
    experienceInsert(dataset),
    planInsert(dataset),
    milestoneInsert(dataset),
    habitInsert(dataset),
    habitLogInsert(dataset),
    reviewInsert(dataset),
    xpEventInsert(dataset),
    insightsSnapshotInsert(dataset),
    "commit;",
    "",
  ]
    .filter((chunk) => chunk.length > 0)
    .join("\n");
}
