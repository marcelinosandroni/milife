import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { E2E_TODAY_EMAIL, signInWithMagicLink } from "./helpers/session";
import { seedTodayFixture, withTodayLock } from "./helpers/today-fixture";

const EVIDENCE_DIR = resolve(process.cwd(), "docs/evidence");

// Stitch screen 01 copy is pt-BR; pin the browser locale so the shell and the
// assistant diagnosis render in Portuguese regardless of the runner locale.
test.use({ locale: "pt-BR" });

test.beforeAll(async () => {
  await mkdir(EVIDENCE_DIR, { recursive: true });
});

async function expectNoHorizontalOverflow(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(1);
}

// The fixture mutex serializes chromium + firefox, so a sibling project can
// wait up to 120s for its turn; that wait must fit inside the test timeout.
test.describe.configure({ timeout: 180_000 });

test.describe("Hoje — command panel", () => {
  test("renders the seed diagnosis, priorities, consistency, habits and areas, then logs a habit", async ({
    page,
    baseURL,
  }) => {
    await withTodayLock(async () => {
      await seedTodayFixture();

      await page.setViewportSize({ width: 1440, height: 1000 });
      await signInWithMagicLink(page, baseURL, "/", E2E_TODAY_EMAIL);
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByTestId("today-screen")).toBeVisible();

      // Diagnosis grounded in the 11-day overdue task.
      await expect(page.getByTestId("today-diagnostic-headline")).toContainText(
        "11 dias",
      );
      await expect(
        page.getByTestId("today-diagnostic-evidence").locator("li").first(),
      ).toBeVisible();
      await expect(page.getByTestId("today-diagnostic-action")).toBeVisible();

      // Three non-negotiable priorities, P1 highlighted, 1 of 3 concluded.
      await expect(page.getByTestId("today-priority")).toHaveCount(3);
      await expect(page.getByTestId("today-priority").first()).toHaveAttribute(
        "data-priority",
        "p1",
      );
      // On Monday no earlier elapsed day exists in the current week, so the
      // 15 folded deliveries land on today too (16 concluded of 3 priorities).
      const saoPauloWeekday = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Sao_Paulo",
        weekday: "short",
      }).format(new Date());
      const expectedDoneToday = saoPauloWeekday === "Mon" ? "16 / 3" : "1 / 3";
      await expect(page.getByTestId("today-priorities-count")).toContainText(
        expectedDoneToday,
      );
      await expect(page.getByTestId("today-priority-cta")).toBeVisible();

      // Week consistency 84% from 16/19 commitments.
      await expect(page.getByTestId("today-consistency-percent")).toHaveText("84%");
      await expect(
        page.getByRole("progressbar", { name: "Consistência da semana" }),
      ).toHaveAttribute("aria-valuenow", "84");

      // Six areas with pulse + counters.
      const areaCards = page.getByTestId("today-area-card");
      await expect(areaCards).toHaveCount(6);
      expect(
        await page
          .locator('[data-testid="today-area-card"][data-pulse="atencao"]')
          .count(),
      ).toBeGreaterThan(0);

      // Habits 3/4 from the seed.
      await expect(page.getByTestId("today-habit-row")).toHaveCount(4);
      await expect(page.getByTestId("today-habits-count")).toHaveText("3/4");

      // Momentum column: mission + streak.
      await expect(page.getByTestId("today-mission")).toBeVisible();
      await expect(page.getByTestId("streak-count")).toHaveText("19");

      await expectNoHorizontalOverflow(page);
      await page.screenshot({
        path: resolve(EVIDENCE_DIR, "today-desktop-1440.png"),
        fullPage: true,
      });

      // Mobile 390: bottom tabs shell, no overflow, evidence screenshot.
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(
        page.getByRole("heading", { name: "O que importa hoje", level: 1 }),
      ).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await expect(page.getByTestId("today-screen")).toBeVisible();
      await page.screenshot({
        path: resolve(EVIDENCE_DIR, "today-mobile-390.png"),
        fullPage: true,
      });

      // Check the open habit: optimistic 4/4, persisted in the database.
      const openRow = page.locator('[data-testid="today-habit-row"][data-done="false"]');
      await expect(openRow).toHaveCount(1);
      const actionPosted = page.waitForResponse(
        (response) => response.request().method() === "POST",
      );
      await openRow.locator('input[type="checkbox"]').check();
      await actionPosted;
      await expect(page.getByTestId("today-habits-count")).toHaveText("4/4");
      await expect(
        page.locator('[data-testid="today-habit-row"][data-done="false"]'),
      ).toHaveCount(0);
      await expect(page.getByText("Não foi possível salvar. Tente de novo.")).toHaveCount(
        0,
      );

      // A fresh page proves the habit stayed checked in the database.
      const freshPage = await page.context().newPage();
      try {
        await freshPage.goto(`${baseURL}/`);
        await expect(freshPage.getByTestId("today-habits-count")).toHaveText("4/4");
        await expect(
          freshPage.locator('[data-testid="today-habit-row"][data-done="false"]'),
        ).toHaveCount(0);
      } finally {
        await freshPage.close();
      }

      // Header CTA opens the shell capture overlay (desktop).
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.getByTestId("today-capture-cta").click();
      await expect(page.getByRole("dialog")).toBeVisible();
    });
  });
});
