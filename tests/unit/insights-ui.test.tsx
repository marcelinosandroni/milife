// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

import { InsightsScreen } from "@/features/insights/ui/InsightsScreen";
import { LocaleProvider } from "@/lib/i18n/client";
import { computeSeedInsights, GOLDEN_DATASET } from "@/lib/seed/golden";

afterEach(cleanup);

const insights = computeSeedInsights(GOLDEN_DATASET);

const areas = insights.balance.top.map((share, index) => ({
  id: share.areaId,
  namePt: index === 0 ? "Carreira" : "Finanças",
  nameEn: index === 0 ? "Career" : "Finance",
}));

function renderScreen(locale: "pt-BR" | "en-US" = "pt-BR") {
  render(
    <LocaleProvider locale={locale}>
      <InsightsScreen insights={insights} areas={areas} />
    </LocaleProvider>,
  );
}

describe("InsightsScreen", () => {
  it("renders the four Stitch insight cards with the domain numbers", () => {
    renderScreen();

    expect(screen.getAllByTestId(/^insight-card-/)).toHaveLength(4);
    expect(screen.getByTestId("insight-metric-procrastination")).toHaveTextContent(
      "4,2x",
    );
    expect(screen.getByTestId("insight-metric-focus")).toHaveTextContent("14h20m");
    expect(screen.getByTestId("insight-metric-idea-conversion")).toHaveTextContent("22%");
    expect(screen.getByTestId("insight-metric-balance")).toHaveTextContent("68/32");

    // Same strings the pure domain produced, never literals in the component.
    expect(screen.getByTestId("insight-metric-procrastination")).toHaveTextContent(
      insights.labels.procrastination,
    );
    expect(screen.getByTestId("insight-metric-focus")).toHaveTextContent(
      insights.labels.focus,
    );
    expect(screen.getByTestId("insight-metric-idea-conversion")).toHaveTextContent(
      insights.labels.ideaConversion,
    );
    expect(screen.getByTestId("insight-metric-balance")).toHaveTextContent(
      insights.labels.balance,
    );
  });

  it("draws one pure SVG chart inside each card", () => {
    renderScreen();

    const cards = screen.getAllByTestId(/^insight-card-/);
    for (const card of cards) {
      const svg = card.querySelector("svg[aria-hidden='true']");
      expect(svg).not.toBeNull();
    }
    expect(screen.getByTestId("insight-chart-procrastination")).toBeInTheDocument();
    expect(screen.getByTestId("insight-chart-focus")).toBeInTheDocument();
    expect(screen.getByTestId("insight-chart-idea-conversion")).toBeInTheDocument();
    expect(screen.getByTestId("insight-chart-balance")).toBeInTheDocument();
  });

  it("shows recommendations and working CTAs on every card", () => {
    renderScreen();

    const expected: Array<[string, string, string]> = [
      ["procrastination", "/tarefas", "Agendar →"],
      ["focus", "/revisao", "Revisar →"],
      ["idea-conversion", "/ideias", "Limpar Ideias →"],
      ["balance", "/areas", "Ajustar →"],
    ];
    for (const [id, href, label] of expected) {
      const cta = screen.getByTestId(`insight-cta-${id}`);
      expect(cta).toHaveAttribute("href", href);
      expect(cta).toHaveTextContent(label);
    }

    expect(screen.getByTestId("insight-card-balance")).toHaveTextContent(
      "Carreira & Finanças",
    );
    expect(screen.getByTestId("insight-card-procrastination")).toHaveTextContent("4,2x");
    expect(screen.getByTestId("insight-card-focus")).toHaveTextContent("84%");
  });

  it("renders the assistant diagnosis with the domain sentences and CTA", () => {
    renderScreen();

    const diagnosis = screen.getByTestId("insights-diagnosis");
    expect(within(diagnosis).getByRole("heading", { level: 2 })).toHaveTextContent(
      "Leitura dos últimos 30 dias",
    );
    expect(screen.getByTestId("insights-diagnosis-summary")).toHaveTextContent(
      "4 ponto(s) pedem ajuste nos próximos 7 dias.",
    );

    const items = diagnosis.querySelectorAll("li[data-testid^='diagnosis-']");
    expect(items).toHaveLength(5);
    expect(screen.getByTestId("diagnosis-procrastination")).toHaveTextContent("4,2x");
    expect(screen.getByTestId("diagnosis-procrastination")).toHaveAttribute(
      "data-severity",
      "attention",
    );
    expect(screen.getByTestId("diagnosis-focus")).toHaveTextContent("14h20m");
    expect(screen.getByTestId("diagnosis-focus")).toHaveAttribute(
      "data-severity",
      "stable",
    );
    expect(screen.getByTestId("diagnosis-ideaConversion")).toHaveTextContent("22%");
    expect(screen.getByTestId("diagnosis-balance")).toHaveTextContent(
      "Carreira & Finanças",
    );
    expect(screen.getByTestId("diagnosis-balance")).toHaveTextContent("68%");
    expect(screen.getByTestId("diagnosis-habits")).toHaveTextContent(
      "3 de 4 hábitos do dia marcados.",
    );

    const cta = screen.getByTestId("insights-diagnosis-cta");
    expect(cta).toHaveAttribute("href", "/ia");
    expect(cta).toHaveTextContent("Abrir assistente →");
    expect(screen.getByTestId("insights-refresh")).toHaveTextContent("Atualizar análise");
  });

  it("keeps the domain numbers while switching copy to en-US", () => {
    renderScreen("en-US");

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Insights & Diagnostics",
    );
    expect(screen.getByTestId("insight-metric-procrastination")).toHaveTextContent(
      "4,2x",
    );
    expect(screen.getByTestId("insight-metric-focus")).toHaveTextContent("14h20m");
    expect(screen.getByTestId("insight-metric-idea-conversion")).toHaveTextContent("22%");
    expect(screen.getByTestId("insight-metric-balance")).toHaveTextContent("68/32");
    expect(screen.getByTestId("insight-card-balance")).toHaveTextContent(
      "Career & Finance",
    );
    expect(screen.getByTestId("insight-cta-procrastination")).toHaveTextContent(
      "Schedule →",
    );
    expect(screen.getByTestId("insight-cta-balance")).toHaveTextContent("Adjust →");
    expect(screen.getByTestId("insights-diagnosis-cta")).toHaveTextContent(
      "Open assistant →",
    );
  });
});
