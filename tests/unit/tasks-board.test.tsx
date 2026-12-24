// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TasksBoard } from "@/features/tasks/TasksBoard";
import type { Area } from "@/lib/domain/areas";
import type { Task } from "@/lib/domain/tasks";
import { LocaleProvider } from "@/lib/i18n/client";

const hoisted = vi.hoisted(() => ({
  refresh: vi.fn(),
  completeTask: vi.fn(),
  postponeTask: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: hoisted.refresh }),
}));

vi.mock("@/features/tasks/actions", () => ({
  completeTask: hoisted.completeTask,
  postponeTask: hoisted.postponeTask,
}));

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  // Unconstrained scroller in jsdom: a tall viewport renders every row.
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get() {
      return 3000;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get() {
      return 1200;
    },
  });
});

afterEach(cleanup);

beforeEach(() => {
  hoisted.refresh.mockClear();
  hoisted.completeTask.mockReset();
  hoisted.postponeTask.mockReset();
});

const OWNER = "11111111-1111-4111-8111-111111111111";

function task(overrides: Partial<Task> & Pick<Task, "id">): Task {
  return {
    ownerId: OWNER,
    title: `Tarefa ${overrides.id}`,
    notes: null,
    areaId: null,
    energy: "media",
    status: "pendente",
    priority: "p3",
    dueOn: null,
    postponedCount: 0,
    completedAt: null,
    createdAt: new Date("2026-12-01T12:00:00.000Z"),
    updatedAt: new Date("2026-12-01T12:00:00.000Z"),
    ...overrides,
  };
}

function area(id: string, name: string, sort: number): Area {
  return {
    id,
    ownerId: OWNER,
    parentId: null,
    slug: id,
    namePt: name,
    nameEn: name,
    intentionPt: "",
    intentionEn: "",
    pulse: "estavel",
    sort,
  };
}

const CAREER = area("area-a", "Carreira", 1);
const STUDY = area("area-b", "Estudos", 2);
const HEALTH = area("area-c", "Saúde", 3);

const TASKS: Task[] = [
  task({
    id: "t1",
    title: "Fechar RFC de arquitetura",
    status: "foco",
    areaId: CAREER.id,
    energy: "alta",
    priority: "p1",
    dueOn: "2026-12-20",
  }),
  task({
    id: "t2",
    title: "Atualizar currículo",
    status: "adiada",
    areaId: CAREER.id,
    energy: "media",
    priority: "p2",
    dueOn: "2026-12-18",
    postponedCount: 1,
  }),
  task({
    id: "t3",
    title: "Ler capítulo de Rust",
    status: "pendente",
    areaId: STUDY.id,
    energy: "alta",
    priority: "p2",
    dueOn: "2026-12-22",
  }),
  task({
    id: "t4",
    title: "Caminhar 30 minutos",
    status: "pendente",
    areaId: HEALTH.id,
    energy: "baixa",
  }),
  task({
    id: "t5",
    title: "Lavar roupa",
    status: "backlog",
    areaId: HEALTH.id,
    energy: "baixa",
    priority: null,
    dueOn: "2026-12-19",
  }),
  task({
    id: "t6",
    title: "Fechar contrato",
    status: "concluida",
    areaId: CAREER.id,
    energy: "alta",
    completedAt: new Date("2026-12-20T12:00:00.000Z"),
  }),
];

function renderBoard() {
  return render(
    <LocaleProvider locale="pt-BR">
      <TasksBoard tasks={TASKS} areas={[CAREER, STUDY, HEALTH]} today="2026-12-20" />
    </LocaleProvider>,
  );
}

describe("TasksBoard", () => {
  it("renders grouped rows, status badges and the active counter", () => {
    renderBoard();

    expect(
      screen.getByRole("heading", { name: "Tarefas por Área e Energia" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Fila operacional · 5 ativas/)).toBeInTheDocument();

    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(6);

    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent ?? "");
    expect(headings.map((text) => text.replace(/\d+/g, "").trim())).toEqual([
      "Foco",
      "Adiada",
      "Pendente",
      "Backlog",
      "Concluída",
    ]);

    const focoRow = screen
      .getByText("Fechar RFC de arquitetura")
      .closest("[data-task-row]");
    expect(focoRow).toHaveAttribute("data-status", "foco");
    expect(focoRow).toHaveTextContent("Foco");

    const adiadaRow = screen.getByText("Atualizar currículo").closest("[data-task-row]");
    expect(adiadaRow).toHaveTextContent(/Adiada\s*1x/);

    const doneRow = screen.getByText("Fechar contrato").closest("[data-task-row]");
    expect(doneRow).toHaveAttribute("data-status", "concluida");
    expect(doneRow).toHaveTextContent("Concluída");
  });

  it("filters by area and energy, shows the empty state and clears filters", async () => {
    const user = userEvent.setup();
    renderBoard();

    const areaList = screen.getByRole("listbox", { name: "Filtrar por área" });
    expect(screen.getByRole("option", { name: "Todas (6)" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await user.click(screen.getByRole("option", { name: "Carreira (3)" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(3);

    const energyList = screen.getByRole("listbox", { name: "Filtrar por energia" });
    expect(energyList).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "Alta" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("option", { name: "Saúde (0)" })).toBeInTheDocument();

    await user.click(screen.getByRole("option", { name: "Saúde (0)" }));
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(
      screen.getByRole("heading", { name: "Nenhuma tarefa com esses filtros." }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(areaList).toContainElement(screen.getByRole("option", { name: "Todas (6)" }));
  });

  it("moves selection with arrow keys inside the area chips (roving focus)", async () => {
    const user = userEvent.setup();
    renderBoard();

    const all = screen.getByRole("option", { name: "Todas (6)" });
    all.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("option", { name: "Carreira (3)" })).toHaveFocus();
    await user.keyboard(" ");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("completes a task through the server action and announces the XP", async () => {
    hoisted.completeTask.mockResolvedValue({
      ok: true,
      data: { taskId: "t1", status: "concluida", xp: 15 },
    });
    const user = userEvent.setup();
    renderBoard();

    const checkbox = screen.getByRole("checkbox", {
      name: "Concluir: Fechar RFC de arquitetura",
    });
    expect(checkbox).not.toBeChecked();
    await user.click(checkbox);

    expect(hoisted.completeTask).toHaveBeenCalledWith({ taskId: "t1" });
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Tarefa concluída · +15 XP"),
    );
    expect(hoisted.refresh).toHaveBeenCalled();
    const row = screen.getByText("Fechar RFC de arquitetura").closest("[data-task-row]");
    expect(row).toHaveAttribute("data-status", "concluida");
    expect(
      screen.getByRole("checkbox", { name: "Concluir: Fechar RFC de arquitetura" }),
    ).toBeChecked();
  });

  it("postpones a task, bumping the postponed counter", async () => {
    hoisted.postponeTask.mockResolvedValue({
      ok: true,
      data: { taskId: "t3", postponedCount: 1, dueOn: "2026-12-23" },
    });
    const user = userEvent.setup();
    renderBoard();

    await user.click(screen.getByRole("button", { name: "Adiar: Ler capítulo de Rust" }));

    expect(hoisted.postponeTask).toHaveBeenCalledWith({ taskId: "t3" });
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Tarefa adiada"),
    );
    const row = screen.getByText("Ler capítulo de Rust").closest("[data-task-row]");
    expect(row).toHaveAttribute("data-status", "adiada");
    expect(row).toHaveTextContent(/Adiada\s*1x/);
  });

  it("shows an error notice when the action fails", async () => {
    hoisted.completeTask.mockResolvedValue({
      ok: false,
      error: { code: "unexpected" },
    });
    const user = userEvent.setup();
    renderBoard();

    await user.click(
      screen.getByRole("checkbox", { name: "Concluir: Fechar RFC de arquitetura" }),
    );

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Não foi possível atualizar a tarefa.",
      ),
    );
    expect(hoisted.refresh).not.toHaveBeenCalled();
  });
});
