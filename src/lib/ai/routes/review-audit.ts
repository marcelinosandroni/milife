import { startOfWeek, toCalendarDate } from "../../domain/kernel";
import type { Review } from "../../domain/reviews";
import { isWeekStart, updateReview } from "../../domain/reviews";
import { loadWeekFactsInput } from "../assistant/load";
import { AuditWeekResponseSchema } from "../assistant/schemas";
import { auditWeek } from "../assistant/service";
import type { PersonaOutput } from "../provider";
import type { AiRouteContext, AiRouteContextResolver } from "./context";
import {
  errorResponse,
  jsonResponse,
  readJsonBody,
  routeErrorResponse,
  validationErrorResponse,
} from "./http";
import { ReviewAuditRequestSchema } from "./schemas";

export interface ReviewAuditHandlerDeps {
  resolveContext: AiRouteContextResolver;
}

/** Plain-text rendering of a persona answer, as stored in `reviews.ai_audit`. */
export const renderAuditText = (output: PersonaOutput): string => {
  const lines = [output.headline, "", output.diagnosis];
  if (output.evidence.length > 0) {
    lines.push("", output.evidence.map((item) => `- ${item}`).join("\n"));
  }
  lines.push("", output.action);
  if (output.roast) lines.push("", output.roast);
  return lines.join("\n");
};

/** A draft review accepts the audit text; a finished or missing one does not. */
const persistAudit = async (
  context: AiRouteContext,
  review: Review | null,
  output: PersonaOutput,
): Promise<boolean> => {
  if (review?.status !== "draft") return false;
  const updated = updateReview(review, { aiAudit: renderAuditText(output) });
  if (!updated.ok) return false;
  await context.repos.reviews.save(updated.value);
  return true;
};

/**
 * POST /api/ai/review-audit — audits the weekly review against real facts.
 * When a draft review exists for the week, the rendered audit is persisted in
 * `reviews.ai_audit` (header `x-ai-audit-persisted: true`).
 */
export const createReviewAuditHandler =
  (deps: ReviewAuditHandlerDeps) =>
  async (request: Request): Promise<Response> => {
    try {
      const context = await deps.resolveContext(request);
      if (!context) return errorResponse(401, "unauthorized");

      const body = await readJsonBody(request, { allowEmpty: true });
      if (!body.ok) return body.response;
      const parsed = ReviewAuditRequestSchema.safeParse(body.value);
      if (!parsed.success) return validationErrorResponse(parsed.error);

      const today = toCalendarDate(context.now);
      const weekStart = parsed.data.weekStart ?? startOfWeek(today);
      if (!isWeekStart(weekStart)) {
        return errorResponse(400, "invalid_request", {
          fields: { weekStart: "weekStart must be a Monday" },
        });
      }

      const { input, review } = await loadWeekFactsInput(context.repos, {
        ownerId: context.ownerId,
        now: context.now,
        weekStart,
      });
      const result = await auditWeek(input, {
        provider: context.provider,
        locale: parsed.data.locale,
      });
      const payload = AuditWeekResponseSchema.parse(result);
      const persisted = await persistAudit(context, review, payload.output);

      return jsonResponse(200, payload, {
        "x-ai-provider": context.provider.name,
        "x-ai-audit-persisted": persisted ? "true" : "false",
      });
    } catch (error) {
      return routeErrorResponse(error);
    }
  };
