import { describe, expect, it } from "vitest";
import {
  SupabaseAdapterError,
  unwrap,
  unwrapList,
  unwrapMaybe,
} from "@/lib/adapters/supabase/errors";
import {
  aiMessageFromRow,
  areaFromRow,
  areaToRow,
  auditEntryFromRow,
  dailyMissionFromRow,
  experienceFromRow,
  habitFromRow,
  habitToRow,
  ideaFromRow,
  inboxFromRow,
  inboxToRow,
  mcpTokenFromRow,
  milestoneFromRow,
  milestoneToRow,
  planFromRow,
  planToRow,
  reviewFromRow,
  reviewToRow,
  skillFromRow,
  taskFromRow,
  taskToRow,
  xpEventFromRow,
} from "@/lib/adapters/supabase/mappers";

const NOW = "2026-12-20T12:00:00.000Z";

describe("supabase adapters · row mappers", () => {
  it("round-trips a task row including dates and nullable fields", () => {
    const row = {
      id: "t1",
      owner_id: "o1",
      title: "Estudar SQL",
      notes: null,
      area_id: "a1",
      energy: "alta" as const,
      status: "foco" as const,
      priority: "p1" as const,
      due_on: "2026-12-20",
      postponed_count: 2,
      completed_at: null,
      created_at: NOW,
      updated_at: NOW,
    };
    const task = taskFromRow(row);
    expect(task.dueOn).toBe("2026-12-20");
    expect(task.createdAt.toISOString()).toBe(NOW);
    expect(task.completedAt).toBeNull();
    expect(taskToRow(task)).toEqual(row);
  });

  it("round-trips area, idea, inbox and plan rows", () => {
    const area = areaFromRow({
      id: "a1",
      owner_id: "o1",
      parent_id: null,
      slug: "estudos",
      name_pt: "Estudos",
      name_en: "Studies",
      intention_pt: null,
      intention_en: "Grow",
      pulse: "em_alta",
      sort: 1,
    });
    expect(area.intentionPt).toBe("");
    expect(areaToRow(area).intention_pt).toBe("");

    const idea = ideaFromRow({
      id: "i1",
      owner_id: "o1",
      title: "Ideia",
      body: null,
      area_id: null,
      kind: "produto",
      status: "incubating",
      created_at: NOW,
    });
    expect(idea.body).toBe("");
    expect(idea.areaId).toBeNull();

    const inbox = inboxFromRow({
      id: "n1",
      owner_id: "o1",
      raw_text: "Capturar algo",
      area_id: null,
      status: "pending",
      triaged_kind: null,
      triaged_id: null,
      created_at: NOW,
      triaged_at: null,
    });
    expect(inbox.triagedAt).toBeNull();
    expect(inboxToRow(inbox).status).toBe("pending");

    const plan = planFromRow({
      id: "p1",
      owner_id: "o1",
      title: "Plano",
      area_id: "a1",
      horizon: "3 meses",
      due_on: null,
      status: "active",
    });
    expect(planToRow(plan).area_id).toBe("a1");
  });

  it("round-trips milestone, skill, experience, habit and review rows", () => {
    const milestone = milestoneFromRow({
      id: "m1",
      plan_id: "p1",
      owner_id: "o1",
      title: "Marco",
      done: true,
      done_at: NOW,
      sort: 2,
    });
    expect(milestone.doneAt?.toISOString()).toBe(NOW);
    expect(milestoneToRow(milestone).done_at).toBe(NOW);

    const skill = skillFromRow({
      id: "s1",
      owner_id: "o1",
      name: "SQL",
      level: 3,
      description: null,
      evidence: null,
      sort: 1,
    });
    expect(skill.evidence).toBe("");

    const experience = experienceFromRow({
      id: "e1",
      owner_id: "o1",
      role: "Engineer",
      company: "Acme",
      start_year: 2022,
      end_year: null,
      impact: null,
      sort: 1,
    });
    expect(experience.impact).toBe("");

    const habit = habitFromRow({
      id: "h1",
      owner_id: "o1",
      name: "Ler",
      area_id: "a1",
      cadence: "weekly",
      target_per_week: 3,
      active: true,
      sort: 0,
    });
    expect(habit.targetPerWeek).toBe(3);
    expect(habitToRow(habit).area_id).toBe("a1");

    const review = reviewFromRow({
      id: "r1",
      owner_id: "o1",
      week_start: "2026-12-14",
      advances: ["Avancei X", "Avancei Y"],
      blockers: null,
      drops: null,
      next_week: null,
      ai_audit: null,
      status: "done",
      completed_at: NOW,
    });
    expect(review.advances).toEqual(["Avancei X", "Avancei Y"]);
    expect(review.blockers).toBe("");
    expect(reviewToRow(review).week_start).toBe("2026-12-14");
  });

  it("maps telemetry, AI and MCP rows", () => {
    const event = xpEventFromRow({
      id: "x1",
      owner_id: "o1",
      kind: "habit_done",
      points: 5,
      ref_id: null,
      on_date: "2026-12-20",
      created_at: NOW,
    });
    expect(event.kind).toBe("habit_done");

    const mission = dailyMissionFromRow({
      owner_id: "o1",
      on_date: "2026-12-20",
      code: "log_habit",
      title: "Registre 1 hábito",
      xp: 20,
      done: true,
    });
    expect(mission.done).toBe(true);

    const message = aiMessageFromRow({
      id: "ai1",
      owner_id: "o1",
      role: "assistant",
      content: "Olá",
      context: null,
      created_at: NOW,
    });
    expect(message.role).toBe("assistant");

    const token = mcpTokenFromRow({
      id: "k1",
      owner_id: "o1",
      name: "cli",
      token_hash: "a".repeat(64),
      scopes: ["read", "write"],
      revoked_at: null,
      last_used_at: null,
      created_at: NOW,
    });
    expect(token.scopes).toEqual(["read", "write"]);

    const audit = auditEntryFromRow({
      id: "u1",
      owner_id: "o1",
      tool: "tasks.list",
      params: {},
      result: {},
      result_summary: { ok: true },
      token_id: "k1",
      idempotency_key: "idem-1",
      request_hash: "b".repeat(64),
      dry_run: false,
      created_at: NOW,
    });
    expect(audit.idempotencyKey).toBe("idem-1");
    expect(audit.requestHash).toBe("b".repeat(64));
    expect(audit.resultSummary).toEqual({ ok: true });
    expect(audit.dryRun).toBe(false);
  });
});

describe("supabase adapters · error helpers", () => {
  const error = { message: "permission denied", code: "42501" };

  it("throws SupabaseAdapterError with table, operation and code", () => {
    expect(() => unwrapList({ data: [], error }, "tasks", "list")).toThrowError(
      SupabaseAdapterError,
    );
    try {
      unwrap({ data: null, error }, "tasks", "create");
      expect.unreachable();
    } catch (caught) {
      expect(caught).toBeInstanceOf(SupabaseAdapterError);
      const adapterError = caught as SupabaseAdapterError;
      expect(adapterError.table).toBe("tasks");
      expect(adapterError.operation).toBe("create");
      expect(adapterError.code).toBe("42501");
    }
  });

  it("returns null for maybe-single and [] for null lists", () => {
    expect(unwrapMaybe({ data: null, error: null }, "tasks", "findById")).toBeNull();
    expect(unwrapList({ data: null, error: null }, "tasks", "list")).toEqual([]);
    expect(() => unwrap({ data: null, error: null }, "tasks", "create")).toThrow(
      SupabaseAdapterError,
    );
  });
});
