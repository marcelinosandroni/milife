import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  acquireIdeasSuiteLock,
  cleanupIdeasForE2e,
  IDEA_IDS,
  seedIdeasForE2e,
} from "./helpers/ideas-seed";
import { reloadPage } from "./helpers/reload";
import { IDEAS_E2E_EMAIL, signInWithMagicLink } from "./helpers/session";

const SCREENSHOT_DIR = process.env.IDEAS_SCREENSHOT_DIR;

async function setPortuguese(page: Page, baseURL: string | undefined): Promise<void> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  await page
    .context()
    .addCookies([{ name: "milife.locale", value: "pt-BR", url: origin }]);
}

function stat(page: Page, key: string): Locator {
  return page.locator(`[data-ideas-count="${key}"]`);
}

function filterButton(page: Page, key: string): Locator {
  return page.locator(`[data-ideas-filter="${key}"]`);
}

function card(page: Page, id: string): Locator {
  return page.locator(`[data-idea-id="${id}"]`);
}

function grid(page: Page): Locator {
  return page.locator("[data-ideas-grid]");
}

/**
 * The board calls `router.refresh()` after a server action succeeds, which
 * fetches `/ideias?_rsc=…` without `next-router-prefetch`. Reloading while
 * that refetch is in flight makes Firefox cancel the reload with
 * `NS_BINDING_ABORTED` (Next recovers from the aborted RSC fetch by navigating
 * again), so tests wait for it to finish first.
 */
async function waitForIdeasRefetch(page: Page): Promise<void> {
  const response = await page.waitForResponse((candidate) => {
    const request = candidate.request();
    return (
      request.method() === "GET" &&
      candidate.url().includes("/ideias?_rsc=") &&
      request.headers()["next-router-prefetch"] === undefined
    );
  });
  await response.finished();
}

let releaseLock: (() => Promise<void>) | null = null;

test.describe("Ideias screen", () => {
  test.describe.configure({ timeout: 150_000 });

  test.beforeEach(async () => {
    releaseLock = await acquireIdeasSuiteLock();
    try {
      await seedIdeasForE2e();
    } catch (error) {
      await releaseLock();
      releaseLock = null;
      throw error;
    }
  });

  test.afterEach(async () => {
    try {
      await cleanupIdeasForE2e();
    } finally {
      if (releaseLock) {
        await releaseLock();
        releaseLock = null;
      }
    }
  });

  test("desktop 1440 lists 9 ideas and moves cards on virar projeto / virar tarefa / arquivar", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/ideias", IDEAS_E2E_EMAIL);

    await expect(
      page.getByRole("heading", { level: 1, name: "Ideias Soltas" }),
    ).toBeVisible();
    await expect(page.locator("main p.label-mono").first()).toContainText(
      "Incubadora de ideias · 9 ideias",
    );
    await expect(grid(page).locator("article")).toHaveCount(9);

    // Sidebar counter keeps the total (09), on-page counters reflect 22%.
    await expect(page.locator('[data-counter="ideas"]')).toHaveText("09");
    await expect(page.locator("[data-ideas-conversion]")).toHaveText("22%");
    await expect(page.locator("[data-ideas-summary]")).toContainText("2 / 9 convertidas");
    await expect(stat(page, "incubating")).toHaveText("7");
    await expect(stat(page, "converted")).toHaveText("2");
    await expect(stat(page, "archived")).toHaveText("0");
    await expect(page.locator('[data-ideas-filter-count="all"]')).toHaveText("9");
    await expect(page.locator('[data-ideas-filter-count="incubating"]')).toHaveText("7");
    await expect(page.locator('[data-ideas-filter-count="converted"]')).toHaveText("2");
    await expect(page.locator('[data-ideas-filter-count="archived"]')).toHaveText("0");

    // Stitch card anatomy: area · kind, date, body, three actions.
    const first = card(page, IDEA_IDS.benchmark);
    await expect(grid(page).locator("article").first()).toHaveAttribute(
      "data-idea-id",
      IDEA_IDS.benchmark,
    );
    await expect(first).toContainText("Carreira · Conteúdo");
    await expect(first).toContainText("14 dez");
    await expect(first).toContainText("Benchmark de latência em Go vs Rust");
    await expect(first).toContainText(
      "Comparar p99 e alocação em um serviço de parsing de logs.",
    );
    await expect(first.getByRole("button", { name: "Virar projeto" })).toBeVisible();
    await expect(first.getByRole("button", { name: "Virar tarefa" })).toBeVisible();
    await expect(first.getByRole("button", { name: "Arquivar" })).toBeVisible();

    // Desktop grid uses three columns and has no horizontal overflow.
    const columns = await grid(page).evaluate(
      (el) => getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length,
    );
    expect(columns).toBe(3);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/ideas-desktop-1440.png` });
    }

    // Simple filters: converted has 2, archived is the empty state.
    await filterButton(page, "converted").click();
    await expect(grid(page).locator("article")).toHaveCount(2);
    await filterButton(page, "archived").click();
    await expect(grid(page).locator("article")).toHaveCount(0);
    await expect(page.locator("[data-ideas-empty]")).toContainText(
      "Nenhuma ideia neste filtro.",
    );
    await filterButton(page, "all").click();
    await expect(grid(page).locator("article")).toHaveCount(9);

    // 1) Virar projeto: card leaves the incubating block, conversion 22% → 33%.
    await first.getByRole("button", { name: "Virar projeto" }).click();
    await expect(page.locator("[data-ideas-notice]")).toContainText(
      "Ideia virou projeto · +15 XP",
    );
    await expect(first).toHaveAttribute("data-idea-status", "promoted");
    await expect(first).toContainText("Virou projeto");
    await expect(first.getByRole("button", { name: "Virar projeto" })).toHaveCount(0);
    await expect(page.locator("[data-ideas-conversion]")).toHaveText("33%");
    await expect(stat(page, "incubating")).toHaveText("6");
    await expect(stat(page, "converted")).toHaveText("3");
    await expect(page.locator('[data-ideas-filter-count="converted"]')).toHaveText("3");
    await expect(grid(page).locator("article").nth(6)).toHaveAttribute(
      "data-idea-id",
      IDEA_IDS.benchmark,
    );

    // 2) Virar tarefa: conversion 33% → 44%, card joins the resolved block.
    const cli = card(page, IDEA_IDS.cli);
    await cli.getByRole("button", { name: "Virar tarefa" }).click();
    await expect(page.locator("[data-ideas-notice]")).toContainText(
      "Ideia virou tarefa · +15 XP",
    );
    await expect(cli).toHaveAttribute("data-idea-status", "tasked");
    await expect(cli).toContainText("Virou tarefa");
    await expect(page.locator("[data-ideas-conversion]")).toHaveText("44%");
    await expect(stat(page, "incubating")).toHaveText("5");
    await expect(stat(page, "converted")).toHaveText("4");
    await expect(grid(page).locator("article").nth(7)).toHaveAttribute(
      "data-idea-id",
      IDEA_IDS.cli,
    );

    // 3) Arquivar: card moves to the end, archived counter becomes 1, rate holds.
    const newsletter = card(page, IDEA_IDS.newsletter);
    const refetchDone = waitForIdeasRefetch(page);
    await newsletter.getByRole("button", { name: "Arquivar" }).click();
    await expect(page.locator("[data-ideas-notice]")).toContainText("Ideia arquivada");
    await expect(newsletter).toHaveAttribute("data-idea-status", "archived");
    await expect(newsletter).toContainText("Arquivada");
    await expect(stat(page, "incubating")).toHaveText("4");
    await expect(stat(page, "converted")).toHaveText("4");
    await expect(stat(page, "archived")).toHaveText("1");
    await expect(page.locator("[data-ideas-conversion]")).toHaveText("44%");
    await expect(grid(page).locator("article").nth(8)).toHaveAttribute(
      "data-idea-id",
      IDEA_IDS.newsletter,
    );

    // The server action persisted: reload keeps statuses, counters and 44%.
    // Wait for the router refresh triggered by the action, then navigate to
    // the same URL (Firefox aborts page.reload() while a fetch is in flight).
    await refetchDone;
    await reloadPage(page);
    await expect(grid(page).locator("article")).toHaveCount(9);
    await expect(page.locator("[data-ideas-conversion]")).toHaveText("44%");
    await expect(stat(page, "incubating")).toHaveText("4");
    await expect(stat(page, "converted")).toHaveText("4");
    await expect(stat(page, "archived")).toHaveText("1");
    await expect(card(page, IDEA_IDS.benchmark)).toHaveAttribute(
      "data-idea-status",
      "promoted",
    );
    await expect(card(page, IDEA_IDS.cli)).toHaveAttribute("data-idea-status", "tasked");
    await expect(card(page, IDEA_IDS.newsletter)).toHaveAttribute(
      "data-idea-status",
      "archived",
    );
    await expect(page.locator('[data-counter="ideas"]')).toHaveText("09");

    // Filters reflect the new distribution.
    await filterButton(page, "converted").click();
    await expect(grid(page).locator("article")).toHaveCount(4);
    await filterButton(page, "archived").click();
    await expect(grid(page).locator("article")).toHaveCount(1);
    await expect(grid(page)).toContainText(
      "Newsletter mensal de arquitetura de sistemas",
    );
    await filterButton(page, "incubating").click();
    await expect(grid(page).locator("article")).toHaveCount(4);
    await filterButton(page, "all").click();

    // Bilingual: switching to English translates the whole screen.
    await page.getByRole("button", { name: "English (US)" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Loose Ideas" }),
    ).toBeVisible();
    await expect(page.locator("[data-ideas-summary]")).toContainText("Idea conversion");
    await expect(filterButton(page, "all")).toContainText("All");
    await expect(card(page, IDEA_IDS.portfolio)).toContainText("Became task");
  });

  test("mobile 390 keeps one column, 44px targets and moves the card on arquivar", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/ideias", IDEAS_E2E_EMAIL);

    await expect(
      page.getByRole("heading", { level: 1, name: "Ideias Soltas" }),
    ).toBeVisible();
    await expect(grid(page).locator("article")).toHaveCount(9);
    await expect(page.locator("[data-ideas-conversion]")).toHaveText("22%");
    await expect(stat(page, "incubating")).toHaveText("7");
    await expect(stat(page, "converted")).toHaveText("2");

    const columns = await grid(page).evaluate(
      (el) => getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length,
    );
    expect(columns).toBe(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    // All visible main controls meet the 44px tap target.
    const targets = await page.locator("main a, main button").evaluateAll((els) =>
      els
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map((el) => ({
          text: el.textContent?.trim() ?? "",
          height: el.getBoundingClientRect().height,
        })),
    );
    expect(targets.length).toBeGreaterThanOrEqual(9);
    for (const target of targets) {
      expect(target.height, `${target.text} target height`).toBeGreaterThanOrEqual(44);
    }

    // No visible text under the 13px floor except mono chrome labels.
    const tinyText = await page.evaluate(() => {
      const offenders: string[] = [];
      for (const el of document.querySelectorAll("body *")) {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") continue;
        // Elements inside a display:none ancestor (e.g. the matrix notice) have no layout box.
        if (el.getClientRects().length === 0) continue;
        const ownText = Array.from(el.childNodes)
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent?.trim() ?? "")
          .join("");
        if (!ownText) continue;
        if (el.closest(".label-mono, .field-label, .btn-ghost, .chip")) continue;
        if (parseFloat(style.fontSize) < 13) offenders.push(`${el.tagName}:${ownText}`);
      }
      return offenders;
    });
    expect(tinyText).toEqual([]);

    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/ideas-mobile-390.png` });
    }

    // Archive the first card: it moves to the end and counters update.
    const first = card(page, IDEA_IDS.benchmark);
    await first.getByRole("button", { name: "Arquivar" }).click();
    await expect(page.locator("[data-ideas-notice]")).toContainText("Ideia arquivada");
    await expect(first).toHaveAttribute("data-idea-status", "archived");
    await expect(grid(page).locator("article").last()).toHaveAttribute(
      "data-idea-id",
      IDEA_IDS.benchmark,
    );
    await expect(stat(page, "incubating")).toHaveText("6");
    await expect(stat(page, "archived")).toHaveText("1");
    await expect(page.locator("[data-ideas-conversion]")).toHaveText("22%");

    // Filters keep working on mobile, including the 1-card archived view.
    await filterButton(page, "archived").click();
    await expect(grid(page).locator("article")).toHaveCount(1);
    await expect(grid(page)).toContainText("Benchmark de latência em Go vs Rust");
    await filterButton(page, "incubating").click();
    await expect(grid(page).locator("article")).toHaveCount(6);
  });
});
