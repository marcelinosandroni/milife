import { describe, expect, it } from "vitest";
import { startOfWeek } from "@/lib/domain/kernel";
import {
  completedReviewSteps,
  completeReview,
  createReviewDraft,
  isWeekStart,
  missingReviewSteps,
  nextReviewStep,
  prefillAdvances,
  previousReviewStep,
  REVIEW_DONE_XP,
  REVIEW_STEP_COUNT,
  REVIEW_STEPS,
  type Review,
  reviewProgress,
  reviewStepIndex,
  stepIsComplete,
  updateReview,
  type WeekDelivery,
  weekEvidence,
} from "@/lib/domain/reviews";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const REVIEW_ID = "00000000-0000-4000-8000-000000000090";
const AREA_ID = "00000000-0000-4000-8000-000000000002";
const WEEK_START = "2026-12-14";
const NOW = new Date("2026-12-20T13:00:00.000Z");

function makeDraft(overrides: Partial<Review> = {}): Review {
  return {
    id: REVIEW_ID,
    ownerId: OWNER_ID,
    weekStart: WEEK_START,
    advances: ["Simulação de failover validada"],
    blockers: "Reuniões tardias comeram os blocos de estudo.",
    drops: "Refatorar o site pessoal pela 4ª vez.",
    nextWeek: "Fechar o RFC de arquitetura.",
    aiAudit: null,
    status: "draft",
    completedAt: null,
    ...overrides,
  };
}

describe("review steps", () => {
  it("walks four steps in order: advances, blockers, drops, nextWeek", () => {
    expect(REVIEW_STEPS).toEqual(["advances", "blockers", "drops", "nextWeek"]);
    expect(REVIEW_STEP_COUNT).toBe(4);
    expect(reviewStepIndex("advances")).toBe(0);
    expect(reviewStepIndex("nextWeek")).toBe(3);
  });

  it("moves forward and backward through the stepper, stopping at the ends", () => {
    expect(nextReviewStep("advances")).toBe("blockers");
    expect(nextReviewStep("blockers")).toBe("drops");
    expect(nextReviewStep("drops")).toBe("nextWeek");
    expect(nextReviewStep("nextWeek")).toBeNull();

    expect(previousReviewStep("advances")).toBeNull();
    expect(previousReviewStep("blockers")).toBe("advances");
    expect(previousReviewStep("nextWeek")).toBe("drops");
  });
});

describe("review week start", () => {
  it("only accepts Mondays as the start of the reviewed week", () => {
    expect(isWeekStart("2026-12-14")).toBe(true);
    expect(isWeekStart("2026-12-20")).toBe(false);
    expect(isWeekStart("2026-12-16")).toBe(false);
    expect(isWeekStart("2026-13-40")).toBe(false);
  });

  it("startOfWeek lands on the Monday of the ISO week", () => {
    expect(startOfWeek("2026-12-20")).toBe("2026-12-14");
    expect(startOfWeek("2026-12-14")).toBe("2026-12-14");
    expect(startOfWeek("2026-12-16")).toBe("2026-12-14");
  });
});

describe("createReviewDraft", () => {
  it("creates an empty draft for a Monday", () => {
    const result = createReviewDraft({
      id: REVIEW_ID,
      ownerId: OWNER_ID,
      weekStart: WEEK_START,
    });

    expect(result).toEqual({
      ok: true,
      value: {
        id: REVIEW_ID,
        ownerId: OWNER_ID,
        weekStart: WEEK_START,
        advances: [],
        blockers: "",
        drops: "",
        nextWeek: "",
        aiAudit: null,
        status: "draft",
        completedAt: null,
      },
    });
  });

  it("pre-fills advances from the week evidence and trims every field", () => {
    const result = createReviewDraft({
      id: REVIEW_ID,
      ownerId: OWNER_ID,
      weekStart: WEEK_START,
      advances: ["  CLI log-slicer-rs publicada  ", "   ", "4 treinos de força"],
      blockers: "  Reuniões tardias  ",
      drops: "  Refatorar o site  ",
      nextWeek: "  Fechar o RFC  ",
      aiAudit: "  Auditoria pronta  ",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.advances).toEqual([
      "CLI log-slicer-rs publicada",
      "4 treinos de força",
    ]);
    expect(result.value.blockers).toBe("Reuniões tardias");
    expect(result.value.drops).toBe("Refatorar o site");
    expect(result.value.nextWeek).toBe("Fechar o RFC");
    expect(result.value.aiAudit).toBe("Auditoria pronta");
  });

  it("turns a blank ai audit into null", () => {
    const result = createReviewDraft({
      id: REVIEW_ID,
      ownerId: OWNER_ID,
      weekStart: WEEK_START,
      aiAudit: "   ",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.aiAudit).toBeNull();
  });

  it("rejects an invalid calendar date", () => {
    const result = createReviewDraft({
      id: REVIEW_ID,
      ownerId: OWNER_ID,
      weekStart: "2026-13-40",
    });
    expect(result).toEqual({
      ok: false,
      error: { code: "invalid_week_start", weekStart: "2026-13-40" },
    });
  });

  it("rejects a week start that is not a Monday", () => {
    const result = createReviewDraft({
      id: REVIEW_ID,
      ownerId: OWNER_ID,
      weekStart: "2026-12-16",
    });
    expect(result).toEqual({
      ok: false,
      error: { code: "week_start_not_monday", weekStart: "2026-12-16" },
    });
  });
});

describe("review step completeness", () => {
  it("treats an empty draft as having all four steps missing", () => {
    const draft = makeDraft({
      advances: [],
      blockers: "",
      drops: "",
      nextWeek: "",
    });
    expect(completedReviewSteps(draft)).toEqual([]);
    expect(missingReviewSteps(draft)).toEqual([
      "advances",
      "blockers",
      "drops",
      "nextWeek",
    ]);
  });

  it("requires at least one evidence item in advances and text in the other steps", () => {
    const review = makeDraft({
      advances: ["  "],
      blockers: "   ",
      drops: "Largar a refatoração",
      nextWeek: "Fechar o RFC",
    });
    expect(stepIsComplete(review, "advances")).toBe(false);
    expect(stepIsComplete(review, "blockers")).toBe(false);
    expect(stepIsComplete(review, "drops")).toBe(true);
    expect(stepIsComplete(review, "nextWeek")).toBe(true);
    expect(completedReviewSteps(review)).toEqual(["drops", "nextWeek"]);
    expect(missingReviewSteps(review)).toEqual(["advances", "blockers"]);
  });

  it("reports progress across the four steps", () => {
    const review = makeDraft();
    expect(completedReviewSteps(review)).toEqual([
      "advances",
      "blockers",
      "drops",
      "nextWeek",
    ]);
    expect(reviewProgress(review)).toEqual({
      step: "advances",
      index: 0,
      total: 4,
      completed: 4,
      percent: 100,
    });
    expect(reviewProgress(review, "drops")).toMatchObject({ index: 2, step: "drops" });

    const partial = makeDraft({ blockers: "", drops: "", nextWeek: "" });
    expect(reviewProgress(partial, "blockers")).toEqual({
      step: "blockers",
      index: 1,
      total: 4,
      completed: 1,
      percent: 25,
    });
  });
});

describe("updateReview", () => {
  it("patches only the given fields and trims them", () => {
    const draft = makeDraft({ blockers: "", aiAudit: null });
    const result = updateReview(draft, {
      blockers: "  Reuniões tardias  ",
      advances: ["  CLI publicada  ", ""],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.blockers).toBe("Reuniões tardias");
    expect(result.value.advances).toEqual(["CLI publicada"]);
    expect(result.value.drops).toBe(draft.drops);
    expect(result.value.nextWeek).toBe(draft.nextWeek);
    expect(result.value.aiAudit).toBeNull();
    expect(result.value.status).toBe("draft");
  });

  it("sets and clears the AI audit", () => {
    const withAudit = updateReview(makeDraft(), { aiAudit: "  Corte o excesso.  " });
    expect(withAudit.ok).toBe(true);
    if (!withAudit.ok) return;
    expect(withAudit.value.aiAudit).toBe("Corte o excesso.");

    const cleared = updateReview(withAudit.value, { aiAudit: null });
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.value.aiAudit).toBeNull();
  });

  it("freezes a finished review", () => {
    const done = makeDraft({ status: "done", completedAt: NOW });
    expect(updateReview(done, { nextWeek: "Outra coisa" })).toEqual({
      ok: false,
      error: { code: "review_already_done" },
    });
  });
});

describe("completeReview", () => {
  it("refuses to close a review while any step is missing", () => {
    const draft = makeDraft({ blockers: "", drops: "", nextWeek: "" });
    expect(completeReview(draft, NOW)).toEqual({
      ok: false,
      error: {
        code: "review_incomplete",
        missingSteps: ["blockers", "drops", "nextWeek"],
      },
    });
  });

  it("marks the review done and emits review_done +50 XP", () => {
    expect(REVIEW_DONE_XP).toBe(50);
    const review = makeDraft();
    const result = completeReview(review, NOW);

    expect(result).toEqual({
      ok: true,
      value: {
        review: { ...review, status: "done", completedAt: NOW },
        events: [
          {
            kind: "review_done",
            points: 50,
            refId: REVIEW_ID,
            onDate: "2026-12-20",
          },
        ],
      },
    });
  });

  it("dates the XP event on the São Paulo calendar day of the closing instant", () => {
    const result = completeReview(makeDraft(), new Date("2026-12-21T02:30:00.000Z"));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.events[0]?.onDate).toBe("2026-12-20");
  });

  it("rejects a review that is already done", () => {
    const done = makeDraft({ status: "done", completedAt: NOW });
    expect(completeReview(done, NOW)).toEqual({
      ok: false,
      error: { code: "review_already_done" },
    });
  });
});

describe("weekEvidence", () => {
  function delivery(overrides: Partial<WeekDelivery> = {}): WeekDelivery {
    return {
      title: "Entrega",
      areaId: AREA_ID,
      status: "concluida",
      completedAt: new Date("2026-12-15T12:00:00.000Z"),
      ...overrides,
    };
  }

  it("collects only tasks completed inside the review week, in São Paulo time", () => {
    const deliveries: WeekDelivery[] = [
      delivery({
        title: "Simulação de failover validada",
        completedAt: new Date("2026-12-14T12:00:00.000Z"),
      }),
      delivery({
        title: "4 treinos de força concluídos",
        completedAt: new Date("2026-12-20T02:30:00.000Z"),
      }),
      delivery({
        title: "CLI log-slicer-rs publicada",
        completedAt: new Date("2026-12-21T02:30:00.000Z"),
      }),
      delivery({
        title: "Domingo anterior",
        completedAt: new Date("2026-12-13T15:00:00.000Z"),
      }),
      delivery({
        title: "Segunda seguinte",
        completedAt: new Date("2026-12-21T03:30:00.000Z"),
      }),
      delivery({ title: "Ainda pendente", status: "foco" }),
      delivery({ title: "Sem data", completedAt: null }),
    ];

    const evidence = weekEvidence(deliveries, WEEK_START);

    expect(evidence.weekStart).toBe(WEEK_START);
    expect(evidence.weekEnd).toBe("2026-12-20");
    expect(evidence.count).toBe(3);
    expect(evidence.items).toEqual([
      {
        title: "Simulação de failover validada",
        areaId: AREA_ID,
        completedOn: "2026-12-14",
      },
      {
        title: "4 treinos de força concluídos",
        areaId: AREA_ID,
        completedOn: "2026-12-19",
      },
      {
        title: "CLI log-slicer-rs publicada",
        areaId: AREA_ID,
        completedOn: "2026-12-20",
      },
    ]);
  });

  it("orders same-day deliveries by title and counts the seed's 16 week deliveries", () => {
    const sameDay = [
      delivery({ title: "Zeta", completedAt: new Date("2026-12-16T12:00:00.000Z") }),
      delivery({ title: "Alfa", completedAt: new Date("2026-12-16T12:00:00.000Z") }),
    ];
    expect(weekEvidence(sameDay, WEEK_START).items.map((item) => item.title)).toEqual([
      "Alfa",
      "Zeta",
    ]);

    const sixteen: WeekDelivery[] = Array.from({ length: 16 }, (_, index) =>
      delivery({
        title: `Entrega ${String(index + 1).padStart(2, "0")}`,
        completedAt: new Date(
          `2026-12-${String(14 + (index % 7)).padStart(2, "0")}T12:00:00.000Z`,
        ),
      }),
    );
    const evidence = weekEvidence(sixteen, WEEK_START);
    expect(evidence.count).toBe(16);
    const advances = prefillAdvances(evidence);
    expect(advances).toHaveLength(16);
    expect(advances).toContain("Entrega 01");
  });
});
