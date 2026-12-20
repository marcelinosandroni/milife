import { createDiagnoseHandler } from "@/lib/ai/routes/diagnose";
import { resolveAiRouteContext } from "@/lib/server/ai-routes";

const handle = createDiagnoseHandler({ resolveContext: resolveAiRouteContext });

/** Day diagnosis from real domain facts, validated by zod. */
export async function POST(request: Request): Promise<Response> {
  return handle(request);
}
