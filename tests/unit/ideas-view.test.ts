import { describe, expect, it } from "vitest";
import {
  areaNameFor,
  countIdeas,
  filterIdeas,
  IDEA_KIND_KEYS,
  IDEA_STATUS_KEYS,
  IDEAS_FILTER_KEYS,
  IDEAS_FILTERS,
  ideaMetaLabel,
  isResolvedIdea,
  sortIdeasForDisplay,
} from "@/features/ideas/ideas-view";
import type { Area } from "@/lib/domain/areas";
import { type Idea, ideaConversion } from "@/lib/domain/ideas";
import { t } from "@/lib/i18n/dictionary";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const AREA_CARREIRA = "00000000-0000-4000-8000-000000000002";
const AREA_SAUDE = "00000000-0000-4000-8000-000000000003";

function makeIdea(overrides: Partial<Idea> & Pick<Idea, "id" | "status">): Idea {
  return {
    ownerId: OWNER_ID,
    title: `Ideia ${overrides.id}`,
    body: "",
    areaId: null,
    kind: "outro",
    createdAt: new Date("2026-12-14T12:00:00Z"),
    ...overrides,
  };
}

/** Mirrors the seeded demo: 7 incubating, 1 promoted, 1 tasked → 22%. */
const IDEAS: Idea[] = [
  makeIdea({
    id: "i1",
    status: "incubating",
    title: "Benchmark de latência em Go vs Rust",
    areaId: AREA_CARREIRA,
    kind: "conteudo",
    createdAt: new Date("2026-12-14T12:00:00Z"),
  }),
  makeIdea({
    id: "i2",
    status: "tasked",
    title: "Migrar portfólio para Astro + MDX",
    areaId: AREA_CARREIRA,
    kind: "produto",
    createdAt: new Date("2026-12-07T12:00:00Z"),
  }),
  makeIdea({
    id: "i3",
    status: "incubating",
    title: "Newsletter mensal",
    areaId: AREA_CARREIRA,
    kind: "conteudo",
    createdAt: new Date("2026-12-10T12:00:00Z"),
  }),
  makeIdea({
    id: "i4",
    status: "promoted",
    title: "Publicar artigo: Outbox Pattern em Escala",
    kind: "conteudo",
    createdAt: new Date("2026-11-28T12:00:00Z"),
  }),
  makeIdea({
    id: "i5",
    status: "incubating",
    title: "CLI de conciliação",
    createdAt: new Date("2026-12-11T12:00:00Z"),
  }),
  makeIdea({
    id: "i6",
    status: "incubating",
    title: "Grupo de leitura",
    createdAt: new Date("2026-12-09T12:00:00Z"),
  }),
  makeIdea({
    id: "i7",
    status: "incubating",
    title: "Sensor de CO2",
    createdAt: new Date("2026-12-06T12:00:00Z"),
  }),
  makeIdea({
    id: "i8",
    status: "incubating",
    title: "Protocolo Zona 2",
    createdAt: new Date("2026-12-03T12:00:00Z"),
  }),
  makeIdea({
    id: "i9",
    status: "incubating",
    title: "Fim de semana offline",
    createdAt: new Date("2026-12-01T12:00:00Z"),
  }),
];

const AREAS: Area[] = [
  {
    id: AREA_CARREIRA,
    ownerId: OWNER_ID,
    parentId: null,
    slug: "carreira",
    namePt: "Carreira",
    nameEn: "Career",
    intentionPt: "Crescer sem pressa.",
    intentionEn: "Grow steadily.",
    pulse: "em_alta",
    sort: 1,
  },
  {
    id: AREA_SAUDE,
    ownerId: OWNER_ID,
    parentId: null,
    slug: "saude",
    namePt: "Saúde",
    nameEn: "Health",
    intentionPt: "Corpo forte.",
    intentionEn: "Strong body.",
    pulse: "estavel",
    sort: 2,
  },
];

describe("ideas view model", () => {
  it("places open ideas before resolved ones and orders newest first inside each group", () => {
    const ordered = sortIdeasForDisplay(IDEAS);
    const statuses = ordered.map((idea) => idea.status);

    expect(statuses.slice(0, 7)).toEqual(Array(7).fill("incubating"));
    expect(statuses.slice(7)).toEqual(["promoted", "tasked"]);
    expect(ordered.slice(0, 3).map((idea) => idea.id)).toEqual(["i1", "i5", "i3"]);
    expect(ordered.slice(7).map((idea) => idea.id)).toEqual(["i4", "i2"]);
    expect(IDEAS.map((idea) => idea.id)).not.toEqual(ordered.map((idea) => idea.id));
  });

  it("filters by status with the four Stitch filters", () => {
    expect(IDEAS_FILTERS).toEqual(["all", "incubating", "converted", "archived"]);
    expect(countIdeas(IDEAS, "all")).toBe(9);
    expect(countIdeas(IDEAS, "incubating")).toBe(7);
    expect(countIdeas(IDEAS, "converted")).toBe(2);
    expect(countIdeas(IDEAS, "archived")).toBe(0);

    expect(filterIdeas(IDEAS, "converted").map((idea) => idea.id)).toEqual(["i4", "i2"]);
    expect(filterIdeas(IDEAS, "incubating")).toHaveLength(7);
    expect(filterIdeas(IDEAS, "archived")).toEqual([]);
  });

  it("moves a promoted idea out of the incubating block in display order", () => {
    const promoted = IDEAS.map((idea) =>
      idea.id === "i1" ? { ...idea, status: "promoted" as const } : idea,
    );
    const ordered = sortIdeasForDisplay(promoted);

    expect(ordered.findIndex((idea) => idea.id === "i1")).toBe(6);
    expect(ordered.map((idea) => idea.id).slice(6)).toEqual(["i1", "i4", "i2"]);
    expect(countIdeas(promoted, "incubating")).toBe(6);
    expect(countIdeas(promoted, "converted")).toBe(3);
  });

  it("computes the 22% conversion from the seeded distribution", () => {
    const conversion = ideaConversion(IDEAS);

    expect(conversion).toEqual({
      total: 9,
      incubating: 7,
      promoted: 1,
      tasked: 1,
      archived: 0,
      converted: 2,
      rate: 22,
    });
  });

  it("resolves area names per locale and falls back to the no-area label", () => {
    const benchmark = IDEAS[0];
    const article = IDEAS[3];
    if (!benchmark || !article) throw new Error("fixture ideas missing");

    expect(areaNameFor(benchmark, AREAS, "pt-BR")).toBe("Carreira");
    expect(areaNameFor(benchmark, AREAS, "en-US")).toBe("Career");
    expect(areaNameFor(article, AREAS, "pt-BR")).toBeNull();
    expect(areaNameFor({ areaId: AREA_SAUDE }, AREAS, "pt-BR")).toBe("Saúde");

    expect(
      ideaMetaLabel(
        "Carreira",
        t("pt-BR", IDEA_KIND_KEYS.conteudo),
        t("pt-BR", "ideas.noArea"),
      ),
    ).toBe("Carreira · Conteúdo");
    expect(
      ideaMetaLabel(null, t("pt-BR", IDEA_KIND_KEYS.outro), t("pt-BR", "ideas.noArea")),
    ).toBe("Sem área · Outro");
  });

  it("maps every status, kind and filter to a dictionary key in both locales", () => {
    for (const status of ["incubating", "promoted", "tasked", "archived"] as const) {
      expect(t("pt-BR", IDEA_STATUS_KEYS[status]).length).toBeGreaterThan(0);
      expect(t("en-US", IDEA_STATUS_KEYS[status]).length).toBeGreaterThan(0);
      expect(isResolvedIdea(status)).toBe(status !== "incubating");
    }
    for (const kind of ["produto", "conteudo", "carreira", "estudo", "outro"] as const) {
      expect(t("pt-BR", IDEA_KIND_KEYS[kind]).length).toBeGreaterThan(0);
      expect(t("en-US", IDEA_KIND_KEYS[kind]).length).toBeGreaterThan(0);
    }
    for (const filter of IDEAS_FILTERS) {
      expect(t("pt-BR", IDEAS_FILTER_KEYS[filter]).length).toBeGreaterThan(0);
      expect(t("en-US", IDEAS_FILTER_KEYS[filter]).length).toBeGreaterThan(0);
    }
  });
});
