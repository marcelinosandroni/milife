import { describe, expect, it } from "vitest";
import {
  createMilestone,
  createPlan,
  type Milestone,
  type Plan,
  planDelayDays,
  planProgress,
  planSummary,
  setMilestoneDone,
  sortMilestones,
  toggleMilestone,
} from "@/lib/domain/plans";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const AREA_ID = "00000000-0000-4000-8000-000000000002";
const PLAN_ID = "00000000-0000-4000-8000-000000000040";
const TODAY = "2026-12-20";
const NOW = new Date("2026-12-20T13:00:00.000Z");

function makePlan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: PLAN_ID,
    ownerId: OWNER_ID,
    title: "Arquitetura Multi-Região em Produção",
    areaId: AREA_ID,
    horizon: "Q4 2026",
    dueOn: "2026-12-31",
    status: "active",
    ...overrides,
  };
}

function makeMilestone(overrides: Partial<Milestone> = {}): Milestone {
  return {
    id: "00000000-0000-4000-8000-000000000050",
    planId: PLAN_ID,
    ownerId: OWNER_ID,
    title: "Benchmark de replicação",
    done: false,
    doneAt: null,
    sort: 0,
    ...overrides,
  };
}

describe("createPlan", () => {
  it("trims title and horizon and defaults to active", () => {
    const result = createPlan({
      id: PLAN_ID,
      ownerId: OWNER_ID,
      title: "  Reserva Internacional  ",
      areaId: AREA_ID,
      horizon: "  Q1 2027 ",
      dueOn: "2027-01-15",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        id: PLAN_ID,
        ownerId: OWNER_ID,
        title: "Reserva Internacional",
        areaId: AREA_ID,
        horizon: "Q1 2027",
        dueOn: "2027-01-15",
        status: "active",
      },
    });
  });

  it("rejects an empty title, empty horizon and invalid due date", () => {
    const base = {
      id: PLAN_ID,
      ownerId: OWNER_ID,
      title: "Plano",
      areaId: AREA_ID,
      horizon: "Q4 2026",
    };
    expect(createPlan({ ...base, title: "  " })).toEqual({
      ok: false,
      error: { code: "title_required" },
    });
    expect(createPlan({ ...base, horizon: " " })).toEqual({
      ok: false,
      error: { code: "horizon_required" },
    });
    expect(createPlan({ ...base, dueOn: "2026-02-30" })).toEqual({
      ok: false,
      error: { code: "invalid_due_on", dueOn: "2026-02-30" },
    });
  });
});

describe("createMilestone", () => {
  it("trims the title and defaults to pending with sort 0", () => {
    const result = createMilestone({
      id: "m1",
      planId: PLAN_ID,
      ownerId: OWNER_ID,
      title: "  Fechar RFC  ",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        id: "m1",
        planId: PLAN_ID,
        ownerId: OWNER_ID,
        title: "Fechar RFC",
        done: false,
        doneAt: null,
        sort: 0,
      },
    });
  });

  it("keeps doneAt only when the milestone starts done", () => {
    const doneAt = new Date("2026-12-18T12:00:00.000Z");
    const done = createMilestone({
      id: "m2",
      planId: PLAN_ID,
      ownerId: OWNER_ID,
      title: "Simulação de failover",
      done: true,
      doneAt,
      sort: 2,
    });
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.value.done).toBe(true);
    expect(done.value.doneAt).toEqual(doneAt);
    expect(done.value.sort).toBe(2);

    const pending = createMilestone({
      id: "m3",
      planId: PLAN_ID,
      ownerId: OWNER_ID,
      title: "Rollout",
      done: false,
      doneAt,
    });
    expect(pending.ok).toBe(true);
    if (!pending.ok) return;
    expect(pending.value.doneAt).toBeNull();
  });

  it("rejects an empty title", () => {
    const result = createMilestone({
      id: "m4",
      planId: PLAN_ID,
      ownerId: OWNER_ID,
      title: "   ",
    });
    expect(result).toEqual({ ok: false, error: { code: "title_required" } });
  });
});

describe("planProgress", () => {
  it("is done over total: 3 of 4 equals 75%", () => {
    const milestones = [
      makeMilestone({ id: "m1", done: true }),
      makeMilestone({ id: "m2", done: true }),
      makeMilestone({ id: "m3", done: true }),
      makeMilestone({ id: "m4", done: false }),
    ];
    expect(planProgress(milestones)).toEqual({ total: 4, done: 3, percent: 75 });
  });

  it("returns 0% when there are no milestones", () => {
    expect(planProgress([])).toEqual({ total: 0, done: 0, percent: 0 });
  });

  it("rounds to the nearest percent (1 of 3 is 33%)", () => {
    const milestones = [
      makeMilestone({ id: "m1", done: true }),
      makeMilestone({ id: "m2" }),
      makeMilestone({ id: "m3" }),
    ];
    expect(planProgress(milestones)).toEqual({ total: 3, done: 1, percent: 33 });
  });

  it("never exceeds 100% when every milestone is done", () => {
    const milestones = [
      makeMilestone({ id: "m1", done: true }),
      makeMilestone({ id: "m2", done: true }),
      makeMilestone({ id: "m3", done: true }),
      makeMilestone({ id: "m4", done: true }),
    ];
    const progress = planProgress(milestones);
    expect(progress).toEqual({ total: 4, done: 4, percent: 100 });
    expect(progress.percent).toBeLessThanOrEqual(100);
  });
});

describe("toggleMilestone", () => {
  it("checks a milestone, stamps doneAt and recalculates progress", () => {
    const milestones = [
      makeMilestone({ id: "m1", done: true, sort: 1 }),
      makeMilestone({ id: "m2", done: true, sort: 0 }),
      makeMilestone({ id: "m3", done: false, sort: 2 }),
      makeMilestone({ id: "m4", done: false, sort: 3 }),
    ];

    const result = toggleMilestone(milestones, "m3", NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.progress).toEqual({ total: 4, done: 3, percent: 75 });
    // sorted by `sort`: m2 (0), m1 (1), m3 (2), m4 (3)
    expect(result.value.milestones.map((milestone) => milestone.id)).toEqual([
      "m2",
      "m1",
      "m3",
      "m4",
    ]);
    const toggled = result.value.milestones.find((milestone) => milestone.id === "m3");
    expect(toggled?.done).toBe(true);
    expect(toggled?.doneAt).toEqual(NOW);
    // the input list and aggregate are untouched
    expect(milestones.find((milestone) => milestone.id === "m3")?.done).toBe(false);
  });

  it("unchecks a milestone, clears doneAt and lowers progress", () => {
    const milestones = [
      makeMilestone({ id: "m1", done: true, doneAt: NOW }),
      makeMilestone({ id: "m2", done: true, doneAt: NOW }),
    ];

    const result = toggleMilestone(milestones, "m2", new Date("2026-12-21T13:00:00Z"));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.progress).toEqual({ total: 2, done: 1, percent: 50 });
    const toggled = result.value.milestones.find((milestone) => milestone.id === "m2");
    expect(toggled?.done).toBe(false);
    expect(toggled?.doneAt).toBeNull();
  });

  it("reaches 100% when the last pending milestone is checked", () => {
    const milestones = [
      makeMilestone({ id: "m1", done: true }),
      makeMilestone({ id: "m2", done: false }),
    ];
    const result = toggleMilestone(milestones, "m2", NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.progress).toEqual({ total: 2, done: 2, percent: 100 });
  });

  it("returns milestone_not_found for an unknown id", () => {
    const result = toggleMilestone([makeMilestone()], "missing", NOW);
    expect(result).toEqual({
      ok: false,
      error: { code: "milestone_not_found", milestoneId: "missing" },
    });
  });
});

describe("setMilestoneDone", () => {
  it("returns the same object when the flag does not change", () => {
    const done = makeMilestone({ done: true, doneAt: NOW });
    expect(setMilestoneDone(done, true, new Date())).toBe(done);
    const pending = makeMilestone();
    expect(setMilestoneDone(pending, false, new Date())).toBe(pending);
  });
});

describe("planDelayDays", () => {
  it("counts whole days past dueOn for an active plan", () => {
    const plan = makePlan({ dueOn: "2026-12-09" });
    expect(planDelayDays(plan, TODAY)).toBe(11);
  });

  it("returns 0 on the due date and before it", () => {
    expect(planDelayDays(makePlan({ dueOn: TODAY }), TODAY)).toBe(0);
    expect(planDelayDays(makePlan({ dueOn: "2026-12-31" }), TODAY)).toBe(0);
  });

  it("returns 0 when the plan is not active or has no due date", () => {
    expect(planDelayDays(makePlan({ dueOn: "2026-12-01", status: "done" }), TODAY)).toBe(
      0,
    );
    expect(
      planDelayDays(makePlan({ dueOn: "2026-12-01", status: "paused" }), TODAY),
    ).toBe(0);
    expect(planDelayDays(makePlan({ dueOn: null }), TODAY)).toBe(0);
  });
});

describe("planSummary", () => {
  it("combines progress, delay and completion for a late plan in flight", () => {
    const plan = makePlan({ dueOn: "2026-12-09" });
    const milestones = [
      makeMilestone({ id: "m1", done: true }),
      makeMilestone({ id: "m2", done: true }),
      makeMilestone({ id: "m3", done: true }),
      makeMilestone({ id: "m4", done: false }),
    ];

    expect(planSummary(plan, milestones, TODAY)).toEqual({
      progress: { total: 4, done: 3, percent: 75 },
      dueOn: "2026-12-09",
      delayDays: 11,
      overdue: true,
      complete: false,
    });
  });

  it("marks a plan complete when every milestone is done", () => {
    const milestones = [
      makeMilestone({ id: "m1", done: true }),
      makeMilestone({ id: "m2", done: true }),
    ];
    const summary = planSummary(makePlan(), milestones, TODAY);
    expect(summary.progress.percent).toBe(100);
    expect(summary.complete).toBe(true);
    expect(summary.overdue).toBe(false);
  });

  it("marks a done plan complete even with pending milestones", () => {
    const milestones = [
      makeMilestone({ id: "m1", done: true }),
      makeMilestone({ id: "m2", done: false }),
    ];
    const summary = planSummary(
      makePlan({ status: "done", dueOn: "2026-12-01" }),
      milestones,
      TODAY,
    );
    expect(summary.complete).toBe(true);
    expect(summary.delayDays).toBe(0);
    expect(summary.overdue).toBe(false);
    expect(summary.progress.percent).toBe(50);
  });

  it("does not call a plan with zero milestones complete", () => {
    const summary = planSummary(makePlan(), [], TODAY);
    expect(summary.progress).toEqual({ total: 0, done: 0, percent: 0 });
    expect(summary.complete).toBe(false);
  });
});

describe("sortMilestones", () => {
  it("sorts by sort then id without mutating the input", () => {
    const milestones = [
      makeMilestone({ id: "b", sort: 1 }),
      makeMilestone({ id: "a", sort: 2 }),
      makeMilestone({ id: "c", sort: 1 }),
    ];
    expect(sortMilestones(milestones).map((milestone) => milestone.id)).toEqual([
      "b",
      "c",
      "a",
    ]);
    expect(milestones.map((milestone) => milestone.id)).toEqual(["b", "a", "c"]);
  });
});
