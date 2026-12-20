import { collectDayFacts } from "../assistant/facts";
import { loadDayFactsInput } from "../assistant/load";
import { buildChatMessages } from "../chat/prompt";
import type { AiRequest, AiRole } from "../provider";
import type { AiRouteContextResolver } from "./context";
import {
  errorResponse,
  readJsonBody,
  routeErrorResponse,
  validationErrorResponse,
} from "./http";
import {
  AI_CHAT_HISTORY_LIMIT,
  AI_CHAT_HOURLY_LIMIT,
  AI_CHAT_WINDOW_MS,
  ChatRequestSchema,
} from "./schemas";

export interface ChatHandlerDeps {
  resolveContext: AiRouteContextResolver;
}

const STREAM_HEADERS = {
  "content-type": "text/plain; charset=utf-8",
  "cache-control": "no-cache, no-transform",
  "x-accel-buffering": "no",
} as const;

const isChatRole = (role: AiRole): boolean => role === "user" || role === "assistant";

/**
 * POST /api/ai/chat — persona chat over the `ai` ports.
 *
 * - zod validates the request (`message`, `locale`).
 * - Rate limit: `AI_CHAT_HOURLY_LIMIT` persisted messages per hour per owner.
 * - Persists the user message, streams the provider text and persists the
 *   assistant message once the stream completes.
 */
export const createChatHandler =
  (deps: ChatHandlerDeps) =>
  async (request: Request): Promise<Response> => {
    try {
      const context = await deps.resolveContext(request);
      if (!context) return errorResponse(401, "unauthorized");

      const body = await readJsonBody(request);
      if (!body.ok) return body.response;
      const parsed = ChatRequestSchema.safeParse(body.value);
      if (!parsed.success) return validationErrorResponse(parsed.error);

      const { message, locale } = parsed.data;
      const windowStart = new Date(context.now.getTime() - AI_CHAT_WINDOW_MS);
      const used = await context.repos.ai.countMessagesSince(windowStart);
      if (used >= AI_CHAT_HOURLY_LIMIT) {
        return errorResponse(429, "rate_limited", {
          limit: AI_CHAT_HOURLY_LIMIT,
          windowMinutes: Math.round(AI_CHAT_WINDOW_MS / 60_000),
          used,
        });
      }

      const [recent, factsInput] = await Promise.all([
        context.repos.ai.listMessages(AI_CHAT_HISTORY_LIMIT),
        loadDayFactsInput(context.repos, { ownerId: context.ownerId, now: context.now }),
      ]);
      const facts = collectDayFacts(factsInput);
      const aiRequest: AiRequest = {
        messages: buildChatMessages({
          locale,
          facts,
          history: recent
            .filter((item) => isChatRole(item.role))
            .map((item) => ({ role: item.role, content: item.content })),
          message,
        }),
        locale,
        facts,
        responseFormat: "text",
      };

      await context.repos.ai.saveMessage({
        ownerId: context.ownerId,
        role: "user",
        content: message,
        context: { kind: "chat", locale },
      });

      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const encoder = new TextEncoder();
          let text = "";
          try {
            for await (const chunk of context.provider.stream(aiRequest)) {
              if (chunk.length === 0) continue;
              text += chunk;
              controller.enqueue(encoder.encode(chunk));
            }
            if (text.trim().length > 0) {
              await context.repos.ai.saveMessage({
                ownerId: context.ownerId,
                role: "assistant",
                content: text,
                context: { kind: "chat", locale, provider: context.provider.name },
              });
            }
            controller.close();
          } catch (error) {
            controller.error(error);
          }
        },
      });

      return new Response(stream, {
        status: 200,
        headers: { ...STREAM_HEADERS, "x-ai-provider": context.provider.name },
      });
    } catch (error) {
      return routeErrorResponse(error);
    }
  };
