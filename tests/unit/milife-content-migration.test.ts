import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL("../../supabase/migrations/0002_content.sql", import.meta.url),
);
const sql = readFileSync(migrationPath, "utf8");

const CONTENT_TABLES = [
  "plans",
  "milestones",
  "skills",
  "experiences",
  "habits",
  "habit_logs",
  "reviews",
  "xp_events",
  "achievements",
  "daily_missions",
  "ai_messages",
  "insights_snapshots",
  "mcp_tokens",
  "audit_log",
];

function countMatches(source: string, pattern: RegExp): number {
  return source.match(new RegExp(pattern.source, "g"))?.length ?? 0;
}

describe("migration 0002_content.sql", () => {
  it("creates the 14 content, telemetry, AI, gamification and MCP tables", () => {
    for (const table of CONTENT_TABLES) {
      expect(sql).toMatch(new RegExp(`create table if not exists milife\\.${table} \\(`));
    }
    expect(countMatches(sql, /create table if not exists milife\./)).toBe(14);
  });

  it("enables RLS with owner_all (owner_id = auth.uid()) on all 14 tables", () => {
    for (const table of CONTENT_TABLES) {
      expect(sql).toMatch(
        new RegExp(`alter table milife\\.${table} enable row level security;`),
      );
      expect(sql).toMatch(
        new RegExp(
          `on milife\\.${table}[\\s\\S]*?using \\(owner_id = auth\\.uid\\(\\)\\)[\\s\\S]*?with check \\(owner_id = auth\\.uid\\(\\)\\)`,
        ),
      );
    }
    expect(countMatches(sql, /create policy owner_all on milife\./)).toBe(14);
  });

  it("pins xp_events constraints (kind enum + positive points)", () => {
    expect(sql).toMatch(
      /constraint xp_events_kind_check\s+check \(kind in \('capture', 'triage', 'task_completed', 'habit_done',\s+'idea_promoted', 'mission_done', 'review_done', 'achievement'\)\)/,
    );
    expect(sql).toMatch(/constraint xp_events_points_check check \(points > 0\)/);
    expect(sql).toMatch(
      /create index if not exists xp_events_owner_date_idx\s+on milife\.xp_events \(owner_id, on_date\);/,
    );
  });

  it("pins mcp_tokens hash-only storage and scope constraints", () => {
    expect(sql).toMatch(
      /constraint mcp_tokens_token_hash_check check \(token_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/,
    );
    expect(sql).toMatch(/constraint mcp_tokens_token_hash_key unique \(token_hash\)/);
    expect(sql).toMatch(
      /constraint mcp_tokens_scopes_check\s+check \(cardinality\(scopes\) >= 1 and scopes <@ array\['read', 'write'\]::text\[\]\)/,
    );
    expect(sql).toMatch(/revoked_at timestamptz/);
    expect(sql).toMatch(/last_used_at timestamptz/);
  });

  it("pins audit_log idempotency partial unique index and token FK", () => {
    expect(sql).toMatch(
      /create unique index if not exists audit_log_token_idempotency_idx\s+on milife\.audit_log \(token_id, idempotency_key\)\s+where idempotency_key is not null;/,
    );
    expect(sql).toMatch(
      /constraint audit_log_token_fkey foreign key \(owner_id, token_id\)\s+references milife\.mcp_tokens \(owner_id, id\) on delete set null \(token_id\)/,
    );
  });

  it("declares status, cadence, level, uniqueness and cascade rules from the plan", () => {
    expect(sql).toMatch(
      /constraint plans_status_check check \(status in \('active', 'done', 'paused'\)\)/,
    );
    expect(sql).toMatch(
      /constraint milestones_plan_fkey foreign key \(owner_id, plan_id\)\s+references milife\.plans \(owner_id, id\) on delete cascade/,
    );
    expect(sql).toMatch(/constraint skills_level_check check \(level between 1 and 5\)/);
    expect(sql).toMatch(
      /constraint habits_cadence_check check \(cadence in \('daily', 'weekly'\)\)/,
    );
    expect(sql).toMatch(
      /constraint habit_logs_habit_date_key unique \(habit_id, on_date\)/,
    );
    expect(sql).toMatch(
      /constraint habit_logs_habit_fkey foreign key \(owner_id, habit_id\)\s+references milife\.habits \(owner_id, id\) on delete cascade/,
    );
    expect(sql).toMatch(
      /constraint reviews_status_check check \(status in \('draft', 'done'\)\)/,
    );
    expect(sql).toMatch(
      /constraint reviews_owner_week_key unique \(owner_id, week_start\)/,
    );
    expect(sql).toMatch(
      /constraint achievements_owner_code_key unique \(owner_id, code\)/,
    );
    expect(sql).toMatch(
      /constraint daily_missions_owner_date_key unique \(owner_id, on_date\)/,
    );
    expect(sql).toMatch(
      /constraint insights_snapshots_owner_day_window_key\s+unique \(owner_id, computed_on, window_days\)/,
    );
    expect(sql).toMatch(
      /constraint ai_messages_role_check check \(role in \('user', 'assistant'\)\)/,
    );
  });

  it("grants authenticated CRUD, anon SELECT-only and service_role all", () => {
    for (const table of CONTENT_TABLES) {
      expect(sql).toMatch(
        new RegExp(
          `grant select, insert, update, delete on milife\\.${table} to authenticated;`,
        ),
      );
      expect(sql).toMatch(new RegExp(`grant select on milife\\.${table} to anon;`));
    }
    expect(sql).toMatch(/grant all on all tables in schema milife to service_role;/);
  });
});
