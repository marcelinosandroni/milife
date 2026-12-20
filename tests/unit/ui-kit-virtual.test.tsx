// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { Progress, VirtualList } from "@/shared/ui";

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get() {
      return 200;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get() {
      return 400;
    },
  });
});

afterEach(cleanup);

describe("VirtualList", () => {
  const items = Array.from({ length: 200 }, (_, index) => ({
    id: `row-${index}`,
    label: `Linha ${index}`,
  }));

  it("renders only the windowed rows with full set size metadata", () => {
    render(
      <VirtualList
        aria-label="Linhas"
        items={items}
        estimateSize={44}
        getKey={(item) => item.id}
      >
        {(item) => <div>{item.label}</div>}
      </VirtualList>,
    );

    const list = screen.getByRole("list", { name: "Linhas" });
    const rows = screen.getAllByRole("listitem");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(50);
    expect(rows[0]).toHaveAttribute("aria-setsize", "200");
    expect(rows[0]).toHaveAttribute("aria-posinset", "1");
    expect(list).toHaveTextContent("Linha 0");
  });
});

describe("Progress", () => {
  it("exposes progressbar semantics and token classes", () => {
    render(
      <Progress value={40} max={100} aria-label="Metas concluídas">
        Progresso
      </Progress>,
    );

    const bar = screen.getByRole("progressbar", { name: "Metas concluídas" });
    expect(bar).toHaveAttribute("aria-valuenow", "40");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
  });
});
