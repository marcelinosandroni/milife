import type { Habit } from "../habits";
import { type Idea, type IdeaConversion, ideaConversion } from "../ideas";
import {
  addDays,
  type CalendarDate,
  type Id,
  startOfWeek,
  toCalendarDate,
} from "../kernel";
import type { Priority, TaskStatus } from "../tasks";

/**
 * Pure insights domain: the 30-day telemetry computed from facts (plan §4.3,
 * screen 10). Nothing is hardcoded — every number comes from the inputs.
 */
export const INSIGHTS_WINDOW_DAYS = 30;

/** A task fact enough to compute the metrics. */
export interface InsightsTaskFact {
  status: TaskStatus;
  priority: Priority | null;
  postponedCount: number;
  completedAt: Date | null;
  areaId: Id | null;
}

export type ConsistencyCommitment = {
  status: TaskStatus;
  priority: Priority | null;
  postponedCount: number;
};

export interface FocusEntry {
  onDate: CalendarDate;
  minutes: number;
}

export interface HabitFact {
  done: boolean;
}

export interface AreaWeight {
  areaId: Id;
  weight: number;
}

export interface AreaShare extends AreaWeight {
  /** `weight / total` rounded to 0..100. Per-area shares may not sum to 100. */
  percent: number;
}

export interface ProcrastinationMetric {
  /** Tasks completed in the window. */
  completed: number;
  /** Sum of `postponedCount` across those completed tasks. */
  postponements: number;
  /** `postponements / completed`, one decimal; 0 with no completed task. */
  ratio: number;
}

export interface FocusMetric {
  minutes: number;
  hours: number;
  minutesPart: number;
  /** Monday opening the current ISO week. */
  from: CalendarDate;
  /** Last day counted (the anchor day, never beyond the week). */
  to: CalendarDate;
}

export interface AreaBalance {
  total: number;
  /** Every area with weight, sorted by weight desc then area id. */
  shares: AreaShare[];
  /** The `topN` heaviest areas. */
  top: AreaShare[];
  /** Share of the top areas, 0..100. */
  topPercent: number;
  /** `100 - topPercent`, so the pair always sums to 100 (0 with no data). */
  restPercent: number;
  /** True when the top areas hold no more than the alert threshold. */
  balanced: boolean;
  topN: number;
}

export interface WeekConsistency {
  /** Critical commitments (tasks with a priority) counted this week. */
  commitments: number;
  /** Critical commitments completed with zero postponements. */
  delivered: number;
  /** `delivered / commitments` rounded to 0..100; 0 with no commitments. */
  percent: number;
}

export interface HabitsToday {
  done: number;
  total: number;
  /** `done / total` rounded to 0..100; 0 with no habits. */
  percent: number;
  allDone: boolean;
}

export interface InsightLabels {
  procrastination: string;
  focus: string;
  ideaConversion: string;
  balance: string;
  consistency: string;
  habits: string;
}

/** The top areas above this share of effort trigger the balance alert. */
export const BALANCE_ALERT_THRESHOLD = 60;

/** The two heaviest areas form the "68" side of the balance pair. */
export const BALANCE_TOP_AREAS = 2;

export function insightsWindowStart(
  today: CalendarDate,
  windowDays: number = INSIGHTS_WINDOW_DAYS,
): CalendarDate {
  if (!Number.isInteger(windowDays) || windowDays < 1) {
    throw new RangeError(`windowDays must be a positive integer: ${windowDays}`);
  }
  return addDays(today, -(windowDays - 1));
}

/** Tasks completed inside [from, to] (São Paulo calendar days). */
export function completedTasksInWindow<T extends InsightsTaskFact>(
  tasks: readonly T[],
  from: CalendarDate,
  to: CalendarDate,
): T[] {
  return tasks.filter((task) => {
    if (task.status !== "concluida" || task.completedAt === null) {
      return false;
    }
    const completedOn = toCalendarDate(task.completedAt);
    return completedOn >= from && completedOn <= to;
  });
}

/**
 * Procrastination pattern: how many times a completed task was postponed on
 * average before starting (`adiamentos / concluídas`). Golden seed: 4,2x.
 */
export function procrastinationMetric(
  tasks: readonly InsightsTaskFact[],
): ProcrastinationMetric {
  const completed = tasks.filter((task) => task.status === "concluida");
  const postponements = completed.reduce(
    (sum, task) => sum + Math.max(0, task.postponedCount),
    0,
  );
  const ratio =
    completed.length === 0 ? 0 : Math.round((postponements / completed.length) * 10) / 10;
  return { completed: completed.length, postponements, ratio };
}

/** Sums focus minutes whose day falls inside [from, to]. */
export function focusMinutesInRange(
  entries: readonly FocusEntry[],
  from: CalendarDate,
  to: CalendarDate,
): number {
  return entries
    .filter((entry) => entry.onDate >= from && entry.onDate <= to)
    .reduce((sum, entry) => sum + Math.max(0, Math.round(entry.minutes)), 0);
}

/** Focus time accumulated in the current ISO week, Monday through `today`. */
export function weekFocus(
  entries: readonly FocusEntry[],
  today: CalendarDate,
): FocusMetric {
  const from = startOfWeek(today);
  const minutes = focusMinutesInRange(entries, from, today);
  return {
    minutes,
    hours: Math.floor(minutes / 60),
    minutesPart: minutes % 60,
    from,
    to: today,
  };
}

/** Compact duration: 860 → "14h20m", 120 → "2h", 45 → "45m". */
export function formatFocusDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  if (hours === 0) {
    return `${rest}m`;
  }
  if (rest === 0) {
    return `${hours}h`;
  }
  return `${hours}h${String(rest).padStart(2, "0")}m`;
}

/**
 * Area balance: the top `topN` areas (Carreira & Finanças) against the rest.
 * Golden seed: 68/32.
 */
export function areaBalance(
  weights: readonly AreaWeight[],
  topN: number = BALANCE_TOP_AREAS,
): AreaBalance {
  const positive = weights.filter((entry) => entry.weight > 0);
  const total = positive.reduce((sum, entry) => sum + entry.weight, 0);
  const sorted = [...positive].sort((a, b) => {
    if (a.weight !== b.weight) return b.weight - a.weight;
    if (a.areaId === b.areaId) return 0;
    return a.areaId < b.areaId ? -1 : 1;
  });
  const effectiveTopN = Math.max(1, Math.floor(topN));

  if (total === 0) {
    return {
      total: 0,
      shares: [],
      top: [],
      topPercent: 0,
      restPercent: 0,
      balanced: true,
      topN: effectiveTopN,
    };
  }

  const shares = sorted.map((entry) => ({
    areaId: entry.areaId,
    weight: entry.weight,
    percent: Math.round((entry.weight / total) * 100),
  }));
  const topWeight = sorted
    .slice(0, effectiveTopN)
    .reduce((sum, entry) => sum + entry.weight, 0);
  const topPercent = Math.round((topWeight / total) * 100);
  return {
    total,
    shares,
    top: shares.slice(0, effectiveTopN),
    topPercent,
    restPercent: 100 - topPercent,
    balanced: topPercent <= BALANCE_ALERT_THRESHOLD,
    topN: effectiveTopN,
  };
}

/**
 * Week consistency: critical commitments (tasks with priority) delivered
 * without postponement. Stitch copy: "16 de 19 compromissos críticos
 * entregues sem adiamento" → 84%.
 */
export function weekConsistency(
  commitments: readonly ConsistencyCommitment[],
): WeekConsistency {
  const critical = commitments.filter((item) => item.priority !== null);
  const delivered = critical.filter(
    (item) => item.status === "concluida" && item.postponedCount === 0,
  ).length;
  const percent =
    critical.length === 0 ? 0 : Math.round((delivered / critical.length) * 100);
  return { commitments: critical.length, delivered, percent };
}

/** Today's habits counter: "Hábitos do dia 3/4". */
export function habitsToday(habits: readonly HabitFact[]): HabitsToday {
  const total = habits.length;
  const done = habits.filter((habit) => habit.done).length;
  return {
    done,
    total,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
    allDone: total > 0 && done === total,
  };
}

function formatDecimalPt(value: number, digits: number): string {
  return value.toFixed(digits).replace(".", ",");
}

export interface InsightMetrics {
  procrastination: ProcrastinationMetric;
  focus: FocusMetric;
  ideaConversion: IdeaConversion;
  balance: AreaBalance;
  consistency: WeekConsistency;
  habits: HabitsToday;
}

/** Compact pt-BR labels matching the Stitch numbers (4,2x · 14h20m · 22% …). */
export function insightLabels(metrics: InsightMetrics): InsightLabels {
  return {
    procrastination: `${formatDecimalPt(metrics.procrastination.ratio, 1)}x`,
    focus: formatFocusDuration(metrics.focus.minutes),
    ideaConversion: `${metrics.ideaConversion.rate}%`,
    balance: `${metrics.balance.topPercent}/${metrics.balance.restPercent}`,
    consistency: `${metrics.consistency.percent}%`,
    habits: `${metrics.habits.done}/${metrics.habits.total}`,
  };
}

export interface InsightsInput {
  today: CalendarDate;
  windowDays?: number;
  /** Task facts; the 30-day metrics scope completed ones to the window. */
  tasks: readonly InsightsTaskFact[];
  focusEntries: readonly FocusEntry[];
  ideas: readonly Pick<Idea, "status">[];
  /** Optional explicit area weights; defaults to completed tasks per area. */
  areaWeights?: readonly AreaWeight[];
  /** Critical commitments of the current week (scoped by the caller). */
  weekCommitments: readonly ConsistencyCommitment[];
  habits: readonly HabitFact[];
}

export interface Insights extends InsightMetrics {
  windowDays: number;
  from: CalendarDate;
  to: CalendarDate;
  labels: InsightLabels;
}

function areaWeightsByTask(tasks: readonly InsightsTaskFact[]): AreaWeight[] {
  const counts = new Map<Id, number>();
  for (const task of tasks) {
    if (task.areaId === null) continue;
    counts.set(task.areaId, (counts.get(task.areaId) ?? 0) + 1);
  }
  return [...counts.entries()].map(([areaId, weight]) => ({ areaId, weight }));
}

/** Computes every 30-day insight metric from facts. Pure, no I/O. */
export function computeInsights(input: InsightsInput): Insights {
  const windowDays = input.windowDays ?? INSIGHTS_WINDOW_DAYS;
  const to = input.today;
  const from = insightsWindowStart(to, windowDays);
  const completed = completedTasksInWindow(input.tasks, from, to);
  const procrastination = procrastinationMetric(completed);
  const focus = weekFocus(input.focusEntries, to);
  const conversion = ideaConversion(input.ideas);
  const balance = areaBalance(input.areaWeights ?? areaWeightsByTask(completed));
  const consistency = weekConsistency(input.weekCommitments);
  const habits = habitsToday(input.habits);
  return {
    windowDays,
    from,
    to,
    procrastination,
    focus,
    ideaConversion: conversion,
    balance,
    consistency,
    habits,
    labels: insightLabels({
      procrastination,
      focus,
      ideaConversion: conversion,
      balance,
      consistency,
      habits,
    }),
  };
}

export interface WeekScopedTask {
  priority: string | null;
  status: string;
  postponedCount: number;
  completedAt: Date | null;
}

/**
 * Critical commitments of the current week, as the caller scopes them:
 * every task with a priority that is still open, plus every priority task
 * completed inside the week (Monday → today, São Paulo calendar days).
 */
export function weekCommitmentsFor(
  tasks: readonly WeekScopedTask[],
  today: CalendarDate,
): ConsistencyCommitment[] {
  const from = startOfWeek(today);
  const commitments: ConsistencyCommitment[] = [];
  for (const task of tasks) {
    if (task.priority === null) continue;
    if (task.status !== "concluida") {
      commitments.push({
        status: task.status as ConsistencyCommitment["status"],
        priority: task.priority as ConsistencyCommitment["priority"],
        postponedCount: task.postponedCount,
      });
      continue;
    }
    if (task.completedAt === null) continue;
    const completedOn = toCalendarDate(task.completedAt);
    if (completedOn >= from && completedOn <= today) {
      commitments.push({
        status: task.status as ConsistencyCommitment["status"],
        priority: task.priority as ConsistencyCommitment["priority"],
        postponedCount: task.postponedCount,
      });
    }
  }
  return commitments;
}

export interface HabitLogLike {
  habitId: string;
  onDate: CalendarDate;
  done: boolean;
}

/** Today's active-habit facts: done iff a true log exists today. */
export function habitsTodayFacts(
  habits: readonly Pick<Habit, "id" | "active">[],
  logs: readonly HabitLogLike[],
  today: CalendarDate,
): HabitFact[] {
  return habits
    .filter((habit) => habit.active)
    .map((habit) => ({
      done: logs.some(
        (log) => log.habitId === habit.id && log.onDate === today && log.done,
      ),
    }));
}
