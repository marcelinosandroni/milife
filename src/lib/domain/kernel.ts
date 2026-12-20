/**
 * Pure domain kernel: ids, São Paulo calendar dates, Result and the XP domain
 * event. Only sibling domain modules and zod (in schemas.ts) may be imported
 * here — never next, react, supabase or any I/O.
 */

export type Id = string;

/** A calendar day (`YYYY-MM-DD`) as seen in America/Sao_Paulo, never an instant. */
export type CalendarDate = string;

export const TIME_ZONE = "America/Sao_Paulo";

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

function utcMs(date: CalendarDate): number {
  const match = CALENDAR_DATE_PATTERN.exec(date);
  if (!match) {
    throw new RangeError(`Invalid calendar date: ${date}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const value = Date.UTC(year, month - 1, day);
  const check = new Date(value);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date: ${date}`);
  }
  return value;
}

export function isCalendarDate(value: string): value is CalendarDate {
  try {
    utcMs(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * The calendar day an instant falls on in São Paulo. Late-night UTC instants
 * still belong to the previous São Paulo day: `2026-12-21T02:30Z` is
 * `2026-12-20` in America/Sao_Paulo.
 */
export function toCalendarDate(
  instant: Date,
  timeZone: string = TIME_ZONE,
): CalendarDate {
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError("Invalid instant");
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const pick = (type: Intl.DateTimeFormatPartTypes): string | undefined =>
    parts.find((part) => part.type === type)?.value;
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  if (!year || !month || !day) {
    throw new RangeError(`Cannot resolve calendar date in timezone ${timeZone}`);
  }
  return `${year}-${month}-${day}`;
}

/** Calendar arithmetic in UTC days — immune to local timezone and DST shifts. */
export function addDays(date: CalendarDate, days: number): CalendarDate {
  if (!Number.isInteger(days)) {
    throw new RangeError(`days must be an integer: ${days}`);
  }
  return new Date(utcMs(date) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function diffCalendarDays(from: CalendarDate, to: CalendarDate): number {
  return (utcMs(to) - utcMs(from)) / MS_PER_DAY;
}

/** Monday opening the ISO week (Monday–Sunday) that contains `date`. */
export function startOfWeek(date: CalendarDate): CalendarDate {
  const dayOfWeek = new Date(utcMs(date)).getUTCDay();
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  return addDays(date, -daysSinceMonday);
}

/** Sunday closing the ISO week (Monday–Sunday) that contains `date`. */
export function endOfWeek(date: CalendarDate): CalendarDate {
  const dayOfWeek = new Date(utcMs(date)).getUTCDay();
  const daysUntilSunday = (7 - dayOfWeek) % 7;
  return addDays(date, daysUntilSunday);
}

export const XP_EVENT_KINDS = [
  "capture",
  "triage",
  "task_completed",
  "habit_done",
  "idea_promoted",
  "mission_done",
  "review_done",
  "achievement",
] as const;

export type XpEventKind = (typeof XP_EVENT_KINDS)[number];

/**
 * Domain event mirroring one `xp_events` row. Pure transitions return these
 * events instead of writing them; an adapter persists them through a port.
 */
export interface XpEvent {
  kind: XpEventKind;
  points: number;
  refId: Id | null;
  /** São Paulo calendar day the award counts for. */
  onDate: CalendarDate;
}
