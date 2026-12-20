// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  createDemoGamificationState,
  DEMO_OWNER_ID,
  DEMO_TASK_IDS,
} from "@/features/gamification/application/demo-seed";
import { GamificationPanel } from "@/features/gamification/ui/GamificationPanel";
import { missionForDay } from "@/lib/domain/gamification";
import type { CalendarDate } from "@/lib/domain/kernel";

const TODAY: CalendarDate = "2026-12-20";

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
  const style = document.createElement("style");
  style.textContent = "[popover] { display: block; }";
  document.head.appendChild(style);
});

afterEach(cleanup);

describe("GamificationPanel", () => {
  it("renders XP bar, level, streak and mission from the domain state", () => {
    render(<GamificationPanel initialState={createDemoGamificationState(TODAY)} />);

    expect(screen.getByTestId("xp-total")).toHaveTextContent("30 / 100 XP");
    expect(screen.getByTestId("level-value")).toHaveTextContent("1");
    expect(screen.getByTestId("streak-count")).toHaveTextContent("3");
    expect(screen.getByTestId("streak-flame")).toHaveAttribute("data-state", "active");
    expect(screen.getByTestId("mission-title")).toHaveTextContent(
      missionForDay(DEMO_OWNER_ID, TODAY).titlePt,
    );
    expect(screen.getByTestId("mission-status")).toHaveTextContent("Concluir missão");
    expect(screen.getByTestId("achievement-streak_3")).toBeInTheDocument();

    const bar = screen.getByRole("progressbar", { name: "XP" });
    expect(bar).toHaveAttribute("aria-valuenow", "30");
  });

  it("shows a micro-win toast on task completion and unlocks first_win once", async () => {
    const user = userEvent.setup();
    render(<GamificationPanel initialState={createDemoGamificationState(TODAY)} />);

    await user.click(
      screen.getByRole("button", {
        name: /Concluir: Fechar RFC de arquitetura multi-região/,
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("xp-total")).toHaveTextContent("55 / 100 XP");
    });
    expect(screen.getByTestId("xp-toast")).toHaveTextContent("+15 XP ✓");
    expect(screen.getByTestId("achievement-toast")).toHaveTextContent(
      "Primeira vitória · +10 XP",
    );
    expect(screen.getByTestId("achievement-first_win")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: /Concluir: Revisar aporte trimestral de ETFs/,
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("xp-total")).toHaveTextContent("65 / 100 XP");
    });
    expect(screen.getAllByTestId("achievement-toast")).toHaveLength(1);
    expect(screen.getByTestId("achievement-first_win")).toBeInTheDocument();
  });

  it("completes the daily mission for +20 XP and marks it done", async () => {
    const user = userEvent.setup();
    render(<GamificationPanel initialState={createDemoGamificationState(TODAY)} />);

    const missionCard = screen.getByTestId("mission-card");
    await user.click(
      within(missionCard).getByRole("button", { name: "Concluir missão" }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("xp-total")).toHaveTextContent("50 / 100 XP");
    });
    expect(screen.getByTestId("mission-status")).toHaveTextContent(
      "Missão concluída hoje",
    );
    expect(screen.getByTestId("xp-toast")).toHaveTextContent("+20 XP ✓");
    expect(within(missionCard).getByRole("button")).toBeDisabled();
    expect(screen.getByTestId("xp-toast")).not.toHaveTextContent("Fechar RFC");
  });

  it("keeps completed task disabled and ignores a second click", async () => {
    const user = userEvent.setup();
    render(<GamificationPanel initialState={createDemoGamificationState(TODAY)} />);

    const button = screen.getByRole("button", {
      name: /Concluir: Fechar RFC de arquitetura multi-região/,
    });
    await user.click(button);
    await waitFor(() => {
      expect(button).toBeDisabled();
    });
    expect(
      screen.getByTestId(`task-${DEMO_TASK_IDS.architectureRfc}`),
    ).toBeInTheDocument();
  });
});
