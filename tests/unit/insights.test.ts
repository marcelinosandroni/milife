import { describe, expect, it } from "vitest";
import type { Idea, IdeaStatus } from "@/lib/domain/ideas";
import {
  areaBalance,
  BALANCE_ALERT_THRESHOLD,
  type ConsistencyCommitment,
  completedTasksInWindow,
  computeInsights,
  type FocusEntry,
  focusMinutesInRange,
  formatFocusDuration,
  type HabitFact,
  habitsToday,
  type InsightsInput,
  type InsightsTaskFact,
  insightLabels,
  insightsWindowStart,
  procrastinationMetric,
  weekConsistency,
  weekFocus,
} from "@/lib/domain/insights";

const TODAY = "2026-12-20";

const AREA_CARREIRA = "00000000-0000-4000-8000-000000000101";
const AREA_FINANCAS = "00000000-0000-4000-8000-000000000102";
const AREA_ESTUDOS = "00000000-0000-4000-8000-000000000103";
const AREA_SAUDE = "00000000-0000-4000-8000-000000000104";
const AREA_RELACOES = "00000000-0000-4000-8000-000000000105";
const AREA_CASA = "00000000-0000-4000-8000-000000000106";

function task(overrides: Partial<InsightsTaskFact> = {}): InsightsTaskFact {
  return {
    status: "concluida",
    priority: "p2",
    postponedCount: 0,
    completedAt: new Date("2026-12-10T12:00:00.000Z"),
    areaId: AREA_CARREIRA,
    ...overrides,
  };
}

function idea(status: IdeaStatus): Pick<Idea, "status"> {
  return { status };
}

/**
 * Golden fixture mirroring the Stitch demo numbers: 10 completed tasks with 42
 * postponements (4,2x), 860 focus minutes in week 51 (14h20m), 2/9 ideas
 * converted (22%), 68/32 area balance, 16/19 critical commitments (84%) and
 * 3/4 habits.
 */
const GOLDEN_POSTPONEMENTS = [5, 5, 5, 5, 5, 5, 4, 4, 2, 2];

const GOLDEN_TASKS: InsightsTaskFact[] = [
  ...GOLDEN_POSTPONEMENTS.map((postponedCount, index) =>
    task({
      postponedCount,
      completedAt: new Date(
        `2026-12-${String(1 + index).padStart(2, "0")}T12:00:00.000Z`,
      ),
    }),
  ),
  // Completed before the 30-day window: ignored.
  task({ postponedCount: 1, completedAt: new Date("2026-11-19T12:00:00.000Z") }),
  // Still open: not a completed task.
  task({ status: "adiada", postponedCount: 9, completedAt: null }),
];

const GOLDEN_AREA_WEIGHTS = [
  { areaId: AREA_CARREIRA, weight: 25 },
  { areaId: AREA_FINANCAS, weight: 9 },
  { areaId: AREA_ESTUDOS, weight: 8 },
  { areaId: AREA_SAUDE, weight: 5 },
  { areaId: AREA_RELACOES, weight: 2 },
  { areaId: AREA_CASA, weight: 1 },
];

const GOLDEN_FOCUS: FocusEntry[] = [
  { onDate: "2026-12-13", minutes: 100 },
  { onDate: "2026-12-14", minutes: 180 },
  { onDate: "2026-12-15", minutes: 150 },
  { onDate: "2026-12-16", minutes: 140 },
  { onDate: "2026-12-17", minutes: 120 },
  { onDate: "2026-12-18", minutes: 150 },
  { onDate: "2026-12-19", minutes: 60 },
  { onDate: "2026-12-20", minutes: 60 },
  { onDate: "2026-12-21", minutes: 999 },
];

const GOLDEN_IDEAS: Pick<Idea, "status">[] = [
  idea("promoted"),
  idea("tasked"),
  idea("incubating"),
  idea("incubating"),
  idea("incubating"),
  idea("incubating"),
  idea("incubating"),
  idea("incubating"),
  idea("incubating"),
];

const GOLDEN_COMMITMENTS: ConsistencyCommitment[] = [
  ...Array.from(
    { length: 16 },
    (): ConsistencyCommitment => ({
      status: "concluida",
      priority: "p1",
      postponedCount: 0,
    }),
  ),
  { status: "adiada", priority: "p2", postponedCount: 2 },
  { status: "foco", priority: "p1", postponedCount: 1 },
  { status: "concluida", priority: "p3", postponedCount: 1 },
  // Not critical (no priority): ignored by the consistency rule.
  { status: "concluida", priority: null, postponedCount: 0 },
];

const GOLDEN_HABITS: HabitFact[] = [
  { done: true },
  { done: true },
  { done: true },
  { done: false },
];

function goldenInput(overrides: Partial<InsightsInput> = {}): InsightsInput {
  return {
    today: TODAY,
    tasks: GOLDEN_TASKS,
    focusEntries: GOLDEN_FOCUS,
    ideas: GOLDEN_IDEAS,
    areaWeights: GOLDEN_AREA_WEIGHTS,
    weekCommitments: GOLDEN_COMMITMENTS,
    habits: GOLDEN_HABITS,
    ...overrides,
  };
}

describe("computeInsights golden seed numbers", () => {
  it("closes on 4,2x · 14h20m · 22% · 68/32 · 84% · 3/4 hábitos", () => {
    const insights = computeInsights(goldenInput());

    expect(insights.windowDays).toBe(30);
    expect(insights.from).toBe("2026-11-21");
    expect(insights.to).toBe("2026-12-20");

    expect(insights.procrastination).toEqual({
      completed: 10,
      postponements: 42,
      ratio: 4.2,
    });
    expect(insights.focus).toMatchObject({
      minutes: 860,
      hours: 14,
      minutesPart: 20,
      from: "2026-12-14",
      to: "2026-12-20",
    });
    expect(insights.ideaConversion).toMatchObject({
      total: 9,
      converted: 2,
      rate: 22,
    });
    expect(insights.balance).toMatchObject({
      total: 50,
      topPercent: 68,
      restPercent: 32,
      balanced: false,
    });
    expect(insights.balance.top.map((entry) => entry.areaId)).toEqual([
      AREA_CARREIRA,
      AREA_FINANCAS,
    ]);
    expect(insights.consistency).toEqual({
      commitments: 19,
      delivered: 16,
      percent: 84,
    });
    expect(insights.habits).toEqual({
      done: 3,
      total: 4,
      percent: 75,
      allDone: false,
    });
  });

  it("renders the exact Stitch labels", () => {
    const insights = computeInsights(goldenInput());
    expect(insights.labels).toEqual({
      procrastination: "4,2x",
      focus: "14h20m",
      ideaConversion: "22%",
      balance: "68/32",
      consistency: "84%",
      habits: "3/4",
    });
  });

  it("only counts tasks completed inside the window", () => {
    expect(completedTasksInWindow(GOLDEN_TASKS, "2026-11-21", "2026-12-20")).toHaveLength(
      10,
    );
  });
});

describe("insights window", () => {
  it("starts 29 days before today for a 30-day window", () => {
    expect(insightsWindowStart("2026-12-20")).toBe("2026-11-21");
    expect(insightsWindowStart("2026-12-20", 7)).toBe("2026-12-14");
    expect(insightsWindowStart("2026-01-05", 30)).toBe("2025-12-07");
  });

  it("rejects a non-positive or fractional window", () => {
    expect(() => insightsWindowStart("2026-12-20", 0)).toThrow(RangeError);
    expect(() => insightsWindowStart("2026-12-20", 1.5)).toThrow(RangeError);
  });

  it("scopes the 30-day metrics to a custom window", () => {
    const insights = computeInsights(
      goldenInput({ windowDays: 7, areaWeights: undefined }),
    );
    expect(insights.from).toBe("2026-12-14");
    // Dec 1–10 tasks fall outside the 7-day window.
    expect(insights.procrastination).toEqual({
      completed: 0,
      postponements: 0,
      ratio: 0,
    });
  });

  it("derives area weights from completed tasks in the window when omitted", () => {
    const insights = computeInsights(
      goldenInput({
        areaWeights: undefined,
        tasks: [
          task({
            areaId: AREA_CARREIRA,
            completedAt: new Date("2026-12-15T12:00:00.000Z"),
          }),
          task({
            areaId: AREA_CARREIRA,
            completedAt: new Date("2026-12-16T12:00:00.000Z"),
          }),
          task({
            areaId: AREA_FINANCAS,
            completedAt: new Date("2026-12-17T12:00:00.000Z"),
          }),
          task({ areaId: null, completedAt: new Date("2026-12-17T12:00:00.000Z") }),
          task({
            areaId: AREA_CARREIRA,
            completedAt: new Date("2026-11-10T12:00:00.000Z"),
          }),
        ],
      }),
    );

    expect(insights.balance.shares).toEqual([
      { areaId: AREA_CARREIRA, weight: 2, percent: 67 },
      { areaId: AREA_FINANCAS, weight: 1, percent: 33 },
    ]);
    expect(insights.balance.total).toBe(3);
    expect(insights.balance.topPercent).toBe(100);
    expect(insights.balance.restPercent).toBe(0);
    expect(insights.balance.balanced).toBe(false);
  });
});

describe("procrastinationMetric", () => {
  it("computes postponements over completed tasks, one decimal", () => {
    const tasks = [
      task({ postponedCount: 5 }),
      task({ postponedCount: 4 }),
      task({ postponedCount: 4 }),
    ];
    expect(procrastinationMetric(tasks)).toEqual({
      completed: 3,
      postponements: 13,
      ratio: 4.3,
    });
  });

  it("ignores open tasks and returns 0 with no completed tasks", () => {
    const tasks = [
      task({ status: "adiada", postponedCount: 8, completedAt: null }),
      task({ status: "foco", postponedCount: 3, completedAt: null }),
    ];
    expect(procrastinationMetric(tasks)).toEqual({
      completed: 0,
      postponements: 0,
      ratio: 0,
    });
    expect(procrastinationMetric([])).toEqual({
      completed: 0,
      postponements: 0,
      ratio: 0,
    });
  });

  it("never subtracts negative postponements", () => {
    const tasks = [task({ postponedCount: -4 }), task({ postponedCount: 6 })];
    expect(procrastinationMetric(tasks)).toEqual({
      completed: 2,
      postponements: 6,
      ratio: 3,
    });
  });
});

describe("focus time", () => {
  it("sums only entries inside the range", () => {
    expect(focusMinutesInRange(GOLDEN_FOCUS, "2026-12-14", "2026-12-20")).toBe(860);
    expect(focusMinutesInRange(GOLDEN_FOCUS, "2026-12-14", "2026-12-16")).toBe(470);
    expect(focusMinutesInRange([], "2026-12-14", "2026-12-20")).toBe(0);
  });

  it("accumulates the ISO week from Monday through today only", () => {
    const wednesday = weekFocus(GOLDEN_FOCUS, "2026-12-16");
    expect(wednesday).toEqual({
      minutes: 470,
      hours: 7,
      minutesPart: 50,
      from: "2026-12-14",
      to: "2026-12-16",
    });
  });

  it("formats durations compactly", () => {
    expect(formatFocusDuration(860)).toBe("14h20m");
    expect(formatFocusDuration(120)).toBe("2h");
    expect(formatFocusDuration(65)).toBe("1h05m");
    expect(formatFocusDuration(45)).toBe("45m");
    expect(formatFocusDuration(0)).toBe("0m");
    expect(formatFocusDuration(-10)).toBe("0m");
  });
});

describe("areaBalance", () => {
  it("shares the top two areas against the rest", () => {
    const balance = areaBalance(GOLDEN_AREA_WEIGHTS);
    expect(balance.total).toBe(50);
    expect(balance.shares.map((entry) => entry.percent)).toEqual([50, 18, 16, 10, 4, 2]);
    expect(balance.topPercent).toBe(68);
    expect(balance.restPercent).toBe(32);
    expect(balance.topPercent + balance.restPercent).toBe(100);
    expect(balance.topN).toBe(2);
  });

  it("returns zeros with no weights and ignores non-positive ones", () => {
    expect(areaBalance([])).toEqual({
      total: 0,
      shares: [],
      top: [],
      topPercent: 0,
      restPercent: 0,
      balanced: true,
      topN: 2,
    });
    const zeros = areaBalance([
      { areaId: AREA_CARREIRA, weight: 0 },
      { areaId: AREA_FINANCAS, weight: -3 },
    ]);
    expect(zeros.total).toBe(0);
    expect(zeros.shares).toEqual([]);
  });

  it("marks balance as healthy at or under the threshold", () => {
    expect(BALANCE_ALERT_THRESHOLD).toBe(60);
    const spread = [
      { areaId: AREA_CARREIRA, weight: 20 },
      { areaId: AREA_FINANCAS, weight: 20 },
      { areaId: AREA_ESTUDOS, weight: 20 },
      { areaId: AREA_SAUDE, weight: 20 },
      { areaId: AREA_CASA, weight: 20 },
    ];
    const balanced = areaBalance(spread);
    expect(balanced.topPercent).toBe(40);
    expect(balanced.restPercent).toBe(60);
    expect(balanced.balanced).toBe(true);
  });

  it("supports a custom topN and breaks weight ties by area id", () => {
    const tied = areaBalance(
      [
        { areaId: AREA_FINANCAS, weight: 7 },
        { areaId: AREA_CARREIRA, weight: 7 },
        { areaId: AREA_CASA, weight: 6 },
      ],
      1,
    );
    expect(tied.top.map((entry) => entry.areaId)).toEqual([AREA_CARREIRA]);
    expect(tied.topPercent).toBe(35);
    expect(tied.restPercent).toBe(65);
    expect(tied.balanced).toBe(true);
  });
});

describe("weekConsistency", () => {
  it("counts critical commitments delivered without postponement", () => {
    expect(weekConsistency(GOLDEN_COMMITMENTS)).toEqual({
      commitments: 19,
      delivered: 16,
      percent: 84,
    });
  });

  it("returns 0 with no critical commitments", () => {
    expect(weekConsistency([])).toEqual({ commitments: 0, delivered: 0, percent: 0 });
    expect(
      weekConsistency([
        { status: "concluida", priority: null, postponedCount: 0 },
        { status: "concluida", priority: null, postponedCount: 3 },
      ]),
    ).toEqual({ commitments: 0, delivered: 0, percent: 0 });
  });

  it("does not count a postponed or open commitment as delivered", () => {
    expect(
      weekConsistency([
        { status: "concluida", priority: "p1", postponedCount: 0 },
        { status: "concluida", priority: "p2", postponedCount: 1 },
        { status: "adiada", priority: "p3", postponedCount: 0 },
      ]),
    ).toEqual({ commitments: 3, delivered: 1, percent: 33 });
  });
});

describe("habitsToday", () => {
  it("counts today's habits", () => {
    expect(habitsToday(GOLDEN_HABITS)).toEqual({
      done: 3,
      total: 4,
      percent: 75,
      allDone: false,
    });
  });

  it("handles an empty list and a fully checked day", () => {
    expect(habitsToday([])).toEqual({ done: 0, total: 0, percent: 0, allDone: false });
    expect(habitsToday([{ done: true }, { done: true }])).toEqual({
      done: 2,
      total: 2,
      percent: 100,
      allDone: true,
    });
  });
});

describe("insightLabels", () => {
  it("renders empty metrics without inventing numbers", () => {
    const empty = computeInsights({
      today: TODAY,
      tasks: [],
      focusEntries: [],
      ideas: [],
      weekCommitments: [],
      habits: [],
    });
    expect(insightLabels(empty)).toEqual({
      procrastination: "0,0x",
      focus: "0m",
      ideaConversion: "0%",
      balance: "0/0",
      consistency: "0%",
      habits: "0/0",
    });
  });
});
