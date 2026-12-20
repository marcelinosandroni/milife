import "server-only";
import { collectDayFacts } from "@/lib/ai/assistant/facts";
import { loadDayFactsInput } from "@/lib/ai/assistant/load";
import { createActionContext } from "@/lib/server/action-context";
import type { ChatMessageView } from "./chat-client";
import { type DayContextSummary, summarizeDayFacts } from "./day-context";

export interface AssistantScreenData {
  messages: ChatMessageView[];
  context: DayContextSummary;
}

/**
 * Server read for `/ia`: the persisted chat history (oldest first, same
 * 20-row window the route sends to the provider) and the real day facts the
 * context strip renders. Reads cookies/headers through `createActionContext`,
 * so the page wraps this in Suspense under `cacheComponents`.
 */
export async function loadAssistantScreen(): Promise<AssistantScreenData> {
  const { repos, userId, now } = await createActionContext();
  const [rows, factsInput] = await Promise.all([
    repos.ai.listMessages(50),
    loadDayFactsInput(repos, { ownerId: userId, now }),
  ]);

  const facts = collectDayFacts(factsInput);
  return {
    messages: rows
      .filter((row) => row.role === "user" || row.role === "assistant")
      .map((row) => ({
        id: row.id,
        role: row.role as ChatMessageView["role"],
        content: row.content,
        createdAt: row.createdAt.toISOString(),
      })),
    context: summarizeDayFacts(facts),
  };
}
