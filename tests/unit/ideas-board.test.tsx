// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IdeasBoard } from "@/features/ideas/IdeasBoard";
import type { Area } from "@/lib/domain/areas";
import type { Idea } from "@/lib/domain/ideas";
import { LocaleProvider } from "@/lib/i18n/client";

const mocks = vi.hoisted(() => ({
  promoteIdea: vi.fn(),
  archiveIdea: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/features/ideas/actions", () => ({
  promoteIdea: mocks.promoteIdea,
  archiveIdea: mocks.archiveIdea,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const AREA_CARREIRA = "00000000-0000-4000-8000-000000000002";
const AREA_SAUDE = "00000000-0000-4000-8000-000000000003";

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

function makeIdea(
  overrides: Partial<Idea> & Pick<Idea, "id" | "status" | "title">,
): Idea {
  return {
    ownerId: OWNER_ID,
    body: "",
    areaId: null,
    kind: "outro",
    createdAt: new Date("2026-12-14T12:00:00Z"),
    ...overrides,
  };
}

const IDEAS: Idea[] = [
  makeIdea({
    id: "i1",
    status: "incubating",
    title: "Benchmark de latência em Go vs Rust",
    body: "Comparar p99 e alocação em um serviço de parsing de logs.",
    areaId: AREA_CARREIRA,
    kind: "conteudo",
    createdAt: new Date("2026-12-14T12:00:00Z"),
  }),
  makeIdea({
    id: "i2",
    status: "tasked",
    title: "Migrar portfólio para Astro + MDX",
    body: "Virou tarefa: portfólio estático.",
    areaId: AREA_CARREIRA,
    kind: "produto",
    createdAt: new Date("2026-12-07T12:00:00Z"),
  }),
  makeIdea({
    id: "i3",
    status: "incubating",
    title: "Newsletter mensal de arquitetura de sistemas",
    body: "Um ensaio curto por mês.",
    areaId: AREA_CARREIRA,
    kind: "conteudo",
    createdAt: new Date("2026-12-10T12:00:00Z"),
  }),
  makeIdea({
    id: "i4",
    status: "promoted",
    title: "Publicar artigo: Outbox Pattern em Escala",
    body: "Virou projeto de escrita.",
    kind: "conteudo",
    createdAt: new Date("2026-11-28T12:00:00Z"),
  }),
  makeIdea({
    id: "i5",
    status: "incubating",
    title: "CLI de conciliação de faturas CSV",
    areaId: AREA_SAUDE,
    kind: "produto",
    createdAt: new Date("2026-12-11T12:00:00Z"),
  }),
  makeIdea({
    id: "i6",
    status: "incubating",
    title: "Grupo de leitura de System Design",
    kind: "estudo",
    createdAt: new Date("2026-12-09T12:00:00Z"),
  }),
  makeIdea({
    id: "i7",
    status: "incubating",
    title: "Sensor de CO2 no escritório",
    kind: "produto",
    createdAt: new Date("2026-12-06T12:00:00Z"),
  }),
  makeIdea({
    id: "i8",
    status: "incubating",
    title: "Protocolo de corrida Zona 2",
    kind: "estudo",
    createdAt: new Date("2026-12-03T12:00:00Z"),
  }),
  makeIdea({
    id: "i9",
    status: "incubating",
    title: "Fim de semana offline na Serra",
    createdAt: new Date("2026-12-01T12:00:00Z"),
  }),
];

function renderBoard(ideas: Idea[] = IDEAS) {
  return render(
    <LocaleProvider locale="pt-BR">
      <IdeasBoard ideas={ideas} areas={AREAS} />
    </LocaleProvider>,
  );
}

function statText(container: HTMLElement, key: string): string {
  return (
    container.querySelector(`[data-ideas-count="${key}"]`)?.textContent?.trim() ?? ""
  );
}

function cardAt(index: number): HTMLElement {
  const card = screen.getAllByRole("article")[index];
  if (!card) throw new Error(`missing idea card at index ${index}`);
  return card;
}

function filterCount(container: HTMLElement, key: string): string {
  return (
    container.querySelector(`[data-ideas-filter-count="${key}"]`)?.textContent?.trim() ??
    ""
  );
}

beforeEach(() => {
  mocks.promoteIdea.mockReset();
  mocks.archiveIdea.mockReset();
  mocks.refresh.mockReset();
  mocks.promoteIdea.mockResolvedValue({
    ok: true,
    data: { ideaId: "i1", status: "promoted", taskId: null, xp: 15 },
  });
  mocks.archiveIdea.mockResolvedValue({
    ok: true,
    data: { ideaId: "i1", status: "archived" },
  });
});

afterEach(() => {
  cleanup();
});

describe("IdeasBoard", () => {
  it("lists 9 ideas in Stitch card order and reflects the 22% conversion", () => {
    const { container } = renderBoard();
    const cards = screen.getAllByRole("article");

    expect(cards).toHaveLength(9);
    expect(cards[0]).toHaveTextContent("Benchmark de latência em Go vs Rust");
    expect(cards[0]).toHaveTextContent("Carreira · Conteúdo");
    expect(cards[0]).toHaveTextContent("14 dez");
    expect(cards[7]).toHaveTextContent("Publicar artigo: Outbox Pattern em Escala");
    expect(cards[8]).toHaveTextContent("Migrar portfólio para Astro + MDX");
    expect(cards[8]).toHaveTextContent("Virou tarefa");

    expect(screen.getByText("Ideias Soltas")).toBeInTheDocument();
    expect(container.querySelector("[data-ideas-conversion]")).toHaveTextContent("22%");
    expect(statText(container, "incubating")).toBe("7");
    expect(statText(container, "converted")).toBe("2");
    expect(statText(container, "archived")).toBe("0");
    expect(filterCount(container, "all")).toBe("9");
    expect(filterCount(container, "incubating")).toBe("7");
    expect(filterCount(container, "converted")).toBe("2");
    expect(filterCount(container, "archived")).toBe("0");
  });

  it("promotes an idea to a project, moves the card and updates every counter", async () => {
    const user = userEvent.setup();
    const { container } = renderBoard();
    const firstCard = cardAt(0);

    await user.click(within(firstCard).getByRole("button", { name: "Virar projeto" }));

    await waitFor(() => {
      expect(mocks.promoteIdea).toHaveBeenCalledWith({ ideaId: "i1", target: "project" });
    });
    await waitFor(() => {
      expect(screen.getAllByRole("article")[0]).toHaveTextContent(
        "CLI de conciliação de faturas CSV",
      );
    });

    const moved = container.querySelector('[data-idea-id="i1"]');
    expect(moved).toHaveAttribute("data-idea-status", "promoted");
    expect(moved).toHaveTextContent("Virou projeto");
    expect(moved).not.toHaveTextContent("Virar projeto");
    expect(container.querySelector("[data-ideas-conversion]")).toHaveTextContent("33%");
    expect(statText(container, "incubating")).toBe("6");
    expect(statText(container, "converted")).toBe("3");
    expect(filterCount(container, "converted")).toBe("3");
    expect(screen.getByRole("status")).toHaveTextContent("Ideia virou projeto · +15 XP");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("promotes an idea to a task and shows the right status and notice", async () => {
    const user = userEvent.setup();
    mocks.promoteIdea.mockResolvedValue({
      ok: true,
      data: { ideaId: "i1", status: "tasked", taskId: "task-1", xp: 15 },
    });
    const { container } = renderBoard();

    await user.click(
      within(cardAt(0)).getByRole("button", {
        name: "Virar tarefa",
      }),
    );

    await waitFor(() => {
      expect(mocks.promoteIdea).toHaveBeenCalledWith({ ideaId: "i1", target: "task" });
    });
    await waitFor(() => {
      expect(container.querySelector('[data-idea-id="i1"]')).toHaveAttribute(
        "data-idea-status",
        "tasked",
      );
    });
    expect(container.querySelector('[data-idea-id="i1"]')).toHaveTextContent(
      "Virou tarefa",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Ideia virou tarefa · +15 XP");
    expect(statText(container, "converted")).toBe("3");
  });

  it("archives an idea, moves it to Arquivadas and keeps the conversion rate", async () => {
    const user = userEvent.setup();
    const { container } = renderBoard();

    await user.click(within(cardAt(0)).getByRole("button", { name: "Arquivar" }));

    await waitFor(() => {
      expect(mocks.archiveIdea).toHaveBeenCalledWith({ ideaId: "i1" });
    });
    await waitFor(() => {
      expect(container.querySelector('[data-idea-id="i1"]')).toHaveAttribute(
        "data-idea-status",
        "archived",
      );
    });

    expect(statText(container, "incubating")).toBe("6");
    expect(statText(container, "converted")).toBe("2");
    expect(statText(container, "archived")).toBe("1");
    expect(container.querySelector("[data-ideas-conversion]")).toHaveTextContent("22%");

    await user.click(
      container.querySelector('[data-ideas-filter="archived"]') as HTMLElement,
    );
    await waitFor(() => {
      expect(screen.getAllByRole("article")).toHaveLength(1);
    });
    expect(screen.getByRole("article")).toHaveTextContent(
      "Benchmark de latência em Go vs Rust",
    );
    expect(screen.getByRole("article")).toHaveTextContent("Arquivada");
  });

  it("shows the empty state for a filter with no ideas and filters the grid", async () => {
    const user = userEvent.setup();
    const { container } = renderBoard();

    await user.click(
      container.querySelector('[data-ideas-filter="archived"]') as HTMLElement,
    );

    expect(screen.queryAllByRole("article")).toHaveLength(0);
    expect(container.querySelector("[data-ideas-empty]")).toHaveTextContent(
      "Nenhuma ideia neste filtro.",
    );

    await user.click(
      container.querySelector('[data-ideas-filter="converted"]') as HTMLElement,
    );
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(
      screen.getAllByRole("article").map((card) => card.getAttribute("data-idea-status")),
    ).toEqual(["promoted", "tasked"]);

    await user.click(
      container.querySelector('[data-ideas-filter="incubating"]') as HTMLElement,
    );
    expect(screen.getAllByRole("article")).toHaveLength(7);
    for (const card of screen.getAllByRole("article")) {
      expect(card).toHaveAttribute("data-idea-status", "incubating");
      expect(
        within(card).getByRole("button", { name: "Virar projeto" }),
      ).toBeInTheDocument();
    }
  });

  it("shows the full empty state with the Inbox CTA when there are no ideas", () => {
    const { container } = renderBoard([]);

    expect(screen.queryAllByRole("article")).toHaveLength(0);
    expect(container.querySelector("[data-ideas-empty]")).toHaveTextContent(
      "Nenhuma ideia ainda.",
    );
    expect(screen.getByRole("link", { name: "Ir para o Inbox" })).toHaveAttribute(
      "href",
      "/inbox",
    );
    expect(container.querySelector("[data-ideas-conversion]")).toHaveTextContent("0%");
  });

  it("rolls the card back and shows an alert when the action fails", async () => {
    const user = userEvent.setup();
    mocks.promoteIdea.mockResolvedValue({
      ok: false,
      error: { code: "unexpected" },
    });
    const { container } = renderBoard();

    await user.click(within(cardAt(0)).getByRole("button", { name: "Virar projeto" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Não foi possível atualizar a ideia. Tente de novo.",
      );
    });
    const restored = container.querySelector('[data-idea-id="i1"]');
    expect(restored).toHaveAttribute("data-idea-status", "incubating");
    expect(restored).toHaveTextContent("Virar projeto");
    expect(container.querySelector("[data-ideas-conversion]")).toHaveTextContent("22%");
    expect(statText(container, "incubating")).toBe("7");
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
