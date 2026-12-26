import { describe, expect, it } from "vitest";
import { parseCapture } from "@/lib/domain/capture";

// Sunday 2026-12-20 at 10:00 in America/Sao_Paulo.
const NOW = new Date("2026-12-20T13:00:00.000Z");

describe("parseCapture", () => {
  it("parses the plan example into area, energy and due date", () => {
    const result = parseCapture("Estudar SQL #estudos !alta /hoje", NOW);

    expect(result).toEqual({
      ok: true,
      value: {
        rawText: "Estudar SQL #estudos !alta /hoje",
        text: "Estudar SQL",
        areaSlug: "estudos",
        energy: "alta",
        dueOn: "2026-12-20",
      },
    });
  });

  it("parses the acceptance shorthand made of tokens only", () => {
    const result = parseCapture("#estudos !alta /hoje", NOW);

    expect(result).toEqual({
      ok: true,
      value: {
        rawText: "#estudos !alta /hoje",
        text: "",
        areaSlug: "estudos",
        energy: "alta",
        dueOn: "2026-12-20",
      },
    });
  });

  it("maps /amanha to tomorrow and /semana to the Sunday closing the week", () => {
    const tomorrow = parseCapture("Ligar dentista /amanha", NOW);
    expect(tomorrow.ok && tomorrow.value.dueOn).toBe("2026-12-21");

    const sunday = parseCapture("Revisar semana /semana", NOW);
    expect(sunday.ok && sunday.value.dueOn).toBe("2026-12-20");

    const wednesday = new Date("2026-12-16T13:00:00.000Z");
    const thisWeek = parseCapture("Fechar orçamento /semana", wednesday);
    expect(thisWeek.ok && thisWeek.value.dueOn).toBe("2026-12-20");

    const monday = new Date("2026-12-21T13:00:00.000Z");
    const nextSunday = parseCapture("Planejar /semana", monday);
    expect(nextSunday.ok && nextSunday.value.dueOn).toBe("2026-12-27");
  });

  it("resolves /hoje in São Paulo time, not UTC", () => {
    // 23:30 on Sunday 2026-12-20 in São Paulo, already Monday in UTC.
    const lateNight = new Date("2026-12-21T02:30:00.000Z");

    const today = parseCapture("#estudos !media /hoje", lateNight);
    expect(today.ok && today.value.dueOn).toBe("2026-12-20");

    const tomorrow = parseCapture("#estudos /amanha", lateNight);
    expect(tomorrow.ok && tomorrow.value.dueOn).toBe("2026-12-21");
  });

  it("folds case and accents on area, energy and date tokens", () => {
    const result = parseCapture("Revisar #Finanças !MÉDIA /AMANHÃ", NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      text: "Revisar",
      areaSlug: "financas",
      energy: "media",
      dueOn: "2026-12-21",
    });
  });

  it("strips tokens wherever they appear in the line", () => {
    const result = parseCapture("Estudar #estudos SQL /hoje !baixa", NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      text: "Estudar SQL",
      areaSlug: "estudos",
      energy: "baixa",
      dueOn: "2026-12-20",
    });
  });

  it("keeps unknown tokens in the text", () => {
    const result = parseCapture("Pagar /conta !importante Ler # livro", NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      text: "Pagar /conta !importante Ler # livro",
      areaSlug: null,
      energy: null,
      dueOn: null,
    });
  });

  it("defaults parsed metadata to null when no token is present", () => {
    const result = parseCapture("Comprar pão", NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({
      rawText: "Comprar pão",
      text: "Comprar pão",
      areaSlug: null,
      energy: null,
      dueOn: null,
    });
  });

  it("lets the last repeated token win", () => {
    const result = parseCapture("X #casa #estudos !alta !baixa /hoje /amanha", NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      text: "X",
      areaSlug: "estudos",
      energy: "baixa",
      dueOn: "2026-12-21",
    });
  });

  it("accepts a full area path in #area (#trabalho/bees)", () => {
    const result = parseCapture("Subir relatório #trabalho/bees !alta /hoje", NOW);

    expect(result).toEqual({
      ok: true,
      value: {
        rawText: "Subir relatório #trabalho/bees !alta /hoje",
        text: "Subir relatório",
        areaSlug: "trabalho/bees",
        energy: "alta",
        dueOn: "2026-12-20",
      },
    });
    const badPath = parseCapture("X #trabalho/ /hoje", NOW);
    expect(badPath.ok).toBe(true);
    if (!badPath.ok) return;
    expect(badPath.value.areaSlug).toBeNull();
  });

  it("trims rawText and collapses whitespace in the clean text", () => {
    const result = parseCapture("  Estudar   SQL  ", NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.rawText).toBe("Estudar   SQL");
    expect(result.value.text).toBe("Estudar SQL");
  });

  it("rejects blank input", () => {
    expect(parseCapture("", NOW)).toEqual({ ok: false, error: { code: "empty_input" } });
    expect(parseCapture("   ", NOW)).toEqual({
      ok: false,
      error: { code: "empty_input" },
    });
  });
});
