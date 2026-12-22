import type { Locale } from "@/lib/i18n/dictionary";

/** Queue eyebrow timestamps follow the same São Paulo clock as the shell. */
const TIME_ZONE = "America/Sao_Paulo";
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * An inbox item still "hot" when it landed less than an hour ago. Stitch paints
 * the newest row in the primary-container tone and the rest in text-secondary.
 */
export function isRecentInboxItem(createdAt: Date, now: Date): boolean {
  const age = now.getTime() - createdAt.getTime();
  return age >= 0 && age < HOUR_MS;
}

const DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const DAY_MONTH: Record<Locale, Intl.DateTimeFormat> = {
  "pt-BR": new Intl.DateTimeFormat("pt-BR", {
    timeZone: TIME_ZONE,
    day: "2-digit",
    month: "short",
  }),
  "en-US": new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    day: "2-digit",
    month: "short",
  }),
};

function spCalendarDay(date: Date): number {
  const [year = 1970, month = 1, day = 1] = DAY_KEY.format(date).split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function agoLabel(amount: number, unit: "min" | "hour", locale: Locale): string {
  if (unit === "min") {
    return locale === "pt-BR" ? `HÁ ${amount} MIN` : `${amount} MIN AGO`;
  }
  if (locale === "pt-BR") {
    return `HÁ ${amount} ${amount === 1 ? "HORA" : "HORAS"}`;
  }
  return `${amount} ${amount === 1 ? "HOUR" : "HOURS"} AGO`;
}

/**
 * Stitch eyebrow format: relative under 24h (`HÁ 18 MIN`, `HÁ 2 HORAS`), then
 * `ONTEM · 21:40`, then `18 DEZ · 14:12` (São Paulo time, locale month name).
 */
export function formatInboxTime(createdAt: Date, now: Date, locale: Locale): string {
  const diff = now.getTime() - createdAt.getTime();
  if (diff < MINUTE_MS) return locale === "pt-BR" ? "AGORA" : "NOW";

  const dayDiff = spCalendarDay(now) - spCalendarDay(createdAt);
  if (dayDiff === 0) {
    if (diff < HOUR_MS) return agoLabel(Math.floor(diff / MINUTE_MS), "min", locale);
    return agoLabel(Math.floor(diff / HOUR_MS), "hour", locale);
  }

  const clock = CLOCK.format(createdAt);
  if (dayDiff === 1) {
    return `${locale === "pt-BR" ? "ONTEM" : "YESTERDAY"} · ${clock}`;
  }

  const parts = DAY_MONTH[locale].formatToParts(createdAt);
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  const month = (parts.find((part) => part.type === "month")?.value ?? "").replace(
    /\.$/,
    "",
  );
  return `${day} ${month.toUpperCase()} · ${clock}`;
}
