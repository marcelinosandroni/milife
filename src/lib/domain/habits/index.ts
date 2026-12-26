/**
 * Pure habit rules: one completion per habit per day, daily/weekly cadence and
 * the day's habit list. Emits `habit_done` XP events; never touches storage.
 */
import {
  addDays,
  type CalendarDate,
  endOfWeek,
  err,
  type Id,
  isCalendarDate,
  ok,
  type Result,
  type XpEvent,
} from "../kernel";

export const HABIT_CADENCES = ["daily", "weekly"] as const;
export type HabitCadence = (typeof HABIT_CADENCES)[number];

/** Plan §6 golden table: `habit_done` = +5 XP. */
export const HABIT_DONE_XP = 5;

export const DAYS_PER_WEEK = 7;

export interface Habit {
  id: Id;
  ownerId: Id;
  name: string;
  areaId: Id;
  cadence: HabitCadence;
  targetPerWeek: number;
  active: boolean;
  sort: number;
}

export interface NewHabit {
  id: Id;
  ownerId: Id;
  name: string;
  areaId: Id;
  cadence: string;
  targetPerWeek?: number;
  active?: boolean;
  sort?: number;
}

export interface HabitLog {
  habitId: Id;
  onDate: CalendarDate;
  done: boolean;
}

export type HabitError =
  | { code: "name_required" }
  | { code: "invalid_cadence"; cadence: string }
  | { code: "invalid_target_per_week"; targetPerWeek: number }
  | { code: "invalid_on_date"; onDate: string }
  | { code: "habit_inactive" }
  | { code: "cadence_target_reached"; targetPerWeek: number };

export function isHabitCadence(value: string): value is HabitCadence {
  return (HABIT_CADENCES as readonly string[]).includes(value);
}

/**
 * Stable slug derived from a habit name (`"Ler 30 min"` → `"ler-30-min"`).
 * Habits have no slug column, so MCP callers address a habit by this slug
 * (resolved against the owner's own habits) or by its uuid.
 */
export function habitSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Builds a habit. A daily habit targets all 7 days, so its `targetPerWeek` is
 * normalized to 7; a weekly habit keeps an explicit target between 1 and 7
 * (default 1).
 */
export function createHabit(input: NewHabit): Result<Habit, HabitError> {
  const name = input.name.trim();
  if (name.length === 0) {
    return err({ code: "name_required" });
  }
  if (!isHabitCadence(input.cadence)) {
    return err({ code: "invalid_cadence", cadence: input.cadence });
  }
  const targetPerWeek =
    input.cadence === "daily" ? DAYS_PER_WEEK : (input.targetPerWeek ?? 1);
  if (
    !Number.isInteger(targetPerWeek) ||
    targetPerWeek < 1 ||
    targetPerWeek > DAYS_PER_WEEK
  ) {
    return err({ code: "invalid_target_per_week", targetPerWeek });
  }
  return ok({
    id: input.id,
    ownerId: input.ownerId,
    name,
    areaId: input.areaId,
    cadence: input.cadence,
    targetPerWeek,
    active: input.active ?? true,
    sort: input.sort ?? 0,
  });
}

/** Monday opening the ISO week (Mon–Sun) that contains `date`. Throws on invalid dates. */
export function isoWeekStart(date: CalendarDate): CalendarDate {
  return addDays(endOfWeek(date), -(DAYS_PER_WEEK - 1));
}

/** Weekly goal: daily habits count 7 days; weekly habits use their target. */
export function weeklyTarget(habit: Habit): number {
  return habit.cadence === "daily" ? DAYS_PER_WEEK : habit.targetPerWeek;
}

export function isDoneOn(
  logs: readonly HabitLog[],
  habitId: Id,
  date: CalendarDate,
): boolean {
  return logs.some((log) => log.habitId === habitId && log.onDate === date && log.done);
}

/** Completed days of `habitId` inside the Mon–Sun week that contains `date`. */
export function weekCompletionCount(
  logs: readonly HabitLog[],
  habitId: Id,
  date: CalendarDate,
): number {
  const weekStart = isoWeekStart(date);
  const weekEnd = addDays(weekStart, DAYS_PER_WEEK - 1);
  let count = 0;
  for (const log of logs) {
    if (
      log.habitId === habitId &&
      log.done &&
      log.onDate >= weekStart &&
      log.onDate <= weekEnd
    ) {
      count += 1;
    }
  }
  return count;
}

export interface HabitDayStatus {
  habit: Habit;
  doneToday: boolean;
  weekCount: number;
  targetPerWeek: number;
  weekTargetMet: boolean;
  /** Active, not done today and weekly target not yet reached. */
  dueToday: boolean;
}

/** Progress of one habit on a calendar day. Throws `RangeError` on invalid dates. */
export function habitStatus(
  habit: Habit,
  logs: readonly HabitLog[],
  date: CalendarDate,
): HabitDayStatus {
  const doneToday = isDoneOn(logs, habit.id, date);
  const weekCount = weekCompletionCount(logs, habit.id, date);
  const targetPerWeek = weeklyTarget(habit);
  const weekTargetMet = weekCount >= targetPerWeek;
  return {
    habit,
    doneToday,
    weekCount,
    targetPerWeek,
    weekTargetMet,
    dueToday: habit.active && !doneToday && !weekTargetMet,
  };
}

/** Habit order used by every listing: sort, then name, then id. */
export function compareHabits(a: Habit, b: Habit): number {
  if (a.sort !== b.sort) return a.sort - b.sort;
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/** Active habits with their progress on `date`, ordered by sort then name. */
export function habitsOfDay(
  habits: readonly Habit[],
  logs: readonly HabitLog[],
  date: CalendarDate,
): HabitDayStatus[] {
  if (!isCalendarDate(date)) {
    throw new RangeError(`Invalid calendar date: ${date}`);
  }
  return [...habits]
    .filter((habit) => habit.active)
    .sort(compareHabits)
    .map((habit) => habitStatus(habit, logs, date));
}

export interface HabitLogResult {
  /** Logs after the completion; unchanged when the day was already logged. */
  logs: HabitLog[];
  log: HabitLog;
  /** False when the habit was already done on `onDate` (1×/day). */
  created: boolean;
  events: XpEvent[];
}

/**
 * Marks a habit done on a calendar day.
 *
 * - 1×/day: a second attempt on the same day is a no-op — same log, no XP.
 * - Cadence: a weekly habit stops being accepted once `targetPerWeek` days are
 *   done in the same Mon–Sun week; a new week resets it.
 * - Success appends the log and emits one `habit_done` (+5 XP) event.
 */
export function logHabit(
  habit: Habit,
  logs: readonly HabitLog[],
  onDate: CalendarDate,
): Result<HabitLogResult, HabitError> {
  if (!isCalendarDate(onDate)) {
    return err({ code: "invalid_on_date", onDate });
  }
  if (!habit.active) {
    return err({ code: "habit_inactive" });
  }
  const existing = logs.find(
    (log) => log.habitId === habit.id && log.onDate === onDate && log.done,
  );
  if (existing) {
    return ok({ logs: [...logs], log: existing, created: false, events: [] });
  }
  const targetPerWeek = weeklyTarget(habit);
  if (weekCompletionCount(logs, habit.id, onDate) >= targetPerWeek) {
    return err({ code: "cadence_target_reached", targetPerWeek });
  }
  const log: HabitLog = { habitId: habit.id, onDate, done: true };
  return ok({
    logs: [...logs, log],
    log,
    created: true,
    events: [
      {
        kind: "habit_done",
        points: HABIT_DONE_XP,
        refId: habit.id,
        onDate,
      },
    ],
  });
}
