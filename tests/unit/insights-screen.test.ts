import { describe, expect, it } from "vitest";
import { balanceTopAreaNames as resolveAreaNames } from "@/features/insights/application/area-names";
import {
  buildInsightDiagnosis,
  severityOf,
} from "@/features/insights/application/diagnosis";
import {
  type AreaBalance,
  computeInsights,
  type InsightsInput,
  type InsightsTaskFact,
} from "@/lib/domain/insights";
import { computeSeedInsights, GOLDEN_DATASET } from "@/lib/seed/golden";

const TODAY = "2026-12-20";

function stableInput(): InsightsInput {
  const areaIds = ["a1", "a2", "a3", "a4", "a5"];
  const tasks: InsightsTaskFact[] = areaIds.map((areaId) => ({
    status: "concluida",
    priority: null,
    postponedCount: 1,
    completedAt: new Date("2026-12-19T12:00:00.000Z"),
    areaId,
  }));
  return {
    today: TODAY,
    tasks,
    focusEntries: [{ onDate: TODAY, minutes: 60 }],
    ideas: [{ status: "promoted" }, { status: "promoted" }, { status: "incubating" }],
    weekCommitments: [{ status: "concluida", priority: "p1", postponedCount: 0 }],
    habits: [{ done: true }, { done: true }],
  };
}

describe("buildInsightDiagnosis", () => {
  it("reads the golden fixture as four attention points and one healthy metric", () => {
    const insights = computeSeedInsights(GOLDEN_DATASET);
    const diagnosis = buildInsightDiagnosis(insights);

    expect(diagnosis.level).toBe("attention");
    expect(diagnosis.attentionCount).toBe(4);
    expect(diagnosis.items).toHaveLength(5);
    expect(diagnosis.items.map((item) => item.code)).toEqual([
      "procrastination_high",
      "ideas_stalled",
      "balance_alert",
      "habits_partial",
      "focus_ok",
    ]);
    expect(severityOf(diagnosis, "procrastination")).toBe("attention");
    expect(severityOf(diagnosis, "focus")).toBe("stable");
    expect(severityOf(diagnosis, "ideaConversion")).toBe("attention");
    expect(severityOf(diagnosis, "balance")).toBe("attention");
    expect(severityOf(diagnosis, "habits")).toBe("attention");
  });

  it("reports a stable reading when every metric is healthy", () => {
    const insights = computeInsights(stableInput());
    const diagnosis = buildInsightDiagnosis(insights);

    expect(diagnosis.level).toBe("stable");
    expect(diagnosis.attentionCount).toBe(0);
    expect(diagnosis.items.map((item) => item.code)).toEqual([
      "procrastination_ok",
      "focus_ok",
      "ideas_ok",
      "balance_ok",
      "habits_complete",
    ]);
    expect(diagnosis.items.every((item) => item.severity === "stable")).toBe(true);
  });

  it("treats an empty account as no ideas, no habits and no focus — never as guessed values", () => {
    const insights = computeInsights({
      today: TODAY,
      tasks: [],
      focusEntries: [],
      ideas: [],
      weekCommitments: [],
      habits: [],
    });
    const diagnosis = buildInsightDiagnosis(insights);

    expect(insights.labels.procrastination).toBe("0,0x");
    expect(insights.labels.focus).toBe("0m");
    expect(diagnosis.items.map((item) => item.code)).toEqual([
      "focus_empty",
      "procrastination_ok",
      "ideas_none",
      "balance_ok",
      "habits_none",
    ]);
    expect(diagnosis.attentionCount).toBe(1);
  });
});

describe("balanceTopAreaNames", () => {
  const balance: AreaBalance = {
    total: 50,
    shares: [
      { areaId: "a", weight: 20, percent: 40 },
      { areaId: "b", weight: 14, percent: 28 },
      { areaId: "c", weight: 16, percent: 32 },
    ],
    top: [
      { areaId: "a", weight: 20, percent: 40 },
      { areaId: "b", weight: 14, percent: 28 },
    ],
    topPercent: 68,
    restPercent: 32,
    balanced: false,
    topN: 2,
  };
  const areas = [
    { id: "a", namePt: "Carreira", nameEn: "Career" },
    { id: "b", namePt: "Finanças", nameEn: "Finance" },
    { id: "c", namePt: "Estudos", nameEn: "Studies" },
  ];

  it("resolves the heaviest areas in share order per locale", () => {
    expect(resolveAreaNames(balance, areas, "pt-BR")).toEqual(["Carreira", "Finanças"]);
    expect(resolveAreaNames(balance, areas, "en-US")).toEqual(["Career", "Finance"]);
  });

  it("skips unknown area ids instead of rendering a placeholder", () => {
    expect(
      resolveAreaNames(balance, [areas[1] as (typeof areas)[number]], "pt-BR"),
    ).toEqual(["Finanças"]);
  });
});
