import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL("../../supabase/migrations/0001_core.sql", import.meta.url),
);
const sql = readFileSync(migrationPath, "utf8");

const CORE_TABLES = [
  "profiles",
  "allowed_emails",
  "areas",
  "tasks",
  "inbox_items",
  "ideas",
];
const OWNER_TABLES = ["profiles", "areas", "tasks", "inbox_items", "ideas"];

function countMatches(source: string, pattern: RegExp): number {
  return source.match(new RegExp(pattern.source, "g"))?.length ?? 0;
}

describe("migration 0001_core.sql", () => {
  it("targets the milife schema and creates the 6 core tables", () => {
    expect(sql).toMatch(/create schema if not exists milife;/);
    expect(sql).toMatch(/set search_path = milife, public;/);
    for (const table of CORE_TABLES) {
      expect(sql).toMatch(new RegExp(`create table if not exists milife\\.${table} \\(`));
    }
  });

  it("enables RLS on all 6 tables with exactly 5 owner_all policies", () => {
    for (const table of CORE_TABLES) {
      expect(sql).toMatch(
        new RegExp(`alter table milife\\.${table} enable row level security;`),
      );
    }
    expect(countMatches(sql, /create policy owner_all on milife\./)).toBe(5);
    for (const table of OWNER_TABLES) {
      expect(sql).toMatch(new RegExp(`create policy owner_all on milife\\.${table}`));
    }
    // allowed_emails intentionally has no policy (service_role only).
    expect(sql).not.toMatch(/create policy .* on milife\.allowed_emails/);
  });

  it("pins the single-user owner predicate to auth.uid()", () => {
    expect(sql).toMatch(
      /on milife\.profiles[\s\S]*?using \(id = auth\.uid\(\)\)[\s\S]*?with check \(id = auth\.uid\(\)\)/,
    );
    for (const table of OWNER_TABLES.filter((t) => t !== "profiles")) {
      expect(sql).toMatch(
        new RegExp(
          `on milife\\.${table}[\\s\\S]*?using \\(owner_id = auth\\.uid\\(\\)\\)[\\s\\S]*?with check \\(owner_id = auth\\.uid\\(\\)\\)`,
        ),
      );
    }
  });

  it("declares CHECK constraints for status, energy, priority, pulse, locale and kinds", () => {
    expect(sql).toMatch(
      /constraint tasks_status_check\s+check \(status in \('foco', 'adiada', 'pendente', 'backlog', 'concluida'\)\)/,
    );
    expect(sql).toMatch(
      /constraint tasks_energy_check check \(energy in \('alta', 'media', 'baixa'\)\)/,
    );
    expect(sql).toMatch(
      /constraint tasks_priority_check check \(priority in \('p1', 'p2', 'p3'\)\)/,
    );
    expect(sql).toMatch(
      /constraint areas_pulse_check check \(pulse in \('em_alta', 'atencao', 'estavel'\)\)/,
    );
    expect(sql).toMatch(
      /constraint profiles_locale_check check \(locale in \('pt-BR', 'en-US'\)\)/,
    );
    expect(sql).toMatch(
      /constraint inbox_items_status_check check \(status in \('pending', 'triaged', 'archived'\)\)/,
    );
    expect(sql).toMatch(
      /constraint inbox_items_triaged_kind_check check \(triaged_kind in \('task', 'idea'\)\)/,
    );
    expect(sql).toMatch(
      /constraint ideas_kind_check check \(kind in \('produto', 'conteudo', 'carreira', 'estudo', 'outro'\)\)/,
    );
    expect(sql).toMatch(
      /constraint ideas_status_check check \(status in \('incubating', 'promoted', 'tasked', 'archived'\)\)/,
    );
  });

  it("creates the required indexes, updated_at trigger and grants", () => {
    expect(sql).toMatch(
      /create index if not exists tasks_owner_status_idx on milife\.tasks \(owner_id, status\);/,
    );
    expect(sql).toMatch(
      /create index if not exists tasks_owner_due_on_idx on milife\.tasks \(owner_id, due_on\);/,
    );
    expect(sql).toMatch(
      /create index if not exists inbox_items_owner_status_idx on milife\.inbox_items \(owner_id, status\);/,
    );
    expect(sql).toMatch(
      /create index if not exists ideas_owner_status_idx on milife\.ideas \(owner_id, status\);/,
    );
    expect(sql).toMatch(/create trigger tasks_set_updated_at/);
    expect(sql).toMatch(/grant select on milife\.tasks to anon;/);
    expect(sql).toMatch(
      /grant select, insert, update, delete on milife\.tasks to authenticated;/,
    );
    expect(sql).toMatch(/grant all on all tables in schema milife to service_role;/);
    expect(sql).not.toMatch(
      /grant .* on milife\.allowed_emails to (anon|authenticated);/,
    );
  });
});
