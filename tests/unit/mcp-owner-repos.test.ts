import { describe, expect, it } from "vitest";
import type { Area } from "@/lib/domain/areas";
import type { Id } from "@/lib/domain/kernel";
import { type McpReadRepos, scopeReposToOwner } from "@/lib/mcp/owner-repos";

const OWNER = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";

function area(id: string, ownerId: Id, slug: string): Area {
  return {
    id,
    ownerId,
    slug,
    namePt: `Área ${slug}`,
    nameEn: `Area ${slug}`,
    intentionPt: `Intenção ${slug}`,
    intentionEn: `Intention ${slug}`,
    pulse: "estavel",
    sort: 1,
  };
}

/**
 * Areas live in a shared table with every owner's rows (plus legacy orphans).
 * PostgREST caps a read at 1000 rows before any client-side filter runs, so the
 * owner must be pushed into the query — a client-side filter alone can return
 * zero rows once the table passes the cap.
 */
function areasStub(rows: Area[]) {
  const filters: Array<{ ownerId?: Id } | undefined> = [];
  const areas = {
    async list(filter?: { ownerId?: Id }) {
      filters.push(filter);
      return rows;
    },
    async findById(id: Id) {
      return rows.find((row) => row.id === id) ?? null;
    },
    async findBySlug(slug: string) {
      return rows.find((row) => row.slug === slug) ?? null;
    },
    async create(row: Area) {
      return row;
    },
    async save(row: Area) {
      return row;
    },
  };
  return { areas, filters };
}

describe("scopeReposToOwner areas", () => {
  const rows = [
    area("area-1", OWNER, "carreira"),
    area("area-2", OTHER, "carreira"),
    area("area-3", OTHER, "financas"),
  ];

  it("pushes the owner filter into the areas query", async () => {
    const stub = areasStub(rows);
    const scoped = scopeReposToOwner(stub as unknown as McpReadRepos, OWNER);

    await scoped.areas.list();

    expect(stub.filters).toEqual([{ ownerId: OWNER }]);
  });

  it("pushes the owner filter on findBySlug as well", async () => {
    const stub = areasStub(rows);
    const scoped = scopeReposToOwner(stub as unknown as McpReadRepos, OWNER);

    await scoped.areas.findBySlug("carreira");

    expect(stub.filters).toEqual([{ ownerId: OWNER }]);
  });

  it("still filters rows by owner if the underlying repo ignores the filter", async () => {
    const stub = areasStub(rows);
    const scoped = scopeReposToOwner(stub as unknown as McpReadRepos, OWNER);

    const mine = await scoped.areas.list();

    expect(mine.map((row) => row.id)).toEqual(["area-1"]);
  });
});
