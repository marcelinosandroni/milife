"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { type CalendarDate, isCalendarDate } from "@/lib/domain/kernel";
import {
  completeReview as completeReviewDomain,
  createReviewDraft,
  type ReviewStatus,
  updateReview,
} from "@/lib/domain/reviews";
import { awardAchievementIfNew } from "@/lib/server/achievements";
import { createActionContext } from "@/lib/server/action-context";
import {
  type ActionResult,
  actionFailure,
  actionInvalid,
  actionOk,
  actionUnexpected,
} from "@/lib/server/action-result";
import { CompleteReviewActionSchema, SaveReviewDraftActionSchema } from "./schema";

export interface SaveReviewDraftActionData {
  reviewId: string;
  weekStart: CalendarDate;
  status: ReviewStatus;
  created: boolean;
}

/** Creates or updates the draft review of a week. A finished review is frozen. */
export async function saveReviewDraft(
  input: unknown,
): Promise<ActionResult<SaveReviewDraftActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = SaveReviewDraftActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);
    const data = parsed.data;

    if (!isCalendarDate(data.weekStart)) {
      return actionFailure({ code: "invalid_input", detail: "invalid_week_start" });
    }

    const existing = await ctx.repos.reviews.findByWeek(data.weekStart);
    if (existing) {
      const updated = updateReview(existing, {
        advances: data.advances,
        blockers: data.blockers,
        drops: data.drops,
        nextWeek: data.nextWeek,
        aiAudit: data.aiAudit,
      });
      if (!updated.ok) {
        return actionFailure({ code: "domain_error", detail: updated.error.code });
      }
      const saved = await ctx.repos.reviews.save(updated.value);
      revalidatePath("/revisao");
      return actionOk({
        reviewId: saved.id,
        weekStart: saved.weekStart,
        status: saved.status,
        created: false,
      });
    }

    const draft = createReviewDraft({
      id: randomUUID(),
      ownerId: ctx.userId,
      weekStart: data.weekStart,
      advances: data.advances,
      blockers: data.blockers,
      drops: data.drops,
      nextWeek: data.nextWeek,
      aiAudit: data.aiAudit,
    });
    if (!draft.ok) {
      return actionFailure({ code: "domain_error", detail: draft.error.code });
    }
    const saved = await ctx.repos.reviews.create(draft.value);
    revalidatePath("/revisao");
    return actionOk({
      reviewId: saved.id,
      weekStart: saved.weekStart,
      status: saved.status,
      created: true,
    });
  } catch (cause) {
    return actionUnexpected(cause);
  }
}

export interface CompleteReviewActionData {
  reviewId: string;
  status: ReviewStatus;
  /** `review_done` (+50) plus any achievement bonus unlocked. */
  xp: number;
}

/** Closes a draft review once all four steps are complete (+50 XP, `week_reviewed`). */
export async function completeReview(
  input: unknown,
): Promise<ActionResult<CompleteReviewActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = CompleteReviewActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);

    const review = await ctx.repos.reviews.findByWeek(parsed.data.weekStart);
    if (!review) return actionFailure({ code: "not_found", detail: "review_not_found" });

    const result = completeReviewDomain(review, ctx.now);
    if (!result.ok) {
      return actionFailure({ code: "domain_error", detail: result.error.code });
    }

    const saved = await ctx.repos.reviews.save(result.value.review);
    await ctx.repos.gamification.record(result.value.events);

    let xp = result.value.events.reduce((sum, event) => sum + event.points, 0);
    xp += await awardAchievementIfNew(
      ctx.repos,
      ctx.userId,
      "week_reviewed",
      ctx.now,
      saved.id,
    );

    revalidatePath("/revisao");
    revalidatePath("/");
    return actionOk({ reviewId: saved.id, status: saved.status, xp });
  } catch (cause) {
    return actionUnexpected(cause);
  }
}
