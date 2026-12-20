#!/usr/bin/env tsx
/**
 * Demo seed for milife (Stitch-faithful).
 *
 *   pnpm seed            apply the seed to the local Supabase stack (docker)
 *   pnpm seed:write      regenerate `supabase/seed.sql` from the fixtures
 *   tsx scripts/seed.ts --emit-sql   print the SQL to stdout
 *
 * The SQL is deterministic and idempotent: it deletes and re-inserts the demo
 * owner (`demo@milife.local`) inside one transaction. The script verifies the
 * row counts after applying and exits non-zero with a plain answer on failure.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildSeedDataset,
  DEMO_OWNER_ID,
  SEED_OWNER_EMAIL,
} from "../src/lib/seed/dataset";
import { renderSeedSql } from "../src/lib/seed/sql";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SEED_SQL_PATH = resolve(REPO_ROOT, "supabase/seed.sql");
const DB_CONTAINER = process.env.MILIFE_DB_CONTAINER ?? "supabase_db_milife";

function fail(message: string): never {
  console.error(`seed failed: ${message}`);
  process.exit(1);
}

function runDocker(args: string[], input?: string) {
  const result = spawnSync("docker", args, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    input,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) {
    fail(
      result.error.message.includes("ENOENT")
        ? "docker is not installed or not on PATH"
        : result.error.message,
    );
  }
  return result;
}

function buildVerificationQuery(ownerId: string): string {
  const owner = `'${ownerId}'`;
  const count = (table: string, where = "") =>
    `(select count(*) from milife.${table} where owner_id = ${owner}${where})`;
  return [
    "select jsonb_build_object(",
    `'areas', ${count("areas")},`,
    `'active_tasks', ${count("tasks", " and status <> 'concluida'")},`,
    `'completed_tasks', ${count("tasks", " and status = 'concluida'")},`,
    `'inbox_pending', ${count("inbox_items", " and status = 'pending'")},`,
    `'ideas', ${count("ideas")},`,
    `'skills', ${count("skills")},`,
    `'experiences', ${count("experiences")},`,
    `'plans', ${count("plans")},`,
    `'milestones', ${count("milestones")},`,
    `'habits', ${count("habits")},`,
    `'habit_logs', ${count("habit_logs")},`,
    `'reviews', ${count("reviews")},`,
    `'xp_events', ${count("xp_events")},`,
    `'insights_snapshots', ${count("insights_snapshots")},`,
    `'profile_ok', (select count(*) from milife.profiles where id = ${owner})`,
    ")::text;",
  ].join("\n");
}

function applySeed(): void {
  const dataset = buildSeedDataset(DEMO_OWNER_ID);
  const sql = renderSeedSql(dataset);

  const inspect = runDocker(["inspect", "-f", "{{.State.Running}}", DB_CONTAINER]);
  if (inspect.status !== 0) {
    fail(
      `local database container '${DB_CONTAINER}' not found — start the stack with \`supabase start\` (override with MILIFE_DB_CONTAINER)`,
    );
  }
  if (inspect.stdout.trim() !== "true") {
    fail(
      `container '${DB_CONTAINER}' is not running — start the stack with \`supabase start\``,
    );
  }

  const applied = runDocker(
    [
      "exec",
      "-i",
      DB_CONTAINER,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-X",
      "-q",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    sql,
  );
  if (applied.status !== 0) {
    fail(`psql rejected the seed: ${(applied.stderr || applied.stdout).trim()}`);
  }

  const verified = runDocker([
    "exec",
    "-i",
    DB_CONTAINER,
    "psql",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-X",
    "-tA",
    "-c",
    buildVerificationQuery(DEMO_OWNER_ID),
  ]);
  if (verified.status !== 0) {
    fail(`verification query failed: ${(verified.stderr || verified.stdout).trim()}`);
  }

  const actual = JSON.parse(verified.stdout.trim()) as Record<string, number>;
  const expected: Record<string, number> = {
    areas: dataset.areas.length,
    active_tasks: dataset.tasks.filter((task) => task.status !== "concluida").length,
    completed_tasks: dataset.tasks.filter((task) => task.status === "concluida").length,
    inbox_pending: dataset.inboxItems.filter((item) => item.status === "pending").length,
    ideas: dataset.ideas.length,
    skills: dataset.skills.length,
    experiences: dataset.experiences.length,
    plans: dataset.plans.length,
    milestones: dataset.milestones.length,
    habits: dataset.habits.length,
    habit_logs: dataset.habitLogs.length,
    reviews: 1,
    xp_events: dataset.xpEvents.length,
    insights_snapshots: 1,
    profile_ok: 1,
  };
  const mismatches = Object.entries(expected).filter(
    ([key, value]) => actual[key] !== value,
  );
  if (mismatches.length > 0) {
    const detail = mismatches
      .map(([key, value]) => `${key}: expected ${value}, got ${actual[key] ?? "missing"}`)
      .join("; ");
    fail(`row counts diverged after apply — ${detail}`);
  }

  const summary = Object.entries(actual)
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");
  console.log(`seed ok ${SEED_OWNER_EMAIL} (${DEMO_OWNER_ID}) ${summary}`);
}

function writeSeedSql(): void {
  const dataset = buildSeedDataset(DEMO_OWNER_ID);
  const sql = renderSeedSql(dataset);
  writeFileSync(SEED_SQL_PATH, sql, "utf8");
  console.log(`wrote supabase/seed.sql (${Buffer.byteLength(sql, "utf8")} bytes)`);
}

const args = new Set(process.argv.slice(2));
if (args.has("--emit-sql")) {
  process.stdout.write(renderSeedSql(buildSeedDataset(DEMO_OWNER_ID)));
} else if (args.has("--write-sql")) {
  writeSeedSql();
} else {
  applySeed();
}
