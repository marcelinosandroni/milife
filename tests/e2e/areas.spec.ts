import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import {
  AREAS_FIXTURE,
  AREAS_FIXTURE_WEEK_NUMBER,
  seedAreasFixture,
} from "./helpers/areas-fixture";
import { AREAS_E2E_EMAIL, signInWithMagicLink } from "./helpers/session";

/**
 * Screen 05 — Áreas da Vida. Proves the six Stitch pillars render with their
 * pulse, Playfair italic intention, task/plan counters and last review, at
 * 1440 (2-column desktop grid) and 390 (stacked mobile cards), with the
 * fidelity screenshots saved for the visual QA trail.
 */

const SHOT_DIR =
  process.env.AREAS_SHOT_DIR ?? join(process.cwd(), "test-results/areas-shots");

const PULSE_TEXT: Record<string, string> = {
  carreira: "EM ALTA",
  estudos: "ATENÇÃO",
  saude: "ESTÁVEL",
  financas: "ESTÁVEL",
  relacoes: "ATENÇÃO",
  casa: "ESTÁVEL",
};

async function setLocale(
  page: Page,
  baseURL: string | undefined,
  locale: string,
): Promise<void> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  await page
    .context()
    .addCookies([{ name: "milife.locale", value: locale, url: origin }]);
}

async function openAreas(page: Page, baseURL: string | undefined) {
  await setLocale(page, baseURL, "pt-BR");
  await signInWithMagicLink(page, baseURL, "/app", AREAS_E2E_EMAIL);
  await seedAreasFixture();
  await page.goto("/areas");
  await expect(
    page.getByRole("heading", { level: 1, name: "Áreas da Vida" }),
  ).toBeVisible();
  await expect(page.locator("[data-area-card]")).toHaveCount(6);
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("screen 05 — Áreas da Vida", () => {
  test("desktop 1440: 6 pillars with pulse, intention, counters and last review", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await openAreas(page, baseURL);

    const cards = page.locator("[data-area-card]");
    const slugs = await cards.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-area-card")),
    );
    expect(slugs).toEqual(AREAS_FIXTURE.map((area) => area.slug));

    for (const [index, area] of AREAS_FIXTURE.entries()) {
      const card = cards.nth(index);
      await expect(card.locator("h2")).toHaveText(area.namePt);
      await expect(card).toHaveAttribute("data-pulse", area.pulse);
      await expect(card.locator("[data-area-pulse]")).toHaveText(
        `PULSO: ${PULSE_TEXT[area.slug]}`,
        { useInnerText: true },
      );
      await expect(card.locator("p")).toHaveText(`"${area.intentionPt}"`);

      const taskWord = area.activeTasks === 1 ? "tarefa ativa" : "tarefas ativas";
      const planWord = area.activePlans === 1 ? "plano" : "planos";
      await expect(card.locator('[data-area-counter="tasks"]')).toHaveText(
        `${area.activeTasks} ${taskWord}`,
      );
      await expect(card.locator('[data-area-counter="plans"]')).toHaveText(
        `${area.activePlans} ${planWord}`,
      );
      await expect(card.locator('[data-area-counter="review"]')).toHaveText(
        `Última revisão: semana ${AREAS_FIXTURE_WEEK_NUMBER}`,
      );
    }

    // Playfair Display italic is the editorial voice of the intention line.
    const typography = await cards
      .first()
      .locator("p")
      .evaluate((node) => {
        const style = getComputedStyle(node);
        return { fontFamily: style.fontFamily, fontStyle: style.fontStyle };
      });
    expect(typography.fontFamily).toContain("Playfair Display");
    expect(typography.fontStyle).toBe("italic");

    // Desktop grid: 2 columns and 3 rows (Stitch 05).
    const boxes = await cards.evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().toJSON()),
    );
    expect(new Set(boxes.map((box) => Math.round(box.x))).size).toBe(2);
    expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(3);
    expect(new Set(boxes.map((box) => Math.round(box.height))).size).toBe(1);

    await noHorizontalOverflow(page);

    mkdirSync(SHOT_DIR, { recursive: true });
    await page.screenshot({
      path: join(SHOT_DIR, "areas-desktop-1440.png"),
      fullPage: true,
    });
  });

  test("mobile 390: pillars stack as compact cards without overflow", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 390, height: 884 });
    await openAreas(page, baseURL);

    const cards = page.locator("[data-area-card]");
    for (const [index, area] of AREAS_FIXTURE.entries()) {
      const card = cards.nth(index);
      await expect(card.locator("h2")).toHaveText(area.namePt);
      await expect(card.locator("[data-area-pulse]")).toHaveText(
        PULSE_TEXT[area.slug] ?? "",
        { useInnerText: true },
      );
      await expect(card.locator("p")).toHaveText(`"${area.intentionPt}"`);
      await expect(card.locator('[data-area-counter="tasks"]')).toBeVisible();
      await expect(card.locator('[data-area-counter="plans"]')).toBeVisible();
      await expect(card.locator('[data-area-counter="review"]')).toBeHidden();
    }

    // Single stacked column: same x, increasing y.
    const boxes = await cards.evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().toJSON()),
    );
    expect(new Set(boxes.map((box) => Math.round(box.x))).size).toBe(1);
    for (let index = 1; index < boxes.length; index += 1) {
      expect(boxes[index]?.y).toBeGreaterThan(
        boxes[index - 1]?.y ?? Number.POSITIVE_INFINITY,
      );
    }

    await noHorizontalOverflow(page);

    mkdirSync(SHOT_DIR, { recursive: true });
    await page.screenshot({
      path: join(SHOT_DIR, "areas-mobile-390.png"),
      fullPage: true,
    });
  });

  test("switches to English when the locale cookie is en-US", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setLocale(page, baseURL, "en-US");
    await signInWithMagicLink(page, baseURL, "/app", AREAS_E2E_EMAIL);
    await seedAreasFixture();
    await page.goto("/areas");

    await expect(
      page.getByRole("heading", { level: 1, name: "Life Areas" }),
    ).toBeVisible();
    const cards = page.locator("[data-area-card]");
    await expect(cards).toHaveCount(6);
    await expect(cards.first().locator("h2")).toHaveText("Career");
    await expect(cards.first().locator("p")).toHaveText(
      '"Work that matters, without noise."',
    );
    await expect(cards.first().locator("[data-area-pulse]")).toHaveText("PULSE: HIGH", {
      useInnerText: true,
    });
    await expect(cards.first().locator('[data-area-counter="review"]')).toHaveText(
      `Last review: week ${AREAS_FIXTURE_WEEK_NUMBER}`,
    );
  });
});
