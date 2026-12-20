import { createChatHandler } from "@/lib/ai/routes/chat";
import { resolveAiRouteContext } from "@/lib/server/ai-routes";

const handle = createChatHandler({ resolveContext: resolveAiRouteContext });

/** Chat with the persona assistant; streams plain text and persists `ai_messages`. */
export async function POST(request: Request): Promise<Response> {
  return handle(request);
}
