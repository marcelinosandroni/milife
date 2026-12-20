import { expect, type Page, test } from "@playwright/test";
import { E2E_SKILLS_EMAIL, signInWithMagicLink } from "./helpers/session";
import { seedSkillsScreenFixtures } from "./helpers/skills-db";

const SCREENSHOT_DIR = process.env.SKILLS_SCREENSHOT_DIR;

async function setPortuguese(page: Page, baseURL: string | undefined): Promise<void> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  await page
    .context()
    .addCookies([{ name: "milife.locale", value: "pt-BR", url: origin }]);
}

async function assertTwelveSkills(page: Page): Promise<void> {
  const cards = page.locator("article[data-skill-level]");
  await expect(cards).toHaveCount(12);

  const snapshot = await cards.evaluateAll((elements) =>
    elements.map((element) => ({
      level: element.getAttribute("data-skill-level"),
      text: element.textContent ?? "",
      evidenceItems: element.querySelectorAll("ul li").length,
    })),
  );

  const levels = new Set(snapshot.map((card) => card.level));
  expect(levels).toEqual(new Set(["1", "2", "3", "4", "5"]));

  for (const card of snapshot) {
    // Every card carries a translated level badge (L1–L5) and at least one evidence item.
    expect(card.text).toMatch(/Nível L[1-5] · /);
    expect(card.text).toContain("Evidência");
    expect(card.evidenceItems).toBeGreaterThan(0);
  }
}

test.describe("Habilidades & Experiências", () => {
  test.beforeAll(async () => {
    await seedSkillsScreenFixtures();
  });

  test("desktop 1440: 12 skills with level and evidence plus the 2019-2026 timeline", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/habilidades", E2E_SKILLS_EMAIL);

    await expect(
      page.getByRole("heading", { level: 1, name: "Habilidades & Experiências" }),
    ).toBeVisible();
    await expect(page.getByText("12 mapeadas")).toBeVisible();
    await assertTwelveSkills(page);

    await expect(page.getByRole("heading", { name: "Linha do tempo" })).toBeVisible();
    await expect(page.getByText("2019 — 2026", { exact: true })).toBeVisible();

    const timelineItems = page.locator("section ol > li");
    await expect(timelineItems).toHaveCount(3);
    await expect(timelineItems.nth(0)).toContainText("2024 — Atual");
    await expect(timelineItems.nth(0)).toContainText("Staff Software Engineer · FinCore");
    await expect(timelineItems.nth(1)).toContainText("2021 — 2024");
    await expect(timelineItems.nth(1)).toContainText("Tech Lead · PayStream");
    await expect(timelineItems.nth(2)).toContainText("2019 — 2021");
    await expect(timelineItems.nth(2)).toContainText(
      "Senior Backend Engineer · CloudOps",
    );

    // Desktop uses the two-column Stitch grid and hides the mobile tabs.
    await expect(page.getByRole("tablist")).toHaveCount(0);
    const columns = await page
      .locator("div.grid")
      .first()
      .evaluate(
        (el) =>
          getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length,
      );
    expect(columns).toBe(12);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/skills-desktop-1440.png` });
    }
  });

  test("mobile 390: tabs alternate and the keyboard navigates them", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/habilidades", E2E_SKILLS_EMAIL);

    const skillsTab = page.getByRole("tab", { name: "Habilidades" });
    const experiencesTab = page.getByRole("tab", { name: "Experiências" });
    await expect(skillsTab).toBeVisible();
    await expect(skillsTab).toHaveAttribute("aria-selected", "true");

    // Default tab: the 12 skill cards with level and evidence.
    const panel = page.getByRole("tabpanel");
    await expect(panel).toContainText("Matriz de Habilidades");
    await assertTwelveSkills(page);

    // Click alternates to the experience timeline.
    await experiencesTab.click();
    await expect(experiencesTab).toHaveAttribute("aria-selected", "true");
    await expect(skillsTab).toHaveAttribute("aria-selected", "false");
    await expect(page.getByRole("tabpanel")).toContainText("Linha do tempo");
    await expect(page.getByText("2019 — 2026", { exact: true })).toBeVisible();
    await expect(page.locator("article[data-skill-level]")).toHaveCount(0);
    await expect(page.getByRole("tabpanel").locator("ol > li")).toHaveCount(3);

    // Keyboard: ArrowLeft goes back to Habilidades, ArrowRight to Experiências.
    await experiencesTab.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(skillsTab).toBeFocused();
    await expect(skillsTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toContainText("Matriz de Habilidades");

    await page.keyboard.press("ArrowRight");
    await expect(experiencesTab).toBeFocused();
    await expect(experiencesTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toContainText("Linha do tempo");

    // 44px target and lime focus ring on the tabs.
    for (const tab of [skillsTab, experiencesTab]) {
      await expect(tab).toHaveClass(/min-h-11/);
      await expect(tab).toHaveClass(/focus-visible:outline-primary/);
    }

    if (SCREENSHOT_DIR) {
      await page.screenshot({
        path: `${SCREENSHOT_DIR}/skills-mobile-390-experiencias.png`,
      });
    }
    await page.keyboard.press("Home");
    await expect(skillsTab).toBeFocused();
    await expect(page.getByRole("tabpanel")).toContainText("Matriz de Habilidades");
    if (SCREENSHOT_DIR) {
      await page.screenshot({
        path: `${SCREENSHOT_DIR}/skills-mobile-390-habilidades.png`,
      });
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });
});
