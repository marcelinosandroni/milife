import { expect, type Page, test } from "@playwright/test";
import { E2E_TASKS_EMAIL, signInWithMagicLink } from "./helpers/session";
import {
  FOCO_TASK_ID,
  PENDING_TASK_ID,
  readTaskRow,
  readXpEventsForTask,
  restoreTaskFixture,
  seedTasksScreenFixtures,
  withTasksLock,
} from "./helpers/tasks-db";

const SCREENSHOT_DIR = process.env.TASKS_SCREENSHOT_DIR;

async function setPortuguese(page: Page, baseURL: string | undefined): Promise<void> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  await page
    .context()
    .addCookies([{ name: "milife.locale", value: "pt-BR", url: origin }]);
}

function rows(page: Page) {
  return page.locator("[data-task-row]");
}

async function statusCounts(page: Page): Promise<Record<string, number>> {
  return rows(page).evaluateAll((elements) => {
    const counts: Record<string, number> = {};
    for (const element of elements) {
      const status = element.getAttribute("data-status") ?? "unknown";
      counts[status] = (counts[status] ?? 0) + 1;
    }
    return counts;
  });
}

// Every test serializes on withTasksLock across browser projects; leave room
// for the 90s lock wait plus the run itself (default 30s would time out first).
test.describe.configure({ timeout: 150_000 });

test.describe("Tarefas", () => {
  test("desktop 1440: 14 tasks grouped by status, filters by area and energy", async ({
    page,
    baseURL,
  }) => {
    await withTasksLock(async () => {
      await seedTasksScreenFixtures();
      await page.setViewportSize({ width: 1440, height: 1024 });
      await setPortuguese(page, baseURL);
      await signInWithMagicLink(page, baseURL, "/tarefas", E2E_TASKS_EMAIL);

      await expect(
        page.getByRole("heading", { level: 1, name: "Tarefas por Área e Energia" }),
      ).toBeVisible();
      await expect(page.getByText("Fila operacional · 14 ativas")).toBeVisible();
      await expect(rows(page)).toHaveCount(14);

      // Status grouping: FOCO 1 · ADIADA 2 · PENDENTE 7 · BACKLOG 4.
      for (const [label, count] of [
        ["Foco", "1"],
        ["Adiada", "2"],
        ["Pendente", "7"],
        ["Backlog", "4"],
      ] as const) {
        const heading = page.getByRole("heading", {
          level: 2,
          name: new RegExp(`^${label}`),
        });
        await expect(heading).toBeVisible();
        await expect(heading).toContainText(count);
      }
      expect(await statusCounts(page)).toEqual({
        foco: 1,
        adiada: 2,
        pendente: 7,
        backlog: 4,
      });

      const focoRow = page.locator(`[data-task-id="${FOCO_TASK_ID}"]`);
      await expect(focoRow).toHaveAttribute("data-status", "foco");
      await expect(focoRow.locator("[data-status-badge]")).toHaveText("Foco");
      await expect(
        page.getByText("Atualizar currículo técnico e portfólio"),
      ).toBeVisible();
      const adiadaRow = page
        .locator("[data-task-row]")
        .filter({ hasText: "Atualizar currículo técnico e portfólio" });
      await expect(adiadaRow.locator("[data-status-badge]")).toHaveText(/Adiada\s*4x/);

      // Area chips carry counts over the 14 tasks.
      const areaList = page.getByRole("listbox", { name: "Filtrar por área" });
      await expect(areaList.getByRole("option", { name: "Todas (14)" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      for (const option of [
        "Carreira (4)",
        "Estudos (3)",
        "Finanças (2)",
        "Saúde (2)",
        "Relações (1)",
        "Casa (2)",
      ]) {
        await expect(areaList.getByRole("option", { name: option })).toBeVisible();
      }

      // Area filter: Carreira holds 4 tasks.
      await areaList.getByRole("option", { name: "Carreira (4)" }).click();
      await expect(
        areaList.getByRole("option", { name: "Carreira (4)" }),
      ).toHaveAttribute("aria-selected", "true");
      await expect(rows(page)).toHaveCount(4);
      for (const text of await rows(page).allTextContents()) {
        expect(text).toContain("Carreira");
      }

      // Energy filter stacks with the area filter: Carreira + Alta = 1 task.
      const energyList = page.getByRole("listbox", { name: "Filtrar por energia" });
      await energyList.getByRole("option", { name: "Alta" }).click();
      await expect(rows(page)).toHaveCount(1);
      await expect(page.locator(`[data-task-id="${FOCO_TASK_ID}"]`)).toBeVisible();
      // Area chip counts follow the energy selection.
      await expect(areaList.getByRole("option", { name: "Estudos (1)" })).toBeVisible();
      await expect(areaList.getByRole("option", { name: "Casa (0)" })).toBeVisible();

      // Back to all areas keeps the energy filter: 2 high-energy tasks.
      await areaList.getByRole("option", { name: "Todas (2)" }).click();
      await expect(rows(page)).toHaveCount(2);

      // Low energy: 7 tasks.
      await energyList.getByRole("option", { name: "Baixa" }).click();
      await expect(rows(page)).toHaveCount(7);

      // Empty state: Saúde has no high-energy tasks; clearing restores all 14.
      await energyList.getByRole("option", { name: "Alta" }).click();
      await areaList.getByRole("option", { name: "Saúde (0)" }).click();
      await expect(rows(page)).toHaveCount(0);
      await expect(
        page.getByRole("heading", { name: "Nenhuma tarefa com esses filtros." }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Limpar filtros" }).click();
      await expect(rows(page)).toHaveCount(14);
      await expect(areaList.getByRole("option", { name: "Todas (14)" })).toHaveAttribute(
        "aria-selected",
        "true",
      );

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);

      if (SCREENSHOT_DIR) {
        await page.screenshot({ path: `${SCREENSHOT_DIR}/tasks-desktop-1440.png` });
      }
    });
  });

  test("keyboard: area chips use roving focus and select with Space", async ({
    page,
    baseURL,
  }) => {
    await withTasksLock(async () => {
      await seedTasksScreenFixtures();
      await page.setViewportSize({ width: 1440, height: 1024 });
      await setPortuguese(page, baseURL);
      await signInWithMagicLink(page, baseURL, "/tarefas", E2E_TASKS_EMAIL);
      await expect(rows(page)).toHaveCount(14);

      const areaList = page.getByRole("listbox", { name: "Filtrar por área" });
      const all = areaList.getByRole("option", { name: "Todas (14)" });
      const career = areaList.getByRole("option", { name: "Carreira (4)" });
      await all.focus();
      await page.keyboard.press("ArrowRight");
      await expect(career).toBeFocused();
      await page.keyboard.press("Space");
      await expect(career).toHaveAttribute("aria-selected", "true");
      await expect(rows(page)).toHaveCount(4);
    });
  });

  test("mobile 390: stacked list, chips and no horizontal overflow", async ({
    page,
    baseURL,
  }) => {
    await withTasksLock(async () => {
      await seedTasksScreenFixtures();
      await page.setViewportSize({ width: 390, height: 844 });
      await setPortuguese(page, baseURL);
      await signInWithMagicLink(page, baseURL, "/tarefas", E2E_TASKS_EMAIL);

      await expect(page.locator("h1")).toContainText("Tarefas");
      await expect(page.getByText("Fila operacional · 14 ativas")).toBeVisible();
      await expect(rows(page)).toHaveCount(14);

      await expect(page.getByRole("listbox", { name: "Filtrar por área" })).toBeVisible();
      await expect(
        page.getByRole("listbox", { name: "Filtrar por energia" }),
      ).toBeVisible();

      // Mobile rows stack the area · energy · due meta line under the title.
      const focoRow = page.locator(`[data-task-id="${FOCO_TASK_ID}"]`);
      await expect(focoRow).toContainText("Carreira · Alta · Hoje");
      await expect(focoRow.locator("[data-status-badge]")).toHaveText("Foco");

      // Filters work at 390 too.
      await page
        .getByRole("listbox", { name: "Filtrar por área" })
        .getByRole("option", { name: "Estudos (3)" })
        .click();
      await expect(rows(page)).toHaveCount(3);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);

      if (SCREENSHOT_DIR) {
        await page.screenshot({ path: `${SCREENSHOT_DIR}/tasks-mobile-390.png` });
      }
    });
  });

  test("completing a task flips it to Concluída and records the XP event", async ({
    page,
    baseURL,
  }) => {
    await withTasksLock(async () => {
      await seedTasksScreenFixtures();
      try {
        await page.setViewportSize({ width: 1440, height: 1024 });
        await setPortuguese(page, baseURL);
        await signInWithMagicLink(page, baseURL, "/tarefas", E2E_TASKS_EMAIL);
        await expect(rows(page)).toHaveCount(14);

        const row = page.locator(`[data-task-id="${FOCO_TASK_ID}"]`);
        await page
          .getByRole("checkbox", {
            name: "Concluir: Fechar RFC de arquitetura multi-região",
          })
          .click();

        // P1 completion is worth 15 XP; the notice announces it.
        await expect(page.getByText("Tarefa concluída · +15 XP")).toBeVisible();
        await expect(row).toHaveAttribute("data-status", "concluida");
        await expect(row.locator("[data-status-badge]")).toHaveText("Concluída");
        await expect(page.getByText("Fila operacional · 13 ativas")).toBeVisible();

        const persisted = await readTaskRow(FOCO_TASK_ID);
        expect(persisted.status).toBe("concluida");
        expect(persisted.completedAt).not.toBeNull();
        expect(await readXpEventsForTask(FOCO_TASK_ID)).toEqual([
          { kind: "task_completed", points: 15 },
        ]);
      } finally {
        await restoreTaskFixture(FOCO_TASK_ID);
      }
    });
  });

  test("postponing a task moves it to Adiada and bumps the counter", async ({
    page,
    baseURL,
  }) => {
    await withTasksLock(async () => {
      await seedTasksScreenFixtures();
      try {
        await page.setViewportSize({ width: 1440, height: 1024 });
        await setPortuguese(page, baseURL);
        await signInWithMagicLink(page, baseURL, "/tarefas", E2E_TASKS_EMAIL);
        await expect(rows(page)).toHaveCount(14);

        const row = page.locator(`[data-task-id="${PENDING_TASK_ID}"]`);
        await expect(row).toHaveAttribute("data-status", "pendente");
        await page
          .getByRole("button", {
            name: "Adiar: Agendar check-up anual e revisar vitamina D",
          })
          .click();

        await expect(page.getByText("Tarefa adiada")).toBeVisible();
        await expect(row).toHaveAttribute("data-status", "adiada");
        await expect(row.locator("[data-status-badge]")).toHaveText(/Adiada\s*1x/);

        const adiadaHeading = page.getByRole("heading", { level: 2, name: /^Adiada/ });
        await expect(adiadaHeading).toContainText("3");

        const persisted = await readTaskRow(PENDING_TASK_ID);
        expect(persisted.status).toBe("adiada");
        expect(persisted.postponedCount).toBe(1);
      } finally {
        await restoreTaskFixture(PENDING_TASK_ID);
      }
    });
  });
});
