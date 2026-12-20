import type { AiMessage, AiRepo, NewAiMessage } from "@/lib/domain/ports";
import { assertNoError, type RepoClient, unwrap, unwrapList } from "./errors";
import { type AiMessageRow, aiMessageFromRow } from "./mappers";

export class SupabaseAiRepo implements AiRepo {
  constructor(private readonly client: RepoClient) {}

  async listMessages(limit = 50): Promise<AiMessage[]> {
    const result = await this.client
      .from("ai_messages")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit)
      .overrideTypes<AiMessageRow[], { merge: false }>();
    return unwrapList(result, "ai_messages", "listMessages")
      .map(aiMessageFromRow)
      .reverse();
  }

  async saveMessage(message: NewAiMessage): Promise<AiMessage> {
    const result = await this.client
      .from("ai_messages")
      .insert({
        owner_id: message.ownerId,
        role: message.role,
        content: message.content,
        context: message.context ?? null,
      })
      .select("*")
      .single<AiMessageRow>();
    return aiMessageFromRow(unwrap(result, "ai_messages", "saveMessage"));
  }

  async countMessagesSince(since: Date): Promise<number> {
    const result = await this.client
      .from("ai_messages")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since.toISOString());
    assertNoError(result, "ai_messages", "countMessagesSince");
    return result.count ?? 0;
  }
}
