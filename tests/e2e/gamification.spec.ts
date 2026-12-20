import { expect, test } from "@playwright/test";

import { missionForDay } from "../../src/lib/domain/gamification";
import { toCalendarDate } from "../../src/lib/domain/kernel";
import { signInWithMagicLink } from "./helpers/session";

const OWNER = "demo-owner";

test.use({ locale: "pt-BR" });

test.describe("Gamification widgets", () => {
  test("task completion shows XP toast, updates widgets and unlocks first_win once", async ({
    page,
    baseURL,
  }) => {
    // The gamification demo lives inside the authenticated shell layout.
    await signInWithMagicLink(page, baseURL, "/app/gamification");
    await expect(page).toHaveURL(/\/app\/gamification$/);

    const today = toCalendarDate(new Date());
    const mission = missionForDay(OWNER, today);

    await expect(page.getByTestId("xp-total")).toHaveText("30 / 100 XP");
    await expect(page.getByTestId("level-value")).toHaveText("1");
    await expect(page.getByTestId("streak-count")).toHaveText("3");
    await expect(page.getByTestId("mission-title")).toHaveText(mission.titlePt);
    await expect(page.getByTestId("mission-status")).toHaveText("Concluir missão");
    await expect(page.getByTestId("achievement-streak_3")).toBeVisible();

    const bar = page.getByRole("progressbar", { name: "XP" });
    await expect(bar).toHaveAttribute("aria-valuenow", "30");

    await page
      .getByRole("button", { name: /Concluir: Fechar RFC de arquitetura multi-região/ })
      .click();

    await expect(page.getByTestId("xp-total")).toHaveText("55 / 100 XP");
    await expect(bar).toHaveAttribute("aria-valuenow", "55");
    await expect(
      page.getByTestId("xp-toast").filter({ hasText: "+15 XP ✓" }),
    ).toBeVisible();
    await expect(page.getByTestId("achievement-toast")).toBeVisible();
    await expect(page.getByTestId("achievement-toast")).toContainText(
      "Primeira vitória · +10 XP",
    );
    await expect(page.getByTestId("achievement-first_win")).toBeVisible();

    // Dismiss the unlocked achievement, then complete another task: no second
    // achievement toast may appear (the ledger unlocks each code once).
    await page
      .getByTestId("achievement-toast")
      .getByRole("button", { name: "Fechar" })
      .click();
    await expect(page.getByTestId("achievement-toast")).toHaveCount(0);

    await page
      .getByRole("button", { name: /Concluir: Revisar aporte trimestral de ETFs/ })
      .click();
    await expect(page.getByTestId("xp-total")).toHaveText("65 / 100 XP");
    await expect(
      page.getByTestId("xp-toast").filter({ hasText: "+10 XP ✓" }),
    ).toBeVisible();
    await expect(page.getByTestId("achievement-toast")).toHaveCount(0);

    await page.getByRole("button", { name: "Concluir missão" }).click();
    await expect(page.getByTestId("xp-total")).toHaveText("85 / 100 XP");
    await expect(page.getByTestId("mission-status")).toHaveText("Missão concluída hoje");
    await expect(
      page.getByTestId("xp-toast").filter({ hasText: "+20 XP ✓" }),
    ).toBeVisible();
    await expect(bar).toHaveAttribute("aria-valuenow", "85");
    await expect(page.getByTestId("streak-count")).toHaveText("3");
  });
});
