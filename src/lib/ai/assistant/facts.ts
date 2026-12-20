import type { Idea } from "../../domain/ideas";
import {
  type AreaWeight,
  type ConsistencyCommitment,
  computeInsights,
  type FocusEntry,
  type HabitFact,
  habitsToday,
  type InsightLabels,
  weekConsistency,
} from "../../domain/insights";
import type { CalendarDate, Id } from "../../domain/kernel";
import { diffCalendarDays, toCalendarDate } from "../../domain/kernel";
import { prefillAdvances, type Review, weekEvidence } from "../../domain/reviews";
import { daysOverdue, sortTasks, type Task } from "../../domain/tasks";
import type { PersonaFacts, TaskFact } from "../provider";

/**
 * Pure fact collectors: domain rows in, `PersonaFacts` out (plan §3.3). Every
 * number the assistant may mention is computed here from domain rules; no
 * clock, no I/O and no guess. Missing data stays absent.
 */

/** Plan P4: today shows at most three priorities. */
export const MAX_DAY_PRIORITIES = 3;

/** A task postponed this many times is treated as stalled in the list. */
export const STALLED_POSTPONEMENTS = 3;

/** An open task older than this many days is treated as stalled. */
export const STALLED_AGE_DAYS = 7;

export interface DayFactsInput {
  today: CalendarDate;
  tasks: readonly Task[];
  habits: readonly HabitFact[];
  streakDays: number;
  /** Critical commitments of the current week, for consistency. */
  weekCommitments: readonly ConsistencyCommitment[];
}

/** Day facts: priorities, overdue, postponements, done today, habits, streak. */
export function collectDayFacts(input: DayFactsInput): PersonaFacts {
  const open = input.tasks.filter((task) => task.status !== "concluida");

  let overdueDays: number | undefined;
  let overdueTask: string | undefined;
  let postponedCount: number | undefined;
  let postponedTask: string | undefined;

  for (const task of open) {
    const lateBy = daysOverdue(task, input.today);
    if (lateBy > 0 && (overdueDays === undefined || lateBy > overdueDays)) {
      overdueDays = lateBy;
      overdueTask = task.title;
    }
    if (
      task.postponedCount > 0 &&
      (postponedCount === undefined || task.postponedCount > postponedCount)
    ) {
      postponedCount = task.postponedCount;
      postponedTask = task.title;
    }
  }

  const priorities = sortTasks(open)
    .filter((task) => task.priority !== null)
    .slice(0, MAX_DAY_PRIORITIES)
    .map((task) => task.title);

  const completedToday = input.tasks.filter(
    (task) =>
      task.status === "concluida" &&
      task.completedAt !== null &&
      toCalendarDate(task.completedAt) === input.today,
  ).length;

  const habits = habitsToday(input.habits);
  const consistency = weekConsistency(input.weekCommitments);

  return {
    ...(overdueDays !== undefined ? { overdueDays, overdueTask } : {}),
    ...(postponedCount !== undefined ? { postponedCount, postponedTask } : {}),
    priorities,
    completedToday,
    ...(habits.total > 0 ? { habitsDone: habits.done, habitsTotal: habits.total } : {}),
    streakDays: input.streakDays,
    ...(consistency.commitments > 0 ? { consistencyPct: consistency.percent } : {}),
  };
}

export interface TaskListFactsInput {
  today: CalendarDate;
  tasks: readonly Task[];
  /** Optional area id → display name map; absent areas stay absent. */
  areaNames?: Readonly<Record<Id, string>>;
  stalledAgeDays?: number;
}

const ageInDays = (createdAt: Date, today: CalendarDate): number => {
  const age = diffCalendarDays(toCalendarDate(createdAt), today);
  return age > 0 ? age : 0;
};

/** Task list facts: stalled and postponed rows, with titles and ages. */
export function collectTaskListFacts(input: TaskListFactsInput): PersonaFacts {
  const stalledAgeDays = input.stalledAgeDays ?? STALLED_AGE_DAYS;
  const sorted = sortTasks(input.tasks);
  const open = sorted.filter((task) => task.status !== "concluida");
  const completed = sorted.filter((task) => task.status === "concluida");

  const rows: TaskFact[] = [...open, ...completed].map((task) => {
    const area = task.areaId === null ? undefined : input.areaNames?.[task.areaId];
    return {
      title: task.title,
      status: task.status,
      postponed: task.postponedCount,
      ageDays: ageInDays(task.createdAt, input.today),
      energy: task.energy,
      ...(area ? { area } : {}),
    };
  });

  const stalled = open.filter(
    (task) =>
      task.status === "adiada" ||
      task.postponedCount >= STALLED_POSTPONEMENTS ||
      ageInDays(task.createdAt, input.today) >= stalledAgeDays,
  );
  const postponedTotal = open.reduce(
    (sum, task) => sum + Math.max(0, task.postponedCount),
    0,
  );
  const overdueCount = open.filter((task) => daysOverdue(task, input.today) > 0).length;

  return {
    tasks: rows,
    totalTasks: input.tasks.length,
    openTasks: open.length,
    completedTasks: completed.length,
    stalledCount: stalled.length,
    stalledTasks: stalled.map((task) => task.title),
    stalledAgeDays,
    stalledPostponements: STALLED_POSTPONEMENTS,
    postponedTotal,
    overdueCount,
  };
}

export interface WeekFactsInput {
  weekStart: CalendarDate;
  today: CalendarDate;
  tasks: readonly Task[];
  review?: Pick<Review, "advances" | "blockers" | "drops" | "nextWeek"> | null;
  ideas?: readonly Pick<Idea, "status">[];
  focusEntries?: readonly FocusEntry[];
  weekCommitments?: readonly ConsistencyCommitment[];
  habits?: readonly HabitFact[];
  areaWeights?: readonly AreaWeight[];
  windowDays?: number;
  streakDays?: number;
}

const uniqueTexts = (values: readonly string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (trimmed.length === 0 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
};

/** Week facts: review steps, week deliverables, plan progress and metrics. */
export function collectWeekFacts(input: WeekFactsInput): PersonaFacts {
  const evidence = weekEvidence(input.tasks, input.weekStart);
  const review = input.review ?? null;

  const delivered = uniqueTexts([
    ...prefillAdvances(evidence),
    ...(review?.advances ?? []),
  ]);

  const plannedTasks = input.tasks.filter(
    (task) =>
      task.dueOn !== null &&
      task.dueOn >= input.weekStart &&
      task.dueOn <= evidence.weekEnd,
  );
  const donePlanned = plannedTasks.filter((task) => task.status === "concluida").length;

  const metrics = computeInsights({
    today: input.today,
    ...(input.windowDays !== undefined ? { windowDays: input.windowDays } : {}),
    tasks: input.tasks,
    focusEntries: input.focusEntries ?? [],
    ideas: input.ideas ?? [],
    ...(input.areaWeights !== undefined ? { areaWeights: input.areaWeights } : {}),
    weekCommitments: input.weekCommitments ?? [],
    habits: input.habits ?? [],
  });
  const labels: InsightLabels = metrics.labels;

  const blockers = review?.blockers?.trim();
  const dropped = review?.drops?.trim();
  const nextWeek = review?.nextWeek?.trim();

  return {
    weekStart: input.weekStart,
    delivered,
    ...(plannedTasks.length > 0
      ? { planned: plannedTasks.length, done: donePlanned }
      : {}),
    ...(blockers ? { blockers } : {}),
    ...(dropped ? { dropped } : {}),
    ...(nextWeek ? { nextWeek } : {}),
    ...(input.streakDays !== undefined ? { streakDays: input.streakDays } : {}),
    metrics: labels,
    ...(metrics.consistency.commitments > 0
      ? { consistencyPct: metrics.consistency.percent }
      : {}),
  };
}
