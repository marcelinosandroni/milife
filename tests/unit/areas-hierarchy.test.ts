import { describe, expect, it } from "vitest";
import {
  type Area,
  areaChildren,
  areaPath,
  areaSlugFromName,
  areasOfOwner,
  areaTree,
  createArea,
  type NewArea,
  resolveAreaRef,
  uniqueAreaSlug,
  updateArea,
} from "@/lib/domain/areas";
import type { Result } from "@/lib/domain/kernel";

const ok = <T>(value: T): Result<T, unknown> => ({ ok: true, value });

const OWNER_A = "00000000-0000-4000-8000-0000000000a1";
const OWNER_B = "00000000-0000-4000-8000-0000000000b2";

function id(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

function draft(
  ownerId: string,
  n: number,
  namePt: string,
  parentId: string | null = null,
): NewArea {
  return {
    id: id(n),
    ownerId,
    parentId,
    slug: areaSlugFromName(namePt),
    namePt,
    nameEn: namePt,
    intentionPt: `Intenção ${namePt}`,
    intentionEn: `Intention ${namePt}`,
  };
}

function must<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(`unexpected error: ${JSON.stringify(result.error)}`);
  return result.value;
}

/** User A's world: Trabalho (root) > BEES, NTT, Consultoria. */
function buildOwnerATree() {
  const areas: Area[] = [];
  const add = (n: number, name: string, parentId: string | null = null) => {
    const area = must(createArea(draft(OWNER_A, n, name, parentId), areas));
    areas.push(area);
    return area;
  };
  const trabalho = add(1, "Trabalho");
  const bees = add(2, "BEES", trabalho.id);
  const ntt = add(3, "NTT", trabalho.id);
  const consultoria = add(4, "Consultoria", trabalho.id);
  return { areas, trabalho, bees, ntt, consultoria };
}

describe("areaSlugFromName", () => {
  it("strips accents, lowercases and dashes the rest", () => {
    expect(areaSlugFromName("Trabalho")).toBe("trabalho");
    expect(areaSlugFromName("Saúde & Bem estar")).toBe("saude-bem-estar");
    expect(areaSlugFromName("  BEES / NTT  ")).toBe("bees-ntt");
    expect(areaSlugFromName("!!!")).toBe("area");
  });
});

describe("createArea hierarchy (acceptance)", () => {
  it("user A creates Trabalho (root) then BEES and NTT (children) and lists the tree", () => {
    const { areas, trabalho, bees, ntt } = buildOwnerATree();

    expect(trabalho.parentId).toBeNull();
    expect(bees.parentId).toBe(trabalho.id);
    expect(ntt.parentId).toBe(trabalho.id);
    expect(bees.slug).toBe("bees");
    expect(ntt.slug).toBe("ntt");

    const tree = areaTree(areas, OWNER_A);
    expect(tree).toHaveLength(1);
    expect(tree[0]?.area.id).toBe(trabalho.id);
    expect(tree[0]?.children.map((node) => node.area.slug).sort()).toEqual([
      "bees",
      "consultoria",
      "ntt",
    ]);

    expect(areaPath(areas, bees.id)).toBe("trabalho/bees");
    expect(areaPath(areas, ntt.id)).toBe("trabalho/ntt");
    expect(areaPath(areas, trabalho.id)).toBe("trabalho");
  });

  it("allows the same slug under different parents (and as a root)", () => {
    const { areas, trabalho, consultoria } = buildOwnerATree();

    const beesUnderConsultoria = must(
      createArea(draft(OWNER_A, 10, "BEES", consultoria.id), areas),
    );
    expect(beesUnderConsultoria.slug).toBe("bees");
    expect(beesUnderConsultoria.parentId).toBe(consultoria.id);

    const beesRoot = must(createArea(draft(OWNER_A, 11, "BEES"), areas));
    expect(beesRoot.slug).toBe("bees");
    expect(beesRoot.parentId).toBeNull();

    const beesUnderTrabalho = areas.find(
      (area) => area.parentId === trabalho.id && area.slug === "bees",
    );
    expect(beesUnderTrabalho?.id).toBe(id(2));
  });

  it("rejects the same slug under the same parent", () => {
    const { areas, trabalho } = buildOwnerATree();

    const result = createArea(draft(OWNER_A, 20, "BEES", trabalho.id), areas);
    expect(result).toEqual({
      ok: false,
      error: { code: "slug_taken", slug: "bees", parentId: trabalho.id },
    });
  });

  it("rejects a self-parent on create", () => {
    const { areas, trabalho } = buildOwnerATree();

    const result = createArea(
      { ...draft(OWNER_A, 21, "Loop"), id: trabalho.id, parentId: trabalho.id },
      areas,
    );
    expect(result).toEqual({
      ok: false,
      error: { code: "cycle", parentId: trabalho.id },
    });
  });

  it("rejects an unknown parent and a parent owned by someone else", () => {
    const { areas, trabalho } = buildOwnerATree();

    expect(createArea(draft(OWNER_A, 22, "Órfã", id(999)), areas)).toEqual({
      ok: false,
      error: { code: "unknown_parent", parentId: id(999) },
    });

    // Same rows visible to B: B may not hang a child under A's Trabalho.
    expect(createArea(draft(OWNER_B, 23, "Intrusa", trabalho.id), areas)).toEqual({
      ok: false,
      error: { code: "parent_other_owner", parentId: trabalho.id },
    });
  });
});

describe("updateArea hierarchy (acceptance)", () => {
  it("rejects cycle A -> B -> A when moving the root under its child", () => {
    const { areas, trabalho, bees } = buildOwnerATree();

    const resultado = updateArea(trabalho, { parentId: bees.id }, areas);
    expect(resultado).toEqual({
      ok: false,
      error: { code: "cycle", parentId: bees.id },
    });
  });

  it("rejects moving under a deeper descendant too", () => {
    const { areas, trabalho, bees } = buildOwnerATree();
    const neto = must(createArea(draft(OWNER_A, 30, "Squad", bees.id), areas));
    areas.push(neto);

    expect(updateArea(trabalho, { parentId: neto.id }, areas)).toEqual({
      ok: false,
      error: { code: "cycle", parentId: neto.id },
    });
  });

  it("allows a legitimate move and reparenting to root", () => {
    const { areas, trabalho, bees, ntt } = buildOwnerATree();
    const moved = must(updateArea(ntt, { parentId: bees.id }, areas));
    expect(moved.parentId).toBe(bees.id);

    const rooted = must(updateArea(bees, { parentId: null }, areas));
    expect(rooted.parentId).toBeNull();
    expect(updateArea(rooted, { parentId: trabalho.id }, areas).ok).toBe(true);
  });

  it("rejects a slug collision with a sibling on rename", () => {
    const { areas, trabalho, ntt } = buildOwnerATree();

    expect(updateArea(ntt, { slug: "bees" }, areas)).toEqual({
      ok: false,
      error: { code: "slug_taken", slug: "bees", parentId: trabalho.id },
    });
  });

  it("renames keeping slug and parent", () => {
    const { areas, trabalho, bees } = buildOwnerATree();

    const renamed = must(
      updateArea(bees, { namePt: "BEES Brasil", nameEn: "BEES Brazil" }, areas),
    );
    expect(renamed.namePt).toBe("BEES Brasil");
    expect(renamed.nameEn).toBe("BEES Brazil");
    expect(renamed.slug).toBe("bees");
    expect(renamed.parentId).toBe(trabalho.id);
  });

  it("rejects self-parent and unknown/foreign parents on update", () => {
    const { areas, trabalho, bees } = buildOwnerATree();

    expect(updateArea(bees, { parentId: bees.id }, areas).ok).toBe(false);
    expect(updateArea(bees, { parentId: id(999) }, areas)).toEqual({
      ok: false,
      error: { code: "unknown_parent", parentId: id(999) },
    });
    const foreign = must(createArea(draft(OWNER_B, 40, "Externa"), areas));
    areas.push(foreign);
    expect(updateArea(bees, { parentId: foreign.id }, areas)).toEqual({
      ok: false,
      error: { code: "parent_other_owner", parentId: foreign.id },
    });
    expect(trabalho.id).toBe(id(1));
  });
});

describe("owner isolation (acceptance)", () => {
  it("user A sees the tree, user B sees nothing and cannot create inside A", () => {
    const { areas, trabalho, bees } = buildOwnerATree();

    expect(areasOfOwner(areas, OWNER_A)).toHaveLength(4);
    expect(areasOfOwner(areas, OWNER_B)).toHaveLength(0);
    expect(areaTree(areas, OWNER_B)).toHaveLength(0);
    expect(areaPath(areas, bees.id)).toBe("trabalho/bees");

    // B creates its own root (independent), but can never land under A's node.
    const bRoot = must(createArea(draft(OWNER_B, 50, "Trabalho"), areas));
    areas.push(bRoot);
    expect(bRoot.ownerId).toBe(OWNER_B);
    expect(createArea(draft(OWNER_B, 51, "BEES", trabalho.id), areas)).toEqual({
      ok: false,
      error: { code: "parent_other_owner", parentId: trabalho.id },
    });
    expect(areaTree(areas, OWNER_B).map((node) => node.area.slug)).toEqual(["trabalho"]);
    expect(areaTree(areas, OWNER_A)).toHaveLength(1);
  });

  it("areaChildren filters by owner and parent", () => {
    const { areas, trabalho } = buildOwnerATree();
    expect(areaChildren(areas, trabalho.id, OWNER_A)).toHaveLength(3);
    expect(areaChildren(areas, trabalho.id, OWNER_B)).toHaveLength(0);
    expect(areaChildren(areas, null, OWNER_A)).toHaveLength(1);
  });
});

describe("resolveAreaRef", () => {
  it("resolves id, full path and unique bare slug in the owner's tree", () => {
    const { areas, trabalho, bees, ntt } = buildOwnerATree();

    expect(resolveAreaRef(areas, bees.id)).toEqual(ok(bees));
    expect(resolveAreaRef(areas, "trabalho")).toEqual(ok(trabalho));
    expect(resolveAreaRef(areas, "trabalho/bees")).toEqual(ok(bees));
    expect(resolveAreaRef(areas, "  trabalho/ntt ")).toEqual(ok(ntt));
    expect(resolveAreaRef(areas, "bees")).toEqual(ok(bees));
  });

  it("errors unknown refs and lists paths for an ambiguous bare slug", () => {
    const { areas } = buildOwnerATree();
    const second = must(createArea(draft(OWNER_A, 40, "Consultoria"), areas));
    areas.push(second);
    const beesElsewhere = must(createArea(draft(OWNER_A, 41, "BEES", second.id), areas));
    areas.push(beesElsewhere);

    expect(resolveAreaRef(areas, "trabalho/bees")).toMatchObject({
      ok: true,
      value: { slug: "bees" },
    });
    expect(resolveAreaRef(areas, "consultoria/bees")).toEqual(ok(beesElsewhere));
    expect(resolveAreaRef(areas, "bees")).toEqual({
      ok: false,
      error: {
        code: "ambiguous_area",
        ref: "bees",
        paths: ["consultoria/bees", "trabalho/bees"],
      },
    });
    expect(resolveAreaRef(areas, "nope")).toEqual({
      ok: false,
      error: { code: "unknown_area", ref: "nope" },
    });
    expect(resolveAreaRef(areas, "trabalho/nope")).toEqual({
      ok: false,
      error: { code: "unknown_area", ref: "trabalho/nope" },
    });
    expect(resolveAreaRef(areas, "  ")).toEqual({
      ok: false,
      error: { code: "unknown_area", ref: "" },
    });
  });
});

describe("uniqueAreaSlug", () => {
  it("returns the slug itself when free, otherwise suffixes -2, -3", () => {
    const { areas, trabalho } = buildOwnerATree();
    const siblings = areas.filter((area) => area.parentId === trabalho.id);

    expect(uniqueAreaSlug("bees", siblings)).toBe("bees-2");
    const next = must(createArea(draft(OWNER_A, 60, "BEES 2", trabalho.id), areas));
    expect(next.slug).toBe("bees-2");
    expect(uniqueAreaSlug("bees", [...siblings, next])).toBe("bees-3");
    expect(uniqueAreaSlug("ntt", siblings)).toBe("ntt-2");
    expect(uniqueAreaSlug("outra-coisa", siblings)).toBe("outra-coisa");
  });
});
