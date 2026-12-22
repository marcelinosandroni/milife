import type { Locale } from "./dictionary";

/** Calendar dates and displayed times always speak São Paulo time. */
export const TIME_ZONE = "America/Sao_Paulo";

export type DateInput = Date | string | number;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Normalises every accepted input to a Date.
 *
 * A date-only string (`2026-12-20`) is a calendar day, not an instant: parsed
 * as UTC midnight it would render as the 19th in São Paulo. Anchor it at noon
 * UTC so every timezone on Earth formats the same calendar day it named.
 */
function toDate(value: DateInput): Date {
  if (typeof value === "string") {
    const match = DATE_ONLY.exec(value);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const calendarDate = new Date(Date.UTC(year, month - 1, day, 12));
      if (
        calendarDate.getUTCFullYear() !== year ||
        calendarDate.getUTCMonth() !== month - 1 ||
        calendarDate.getUTCDate() !== day
      ) {
        throw new RangeError(`Invalid date: ${value}`);
      }
      return calendarDate;
    }
  }

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid date: ${String(value)}`);
  }
  return date;
}

const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: TIME_ZONE,
};

const LONG_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  dateStyle: "long",
  timeZone: TIME_ZONE,
};

const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  ...DATE_OPTIONS,
  hour: "2-digit",
  minute: "2-digit",
  // No hourCycle override: pt-BR reads 22:30, en-US reads 10:30 PM.
};

/** Short numeric date: `20/12/2026` (pt-BR) or `12/20/2026` (en-US). */
export function formatDate(value: DateInput, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, DATE_OPTIONS).format(toDate(value));
}

const DAY_MONTH_OPTIONS: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "short",
  timeZone: TIME_ZONE,
};

/** Compact day and month: `14 dez` (pt-BR) or `Dec 14` (en-US). */
export function formatDayMonth(value: DateInput, locale: Locale): string {
  const formatted = new Intl.DateTimeFormat(locale, DAY_MONTH_OPTIONS).format(
    toDate(value),
  );
  return locale === "pt-BR"
    ? formatted.replace(/\s+de\s+/i, " ").replace(/\.$/, "")
    : formatted.replace(/\.$/, "");
}

/** Long written date: `20 de dezembro de 2026` or `December 20, 2026`. */
export function formatLongDate(value: DateInput, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, LONG_DATE_OPTIONS).format(toDate(value));
}

/** Date and time in São Paulo time, locale-ordered and locale-formatted. */
export function formatDateTime(value: DateInput, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, DATE_TIME_OPTIONS).format(toDate(value));
}

/** Locale number grouping/decimals: `1.234.567,89` vs `1,234,567.89`. */
export function formatNumber(
  value: number,
  locale: Locale,
  options: Intl.NumberFormatOptions = {},
): string {
  return new Intl.NumberFormat(locale, options).format(value);
}

/** Fraction (0.842 → `84,2%` / `84.2%`). One decimal at most by default. */
export function formatPercent(
  value: number,
  locale: Locale,
  options: Intl.NumberFormatOptions = {},
): string {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
    ...options,
  }).format(value);
}

/**
 * Currency defaults to BRL: the app tracks the owner's money in reais in both
 * languages; the locale decides separator and symbol placement, never the
 * currency itself. Pass `currency` explicitly for anything else.
 */
export function formatCurrency(value: number, locale: Locale, currency = "BRL"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(value);
}
