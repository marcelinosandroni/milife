import { describe, expect, it } from "vitest";
import {
  type Area,
  areaCounters,
  areaSignals,
  createArea,
  localizedIntention,
  pulseFor,
  sortAreas,
  updateAreaPulse,
} from "@/lib/domain/areas";
import type { Idea } from "@/lib/domain/ideas";
import type { Plan } from "@/lib/domain/plans";
import type { Task } from "@/lib/domain/tasks";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const AREA_ID = "00000000-0000-4000-8000-000000000002";
const OTHER_AREA_ID = "00000000-0000-4000-8000-000000000003";
const TODAY = "2026-12-20";

function makeArea(overrides: Partial<Area> = {}): Area {
  return {
    id: AREA_ID,
    ownerId: OWNER_ID,
    parentId: null,
    slug: "carreira",
    namePt: "Carreira",
    nameEn: "Career",
    intentionPt: "Consolidar influência técnica.",
    intentionEn: "Consolidate technical influence.",
    pulse: "estavel",
    sort: 1,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "00000000-0000-4000-8000-000000000010",
    ownerId: OWNER_ID,
    title: "Tarefa",
    notes: null,
    areaId: AREA_ID,
    energy: "media",
    status: "pendente",
    priority: null,
    dueOn: null,
    postponedCount: 0,
    completedAt: null,
    createdAt: new Date("2026-12-10T13:00:00.000Z"),
    updatedAt: new Date("2026-12-10T13:00:00.000Z"),
    ...overrides,
  };
}

function makePlan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: "00000000-0000-4000-8000-000000000020",
    ownerId: OWNER_ID,
    title: "Plano",
    areaId: AREA_ID,
    horizon: "Q4 2026",
    dueOn: "2026-12-31",
    status: "active",
    ...overrides,
  };
}

function makeIdea(overrides: Partial<Idea> = {}): Idea {
  return {
    id: "00000000-0000-4000-8000-000000000030",
    ownerId: OWNER_ID,
    title: "Ideia",
    body: "",
    areaId: AREA_ID,
    kind: "outro",
    status: "incubating",
    createdAt: new Date("2026-12-10T13:00:00.000Z"),
    ...overrides,
  };
}

describe("createArea", () => {
  it("trims names and intention and defaults pulse to estavel", () => {
    const result = createArea({
      id: AREA_ID,
      ownerId: OWNER_ID,
      parentId: null,
      slug: "  saude  ",
      namePt: "  Saúde ",
      nameEn: " Health ",
      intentionPt: "  Manter energia. ",
      intentionEn: "  Keep energy. ",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        id: AREA_ID,
        ownerId: OWNER_ID,
        parentId: null,
        slug: "saude",
        namePt: "Saúde",
        nameEn: "Health",
        intentionPt: "Manter energia.",
        intentionEn: "Keep energy.",
        pulse: "estavel",
        sort: 0,
      },
    });
  });

  it("rejects an empty name", () => {
    const result = createArea({
      id: AREA_ID,
      ownerId: OWNER_ID,
      parentId: null,
      slug: "saude",
      namePt: "   ",
      nameEn: "Health",
      intentionPt: "Manter energia.",
      intentionEn: "Keep energy.",
    });
    expect(result).toEqual({ ok: false, error: { code: "name_required" } });
  });

  it("rejects an empty intention", () => {
    const result = createArea({
      id: AREA_ID,
      ownerId: OWNER_ID,
      parentId: null,
      slug: "saude",
      namePt: "Saúde",
      nameEn: "Health",
      intentionPt: "Manter energia.",
      intentionEn: "",
    });
    expect(result).toEqual({ ok: false, error: { code: "intention_required" } });
  });

  it("rejects an invalid slug", () => {
    const result = createArea({
      id: AREA_ID,
      ownerId: OWNER_ID,
      parentId: null,
      slug: "Saúde!",
      namePt: "Saúde",
      nameEn: "Health",
      intentionPt: "Manter energia.",
      intentionEn: "Keep energy.",
    });
    expect(result).toEqual({
      ok: false,
      error: { code: "invalid_slug", slug: "Saúde!" },
    });
  });
});

describe("pulseFor", () => {
  const quiet = {
    activeTasks: 2,
    overdueTasks: 0,
    maxPostponedCount: 0,
    activePlans: 1,
    idleDays: 3,
  };

  it("returns em_alta when there is no alert and both task and plan momentum", () => {
    expect(pulseFor(quiet)).toBe("em_alta");
  });

  it("returns estavel when there is no alert and no active plan", () => {
    expect(pulseFor({ ...quiet, activePlans: 0 })).toBe("estavel");
  });

  it("returns estavel when there is no alert and no active task", () => {
    expect(pulseFor({ ...quiet, activeTasks: 0 })).toBe("estavel");
  });

  it("returns estavel when idle days are unknown", () => {
    expect(pulseFor({ ...quiet, idleDays: null })).toBe("em_alta");
  });

  it("returns atencao when there is any overdue task", () => {
    expect(pulseFor({ ...quiet, overdueTasks: 1 })).toBe("atencao");
  });

  it("returns atencao at exactly 3 postponements and em_alta at 2", () => {
    expect(pulseFor({ ...quiet, maxPostponedCount: 2 })).toBe("em_alta");
    expect(pulseFor({ ...quiet, maxPostponedCount: 3 })).toBe("atencao");
  });

  it("returns atencao at exactly 14 idle days and em_alta at 13", () => {
    expect(pulseFor({ ...quiet, idleDays: 13 })).toBe("em_alta");
    expect(pulseFor({ ...quiet, idleDays: 14 })).toBe("atencao");
  });

  it("lets attention win over momentum", () => {
    expect(pulseFor({ ...quiet, activeTasks: 9, activePlans: 3, overdueTasks: 1 })).toBe(
      "atencao",
    );
  });
});

describe("areaSignals", () => {
  it("derives signals from the area's own open tasks and active plans", () => {
    const signals = areaSignals(AREA_ID, {
      tasks: [
        makeTask({
          id: "t1",
          status: "pendente",
          dueOn: "2026-12-18",
          postponedCount: 1,
        }),
        makeTask({
          id: "t2",
          status: "adiada",
          dueOn: "2026-12-25",
          postponedCount: 3,
        }),
        // completed tasks never count, even when overdue or postponed
        makeTask({
          id: "t3",
          status: "concluida",
          dueOn: "2026-12-01",
          postponedCount: 7,
        }),
        // other areas are ignored
        makeTask({
          id: "t4",
          areaId: OTHER_AREA_ID,
          dueOn: "2026-12-01",
          postponedCount: 5,
        }),
      ],
      plans: [
        makePlan({ id: "p1", status: "active" }),
        makePlan({ id: "p2", status: "paused" }),
        makePlan({ id: "p3", status: "active", areaId: OTHER_AREA_ID }),
      ],
      lastActivityOn: "2026-12-06",
      today: TODAY,
    });

    expect(signals).toEqual({
      activeTasks: 2,
      overdueTasks: 1,
      maxPostponedCount: 3,
      activePlans: 1,
      idleDays: 14,
    });
  });

  it("keeps idle days null when the area never had activity", () => {
    const signals = areaSignals(AREA_ID, {
      tasks: [],
      plans: [],
      lastActivityOn: null,
      today: TODAY,
    });
    expect(signals.idleDays).toBeNull();
    expect(signals).toEqual({
      activeTasks: 0,
      overdueTasks: 0,
      maxPostponedCount: 0,
      activePlans: 0,
      idleDays: null,
    });
  });
});

describe("updateAreaPulse", () => {
  it("recomputes the pulse from current signals without mutating the area", () => {
    const area = makeArea({ pulse: "estavel" });
    const sources = {
      tasks: [makeTask({ dueOn: "2026-12-21" })],
      plans: [makePlan()],
      lastActivityOn: TODAY,
      today: TODAY,
    };

    const updated = updateAreaPulse(area, sources);

    expect(updated.pulse).toBe("em_alta");
    expect(area.pulse).toBe("estavel");
    expect(updated).not.toBe(area);
  });

  it("returns the same area object when the pulse did not change", () => {
    const area = makeArea({ pulse: "em_alta" });
    const sources = {
      tasks: [makeTask()],
      plans: [makePlan()],
      lastActivityOn: TODAY,
      today: TODAY,
    };
    expect(updateAreaPulse(area, sources)).toBe(area);
  });
});

describe("areaCounters", () => {
  it("counts only the requested area and separates active from completed tasks", () => {
    const counters = areaCounters(AREA_ID, {
      tasks: [
        makeTask({ id: "t1", status: "foco" }),
        makeTask({ id: "t2", status: "adiada" }),
        makeTask({ id: "t3", status: "concluida" }),
        makeTask({ id: "t4", areaId: OTHER_AREA_ID, status: "foco" }),
      ],
      plans: [
        makePlan({ id: "p1", status: "active" }),
        makePlan({ id: "p2", status: "done" }),
        makePlan({ id: "p3", areaId: OTHER_AREA_ID, status: "active" }),
      ],
      ideas: [
        makeIdea({ id: "i1", status: "incubating" }),
        makeIdea({ id: "i2", status: "promoted" }),
        makeIdea({ id: "i3", areaId: OTHER_AREA_ID, status: "incubating" }),
      ],
    });

    expect(counters).toEqual({
      activeTasks: 2,
      completedTasks: 1,
      activePlans: 1,
      totalPlans: 2,
      incubatingIdeas: 1,
    });
  });
});

describe("localizedIntention", () => {
  it("picks pt-BR and en-US intentions", () => {
    const area = makeArea();
    expect(localizedIntention(area, "pt-BR")).toBe("Consolidar influência técnica.");
    expect(localizedIntention(area, "en-US")).toBe("Consolidate technical influence.");
  });
});

describe("sortAreas", () => {
  it("sorts by sort then slug without mutating the input", () => {
    const areas = [
      makeArea({ id: "a", slug: "saude", sort: 2 }),
      makeArea({ id: "b", slug: "financas", sort: 1 }),
      makeArea({ id: "c", slug: "carreira", sort: 1 }),
    ];
    expect(sortAreas(areas).map((area) => area.id)).toEqual(["c", "b", "a"]);
    expect(areas.map((area) => area.id)).toEqual(["a", "b", "c"]);
  });
});
