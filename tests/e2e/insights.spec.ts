import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, type TestInfo, test } from "@playwright/test";

import { seedInsightsFixture } from "./helpers/insights-db";
import { E2E_INSIGHTS_EMAIL, signInWithMagicLink } from "./helpers/session";

async function setPortuguese(page: Page, baseURL: string | undefined): Promise<void> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  await page
    .context()
    .addCookies([{ name: "milife.locale", value: "pt-BR", url: origin }]);
}

async function saveScreenshot(
  page: Page,
  testInfo: TestInfo,
  name: string,
): Promise<void> {
  const dir = process.env.INSIGHTS_SCREENSHOT_DIR;
  if (dir && testInfo.project.name === "chromium") {
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: join(dir, name), fullPage: true });
    return;
  }
  await page.screenshot({ path: testInfo.outputPath(name), fullPage: true });
}

async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "page must not scroll horizontally").toBeLessThanOrEqual(1);
}

async function expectGoldenCards(page: Page): Promise<void> {
  await expect(page.getByTestId(/^insight-card-/)).toHaveCount(4);

  const procrastination = page.getByTestId("insight-card-procrastination");
  await expect(procrastination).toBeVisible();
  await expect(procrastination.getByTestId("insight-metric-procrastination")).toHaveText(
    "4,2x",
  );
  await expect(procrastination).toContainText("210 adiamentos em 50 entregas");
  await expect(procrastination).toContainText(
    "Cada tarefa concluída na janela foi adiada 4,2x em média antes de começar.",
  );
  await expect(
    procrastination.locator("svg[data-testid='insight-chart-procrastination']"),
  ).toBeVisible();

  const focus = page.getByTestId("insight-card-focus");
  await expect(focus).toBeVisible();
  await expect(focus.getByTestId("insight-metric-focus")).toHaveText("14h20m");
  await expect(focus).toContainText("Consistência de 84% nos compromissos críticos");
  await expect(focus).toContainText(
    "16 de 19 compromissos críticos entregues sem adiamento",
  );
  await expect(focus.locator("svg[data-testid='insight-chart-focus']")).toBeVisible();

  const ideas = page.getByTestId("insight-card-idea-conversion");
  await expect(ideas).toBeVisible();
  await expect(ideas.getByTestId("insight-metric-idea-conversion")).toHaveText("22%");
  await expect(ideas).toContainText("Ideias paradas na incubadora");
  await expect(ideas).toContainText(
    "2 de 9 ideias viraram tarefa ou projeto; 6 seguem na incubadora.",
  );
  await expect(
    ideas.locator("svg[data-testid='insight-chart-idea-conversion']"),
  ).toBeVisible();

  const balance = page.getByTestId("insight-card-balance");
  await expect(balance).toBeVisible();
  await expect(balance.getByTestId("insight-metric-balance")).toHaveText("68/32");
  await expect(balance).toContainText("Carreira & Finanças consomem 68% da atenção");
  await expect(balance).toContainText(
    "As 2 áreas mais ativas somam 68%; as demais ficam com 32% dos blocos concluídos nos últimos 30 dias.",
  );
  await expect(balance).toContainText(
    "Alerta leve: concentração acima de 60% em Carreira & Finanças.",
  );
  await expect(balance.locator("svg[data-testid='insight-chart-balance']")).toBeVisible();
}

async function expectCardCtas(page: Page): Promise<void> {
  const expected: Array<[string, string, string]> = [
    ["procrastination", "/tarefas", "Agendar →"],
    ["focus", "/revisao", "Revisar →"],
    ["idea-conversion", "/ideias", "Limpar Ideias →"],
    ["balance", "/areas", "Ajustar →"],
  ];
  for (const [id, href, label] of expected) {
    const cta = page.getByTestId(`insight-cta-${id}`);
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute("href", href);
    await expect(cta).toHaveText(label);
  }
}

async function expectDiagnosis(page: Page): Promise<void> {
  const diagnosis = page.getByTestId("insights-diagnosis");
  await expect(diagnosis).toBeVisible();
  await expect(
    diagnosis.getByRole("heading", { level: 2, name: "Leitura dos últimos 30 dias" }),
  ).toBeVisible();
  await expect(page.getByTestId("insights-diagnosis-summary")).toHaveText(
    "4 ponto(s) pedem ajuste nos próximos 7 dias.",
  );
  await expect(diagnosis.locator("li[data-testid^='diagnosis-']")).toHaveCount(5);

  await expect(page.getByTestId("diagnosis-procrastination")).toHaveText(
    "4,2x de adiamento médio em 50 entregas. Isso é fuga, não falta de tempo.",
  );
  await expect(page.getByTestId("diagnosis-focus")).toHaveText(
    "14h20m de foco nesta semana, com 84% de consistência.",
  );
  await expect(page.getByTestId("diagnosis-ideaConversion")).toHaveText(
    "2 de 9 ideias saíram da incubadora (22%).",
  );
  await expect(page.getByTestId("diagnosis-balance")).toHaveText(
    "Carreira & Finanças concentram 68% da atenção; o resto fica com 32%.",
  );
  await expect(page.getByTestId("diagnosis-habits")).toHaveText(
    "3 de 4 hábitos do dia marcados.",
  );

  const cta = page.getByTestId("insights-diagnosis-cta");
  await expect(cta).toBeVisible();
  await expect(cta).toHaveAttribute("href", "/ia");
  await expect(cta).toHaveText("Abrir assistente →");
}

test.describe("Insights screen", () => {
  test("desktop 1440 matches the Stitch insight cards, diagnosis and CTA", async ({
    page,
    baseURL,
  }, testInfo) => {
    await seedInsightsFixture();
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/insights", E2E_INSIGHTS_EMAIL);

    await expect(page).toHaveURL(/\/insights$/);
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText("Insights & Diagnósticos");
    await expect(heading).toBeVisible();

    await expectGoldenCards(page);
    await expectCardCtas(page);
    await expectDiagnosis(page);

    const refresh = page.getByTestId("insights-refresh");
    await expect(refresh).toHaveText("Atualizar análise");
    await refresh.click();
    await expect(page.getByTestId("insights-refresh-status")).toHaveText(
      "Análise atualizada",
      {
        timeout: 10_000,
      },
    );

    await assertNoHorizontalOverflow(page);
    await saveScreenshot(page, testInfo, "insights-desktop-1440.png");
  });

  test("mobile 390 stacks the four insight cards without overflow", async ({
    page,
    baseURL,
  }, testInfo) => {
    await seedInsightsFixture();
    await page.setViewportSize({ width: 390, height: 844 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/insights", E2E_INSIGHTS_EMAIL);

    await expect(page).toHaveURL(/\/insights$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Insights & Diagnósticos",
    );

    await expectGoldenCards(page);
    await expectDiagnosis(page);
    await expect(page.getByTestId("insights-diagnosis-cta")).toBeVisible();

    const boxes = await page
      .getByTestId(/^insight-card-/)
      .evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().toJSON()));
    expect(boxes).toHaveLength(4);
    for (const box of boxes) {
      expect(box.width).toBeLessThanOrEqual(390);
      expect(box.x).toBeGreaterThanOrEqual(0);
    }
    const stacked = boxes.every(
      (box, index) => index === 0 || box.y > boxes[index - 1].y,
    );
    expect(stacked, "cards must stack in one column on mobile").toBe(true);

    await assertNoHorizontalOverflow(page);
    await saveScreenshot(page, testInfo, "insights-mobile-390.png");
  });
});
