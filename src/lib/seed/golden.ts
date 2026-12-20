/**
 * Golden contract for the demo seed: the Stitch numbers the domain must
 * reproduce from the seeded facts (never from hardcoded UI constants).
 *
 * `GOLDEN` is the declared contract (independent of the data); the helpers
 * derive the domain inputs from a dataset (fixture or rows read back from the
 * database) so unit and live tests compute the same verdicts.
 */

import { computeStreak } from "../domain/gamification/streak";
import type { Habit } from "../domain/habits";
import { type Idea, type IdeaConversion, ideaConversion } from "../domain/ideas";
import {
  type ConsistencyCommitment,
  computeInsights,
  type FocusEntry,
  type HabitFact,
  type Insights,
  type InsightsInput,
} from "../domain/insights";
import {
  type CalendarDate,
  startOfWeek,
  toCalendarDate,
  type XpEventKind,
} from "../domain/kernel";
import {
  buildSeedDataset,
  SEED_TODAY,
  SEED_WEEK_START,
  type SeedDataset,
} from "./dataset";

export const GOLDEN = {
  today: SEED_TODAY,
  weekStart: SEED_WEEK_START,
  counts: {
    areas: 6,
    activeTasks: 14,
    completedThisWeek: 16,
    completedInWindow: 25,
    inboxPending: 7,
    ideas: 9,
    skills: 12,
    experiences: 6,
    plans: 4,
    habits: 4,
  },
  planPercent: {
    "Arquitetura Multi-Região": 75,
    "Reserva Internacional 35%": 92,
    "Domínio Prático de Rust Async": 40,
    "Base Aeróbica & 10km Sub-48min": 60,
  },
  insights: {
    completedInWindow: 25,
    postponements: 105,
    procrastinationRatio: 4.2,
    procrastinationLabel: "4,2x",
    focusMinutes: 860,
    focusHours: 14,
    focusMinutesPart: 20,
    focusLabel: "14h20m",
    ideasTotal: 9,
    ideasConverted: 2,
    ideaConversionRate: 22,
    ideaConversionLabel: "22%",
    balanceTopPercent: 68,
    balanceRestPercent: 32,
    balanceLabel: "68/32",
    balanceTopAreaSlugs: ["carreira", "financas"],
    commitments: 19,
    delivered: 16,
    consistencyPercent: 84,
    consistencyLabel: "84%",
    habitsDone: 3,
    habitsTotal: 4,
    habitsLabel: "3/4",
  },
  review: {
    weekStart: SEED_WEEK_START,
    deliveries: 16,
  },
  streak: {
    current: 19,
    longest: 19,
  },
  xp: {
    habitLogs: 81,
    events: 109,
    daysWithEvents: 30,
  },
} as const;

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

interface InsightsSources {
  today: CalendarDate;
  tasks: SeedDataset["tasks"];
  focusEntries: readonly FocusEntry[];
  ideas: readonly Pick<Idea, "status">[];
  habits: readonly Pick<Habit, "id" | "active">[];
  habitLogs: readonly HabitLogLike[];
}

/** Builds the pure `computeInsights` input from dataset-shaped sources. */
export function buildSeedInsightsInput(sources: InsightsSources): InsightsInput {
  return {
    today: sources.today,
    tasks: sources.tasks,
    focusEntries: sources.focusEntries,
    ideas: sources.ideas,
    weekCommitments: weekCommitmentsFor(sources.tasks, sources.today),
    habits: habitsTodayFacts(sources.habits, sources.habitLogs, sources.today),
  };
}

export function computeSeedInsights(dataset: SeedDataset): Insights {
  return computeInsights(buildSeedInsightsInput(dataset));
}

export function computeSeedIdeaConversion(dataset: SeedDataset): IdeaConversion {
  return ideaConversion(dataset.ideas);
}

export function computeSeedStreak(dataset: SeedDataset): {
  current: number;
  longest: number;
  activeToday: boolean;
  broken: boolean;
} {
  const events = dataset.xpEvents.map((event) => ({
    kind: event.kind as XpEventKind,
    onDate: event.onDate,
  }));
  return computeStreak(events, dataset.today);
}

/** Convenience for tests importing a single deterministic fixture set. */
export const GOLDEN_DATASET = buildSeedDataset();
