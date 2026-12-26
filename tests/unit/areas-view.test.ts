import { describe, expect, it } from "vitest";
import {
  buildAreaCards,
  buildAreaGroups,
  isoWeekNumber,
  lastReviewWeek,
  localizedAreaName,
  plansCounterLabel,
  reviewLabel,
  tasksCounterLabel,
} from "@/features/areas/areas-view";
import type { Area } from "@/lib/domain/areas";
import type { Idea } from "@/lib/domain/ideas";
import type { Plan } from "@/lib/domain/plans";
import type { Review } from "@/lib/domain/reviews";
import type { Task } from "@/lib/domain/tasks";
import { t } from "@/lib/i18n/dictionary";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const CAREER_ID = "00000000-0000-4000-8000-000000000002";
const STUDIES_ID = "00000000-0000-4000-8000-000000000003";

const pt = (key: Parameters<typeof t>[1]) => t("pt-BR", key);
const en = (key: Parameters<typeof t>[1]) => t("en-US", key);

function makeArea(overrides: Partial<Area> = {}): Area {
  return {
    id: CAREER_ID,
    ownerId: OWNER_ID,
    parentId: null,
    slug: "carreira",
    namePt: "Carreira",
    nameEn: "Career",
    intentionPt: "Trabalho que importa, sem ruído.",
    intentionEn: "Work that matters, without noise.",
    pulse: "em_alta",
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
    areaId: CAREER_ID,
    energy: "media",
    status: "foco",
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
    areaId: CAREER_ID,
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
    areaId: CAREER_ID,
    kind: "outro",
    status: "incubating",
    createdAt: new Date("2026-12-10T13:00:00.000Z"),
    ...overrides,
  };
}

function makeReview(overrides: Partial<Review> = {}): Review {
  return {
    id: "00000000-0000-4000-8000-000000000040",
    ownerId: OWNER_ID,
    weekStart: "2026-12-14",
    advances: [],
    blockers: "",
    drops: "",
    nextWeek: "",
    aiAudit: null,
    status: "draft",
    completedAt: null,
    ...overrides,
  };
}

describe("isoWeekNumber", () => {
  it("maps the seed review week to ISO week 51", () => {
    expect(isoWeekNumber("2026-12-14")).toBe(51);
    expect(isoWeekNumber("2026-01-01")).toBe(1);
    expect(isoWeekNumber("2027-01-01")).toBe(53);
  });
});

describe("lastReviewWeek", () => {
  it("returns null when there is no review", () => {
    expect(lastReviewWeek([])).toBeNull();
  });

  it("picks the most recent week regardless of list order", () => {
    expect(
      lastReviewWeek([
        makeReview({ weekStart: "2026-12-07" }),
        makeReview({ weekStart: "2026-12-14" }),
        makeReview({ weekStart: "2026-11-30" }),
      ]),
    ).toBe(51);
  });
});

describe("localizedAreaName", () => {
  it("picks the locale name with pt-BR fallback behaviour", () => {
    const area = makeArea();
    expect(localizedAreaName(area, "pt-BR")).toBe("Carreira");
    expect(localizedAreaName(area, "en-US")).toBe("Career");
  });
});

describe("buildAreaCards", () => {
  it("orders pillars by sort and derives counters and pulse from stored rows", () => {
    const areas = [
      makeArea({
        id: STUDIES_ID,
        slug: "estudos",
        namePt: "Estudos",
        nameEn: "Studies",
        pulse: "atencao",
        sort: 2,
      }),
      makeArea(),
    ];
    const cards = buildAreaCards(
      {
        areas,
        tasks: [
          makeTask(),
          makeTask({ id: "t2", status: "adiada" }),
          makeTask({ id: "t3", status: "concluida" }),
          makeTask({ id: "t4", areaId: STUDIES_ID }),
        ],
        plans: [makePlan(), makePlan({ id: "p2", areaId: STUDIES_ID })],
        ideas: [makeIdea(), makeIdea({ id: "i2", areaId: STUDIES_ID })],
        reviews: [makeReview()],
      },
      "pt-BR",
    );

    expect(cards.map((card) => card.slug)).toEqual(["carreira", "estudos"]);
    expect(cards[0]).toMatchObject({
      name: "Carreira",
      pulse: "em_alta",
      pulseLabelKey: "areas.pulse.high",
      activeTasks: 2,
      activePlans: 1,
      lastReviewWeek: 51,
      intention: "Trabalho que importa, sem ruído.",
    });
    expect(cards[1]).toMatchObject({
      name: "Estudos",
      pulse: "atencao",
      pulseLabelKey: "areas.pulse.attention",
      activeTasks: 1,
      activePlans: 1,
    });
  });

  it("uses the English name and intention for en-US", () => {
    const cards = buildAreaCards(
      { areas: [makeArea()], tasks: [], plans: [], ideas: [], reviews: [] },
      "en-US",
    );
    expect(cards[0]).toMatchObject({
      name: "Career",
      intention: "Work that matters, without noise.",
      lastReviewWeek: null,
    });
  });
});

describe("buildAreaGroups", () => {
  const TRABALHO_ID = "00000000-0000-4000-8000-000000000004";
  const BEES_ID = "00000000-0000-4000-8000-000000000005";

  it("keeps only roots as cards and groups descendants under their mother", () => {
    const areas = [
      makeArea(),
      makeArea({
        id: TRABALHO_ID,
        parentId: null,
        slug: "trabalho",
        namePt: "Trabalho",
        nameEn: "Work",
        sort: 2,
      }),
      makeArea({
        id: BEES_ID,
        parentId: TRABALHO_ID,
        slug: "bees",
        namePt: "BEES",
        nameEn: "BEES",
        sort: 1,
      }),
    ];
    const sources = { areas, tasks: [], plans: [], ideas: [], reviews: [] };

    expect(buildAreaCards(sources, "pt-BR").map((card) => card.slug)).toEqual([
      "carreira",
      "trabalho",
    ]);

    const groups = buildAreaGroups(areas, "pt-BR");
    expect(groups.map((group) => group.root.slug)).toEqual(["carreira", "trabalho"]);
    expect(groups[0]?.children).toEqual([]);
    expect(groups[1]?.children).toMatchObject([
      { slug: "bees", name: "BEES", path: "trabalho/bees" },
    ]);

    const enGroups = buildAreaGroups(areas, "en-US");
    expect(enGroups[1]?.root).toMatchObject({ name: "Work", path: "trabalho" });
  });
});

describe("card labels", () => {
  it("pluralises task and plan counters per locale", () => {
    expect(tasksCounterLabel({ activeTasks: 4 }, pt)).toBe("4 tarefas ativas");
    expect(tasksCounterLabel({ activeTasks: 1 }, pt)).toBe("1 tarefa ativa");
    expect(tasksCounterLabel({ activeTasks: 4 }, en)).toBe("4 active tasks");
    expect(tasksCounterLabel({ activeTasks: 1 }, en)).toBe("1 active task");
    expect(plansCounterLabel({ activePlans: 2 }, pt)).toBe("2 planos");
    expect(plansCounterLabel({ activePlans: 1 }, pt)).toBe("1 plano");
    expect(plansCounterLabel({ activePlans: 1 }, en)).toBe("1 plan");
  });

  it("formats the last review line or its fallback", () => {
    expect(reviewLabel(51, pt)).toBe("Última revisão: semana 51");
    expect(reviewLabel(51, en)).toBe("Last review: week 51");
    expect(reviewLabel(null, pt)).toBe("Sem revisão registrada");
    expect(reviewLabel(null, en)).toBe("No review yet");
  });
});
