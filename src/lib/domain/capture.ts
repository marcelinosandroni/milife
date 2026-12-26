import {
  addDays,
  type CalendarDate,
  endOfWeek,
  err,
  ok,
  type Result,
  toCalendarDate,
} from "./kernel";
import type { Energy } from "./tasks";

/**
 * One-line capture grammar: `#area`, `!alta|!media|!baixa`, `/hoje|/amanha|/semana`.
 * `#area` accepts a bare slug (`#estudos`) or a full path in the area tree
 * (`#trabalho/bees`). Example: `Estudar SQL #estudos !alta /hoje` → area
 * `estudos`, energy `alta`, due today in São Paulo. Unknown `#`/`!`/`/` tokens
 * stay in the text so a capture never loses what the user typed.
 */
export interface CaptureDraft {
  /** Trimmed input exactly as typed; the inbox item persists it as `raw_text`. */
  rawText: string;
  /** Input without capture tokens; empty when the input carried tokens only. */
  text: string;
  areaSlug: string | null;
  energy: Energy | null;
  dueOn: CalendarDate | null;
}

export type CaptureError = { code: "empty_input" };

const AREA_SLUG_PATTERN = /^[a-z0-9][a-z0-9_-]*(\/[a-z0-9][a-z0-9_-]*)*$/;

const ENERGY_ALIASES: Record<string, Energy> = {
  alta: "alta",
  media: "media",
  baixa: "baixa",
};

function fold(token: string): string {
  return token
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export function parseCapture(
  input: string,
  now: Date = new Date(),
): Result<CaptureDraft, CaptureError> {
  const rawText = input.trim();
  if (rawText.length === 0) {
    return err({ code: "empty_input" });
  }

  const today = toCalendarDate(now);
  let areaSlug: string | null = null;
  let energy: Energy | null = null;
  let dueOn: CalendarDate | null = null;
  const textTokens: string[] = [];

  for (const token of rawText.split(/\s+/)) {
    if (token.startsWith("#") && token.length > 1) {
      const slug = fold(token.slice(1));
      if (AREA_SLUG_PATTERN.test(slug)) {
        areaSlug = slug;
        continue;
      }
    } else if (token.startsWith("!") && token.length > 1) {
      const alias = ENERGY_ALIASES[fold(token.slice(1))];
      if (alias) {
        energy = alias;
        continue;
      }
    } else if (token.startsWith("/") && token.length > 1) {
      const keyword = fold(token.slice(1));
      if (keyword === "hoje") {
        dueOn = today;
        continue;
      }
      if (keyword === "amanha") {
        dueOn = addDays(today, 1);
        continue;
      }
      if (keyword === "semana") {
        dueOn = endOfWeek(today);
        continue;
      }
    }
    textTokens.push(token);
  }

  return ok({
    rawText,
    text: textTokens.join(" "),
    areaSlug,
    energy,
    dueOn,
  });
}
