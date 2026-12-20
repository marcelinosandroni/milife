import {
  addDays,
  type CalendarDate,
  diffCalendarDays,
  isCalendarDate,
  type XpEvent,
  type XpEventKind,
} from "../kernel";

/** Only these kinds make a day "active"; a capture alone never counts. */
export const STREAK_ACTIVE_KINDS = [
  "task_completed",
  "habit_done",
  "mission_done",
  "review_done",
] as const satisfies readonly XpEventKind[];

export const STREAK_BROKEN_MESSAGE = "Recomeça. Sem drama.";

export function isStreakActiveKind(kind: XpEventKind): boolean {
  return (STREAK_ACTIVE_KINDS as readonly XpEventKind[]).includes(kind);
}

export interface StreakEventLike {
  kind: XpEventKind;
  onDate: CalendarDate;
}

/** Distinct São Paulo calendar days with at least one streak-active event, sorted. */
export function activeStreakDates(events: readonly StreakEventLike[]): CalendarDate[] {
  const dates = new Set<CalendarDate>();
  for (const event of events) {
    if (isStreakActiveKind(event.kind)) {
      dates.add(event.onDate);
    }
  }
  return [...dates].sort();
}

export interface StreakState {
  /** Consecutive active days ending today, or yesterday while today is still open. */
  current: number;
  /** Longest consecutive run up to today. */
  longest: number;
  activeToday: boolean;
  /** True when the chain ended before yesterday: an empty day broke it. */
  broken: boolean;
  /** Message to show after a break; there is no penalty. */
  message: string | null;
}

function countRunEndingOn(active: ReadonlySet<CalendarDate>, end: CalendarDate): number {
  let run = 0;
  let cursor = end;
  while (active.has(cursor)) {
    run += 1;
    cursor = addDays(cursor, -1);
  }
  return run;
}

function longestRun(sortedDates: readonly CalendarDate[]): number {
  let best = 0;
  let run = 0;
  let previous: CalendarDate | null = null;
  for (const date of sortedDates) {
    if (previous !== null && diffCalendarDays(previous, date) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > best) {
      best = run;
    }
    previous = date;
  }
  return best;
}

/**
 * Computes streak state as of `today` from XP events. An empty day resets the
 * streak; missing a future day cannot break it, and today still being open
 * keeps yesterday's chain alive.
 */
export function computeStreak(
  events: readonly StreakEventLike[],
  today: CalendarDate,
): StreakState {
  if (!isCalendarDate(today)) {
    throw new RangeError(`Invalid calendar date: ${today}`);
  }
  const yesterday = addDays(today, -1);
  const sortedDates = activeStreakDates(events).filter((date) => date <= today);
  const active = new Set(sortedDates);
  const activeToday = active.has(today);

  let current = 0;
  if (activeToday) {
    current = countRunEndingOn(active, today);
  } else if (active.has(yesterday)) {
    current = countRunEndingOn(active, yesterday);
  }

  const longest = longestRun(sortedDates);
  const broken = current === 0 && longest > 0;

  return {
    current,
    longest,
    activeToday,
    broken,
    message: broken ? STREAK_BROKEN_MESSAGE : null,
  };
}

/** Convenience wrapper when events are full `XpEvent`s. */
export function computeStreakFromEvents(
  events: readonly Pick<XpEvent, "kind" | "onDate">[],
  today: CalendarDate,
): StreakState {
  return computeStreak(events, today);
}
