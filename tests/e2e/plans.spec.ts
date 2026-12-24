import { expect, type Page, test } from "@playwright/test";
import { acquireE2eLock } from "./helpers/lock";
import {
  ensureE2eOwnerId,
  findMilestoneState,
  seedPlansFixture,
} from "./helpers/plans-fixture";
import { reloadPage } from "./helpers/reload";
import { E2E_PLANS_EMAIL, signInWithMagicLink } from "./helpers/session";

const EXPECTED_PLANS = [
  {
    title: "Arquitetura Multi-Região",
    area: "Carreira",
    percent: 75,
    milestones: 8,
    firstPending: "Fechar RFC e aprovar no comitê",
  },
  {
    title: "Reserva Internacional 35%",
    area: "Finanças",
    percent: 92,
    milestones: 12,
    firstPending: "Revisar aporte trimestral de ETFs",
  },
  {
    title: "Domínio Prático de Rust Async",
    area: "Estudos",
    percent: 40,
    milestones: 5,
    firstPending: "Implementar parser async (cap. 4)",
  },
  {
    title: "Base Aeróbica & 10km Sub-48min",
    area: "Saúde",
    percent: 60,
    milestones: 5,
    firstPending: "Iniciar protocolo Zona 2 (2x/semana)",
  },
] as const;

// Mutation spec: the plans fixture is shared with every browser project, so the
// lock keeps chromium and firefox from racing on the same owner rows. Tests run
// serially inside each project so at most one test per browser waits the lock.
test.describe.configure({ mode: "serial", timeout: 150_000 });

async function setPortuguese(page: Page, baseURL: string | undefined): Promise<void> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  await page
    .context()
    .addCookies([{ name: "milife.locale", value: "pt-BR", url: origin }]);
}

async function withPlansFixture<T>(fn: (ownerId: string) => Promise<T>): Promise<T> {
  const release = await acquireE2eLock("plans");
  try {
    const ownerId = await ensureE2eOwnerId();
    await seedPlansFixture(ownerId);
    return await fn(ownerId);
  } finally {
    await release();
  }
}

async function openPlans(page: Page, baseURL: string | undefined): Promise<void> {
  await setPortuguese(page, baseURL);
  await signInWithMagicLink(page, baseURL, "/planos", E2E_PLANS_EMAIL);
  await expect(page).toHaveURL(/\/planos$/);
}

test.describe("Plans screen (/planos)", () => {
  test("desktop 1440 shows 4 plans at 75/92/40/60 with their milestones", async ({
    page,
    baseURL,
  }) => {
    await withPlansFixture(async () => {
      await page.setViewportSize({ width: 1440, height: 1024 });
      await openPlans(page, baseURL);

      await expect(
        page.getByRole("heading", { level: 1, name: "Planos em Execução" }),
      ).toBeVisible();

      const grid = page.locator("[data-plans-grid]");
      const columns = await grid.evaluate(
        (el) =>
          getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length,
      );
      expect(columns).toBe(2);

      const articles = page.getByRole("article");
      await expect(articles).toHaveCount(EXPECTED_PLANS.length);

      for (const [index, expected] of EXPECTED_PLANS.entries()) {
        const article = articles.nth(index);
        await expect(article).toBeVisible();
        await expect(
          article.getByRole("heading", { level: 2, name: expected.title }),
        ).toBeVisible();
        await expect(
          article.getByText(`${expected.percent}%`, { exact: true }),
        ).toBeVisible();

        const bar = article.getByRole("progressbar");
        await expect(bar).toHaveAttribute("aria-valuenow", String(expected.percent));
        await expect(bar).toHaveAccessibleName(`Progresso — ${expected.title}`);

        await expect(article.getByRole("checkbox")).toHaveCount(expected.milestones);
        await expect(article.getByText(expected.area).first()).toBeVisible();
        await expect(
          article.getByRole("checkbox", { name: expected.firstPending, exact: true }),
        ).not.toBeChecked();
      }

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
    });
  });

  test("checking a milestone recalculates the percent and persists it", async ({
    page,
    baseURL,
  }) => {
    await withPlansFixture(async (ownerId) => {
      await page.setViewportSize({ width: 1440, height: 1024 });
      await openPlans(page, baseURL);

      const planName = "Arquitetura Multi-Região";
      const milestoneTitle = "Fechar RFC e aprovar no comitê";
      const article = page.getByRole("article", { name: planName, exact: true });
      const bar = article.getByRole("progressbar");
      const checkbox = article.getByRole("checkbox", {
        name: milestoneTitle,
        exact: true,
      });

      await expect(bar).toHaveAttribute("aria-valuenow", "75");
      await expect(checkbox).not.toBeChecked();

      await checkbox.check();

      await expect(checkbox).toBeChecked();
      await expect(article.getByText("88%", { exact: true })).toBeVisible();
      await expect(bar).toHaveAttribute("aria-valuenow", "88");

      await expect
        .poll(
          async () => (await findMilestoneState(ownerId, milestoneTitle))?.done ?? null,
        )
        .toBe(true);
      const persisted = await findMilestoneState(ownerId, milestoneTitle);
      expect(persisted?.doneAt).not.toBeNull();

      await reloadPage(page);
      const reloaded = page.getByRole("article", { name: planName, exact: true });
      await expect(reloaded.getByRole("progressbar")).toHaveAttribute(
        "aria-valuenow",
        "88",
      );
      await expect(
        reloaded.getByRole("checkbox", { name: milestoneTitle, exact: true }),
      ).toBeChecked();
    });
  });

  test("mobile 390 stacks the cards with no overflow and keeps 44px targets", async ({
    page,
    baseURL,
  }) => {
    await withPlansFixture(async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openPlans(page, baseURL);

      await expect(
        page.getByRole("heading", { level: 1, name: "Planos", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("article")).toHaveCount(EXPECTED_PLANS.length);

      const grid = page.locator("[data-plans-grid]");
      const columns = await grid.evaluate(
        (el) =>
          getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length,
      );
      expect(columns).toBe(1);

      for (const expected of EXPECTED_PLANS) {
        const article = page.getByRole("article", { name: expected.title, exact: true });
        await expect(
          article.getByText(`${expected.percent}%`, { exact: true }),
        ).toBeVisible();
        await expect(article.getByRole("checkbox")).toHaveCount(expected.milestones);
      }

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

      const firstPendingLabel = page
        .getByRole("article", { name: "Arquitetura Multi-Região", exact: true })
        .locator("label")
        .filter({ hasText: "Fechar RFC e aprovar no comitê" });
      const box = await firstPendingLabel.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    });
  });
});
