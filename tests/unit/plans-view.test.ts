import { describe, expect, it } from "vitest";
import {
  accentForAreaSlug,
  buildPlanViews,
  formatDueLabel,
  orderPlans,
} from "@/features/plans/view";
import type { Area } from "@/lib/domain/areas";
import type { Milestone, Plan } from "@/lib/domain/plans";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const AREA_CAREER = "00000000-0000-4000-8000-000000000011";
const AREA_FINANCE = "00000000-0000-4000-8000-000000000012";

function plan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: "00000000-0000-4000-8000-000000000040",
    ownerId: OWNER_ID,
    title: "Arquitetura Multi-Região",
    areaId: AREA_CAREER,
    horizon: "Q4 2026",
    dueOn: "2026-12-31",
    status: "active",
    ...overrides,
  };
}

function milestone(overrides: Partial<Milestone> = {}): Milestone {
  return {
    id: "00000000-0000-4000-8000-000000000050",
    planId: "00000000-0000-4000-8000-000000000040",
    ownerId: OWNER_ID,
    title: "Benchmark de replicação",
    done: false,
    doneAt: null,
    sort: 1,
    ...overrides,
  };
}

function area(overrides: Partial<Area> = {}): Area {
  return {
    id: AREA_CAREER,
    ownerId: OWNER_ID,
    parentId: null,
    slug: "carreira",
    namePt: "Carreira",
    nameEn: "Career",
    intentionPt: "Trabalho que importa.",
    intentionEn: "Work that matters.",
    pulse: "em_alta",
    sort: 1,
    ...overrides,
  };
}

describe("formatDueLabel", () => {
  it("writes day and uppercase month in both locales", () => {
    expect(formatDueLabel("2026-12-31", "pt-BR")).toBe("31 DEZ");
    expect(formatDueLabel("2027-01-15", "pt-BR")).toBe("15 JAN");
    expect(formatDueLabel("2027-02-28", "en-US")).toBe("28 FEB");
    expect(formatDueLabel("2027-03-30", "en-US")).toBe("30 MAR");
  });

  it("returns null for a missing or malformed date", () => {
    expect(formatDueLabel(null, "pt-BR")).toBeNull();
    expect(formatDueLabel("not-a-date" as never, "pt-BR")).toBeNull();
    expect(formatDueLabel("2026-13-01" as never, "pt-BR")).toBeNull();
  });
});

describe("accentForAreaSlug", () => {
  it("maps Stitch areas to card accents", () => {
    expect(accentForAreaSlug("carreira")).toBe("lime");
    expect(accentForAreaSlug("financas")).toBe("mint");
    expect(accentForAreaSlug("saude")).toBe("mint");
    expect(accentForAreaSlug("estudos")).toBe("neutral");
    expect(accentForAreaSlug(undefined)).toBe("lime");
  });
});

describe("orderPlans", () => {
  it("orders nearest deadline first and pushes undated plans last", () => {
    const late = plan({ id: "p4", title: "Saúde", dueOn: "2027-03-30" });
    const undated = plan({ id: "p5", title: "Sem prazo", dueOn: null });
    const early = plan({ id: "p1", title: "Carreira", dueOn: "2026-12-31" });
    const middle = plan({ id: "p2", title: "Finanças", dueOn: "2027-01-15" });

    expect(orderPlans([late, undated, middle, early]).map((item) => item.id)).toEqual([
      "p1",
      "p2",
      "p4",
      "p5",
    ]);
  });

  it("breaks deadline ties by title then id without mutating the input", () => {
    const input = [plan({ id: "b", title: "Beta" }), plan({ id: "a", title: "Alfa" })];
    const ordered = orderPlans(input);
    expect(ordered.map((item) => item.id)).toEqual(["a", "b"]);
    expect(input.map((item) => item.id)).toEqual(["b", "a"]);
  });
});

describe("buildPlanViews", () => {
  it("groups and sorts milestones, computes percent and localises labels", () => {
    const career = plan();
    const finance = plan({
      id: "plan-finance",
      title: "Reserva Internacional 35%",
      areaId: AREA_FINANCE,
      dueOn: "2027-01-15",
    });
    const areas = [
      area(),
      area({ id: AREA_FINANCE, slug: "financas", namePt: "Finanças", nameEn: "Finance" }),
    ];
    const milestones = [
      milestone({ id: "m2", sort: 2, title: "Segundo", done: true }),
      milestone({ id: "m1", sort: 1, title: "Primeiro", done: false }),
      milestone({
        id: "m3",
        planId: "plan-finance",
        title: "Aporte",
        done: true,
      }),
    ];

    const ptViews = buildPlanViews({
      plans: [finance, career],
      milestones,
      areas,
      locale: "pt-BR",
      fallbackAreaName: "Plano",
    });

    expect(ptViews.map((view) => view.title)).toEqual([
      "Arquitetura Multi-Região",
      "Reserva Internacional 35%",
    ]);
    expect(ptViews[0]).toMatchObject({
      areaName: "Carreira",
      dueLabel: "31 DEZ",
      accent: "lime",
      percent: 50,
      milestones: [
        { id: "m1", title: "Primeiro", done: false },
        { id: "m2", title: "Segundo", done: true },
      ],
    });
    expect(ptViews[1]).toMatchObject({
      areaName: "Finanças",
      dueLabel: "15 JAN",
      accent: "mint",
      percent: 100,
    });

    const enViews = buildPlanViews({
      plans: [career],
      milestones,
      areas,
      locale: "en-US",
      fallbackAreaName: "Plan",
    });
    expect(enViews[0]).toMatchObject({
      areaName: "Career",
      dueLabel: "31 DEC",
    });
  });

  it("falls back to the provided area name when the area is missing", () => {
    const views = buildPlanViews({
      plans: [plan({ areaId: "missing-area" })],
      milestones: [],
      areas: [],
      locale: "pt-BR",
      fallbackAreaName: "Plano",
    });
    expect(views[0]).toMatchObject({ areaName: "Plano", percent: 0, accent: "lime" });
  });
});
