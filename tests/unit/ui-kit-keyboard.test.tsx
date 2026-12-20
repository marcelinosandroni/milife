// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  ChipGroup,
  CommandPalette,
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@/shared/ui";

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
  // jsdom hides [popover] via UA stylesheet but has no Popover API; the SDK
  // renders the portal without showPopover, so neutralize the UA display rule.
  const style = document.createElement("style");
  style.textContent = "[popover] { display: block; }";
  document.head.appendChild(style);
});

afterEach(cleanup);

describe("Tabs", () => {
  function renderTabs() {
    return render(
      <Tabs defaultValue="skills">
        <TabsList aria-label="Habilidades">
          <TabsTab value="skills">Habilidades</TabsTab>
          <TabsTab value="experiences">Experiências</TabsTab>
          <TabsTab value="goals">Metas</TabsTab>
        </TabsList>
        <TabsPanel value="skills">Painel de habilidades</TabsPanel>
        <TabsPanel value="experiences">Painel de experiências</TabsPanel>
        <TabsPanel value="goals">Painel de metas</TabsPanel>
      </Tabs>,
    );
  }

  it("moves selection with arrow keys, End/Home and keeps one tab stop", async () => {
    const user = userEvent.setup();
    renderTabs();

    const skills = screen.getByRole("tab", { name: "Habilidades" });
    const experiences = screen.getByRole("tab", { name: "Experiências" });
    const goals = screen.getByRole("tab", { name: "Metas" });

    expect(skills).toHaveAttribute("aria-selected", "true");
    expect(skills).toHaveAttribute("tabindex", "0");
    expect(experiences).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Painel de habilidades");
    expect([skills, experiences, goals].filter((t) => t.tabIndex === 0)).toHaveLength(1);

    skills.focus();
    await user.keyboard("{ArrowRight}");
    expect(experiences).toHaveFocus();
    expect(experiences).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Painel de experiências");

    await user.keyboard("{End}");
    expect(goals).toHaveFocus();
    expect(goals).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{Home}");
    expect(skills).toHaveFocus();
    expect(skills).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowLeft}");
    expect(goals).toHaveFocus();
    expect(goals).toHaveAttribute("aria-selected", "true");
  });

  it("uses 44px minimum targets and lime focus ring classes", () => {
    renderTabs();
    for (const tab of screen.getAllByRole("tab")) {
      expect(tab).toHaveClass("min-h-11");
      expect(tab).toHaveClass("focus-visible:outline-primary");
    }
  });
});

describe("ChipGroup", () => {
  const items = [
    { value: "career", label: "Carreira" },
    { value: "study", label: "Estudos" },
    { value: "finance", label: "Finanças" },
  ];

  it("selects chips with Space, moves with arrows and jumps by typeahead", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <ChipGroup
        aria-label="Áreas"
        items={items}
        defaultValue={["career"]}
        onValueChange={onValueChange}
      />,
    );

    const listbox = screen.getByRole("listbox", { name: "Áreas" });
    const [career, study, finance] = within(listbox).getAllByRole("option") as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];

    expect(career).toHaveAttribute("aria-selected", "true");
    expect(study).toHaveAttribute("aria-selected", "false");
    expect(career).toHaveClass("min-h-11");
    expect(career).toHaveClass("focus-visible:outline-primary");

    career.focus();
    await user.keyboard("{ArrowRight}");
    expect(study).toHaveFocus();

    await user.keyboard(" ");
    expect(study).toHaveAttribute("aria-selected", "true");
    expect(onValueChange).toHaveBeenLastCalledWith(["career", "study"]);

    await user.keyboard("f");
    expect(finance).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(finance).toHaveAttribute("aria-selected", "true");
    expect(onValueChange).toHaveBeenLastCalledWith(["career", "study", "finance"]);

    await user.keyboard(" ");
    expect(finance).toHaveAttribute("aria-selected", "false");
    expect(onValueChange).toHaveBeenLastCalledWith(["career", "study"]);
  });
});

describe("Popup", () => {
  it("Popover closes with Escape and returns focus to its trigger", async () => {
    const user = userEvent.setup();
    render(
      <Popover>
        <PopoverTrigger>Abrir menu</PopoverTrigger>
        <PopoverContent>
          <PopoverTitle>Menu</PopoverTitle>
          <button type="button">Ação</button>
        </PopoverContent>
      </Popover>,
    );

    const trigger = screen.getByRole("button", { name: "Abrir menu" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveClass("min-h-11");

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("Dialog closes with Escape and returns focus to its trigger", async () => {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger>Abrir diálogo</DialogTrigger>
        <DialogContent>
          <DialogTitle>Confirmação</DialogTitle>
          <button type="button">Confirmar</button>
        </DialogContent>
      </Dialog>,
    );

    const trigger = screen.getByRole("button", { name: "Abrir diálogo" });
    await user.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});

describe("CommandPalette", () => {
  const actions = [
    { value: "capture", label: "Capturar" },
    { value: "tasks", label: "Tarefas" },
    { value: "ideas", label: "Ideias" },
  ];

  it("opens in a popup, filters by typeahead, picks with arrows/Enter and returns focus", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(
      <CommandPalette
        triggerLabel="Abrir comandos"
        title="Comandos"
        placeholder="Buscar ação"
        actions={actions}
        onAction={onAction}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Abrir comandos" });
    await user.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const input = screen.getByRole("combobox", { name: "Buscar ação" });
    expect(input).toHaveFocus();

    await user.keyboard("tare");
    expect(screen.getByRole("option", { name: "Tarefas" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Capturar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Ideias" })).not.toBeInTheDocument();

    await user.keyboard("{Enter}");
    expect(onAction).toHaveBeenCalledWith("tasks");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(trigger).toHaveFocus();
  });

  it("closes with Escape and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    render(
      <CommandPalette
        triggerLabel="Abrir comandos"
        title="Comandos"
        placeholder="Buscar ação"
        actions={actions}
        onAction={vi.fn()}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Abrir comandos" });
    await user.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
