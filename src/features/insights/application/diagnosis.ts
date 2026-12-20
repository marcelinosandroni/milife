import type { Insights } from "@/lib/domain/insights";

/** Metrics that drive the assistant diagnosis, one line each. */
export type InsightMetricKey =
  | "procrastination"
  | "focus"
  | "ideaConversion"
  | "balance"
  | "habits";

export type InsightSeverity = "attention" | "stable";

export type InsightDiagnosisCode =
  | "procrastination_high"
  | "procrastination_ok"
  | "focus_empty"
  | "focus_ok"
  | "ideas_none"
  | "ideas_stalled"
  | "ideas_ok"
  | "balance_alert"
  | "balance_ok"
  | "habits_none"
  | "habits_complete"
  | "habits_partial";

export interface InsightDiagnosisItem {
  metric: InsightMetricKey;
  code: InsightDiagnosisCode;
  severity: InsightSeverity;
}

export interface InsightDiagnosis {
  /** `attention` when at least one metric needs a correction. */
  level: InsightSeverity;
  attentionCount: number;
  /** Attention items first, other metrics keep their reading order. */
  items: InsightDiagnosisItem[];
}

function classify(insights: Insights): InsightDiagnosisItem[] {
  const items: InsightDiagnosisItem[] = [];

  const procrastinationAlert = insights.procrastination.ratio >= 2;
  items.push({
    metric: "procrastination",
    severity: procrastinationAlert ? "attention" : "stable",
    code: procrastinationAlert ? "procrastination_high" : "procrastination_ok",
  });

  const focusEmpty = insights.focus.minutes <= 0;
  items.push({
    metric: "focus",
    severity: focusEmpty ? "attention" : "stable",
    code: focusEmpty ? "focus_empty" : "focus_ok",
  });

  const ideas = insights.ideaConversion;
  if (ideas.total === 0) {
    items.push({ metric: "ideaConversion", severity: "stable", code: "ideas_none" });
  } else {
    const stalled = ideas.rate <= 25;
    items.push({
      metric: "ideaConversion",
      severity: stalled ? "attention" : "stable",
      code: stalled ? "ideas_stalled" : "ideas_ok",
    });
  }

  const balanceAlert = insights.balance.total > 0 && !insights.balance.balanced;
  items.push({
    metric: "balance",
    severity: balanceAlert ? "attention" : "stable",
    code: balanceAlert ? "balance_alert" : "balance_ok",
  });

  const habits = insights.habits;
  if (habits.total === 0) {
    items.push({ metric: "habits", severity: "stable", code: "habits_none" });
  } else if (habits.allDone) {
    items.push({ metric: "habits", severity: "stable", code: "habits_complete" });
  } else {
    items.push({ metric: "habits", severity: "attention", code: "habits_partial" });
  }

  return items.sort((a, b) => {
    if (a.severity === b.severity) return 0;
    return a.severity === "attention" ? -1 : 1;
  });
}

/**
 * Turns the 30-day numbers into a short assistant reading. Pure: the UI only
 * translates each code and fills the domain labels, so no sentence can carry
 * a number the domain did not produce.
 */
export function buildInsightDiagnosis(insights: Insights): InsightDiagnosis {
  const items = classify(insights);
  const attentionCount = items.filter((item) => item.severity === "attention").length;
  return {
    level: attentionCount > 0 ? "attention" : "stable",
    attentionCount,
    items,
  };
}

export function severityOf(
  diagnosis: InsightDiagnosis,
  metric: InsightMetricKey,
): InsightSeverity {
  return diagnosis.items.find((item) => item.metric === metric)?.severity ?? "stable";
}
