import { renderAuditText } from "@/lib/ai/audit-text";
import type { PersonaOutput } from "@/lib/ai/provider";
import type { Area } from "@/lib/domain/areas";
import type { Idea } from "@/lib/domain/ideas";
import { addDays, type CalendarDate, toCalendarDate } from "@/lib/domain/kernel";
import {
  prefillAdvances,
  REVIEW_DONE_XP,
  REVIEW_STEPS,
  type Review,
  type ReviewStatus,
  type ReviewStep,
  weekEvidence,
} from "@/lib/domain/reviews";
import type { Task } from "@/lib/domain/tasks";
import type { Locale } from "@/lib/i18n/dictionary";

/** Plain area fields the wizard needs to label evidence and advances. */
export interface ReviewAreaOption {
  id: string;
  slug: string;
  namePt: string;
  nameEn: string;
}

export interface ReviewEvidenceItem {
  title: string;
  areaId: string | null;
}

/** Mutable form fields of a weekly review, saved through the server action. */
export interface ReviewDraftShape {
  advances: string[];
  blockers: string;
  drops: string;
  nextWeek: string;
  aiAudit: string | null;
}

/** Everything the `/revisao` screen receives from the server loader. */
export interface ReviewScreenData extends ReviewDraftShape {
  weekStart: CalendarDate;
  weekNumber: number;
  status: ReviewStatus;
  completedOn: CalendarDate | null;
  areas: ReviewAreaOption[];
  evidence: {
    count: number;
    items: ReviewEvidenceItem[];
  };
  facts: {
    deliveries: number;
    postponed: number;
    incubating: number;
  };
  xpReward: number;
}

export interface BuildReviewScreenDataInput {
  weekStart: CalendarDate;
  review: Review | null;
  tasks: readonly Task[];
  areas: readonly Area[];
  ideas: readonly Idea[];
}

/**
 * Builds the wizard's initial state from the week's stored review and domain
 * snapshots. A week without a review starts with advances pre-filled from the
 * completed tasks (P7: comment, don't type from scratch).
 */
export function buildReviewScreenData(
  input: BuildReviewScreenDataInput,
): ReviewScreenData {
  const evidence = weekEvidence(input.tasks, input.weekStart);
  const review = input.review;
  const draft: ReviewDraftShape = review
    ? {
        advances: [...review.advances],
        blockers: review.blockers,
        drops: review.drops,
        nextWeek: review.nextWeek,
        aiAudit: review.aiAudit,
      }
    : {
        advances: prefillAdvances(evidence),
        blockers: "",
        drops: "",
        nextWeek: "",
        aiAudit: null,
      };

  return {
    weekStart: input.weekStart,
    weekNumber: isoWeekNumber(input.weekStart),
    status: review?.status ?? "draft",
    completedOn: review?.completedAt ? toCalendarDate(review.completedAt) : null,
    ...draft,
    areas: input.areas.map((area) => ({
      id: area.id,
      slug: area.slug,
      namePt: area.namePt,
      nameEn: area.nameEn,
    })),
    evidence: {
      count: evidence.count,
      items: evidence.items.map((item) => ({ title: item.title, areaId: item.areaId })),
    },
    facts: {
      deliveries: evidence.count,
      postponed: input.tasks.filter((task) => task.status === "adiada").length,
      incubating: input.ideas.filter((idea) => idea.status === "incubating").length,
    },
    xpReward: REVIEW_DONE_XP,
  };
}

function parseCalendarDate(date: CalendarDate): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12));
}

/** ISO-8601 week number (Monday first, week 1 contains the first Thursday). */
export function isoWeekNumber(date: CalendarDate): number {
  const target = parseCalendarDate(date);
  target.setUTCDate(target.getUTCDate() - ((target.getUTCDay() + 6) % 7) + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4, 12));
  firstThursday.setUTCDate(
    firstThursday.getUTCDate() - ((firstThursday.getUTCDay() + 6) % 7) + 3,
  );
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  return 1 + Math.round((target.getTime() - firstThursday.getTime()) / weekMs);
}

/** Short day/month range for the week, without timezone drift. */
export function formatWeekRange(weekStart: CalendarDate, locale: Locale): string {
  const formatter = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
  const label = (date: CalendarDate): string =>
    formatter.format(parseCalendarDate(date)).replace(/\.$/, "");
  return `${label(weekStart)} – ${label(addDays(weekStart, 6))}`;
}

export function formatCompletedDate(date: CalendarDate, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(parseCalendarDate(date));
}

/** Fills `{name}` placeholders in a dictionary template. */
export function formatMessage(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : String(value);
  });
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "with",
  "for",
  "from",
  "this",
  "that",
  "para",
  "com",
  "sem",
  "uma",
  "uns",
  "umas",
  "dos",
  "das",
  "nos",
  "nas",
  "por",
  "que",
]);

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function compactText(value: string): string {
  return normalizeText(value)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenize(value: string): string[] {
  return compactText(value)
    .split(" ")
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

/**
 * Finds the area of the week's delivery that an advance line came from. The
 * seeded review holds short, hand-written lines rather than task ids, so the
 * match is lexical: containment first, then shared meaningful tokens. No
 * match means no chip — never a guessed area.
 */
export function matchAdvanceArea(
  text: string,
  evidence: readonly ReviewEvidenceItem[],
  areas: readonly ReviewAreaOption[],
): ReviewAreaOption | null {
  if (evidence.length === 0 || areas.length === 0) return null;
  const advanceCompact = compactText(text);
  if (advanceCompact.length === 0) return null;
  const advanceTokens = tokenize(text);

  let best: { score: number; areaId: string } | null = null;
  for (const item of evidence) {
    if (!item.areaId) continue;
    const titleCompact = compactText(item.title);
    if (titleCompact.length === 0) continue;
    const titleTokens = tokenize(item.title);
    const score =
      advanceCompact.includes(titleCompact) || titleCompact.includes(advanceCompact)
        ? 1000 + Math.min(advanceTokens.length, titleTokens.length)
        : advanceTokens.filter((token) => titleTokens.includes(token)).length;
    if (score >= 2 && (!best || score > best.score)) {
      best = { score, areaId: item.areaId };
    }
  }
  if (!best) return null;
  return areas.find((area) => area.id === best.areaId) ?? null;
}

export function areaDisplayName(area: ReviewAreaOption, locale: Locale): string {
  return locale === "pt-BR" ? area.namePt : area.nameEn;
}

/** Steps still missing the minimum content the domain requires to close. */
export function missingDraftSteps(
  draft: Pick<ReviewDraftShape, "advances" | "blockers" | "drops" | "nextWeek">,
): ReviewStep[] {
  return REVIEW_STEPS.filter((step) => {
    switch (step) {
      case "advances":
        return !draft.advances.some((item) => item.trim().length > 0);
      case "blockers":
        return draft.blockers.trim().length === 0;
      case "drops":
        return draft.drops.trim().length === 0;
      case "nextWeek":
        return draft.nextWeek.trim().length === 0;
      default:
        return false;
    }
  });
}

export type AuditBlock =
  | { kind: "paragraph"; lines: string[] }
  | { kind: "list"; lines: string[] };

/** Splits the stored audit text into paragraphs and evidence bullet lists. */
export function auditBlocks(text: string): AuditBlock[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0)
    .map((block): AuditBlock => {
      const lines = block
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      if (lines.length > 0 && lines.every((line) => line.startsWith("- "))) {
        return { kind: "list", lines: lines.map((line) => line.slice(2).trim()) };
      }
      return { kind: "paragraph", lines };
    });
}

export interface KeyedAuditBlock {
  key: string;
  kind: AuditBlock["kind"];
  primary: boolean;
  lines: { key: string; text: string }[];
}

/** Stable content-derived keys for rendering an audit without array indices. */
export function keyedAuditBlocks(text: string): KeyedAuditBlock[] {
  const seen = new Map<string, number>();
  const unique = (base: string): string => {
    const next = (seen.get(base) ?? 0) + 1;
    seen.set(base, next);
    return next === 1 ? base : `${base}#${next}`;
  };
  return auditBlocks(text).map((block, position) => {
    const blockKey = unique(`${block.kind}:${block.lines.join("\n")}`);
    return {
      key: blockKey,
      kind: block.kind,
      primary: position === 0 && block.kind === "paragraph",
      lines: block.lines.map((line) => ({
        key: unique(`${blockKey}:${line}`),
        text: line,
      })),
    };
  });
}

function parseAuditOutput(payload: unknown): PersonaOutput | null {
  if (typeof payload !== "object" || payload === null) return null;
  const output = (payload as { output?: unknown }).output;
  if (typeof output !== "object" || output === null) return null;
  const candidate = output as Record<string, unknown>;
  const { headline, diagnosis, action, evidence, roast } = candidate;
  if (
    typeof headline !== "string" ||
    headline.trim().length === 0 ||
    typeof diagnosis !== "string" ||
    diagnosis.trim().length === 0 ||
    typeof action !== "string" ||
    action.trim().length === 0
  ) {
    return null;
  }
  if (!Array.isArray(evidence)) return null;
  const evidenceItems: string[] = [];
  for (const item of evidence) {
    if (typeof item !== "string" || item.trim().length === 0) return null;
    evidenceItems.push(item);
  }
  if (roast !== undefined && typeof roast !== "string") return null;
  return {
    headline,
    diagnosis,
    evidence: evidenceItems,
    action,
    ...(roast !== undefined && roast.trim().length > 0 ? { roast } : {}),
  };
}

/** Extracts the rendered audit text from the `/api/ai/review-audit` response. */
export function auditTextFromApiResponse(payload: unknown): string | null {
  const output = parseAuditOutput(payload);
  return output ? renderAuditText(output) : null;
}
