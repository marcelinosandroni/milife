import { describe, expect, it } from "vitest";
import {
  archiveIdea,
  createIdea,
  IDEA_PROMOTED_XP,
  type Idea,
  ideaConversion,
  promoteIdea,
  promoteIdeaToProject,
  promoteIdeaToTask,
} from "@/lib/domain/ideas";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const AREA_ID = "00000000-0000-4000-8000-000000000002";
const NOW = new Date("2026-12-20T13:00:00.000Z");

function makeIdea(overrides: Partial<Idea> = {}): Idea {
  return {
    id: "00000000-0000-4000-8000-000000000030",
    ownerId: OWNER_ID,
    title: "Benchmark Go vs Rust",
    body: "Publicar comparativo.",
    areaId: AREA_ID,
    kind: "conteudo",
    status: "incubating",
    createdAt: new Date("2026-12-14T13:00:00.000Z"),
    ...overrides,
  };
}

describe("createIdea", () => {
  it("trims the title and body and defaults to incubating outro with no area", () => {
    const result = createIdea({
      id: "idea-1",
      ownerId: OWNER_ID,
      title: "  CLI de conciliação  ",
      body: "  Script local.  ",
      createdAt: NOW,
    });

    expect(result).toEqual({
      ok: true,
      value: {
        id: "idea-1",
        ownerId: OWNER_ID,
        title: "CLI de conciliação",
        body: "Script local.",
        areaId: null,
        kind: "outro",
        status: "incubating",
        createdAt: NOW,
      },
    });
  });

  it("keeps the given kind, area and empty body when omitted", () => {
    const result = createIdea({
      id: "idea-2",
      ownerId: OWNER_ID,
      title: "Grupo de leitura",
      areaId: AREA_ID,
      kind: "estudo",
      createdAt: NOW,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.kind).toBe("estudo");
    expect(result.value.areaId).toBe(AREA_ID);
    expect(result.value.body).toBe("");
  });

  it("rejects an empty title", () => {
    const result = createIdea({
      id: "idea-3",
      ownerId: OWNER_ID,
      title: "   ",
      createdAt: NOW,
    });
    expect(result).toEqual({ ok: false, error: { code: "title_required" } });
  });
});

describe("promoteIdea", () => {
  it("virar projeto moves incubating to promoted and emits idea_promoted XP", () => {
    const idea = makeIdea();
    const result = promoteIdeaToProject(idea, NOW);

    expect(result).toEqual({
      ok: true,
      value: {
        idea: { ...idea, status: "promoted" },
        events: [
          {
            kind: "idea_promoted",
            points: IDEA_PROMOTED_XP,
            refId: idea.id,
            onDate: "2026-12-20",
          },
        ],
      },
    });
    // the original aggregate is never mutated
    expect(idea.status).toBe("incubating");
  });

  it("virar tarefa moves incubating to tasked and emits the same XP event", () => {
    const idea = makeIdea();
    const result = promoteIdeaToTask(idea, NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.idea.status).toBe("tasked");
    expect(result.value.events).toEqual([
      { kind: "idea_promoted", points: 15, refId: idea.id, onDate: "2026-12-20" },
    ]);
    expect(idea.status).toBe("incubating");
  });

  it("records the São Paulo calendar day for the event", () => {
    const lateNight = new Date("2026-12-21T02:30:00.000Z");
    const result = promoteIdea(makeIdea(), "project", lateNight);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.events[0]?.onDate).toBe("2026-12-20");
  });

  it("rejects promoting an idea that is no longer incubating", () => {
    for (const status of ["promoted", "tasked", "archived"] as const) {
      const result = promoteIdea(makeIdea({ status }), "project", NOW);
      expect(result).toEqual({
        ok: false,
        error: { code: "idea_already_resolved", status },
      });
    }
  });
});

describe("archiveIdea", () => {
  it("archives an incubating idea without emitting XP", () => {
    const idea = makeIdea();
    const result = archiveIdea(idea);

    expect(result).toEqual({ ok: true, value: { ...idea, status: "archived" } });
    expect(idea.status).toBe("incubating");
  });

  it("rejects archiving an idea that is already resolved", () => {
    const result = archiveIdea(makeIdea({ status: "promoted" }));
    expect(result).toEqual({
      ok: false,
      error: { code: "idea_already_resolved", status: "promoted" },
    });
  });
});

describe("ideaConversion", () => {
  it("returns zeros with no ideas instead of NaN", () => {
    expect(ideaConversion([])).toEqual({
      total: 0,
      incubating: 0,
      promoted: 0,
      tasked: 0,
      archived: 0,
      converted: 0,
      rate: 0,
    });
  });

  it("calculates the 22% conversion of the golden seed (2 converted of 9)", () => {
    const ideas = [
      ...Array.from({ length: 6 }, (_, index) =>
        makeIdea({ id: `incubating-${index}`, status: "incubating" }),
      ),
      makeIdea({ id: "promoted-1", status: "promoted" }),
      makeIdea({ id: "tasked-1", status: "tasked" }),
      makeIdea({ id: "archived-1", status: "archived" }),
    ];

    expect(ideaConversion(ideas)).toEqual({
      total: 9,
      incubating: 6,
      promoted: 1,
      tasked: 1,
      archived: 1,
      converted: 2,
      rate: 22,
    });
  });

  it("counts both promoted and tasked as converted and rounds to the nearest percent", () => {
    const ideas = [
      makeIdea({ id: "a", status: "promoted" }),
      makeIdea({ id: "b", status: "incubating" }),
      makeIdea({ id: "c", status: "archived" }),
    ];
    expect(ideaConversion(ideas).rate).toBe(33);
  });
});
