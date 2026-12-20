import type { Id } from "@/lib/domain/kernel";
import type { InboxFilter, InboxItem, InboxRepo } from "@/lib/domain/ports";
import { type RepoClient, unwrap, unwrapList, unwrapMaybe } from "./errors";
import { type InboxItemRow, inboxFromRow, inboxToRow } from "./mappers";

export class SupabaseInboxRepo implements InboxRepo {
  constructor(private readonly client: RepoClient) {}

  async list(filter: InboxFilter = {}): Promise<InboxItem[]> {
    let query = this.client
      .from("inbox_items")
      .select("*")
      .order("created_at", { ascending: false });
    if (filter.status !== undefined) {
      query = query.eq("status", filter.status);
    }
    if (filter.limit !== undefined) {
      query = query.limit(filter.limit);
    }
    const result = await query.overrideTypes<InboxItemRow[], { merge: false }>();
    return unwrapList(result, "inbox_items", "list").map(inboxFromRow);
  }

  async findById(id: Id): Promise<InboxItem | null> {
    const result = await this.client
      .from("inbox_items")
      .select("*")
      .eq("id", id)
      .maybeSingle<InboxItemRow>();
    const row = unwrapMaybe(result, "inbox_items", "findById");
    return row ? inboxFromRow(row) : null;
  }

  async create(item: InboxItem): Promise<InboxItem> {
    const result = await this.client
      .from("inbox_items")
      .insert(inboxToRow(item))
      .select("*")
      .single<InboxItemRow>();
    return inboxFromRow(unwrap(result, "inbox_items", "create"));
  }

  async save(item: InboxItem): Promise<InboxItem> {
    const result = await this.client
      .from("inbox_items")
      .update(inboxToRow(item))
      .eq("id", item.id)
      .eq("owner_id", item.ownerId)
      .select("*")
      .single<InboxItemRow>();
    return inboxFromRow(unwrap(result, "inbox_items", "save"));
  }
}
