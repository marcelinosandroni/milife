import {
  addDays,
  type CalendarDate,
  err,
  type Id,
  isCalendarDate,
  ok,
  type Result,
  startOfWeek,
  toCalendarDate,
  type XpEvent,
} from "../kernel";
import type { TaskStatus } from "../tasks";

/**
 * Weekly review in four steps (plan §5.2, screen 08): what advanced, what
 * blocked, what to drop and next week. The steps are always walked in this
 * order; the review stores one `reviews` row.
 */
export const REVIEW_STEPS = ["advances", "blockers", "drops", "nextWeek"] as const;
export type ReviewStep = (typeof REVIEW_STEPS)[number];

export const REVIEW_STEP_COUNT = REVIEW_STEPS.length;

export const REVIEW_STATUSES = ["draft", "done"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** Plan §6: completing the weekly review awards `review_done` +50. */
export const REVIEW_DONE_XP = 50;

export interface Review {
  id: Id;
  ownerId: Id;
  /** Monday opening the reviewed ISO week. */
  weekStart: CalendarDate;
  /** Evidence collected in step 1 ("o que avancei"). */
  advances: string[];
  blockers: string;
  drops: string;
  nextWeek: string;
  aiAudit: string | null;
  status: ReviewStatus;
  completedAt: Date | null;
}

export interface NewReview {
  id: Id;
  ownerId: Id;
  weekStart: CalendarDate;
  advances?: readonly string[];
  blockers?: string;
  drops?: string;
  nextWeek?: string;
  aiAudit?: string | null;
}

export interface ReviewPatch {
  advances?: readonly string[];
  blockers?: string;
  drops?: string;
  nextWeek?: string;
  aiAudit?: string | null;
}

export type ReviewError =
  | { code: "invalid_week_start"; weekStart: string }
  | { code: "week_start_not_monday"; weekStart: CalendarDate }
  | { code: "review_already_done" }
  | { code: "review_incomplete"; missingSteps: ReviewStep[] };

function normalizeAdvances(advances: readonly string[]): string[] {
  return advances.map((item) => item.trim()).filter((item) => item.length > 0);
}

/** A review week always starts on a Monday. */
export function isWeekStart(date: CalendarDate): boolean {
  return isCalendarDate(date) && startOfWeek(date) === date;
}

function validateWeekStart(weekStart: string): Result<CalendarDate, ReviewError> {
  if (!isCalendarDate(weekStart)) {
    return err({ code: "invalid_week_start", weekStart });
  }
  if (!isWeekStart(weekStart)) {
    return err({ code: "week_start_not_monday", weekStart });
  }
  return ok(weekStart);
}

export function reviewStepIndex(step: ReviewStep): number {
  return REVIEW_STEPS.indexOf(step);
}

export function nextReviewStep(step: ReviewStep): ReviewStep | null {
  const index = reviewStepIndex(step);
  if (index < 0) return null;
  return REVIEW_STEPS[index + 1] ?? null;
}

export function previousReviewStep(step: ReviewStep): ReviewStep | null {
  const index = reviewStepIndex(step);
  if (index <= 0) return null;
  return REVIEW_STEPS[index - 1] ?? null;
}

/** Builds a draft review for the ISO week starting on `weekStart`. */
export function createReviewDraft(input: NewReview): Result<Review, ReviewError> {
  const weekStart = validateWeekStart(input.weekStart);
  if (!weekStart.ok) {
    return weekStart;
  }
  return ok({
    id: input.id,
    ownerId: input.ownerId,
    weekStart: weekStart.value,
    advances: normalizeAdvances(input.advances ?? []),
    blockers: input.blockers?.trim() ?? "",
    drops: input.drops?.trim() ?? "",
    nextWeek: input.nextWeek?.trim() ?? "",
    aiAudit: input.aiAudit?.trim() || null,
    status: "draft",
    completedAt: null,
  });
}

function hasText(value: string): boolean {
  return value.trim().length > 0;
}

/** Step 1 needs at least one piece of evidence; the other steps need text. */
export function stepIsComplete(review: Review, step: ReviewStep): boolean {
  switch (step) {
    case "advances":
      return review.advances.some(hasText);
    case "blockers":
      return hasText(review.blockers);
    case "drops":
      return hasText(review.drops);
    case "nextWeek":
      return hasText(review.nextWeek);
  }
}

export function completedReviewSteps(review: Review): ReviewStep[] {
  return REVIEW_STEPS.filter((step) => stepIsComplete(review, step));
}

export function missingReviewSteps(review: Review): ReviewStep[] {
  return REVIEW_STEPS.filter((step) => !stepIsComplete(review, step));
}

export interface ReviewProgress {
  step: ReviewStep;
  /** Zero-based position of `step` in the four-step walk. */
  index: number;
  total: number;
  completed: number;
  /** Completed steps over total steps, rounded to 0..100. */
  percent: number;
}

export function reviewProgress(
  review: Review,
  step: ReviewStep = REVIEW_STEPS[0],
): ReviewProgress {
  const completed = completedReviewSteps(review).length;
  return {
    step,
    index: reviewStepIndex(step),
    total: REVIEW_STEP_COUNT,
    completed,
    percent: Math.round((completed / REVIEW_STEP_COUNT) * 100),
  };
}

/** Edits a draft review. A finished review is frozen. */
export function updateReview(
  review: Review,
  patch: ReviewPatch,
): Result<Review, ReviewError> {
  if (review.status === "done") {
    return err({ code: "review_already_done" });
  }
  return ok({
    ...review,
    advances:
      patch.advances === undefined ? review.advances : normalizeAdvances(patch.advances),
    blockers: patch.blockers === undefined ? review.blockers : patch.blockers.trim(),
    drops: patch.drops === undefined ? review.drops : patch.drops.trim(),
    nextWeek: patch.nextWeek === undefined ? review.nextWeek : patch.nextWeek.trim(),
    aiAudit: patch.aiAudit === undefined ? review.aiAudit : patch.aiAudit?.trim() || null,
  });
}

export interface ReviewCompletion {
  review: Review;
  /** `review_done` XP event for the application to persist through its port. */
  events: XpEvent[];
}

/**
 * Closes the review: all four steps must be complete first. Emits one
 * `review_done` event worth +50 XP; persisting is the adapter's job.
 */
export function completeReview(
  review: Review,
  now: Date,
): Result<ReviewCompletion, ReviewError> {
  if (review.status === "done") {
    return err({ code: "review_already_done" });
  }
  const missingSteps = missingReviewSteps(review);
  if (missingSteps.length > 0) {
    return err({ code: "review_incomplete", missingSteps });
  }
  return ok({
    review: { ...review, status: "done", completedAt: now },
    events: [
      {
        kind: "review_done",
        points: REVIEW_DONE_XP,
        refId: review.id,
        onDate: toCalendarDate(now),
      },
    ],
  });
}

/** Minimal task shape used to collect the week's evidence. */
export type WeekDelivery = {
  title: string;
  areaId: Id | null;
  status: TaskStatus;
  completedAt: Date | null;
};

export interface WeekEvidenceItem {
  title: string;
  areaId: Id | null;
  completedOn: CalendarDate;
}

export interface WeekEvidence {
  weekStart: CalendarDate;
  weekEnd: CalendarDate;
  /** Tasks completed inside the week ("16 entregas na semana"). */
  count: number;
  items: WeekEvidenceItem[];
}

/** Completed tasks whose São Paulo completion date falls in the review week. */
export function weekEvidence(
  deliveries: readonly WeekDelivery[],
  weekStart: CalendarDate,
): WeekEvidence {
  const weekEnd = addDays(weekStart, 6);
  const rows: WeekEvidenceItem[] = [];
  for (const delivery of deliveries) {
    if (delivery.status !== "concluida" || delivery.completedAt === null) {
      continue;
    }
    const completedOn = toCalendarDate(delivery.completedAt);
    if (completedOn < weekStart || completedOn > weekEnd) {
      continue;
    }
    rows.push({ title: delivery.title, areaId: delivery.areaId, completedOn });
  }
  rows.sort((a, b) => {
    if (a.completedOn !== b.completedOn) {
      return a.completedOn < b.completedOn ? -1 : 1;
    }
    if (a.title !== b.title) {
      return a.title < b.title ? -1 : 1;
    }
    return 0;
  });
  return { weekStart, weekEnd, count: rows.length, items: rows };
}

/** Pre-fills step 1 with the week's deliveries (plan P7: comment, don't type). */
export function prefillAdvances(evidence: WeekEvidence): string[] {
  return evidence.items.map((item) => item.title);
}
