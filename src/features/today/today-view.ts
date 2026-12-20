import type { PersonaOutput } from "@/lib/ai/provider";
import {
  type Area,
  areaSignals,
  type Pulse,
  pulseFor,
  sortAreas,
} from "@/lib/domain/areas";
import {
  computeStreak,
  type DailyMission,
  type LevelProgress,
  levelProgress,
  type StreakEventLike,
  type StreakState,
} from "@/lib/domain/gamification";
import { type Habit, type HabitLog, habitsOfDay, isDoneOn } from "@/lib/domain/habits";
import {
  type ConsistencyCommitment,
  type HabitsToday,
  habitsToday,
  type WeekConsistency,
  weekConsistency,
} from "@/lib/domain/insights";
import {
  addDays,
  type CalendarDate,
  type Id,
  startOfWeek,
  toCalendarDate,
} from "@/lib/domain/kernel";
import type { Plan } from "@/lib/domain/plans";
import {
  daysOverdue,
  type Energy,
  type Priority,
  sortTasks,
  type Task,
} from "@/lib/domain/tasks";

/**
 * Pure view model for the "Hoje" command panel (Stitch screen 01). Every
 * number and label is derived from domain rows — nothing is a constant here.
 */

/** Plan P4: the day panel never shows more than three priorities. */
export const MAX_PRIORITIES = 3;

/** How far back a habit streak is computed. */
export const HABIT_STREAK_LOOKBACK_DAYS = 60;

export interface XpEventLike extends StreakEventLike {
  points: number;
}

export interface TodayPriority {
  id: Id;
  title: string;
  notes: string | null;
  priority: Priority;
  energy: Energy;
  status: Task["status"];
  areaName: string | null;
  dueOn: CalendarDate | null;
  overdueDays: number;
}

export interface TodayHabit {
  id: Id;
  name: string;
  areaName: string | null;
  doneToday: boolean;
  weekCount: number;
  targetPerWeek: number;
  streakDays: number;
}

export interface TodayArea {
  id: Id;
  slug: string;
  name: string;
  pulse: Pulse;
  activeTasks: number;
  activePlans: number;
}

export interface TodayView {
  today: CalendarDate;
  alerts: number;
  priorities: TodayPriority[];
  prioritiesDoneToday: number;
  consistency: WeekConsistency;
  habits: TodayHabit[];
  habitsSummary: HabitsToday;
  areas: TodayArea[];
  diagnostic: PersonaOutput;
  streak: StreakState;
  level: LevelProgress;
  xpTotal: number;
  mission: DailyMission;
  missionDone: boolean;
  /** True when the owner has nothing to show yet. */
  empty: boolean;
}

export interface TodayViewInput {
  today: CalendarDate;
  ownerId: Id;
  locale: "pt-BR" | "en-US";
  tasks: readonly Task[];
  areas: readonly Area[];
  plans: readonly Plan[];
  habits: readonly Habit[];
  habitLogs: readonly HabitLog[];
  xpEvents: readonly XpEventLike[];
  mission: DailyMission;
  missionDone: boolean;
  diagnostic: PersonaOutput;
}

/**
 * Critical commitments of the current week: every open task with a priority,
 * plus priority tasks completed since Monday (São Paulo calendar days).
 */
export function weekCommitmentsOf(
  tasks: readonly Task[],
  today: CalendarDate,
): ConsistencyCommitment[] {
  const from = startOfWeek(today);
  const commitments: ConsistencyCommitment[] = [];
  for (const task of tasks) {
    if (task.priority === null) continue;
    if (task.status !== "concluida") {
      commitments.push({
        status: task.status,
        priority: task.priority,
        postponedCount: task.postponedCount,
      });
      continue;
    }
    if (task.completedAt === null) continue;
    const completedOn = toCalendarDate(task.completedAt);
    if (completedOn >= from && completedOn <= today) {
      commitments.push({
        status: task.status,
        priority: task.priority,
        postponedCount: task.postponedCount,
      });
    }
  }
  return commitments;
}

/**
 * Consecutive done days ending today; when today is still open the streak
 * lives as long as yesterday was done (same "alive" rule as the Stitch
 * habit rows, e.g. `04d` on a habit not yet checked).
 */
export function habitStreakDays(
  logs: readonly HabitLog[],
  habitId: Id,
  today: CalendarDate,
): number {
  let cursor = isDoneOn(logs, habitId, today) ? today : addDays(today, -1);
  let days = 0;
  while (days < HABIT_STREAK_LOOKBACK_DAYS && isDoneOn(logs, habitId, cursor)) {
    days += 1;
    cursor = addDays(cursor, -1);
  }
  return days;
}

/** Open tasks already past due — the "N alertas críticos" badge of the header. */
export function criticalAlertCount(tasks: readonly Task[], today: CalendarDate): number {
  return tasks.filter(
    (task) => task.status !== "concluida" && daysOverdue(task, today) > 0,
  ).length;
}

function areaNameOf(
  areaId: Id | null,
  areas: Map<Id, Area>,
  locale: "pt-BR" | "en-US",
): string | null {
  if (areaId === null) return null;
  const area = areas.get(areaId);
  if (!area) return null;
  return locale === "en-US" ? area.nameEn : area.namePt;
}

export function buildTodayView(input: TodayViewInput): TodayView {
  const areaById = new Map(input.areas.map((area) => [area.id, area]));
  const open = input.tasks.filter((task) => task.status !== "concluida");

  const priorities: TodayPriority[] = sortTasks(open)
    .filter((task) => task.priority !== null)
    .slice(0, MAX_PRIORITIES)
    .map((task) => ({
      id: task.id,
      title: task.title,
      notes: task.notes === null || task.notes.length === 0 ? null : task.notes,
      priority: task.priority as Priority,
      energy: task.energy,
      status: task.status,
      areaName: areaNameOf(task.areaId, areaById, input.locale),
      dueOn: task.dueOn,
      overdueDays: daysOverdue(task, input.today),
    }));

  const prioritiesDoneToday = input.tasks.filter(
    (task) =>
      task.priority !== null &&
      task.status === "concluida" &&
      task.completedAt !== null &&
      toCalendarDate(task.completedAt) === input.today,
  ).length;

  const consistency = weekConsistency(weekCommitmentsOf(input.tasks, input.today));

  const habitStatuses = habitsOfDay(input.habits, input.habitLogs, input.today);
  const habits: TodayHabit[] = habitStatuses.map((status) => ({
    id: status.habit.id,
    name: status.habit.name,
    areaName: areaNameOf(status.habit.areaId, areaById, input.locale),
    doneToday: status.doneToday,
    weekCount: status.weekCount,
    targetPerWeek: status.targetPerWeek,
    streakDays: habitStreakDays(input.habitLogs, status.habit.id, input.today),
  }));
  const habitsSummary = habitsToday(
    habitStatuses.map((status) => ({ done: status.doneToday })),
  );

  const areas: TodayArea[] = sortAreas(input.areas).map((area) => {
    const signals = areaSignals(area.id, {
      tasks: input.tasks,
      plans: input.plans,
      lastActivityOn: null,
      today: input.today,
    });
    return {
      id: area.id,
      slug: area.slug,
      name: input.locale === "en-US" ? area.nameEn : area.namePt,
      pulse: pulseFor(signals),
      activeTasks: signals.activeTasks,
      activePlans: signals.activePlans,
    };
  });

  const xpTotal = input.xpEvents.reduce((total, event) => total + event.points, 0);

  return {
    today: input.today,
    alerts: criticalAlertCount(input.tasks, input.today),
    priorities,
    prioritiesDoneToday,
    consistency,
    habits,
    habitsSummary,
    areas,
    diagnostic: input.diagnostic,
    streak: computeStreak(input.xpEvents, input.today),
    level: levelProgress(xpTotal),
    xpTotal,
    mission: input.mission,
    missionDone: input.missionDone,
    empty: open.length === 0 && input.habits.length === 0 && input.areas.length === 0,
  };
}
