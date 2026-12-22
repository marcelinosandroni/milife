import type { Idea } from "@/lib/domain/ideas";
import type { Id } from "@/lib/domain/kernel";
import type { IdeaFilter, IdeaRepo } from "@/lib/domain/ports";
import { type RepoClient, unwrap, unwrapList, unwrapMaybe } from "./errors";
import { type IdeaRow, ideaFromRow, ideaToRow } from "./mappers";

export class SupabaseIdeaRepo implements IdeaRepo {
  constructor(private readonly client: RepoClient) {}

  async list(filter: IdeaFilter = {}): Promise<Idea[]> {
    let query = this.client
      .from("ideas")
      .select("*")
      .order("created_at", { ascending: false });
    if (filter.status !== undefined) {
      query = query.eq("status", filter.status);
    }
    if (filter.areaId !== undefined) {
      query = query.eq("area_id", filter.areaId);
    }
    if (filter.ownerId !== undefined) {
      query = query.eq("owner_id", filter.ownerId);
    }
    const result = await query.overrideTypes<IdeaRow[], { merge: false }>();
    return unwrapList(result, "ideas", "list").map(ideaFromRow);
  }

  async findById(id: Id): Promise<Idea | null> {
    const result = await this.client
      .from("ideas")
      .select("*")
      .eq("id", id)
      .maybeSingle<IdeaRow>();
    const row = unwrapMaybe(result, "ideas", "findById");
    return row ? ideaFromRow(row) : null;
  }

  async create(idea: Idea): Promise<Idea> {
    const result = await this.client
      .from("ideas")
      .insert(ideaToRow(idea))
      .select("*")
      .single<IdeaRow>();
    return ideaFromRow(unwrap(result, "ideas", "create"));
  }

  async save(idea: Idea): Promise<Idea> {
    const result = await this.client
      .from("ideas")
      .update(ideaToRow(idea))
      .eq("id", idea.id)
      .eq("owner_id", idea.ownerId)
      .select("*")
      .single<IdeaRow>();
    return ideaFromRow(unwrap(result, "ideas", "save"));
  }
}
