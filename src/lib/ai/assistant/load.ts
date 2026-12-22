import { habitsOfDay } from "../../domain/habits";
import type { ConsistencyCommitment, HabitFact } from "../../domain/insights";
import {
  addDays,
  type CalendarDate,
  type Id,
  startOfWeek,
  toCalendarDate,
} from "../../domain/kernel";
import type { Repositories } from "../../domain/ports";
import type { Review } from "../../domain/reviews";
import type { Task } from "../../domain/tasks";
import type { DayFactsInput, WeekFactsInput } from "./facts";

/**
 * Bridges repositories to the pure fact collectors (TASK-7.3): the route
 * handlers read domain rows through the ports and hand plain inputs to the
 * assistant services. No domain rule is re-implemented here.
 */

export type AssistantRepos = Pick<
  Repositories,
  "tasks" | "ideas" | "content" | "reviews" | "gamification"
>;

export interface AssistantLoadContext {
  ownerId: Id;
  now: Date;
  /** Defaults to the Monday of the calendar week that contains `now`. */
  weekStart?: CalendarDate;
}

/** Today's habits as `done` flags, in display order. */
export const loadHabitFacts = async (
  repos: AssistantRepos,
  today: CalendarDate,
): Promise<HabitFact[]> => {
  const [habits, logs] = await Promise.all([
    repos.content.listHabits(),
    repos.content.listHabitLogs({ from: today, to: today }),
  ]);
  return habitsOfDay(habits, logs, today).map((status) => ({ done: status.doneToday }));
};

/**
 * Critical commitments of the week: tasks with a priority that are due in the
 * week or were completed in the week. Each task counts once.
 */
export const weekCommitmentsOf = (
  tasks: readonly Task[],
  weekStart: CalendarDate,
): ConsistencyCommitment[] => {
  const weekEnd = addDays(weekStart, 6);
  const inWeek = (date: CalendarDate): boolean => date >= weekStart && date <= weekEnd;
  return tasks
    .filter(
      (task) =>
        task.priority !== null &&
        ((task.dueOn !== null && inWeek(task.dueOn)) ||
          (task.completedAt !== null && inWeek(toCalendarDate(task.completedAt)))),
    )
    .map((task) => ({
      status: task.status,
      priority: task.priority,
      postponedCount: task.postponedCount,
    }));
};

export const loadDayFactsInput = async (
  repos: AssistantRepos,
  context: AssistantLoadContext,
): Promise<DayFactsInput> => {
  const today = toCalendarDate(context.now);
  const weekStart = context.weekStart ?? startOfWeek(today);
  const [tasks, habits, streak] = await Promise.all([
    repos.tasks.list(),
    loadHabitFacts(repos, today),
    repos.gamification.getStreak(context.ownerId),
  ]);
  return {
    today,
    tasks,
    habits,
    streakDays: streak.current,
    weekCommitments: weekCommitmentsOf(tasks, weekStart),
  };
};

export interface WeekFactsLoad {
  input: WeekFactsInput;
  review: Review | null;
}

export const loadWeekFactsInput = async (
  repos: AssistantRepos,
  context: AssistantLoadContext,
): Promise<WeekFactsLoad> => {
  const today = toCalendarDate(context.now);
  const weekStart = context.weekStart ?? startOfWeek(today);
  const [tasks, ideas, habits, streak, review] = await Promise.all([
    repos.tasks.list(),
    repos.ideas.list(),
    loadHabitFacts(repos, today),
    repos.gamification.getStreak(context.ownerId),
    repos.reviews.findByWeek(weekStart),
  ]);
  return {
    review,
    input: {
      weekStart,
      today,
      tasks,
      ideas,
      habits,
      streakDays: streak.current,
      weekCommitments: weekCommitmentsOf(tasks, weekStart),
      review: review
        ? {
            advances: review.advances,
            blockers: review.blockers,
            drops: review.drops,
            nextWeek: review.nextWeek,
          }
        : null,
    },
  };
};
