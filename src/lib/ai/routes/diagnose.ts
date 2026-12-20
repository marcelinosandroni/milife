import { loadDayFactsInput } from "../assistant/load";
import { DiagnoseDayResponseSchema } from "../assistant/schemas";
import { diagnoseDay } from "../assistant/service";
import type { AiRouteContextResolver } from "./context";
import {
  errorResponse,
  jsonResponse,
  readJsonBody,
  routeErrorResponse,
  validationErrorResponse,
} from "./http";
import { DiagnoseRequestSchema } from "./schemas";

export interface DiagnoseHandlerDeps {
  resolveContext: AiRouteContextResolver;
}

/**
 * POST /api/ai/diagnose — day diagnosis from real domain facts, answered by
 * the persona provider and validated by zod before it leaves the route.
 */
export const createDiagnoseHandler =
  (deps: DiagnoseHandlerDeps) =>
  async (request: Request): Promise<Response> => {
    try {
      const context = await deps.resolveContext(request);
      if (!context) return errorResponse(401, "unauthorized");

      const body = await readJsonBody(request, { allowEmpty: true });
      if (!body.ok) return body.response;
      const parsed = DiagnoseRequestSchema.safeParse(body.value);
      if (!parsed.success) return validationErrorResponse(parsed.error);

      const factsInput = await loadDayFactsInput(context.repos, {
        ownerId: context.ownerId,
        now: context.now,
      });
      const result = await diagnoseDay(factsInput, {
        provider: context.provider,
        locale: parsed.data.locale,
      });
      const payload = DiagnoseDayResponseSchema.parse(result);

      return jsonResponse(200, payload, { "x-ai-provider": context.provider.name });
    } catch (error) {
      return routeErrorResponse(error);
    }
  };
