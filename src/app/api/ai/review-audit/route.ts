import { createReviewAuditHandler } from "@/lib/ai/routes/review-audit";
import { resolveAiRouteContext } from "@/lib/server/ai-routes";

const handle = createReviewAuditHandler({ resolveContext: resolveAiRouteContext });

/** Weekly review audit; persists the audit text on a draft review when present. */
export async function POST(request: Request): Promise<Response> {
  return handle(request);
}
