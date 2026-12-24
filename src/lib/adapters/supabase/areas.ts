import type { Area } from "@/lib/domain/areas";
import type { Id } from "@/lib/domain/kernel";
import type { AreaRepo } from "@/lib/domain/ports";
import { type RepoClient, unwrap, unwrapList, unwrapMaybe } from "./errors";
import { type AreaRow, areaFromRow, areaToRow } from "./mappers";

/**
 * Migration 0003 (`areas.parent_id`) may not be pushed to a project yet. A
 * root area must still save there: when PostgREST answers PGRST204 for the
 * unknown `parent_id` column, the write is retried without it. Children
 * (parentId non-null) keep failing loudly until the migration lands, so a
 * hierarchy is never silently flattened.
 */
function missingParentColumn(error: { code?: string; message?: string } | null): boolean {
  return error?.code === "PGRST204" && (error.message ?? "").includes("parent_id");
}

function withoutParentId<T extends { parent_id?: string | null }>(
  row: T,
): Omit<T, "parent_id"> {
  const { parent_id: _omitted, ...legacy } = row;
  return legacy;
}

export class SupabaseAreaRepo implements AreaRepo {
  constructor(private readonly client: RepoClient) {}

  async list(ownerId?: Id): Promise<Area[]> {
    let query = this.client
      .from("areas")
      .select("*")
      .order("sort", { ascending: true })
      .order("name_pt", { ascending: true });
    if (ownerId !== undefined) {
      query = query.eq("owner_id", ownerId);
    }
    const result = await query.overrideTypes<AreaRow[], { merge: false }>();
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

  /**
   * Slugs are unique per parent now, so the same slug can live in two
   * branches. Prefer the root match (capture `#slug` reads it as a pillar);
   * hierarchy-aware path resolution belongs to `list(ownerId)`.
   */
  async findBySlug(slug: string): Promise<Area | null> {
    const query = this.client
      .from("areas")
      .select("*")
      .eq("slug", slug)
      .order("sort", { ascending: true })
      .order("name_pt", { ascending: true });
    const result = await query.overrideTypes<AreaRow[], { merge: false }>();
    const rows = unwrapList(result, "areas", "findBySlug").map(areaFromRow);
    return rows.find((area) => area.parentId === null) ?? rows[0] ?? null;
  }

  async create(area: Area): Promise<Area> {
    const row = areaToRow(area);
    const result = await this.client
      .from("areas")
      .insert(row)
      .select("*")
      .single<AreaRow>();
    if (area.parentId === null && missingParentColumn(result.error)) {
      const retry = await this.client
        .from("areas")
        .insert(withoutParentId(row))
        .select("*")
        .single<AreaRow>();
      return areaFromRow(unwrap(retry, "areas", "create"));
    }
    return areaFromRow(unwrap(result, "areas", "create"));
  }

  async save(area: Area): Promise<Area> {
    const row = areaToRow(area);
    const result = await this.client
      .from("areas")
      .update(row)
      .eq("id", area.id)
      .eq("owner_id", area.ownerId)
      .select("*")
      .single<AreaRow>();
    if (area.parentId === null && missingParentColumn(result.error)) {
      const retry = await this.client
        .from("areas")
        .update(withoutParentId(row))
        .eq("id", area.id)
        .eq("owner_id", area.ownerId)
        .select("*")
        .single<AreaRow>();
      return areaFromRow(unwrap(retry, "areas", "save"));
    }
    return areaFromRow(unwrap(result, "areas", "save"));
  }
}
