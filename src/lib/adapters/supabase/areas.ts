import type { Area } from "@/lib/domain/areas";
import type { Id } from "@/lib/domain/kernel";
import type { AreaRepo } from "@/lib/domain/ports";
import { type RepoClient, unwrap, unwrapList, unwrapMaybe } from "./errors";
import { type AreaRow, areaFromRow, areaToRow } from "./mappers";

export class SupabaseAreaRepo implements AreaRepo {
  constructor(private readonly client: RepoClient) {}

  async list(): Promise<Area[]> {
    const result = await this.client
      .from("areas")
      .select("*")
      .order("sort", { ascending: true })
      .order("name_pt", { ascending: true })
      .overrideTypes<AreaRow[], { merge: false }>();
    return unwrapList(result, "areas", "list").map(areaFromRow);
  }

  async findById(id: Id): Promise<Area | null> {
    const result = await this.client
      .from("areas")
      .select("*")
      .eq("id", id)
      .maybeSingle<AreaRow>();
    const row = unwrapMaybe(result, "areas", "findById");
    return row ? areaFromRow(row) : null;
  }

  async findBySlug(slug: string): Promise<Area | null> {
    const result = await this.client
      .from("areas")
      .select("*")
      .eq("slug", slug)
      .maybeSingle<AreaRow>();
    const row = unwrapMaybe(result, "areas", "findBySlug");
    return row ? areaFromRow(row) : null;
  }

  async create(area: Area): Promise<Area> {
    const result = await this.client
      .from("areas")
      .insert(areaToRow(area))
      .select("*")
      .single<AreaRow>();
    return areaFromRow(unwrap(result, "areas", "create"));
  }

  async save(area: Area): Promise<Area> {
    const result = await this.client
      .from("areas")
      .update(areaToRow(area))
      .eq("id", area.id)
      .eq("owner_id", area.ownerId)
      .select("*")
      .single<AreaRow>();
    return areaFromRow(unwrap(result, "areas", "save"));
  }
}
