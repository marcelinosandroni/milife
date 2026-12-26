import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { formatInboxTime, isRecentInboxItem } from "@/features/inbox/format-time";
import { loadInboxQueue } from "@/features/inbox/queries";
import type { Area } from "@/lib/domain/areas";
import type { InboxItem } from "@/lib/domain/ports";
import { createFakeRepos, createFakeState } from "./helpers/fake-repos";

vi.mock("server-only", () => ({}));

const NOW = new Date("2026-12-20T14:00:00.000Z"); // 11:00 in São Paulo

function at(iso: string): Date {
  return new Date(iso);
}

function item(overrides: Partial<InboxItem>): InboxItem {
  return {
    id: "inbox-1",
    ownerId: "owner-1",
    rawText: "Testar DuckDB em memória",
    areaId: null,
    status: "pending",
    triagedKind: null,
    triagedId: null,
    createdAt: at("2026-12-20T13:42:00.000Z"),
    triagedAt: null,
    ...overrides,
  };
}

function area(overrides: Partial<Area>): Area {
  return {
    id: "area-1",
    ownerId: "owner-1",
    parentId: null,
    slug: "estudos",
    namePt: "Estudos",
    nameEn: "Studies",
    intentionPt: "Aprender.",
    intentionEn: "Learn.",
    pulse: "estavel",
    sort: 1,
    ...overrides,
  };
}

describe("formatInboxTime", () => {
  it("formats minutes and hours for today like Stitch", () => {
    expect(formatInboxTime(at("2026-12-20T13:42:00.000Z"), NOW, "pt-BR")).toBe(
      "HÁ 18 MIN",
    );
    expect(formatInboxTime(at("2026-12-20T12:00:00.000Z"), NOW, "pt-BR")).toBe(
      "HÁ 2 HORAS",
    );
    expect(formatInboxTime(at("2026-12-20T13:00:00.000Z"), NOW, "pt-BR")).toBe(
      "HÁ 1 HORA",
    );
    expect(formatInboxTime(at("2026-12-20T13:42:00.000Z"), NOW, "en-US")).toBe(
      "18 MIN AGO",
    );
    expect(formatInboxTime(at("2026-12-20T12:00:00.000Z"), NOW, "en-US")).toBe(
      "2 HOURS AGO",
    );
  });

  it("uses ONTEM / YESTERDAY for the previous São Paulo calendar day", () => {
    const yesterday = at("2026-12-19T21:40:00-03:00");
    expect(formatInboxTime(yesterday, NOW, "pt-BR")).toBe("ONTEM · 21:40");
    expect(formatInboxTime(yesterday, NOW, "en-US")).toBe("YESTERDAY · 21:40");
  });

  it("uses day + locale month for older items in São Paulo time", () => {
    const older = at("2026-12-18T14:12:00-03:00");
    expect(formatInboxTime(older, NOW, "pt-BR")).toBe("18 DEZ · 14:12");
    expect(formatInboxTime(older, NOW, "en-US")).toBe("18 DEC · 14:12");
  });

  it("labels the last minute as now/agora in the active locale", () => {
    expect(formatInboxTime(at("2026-12-20T13:59:30.000Z"), NOW, "pt-BR")).toBe("AGORA");
    expect(formatInboxTime(at("2026-12-20T13:59:30.000Z"), NOW, "en-US")).toBe("NOW");
  });

  it("marks only items younger than an hour as recent", () => {
    expect(isRecentInboxItem(at("2026-12-20T13:42:00.000Z"), NOW)).toBe(true);
    expect(isRecentInboxItem(at("2026-12-20T13:00:00.000Z"), NOW)).toBe(false);
    expect(isRecentInboxItem(at("2026-12-20T14:30:00.000Z"), NOW)).toBe(false);
  });
});

describe("loadInboxQueue", () => {
  it("keeps only pending rows, newest first, with localized area names and labels", async () => {
    const state = createFakeState();
    state.areas = [
      area({ id: "a1", slug: "estudos", namePt: "Estudos", nameEn: "Studies" }),
      area({ id: "a2", slug: "casa", namePt: "Casa", nameEn: "Home" }),
    ];
    state.inbox = [
      item({ id: "i-old", createdAt: at("2026-12-18T17:12:00.000Z") }),
      item({
        id: "i-new",
        rawText: "Agendar exame",
        areaId: "a1",
        createdAt: at("2026-12-20T12:00:00.000Z"),
      }),
      item({
        id: "i-triaged",
        status: "triaged",
        triagedKind: "task",
        triagedId: "task-1",
        createdAt: at("2026-12-20T13:50:00.000Z"),
      }),
      item({
        id: "i-yesterday",
        rawText: "Casa",
        areaId: "a2",
        createdAt: at("2026-12-19T21:40:00-03:00"),
      }),
      item({
        id: "i-archived",
        status: "archived",
        createdAt: at("2026-12-20T13:55:00.000Z"),
      }),
    ];
    const { repos } = createFakeRepos(state);

    const ptQueue = await loadInboxQueue(repos, NOW, "pt-BR");
    expect(ptQueue.items.map((row) => row.id)).toEqual(["i-new", "i-yesterday", "i-old"]);
    expect(ptQueue.items.map((row) => row.createdAtLabel)).toEqual([
      "HÁ 2 HORAS",
      "ONTEM · 21:40",
      "18 DEZ · 14:12",
    ]);
    expect(ptQueue.items[0]).toMatchObject({
      rawText: "Agendar exame",
      recent: false,
      areaSlug: "estudos",
      areaName: "Estudos",
    });
    expect(ptQueue.areas.map((row) => row.name)).toEqual(["Casa", "Estudos"]);

    const enQueue = await loadInboxQueue(repos, NOW, "en-US");
    expect(enQueue.items[1]?.createdAtLabel).toBe("YESTERDAY · 21:40");
    expect(enQueue.items[0]?.areaName).toBe("Studies");
    expect(enQueue.areas.map((row) => row.name)).toEqual(["Home", "Studies"]);
  });
});

describe("/inbox screen tokens", () => {
  const files = [
    "src/app/(app)/inbox/page.tsx",
    "src/features/inbox/InboxScreen.tsx",
    "src/features/inbox/InboxItemCard.tsx",
    "src/features/inbox/queries.ts",
    "src/features/inbox/format-time.ts",
  ];

  it("uses design tokens only — no raw hex or arbitrary color utilities", () => {
    for (const relative of files) {
      const source = readFileSync(join(process.cwd(), relative), "utf8");
      expect(source, relative).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source, relative).not.toMatch(/\b(?:bg|text|border|ring)-\[/);
      expect(source, relative).not.toMatch(/\b(?:rgb|hsl)\(/);
    }
  });

  it("keeps the Stitch screen markers the E2E suite drives", () => {
    const screen = readFileSync(
      join(process.cwd(), "src/features/inbox/InboxScreen.tsx"),
      "utf8",
    );
    const card = readFileSync(
      join(process.cwd(), "src/features/inbox/InboxItemCard.tsx"),
      "utf8",
    );
    expect(screen).toContain('data-testid="inbox-pending-chip"');
    expect(screen).toContain('data-testid="inbox-queue"');
    expect(screen).toContain('id="inbox-capture"');
    expect(screen).toContain('id="inbox-filter"');
    expect(card).toContain("data-inbox-item={item.id}");
    expect(card).toContain('(["task", "idea", "archive"] as const)');
  });
});
