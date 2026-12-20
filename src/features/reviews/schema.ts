import { z } from "zod";
import { CalendarDateSchema } from "@/lib/domain/schemas";

const ReviewTextSchema = z.string().max(5000);

export const SaveReviewDraftActionSchema = z.object({
  /** Monday opening the ISO week, `YYYY-MM-DD`. */
  weekStart: CalendarDateSchema,
  advances: z.array(z.string().max(500)).max(50).optional(),
  blockers: ReviewTextSchema.optional(),
  drops: ReviewTextSchema.optional(),
  nextWeek: ReviewTextSchema.optional(),
  aiAudit: ReviewTextSchema.nullable().optional(),
});

export const CompleteReviewActionSchema = z.object({
  weekStart: CalendarDateSchema,
});
