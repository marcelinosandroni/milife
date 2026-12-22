import { describe, expect, it } from "vitest";
import {
  areaDisplayName,
  auditBlocks,
  auditTextFromApiResponse,
  buildReviewScreenData,
  formatCompletedDate,
  formatMessage,
  formatWeekRange,
  isoWeekNumber,
  matchAdvanceArea,
  missingDraftSteps,
  type ReviewAreaOption,
} from "@/features/reviews/view-model";
import { weekEvidence } from "@/lib/domain/reviews";
import { buildSeedDataset, SEED_WEEK_START } from "@/lib/seed/dataset";

const careerArea: ReviewAreaOption = {
  id: "a1",
  slug: "carreira",
  namePt: "Carreira",
  nameEn: "Career",
};

describe("review wizard view-model", () => {
  it("builds a draft week from completed deliveries when no review exists", () => {
    const dataset = buildSeedDataset();
    const evidence = weekEvidence(dataset.tasks, SEED_WEEK_START);
    const screen = buildReviewScreenData({
      weekStart: SEED_WEEK_START,
      review: null,
      tasks: dataset.tasks,
      areas: dataset.areas,
      ideas: dataset.ideas,
    });

    expect(screen.weekStart).toBe(SEED_WEEK_START);
    expect(screen.weekNumber).toBe(51);
    expect(screen.status).toBe("draft");
    expect(screen.xpReward).toBe(50);
    expect(screen.completedOn).toBeNull();
    expect(screen.advances.length).toBeGreaterThan(0);
    expect(screen.advances.every((line) => line.trim().length > 0)).toBe(true);
    expect(screen.evidence.count).toBe(evidence.count);
    expect(screen.facts.deliveries).toBe(evidence.count);
    expect(screen.facts.postponed).toBe(
      dataset.tasks.filter((task) => task.status === "adiada").length,
    );
    expect(screen.facts.incubating).toBe(
      dataset.ideas.filter((idea) => idea.status === "incubating").length,
    );
    expect(screen.aiAudit).toBeNull();
  });

  it("keeps stored review fields, even an intentionally empty advances list", () => {
    const dataset = buildSeedDataset();
    const stored = {
      ...dataset.review,
      advances: [],
      blockers: "Reuniões tardias",
      drops: "Refatoração infinita",
      nextWeek: "2 blocos de estudo",
      aiAudit: "Auditoria salva",
    };
    const screen = buildReviewScreenData({
      weekStart: dataset.review.weekStart,
      review: stored,
      tasks: dataset.tasks,
      areas: dataset.areas,
      ideas: dataset.ideas,
    });

    expect(screen.advances).toEqual([]);
    expect(screen.blockers).toBe("Reuniões tardias");
    expect(screen.drops).toBe("Refatoração infinita");
    expect(screen.nextWeek).toBe("2 blocos de estudo");
    expect(screen.aiAudit).toBe("Auditoria salva");
    expect(
      missingDraftSteps({
        ...screen,
        advances: [],
        blockers: " ",
        drops: "Cortar redes",
        nextWeek: "",
      }),
    ).toEqual(["advances", "blockers", "nextWeek"]);
  });

  it("maps a finished review with its completion date", () => {
    const dataset = buildSeedDataset();
    const completedAt = new Date("2026-12-20T15:00:00.000Z");
    const screen = buildReviewScreenData({
      weekStart: dataset.review.weekStart,
      review: {
        ...dataset.review,
        status: "done",
        blockers: "Reuniões tardias",
        drops: "Refatoração infinita",
        nextWeek: "2 blocos de estudo",
        completedAt,
      },
      tasks: dataset.tasks,
      areas: dataset.areas,
      ideas: dataset.ideas,
    });

    expect(screen.status).toBe("done");
    expect(screen.completedOn).toBe("2026-12-20");
    expect(missingDraftSteps(screen)).toEqual([]);
  });

  it("lists missing steps against the domain minimum", () => {
    expect(
      missingDraftSteps({
        advances: [],
        blockers: " ",
        drops: "Cortar redes",
        nextWeek: "",
      }),
    ).toEqual(["advances", "blockers", "nextWeek"]);
    expect(
      missingDraftSteps({
        advances: ["Entreguei a CLI"],
        blockers: "Reuniões",
        drops: "Refatoração",
        nextWeek: "2 blocos",
      }),
    ).toEqual([]);
  });

  it("matches an advance to an area only when the evidence shares meaning", () => {
    const evidence = [
      {
        title: "Publicar CLI log-slicer-rs e documentar no GitHub",
        areaId: "a1",
      },
    ];

    expect(
      matchAdvanceArea("CLI log-slicer-rs publicada e documentada", evidence, [
        careerArea,
      ]),
    ).toEqual(careerArea);
    expect(matchAdvanceArea("Dormi melhor", evidence, [careerArea])).toBeNull();
    expect(
      matchAdvanceArea("Publicar CLI log-slicer-rs e documentar no GitHub", evidence, [
        careerArea,
      ]),
    ).toEqual(careerArea);
    expect(
      matchAdvanceArea(
        "Publicar CLI log-slicer-rs e documentar no GitHub",
        [{ title: "Publicar CLI log-slicer-rs e documentar no GitHub", areaId: null }],
        [careerArea],
      ),
    ).toBeNull();
    expect(matchAdvanceArea("CLI log-slicer-rs", [], [careerArea])).toBeNull();
    expect(areaDisplayName(careerArea, "pt-BR")).toBe("Carreira");
    expect(areaDisplayName(careerArea, "en-US")).toBe("Career");
  });

  it("computes ISO week numbers and locale-safe labels", () => {
    expect(isoWeekNumber("2026-12-14")).toBe(51);
    expect(isoWeekNumber("2026-12-28")).toBe(53);
    expect(isoWeekNumber("2027-01-01")).toBe(53);
    expect(isoWeekNumber("2026-01-01")).toBe(1);
    expect(isoWeekNumber("2026-01-05")).toBe(2);

    for (const locale of ["pt-BR", "en-US"] as const) {
      const range = formatWeekRange("2026-12-14", locale);
      expect(range).toContain("14");
      expect(range).toContain("20");
      expect(range).toContain("–");
      expect(formatCompletedDate("2026-12-20", locale)).toContain("2026");
    }
  });

  it("fills placeholders and leaves unknown tokens alone", () => {
    expect(formatMessage("Etapa {current} de {total}", { current: 2, total: 4 })).toBe(
      "Etapa 2 de 4",
    );
    expect(formatMessage("Oi {name} {missing}", { name: "Ana" })).toBe(
      "Oi Ana {missing}",
    );
  });

  it("splits the stored audit into paragraphs and evidence bullets", () => {
    const blocks = auditBlocks(
      "Você entregou o que prometeu.\n\nDiagnóstico em duas linhas.\nSegunda linha.\n\n- 16 entregas\n- 3 adiadas\n\nAção: mantenha 2 blocos.",
    );

    expect(blocks).toEqual([
      { kind: "paragraph", lines: ["Você entregou o que prometeu."] },
      { kind: "paragraph", lines: ["Diagnóstico em duas linhas.", "Segunda linha."] },
      { kind: "list", lines: ["16 entregas", "3 adiadas"] },
      { kind: "paragraph", lines: ["Ação: mantenha 2 blocos."] },
    ]);
    expect(auditBlocks("   ")).toEqual([]);
  });

  it("extracts audit text from a valid route response and rejects malformed output", () => {
    const payload = {
      output: {
        headline: "Semana forte",
        diagnosis: "Você entregou o combinado.",
        evidence: ["16 entregas", "3 adiadas"],
        action: "Proteja o primeiro bloco.",
        roast: "Para de reabrir o editor.",
      },
    };
    const text = auditTextFromApiResponse(payload);
    expect(text).toContain("Semana forte");
    expect(text).toContain("- 16 entregas");
    expect(text).toContain("Para de reabrir o editor.");

    expect(auditTextFromApiResponse(null)).toBeNull();
    expect(auditTextFromApiResponse({})).toBeNull();
    expect(
      auditTextFromApiResponse({
        output: { headline: "x", diagnosis: "y", action: "z", evidence: [1] },
      }),
    ).toBeNull();
    expect(
      auditTextFromApiResponse({
        output: { headline: " ", diagnosis: "y", action: "z", evidence: [] },
      }),
    ).toBeNull();
  });
});
