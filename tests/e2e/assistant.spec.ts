import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  listAssistantMessages,
  OVERDUE_TASK_TITLE,
  POSTPONED_TASK_TITLE,
  withAssistantFixture,
} from "./helpers/assistant-fixture";
import { reloadPage } from "./helpers/reload";
import { E2E_AI_EMAIL, signInWithMagicLink } from "./helpers/session";

const SCREENSHOT_DIR = process.env.ASSISTANT_SCREENSHOT_DIR;
const THREAD = { name: "Conversa com a IA" } as const;

async function setPortuguese(page: Page, baseURL: string | undefined): Promise<void> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  await page
    .context()
    .addCookies([{ name: "milife.locale", value: "pt-BR", url: origin }]);
}

async function screenshot(page: Page, name: string): Promise<void> {
  if (!SCREENSHOT_DIR) return;
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SCREENSHOT_DIR, `${name}.png`), fullPage: true });
}

function assistantBodies(page: Page): Locator {
  return page.locator('[data-role="assistant"] [data-message-body]');
}

function userBodies(page: Page): Locator {
  return page.locator('[data-role="user"] [data-message-body]');
}

async function sendMessage(page: Page, message: string): Promise<void> {
  const input = page.getByRole("textbox", { name: "Mensagem para a IA" });
  await input.fill(message);
  await expect(page.getByRole("button", { name: "Enviar" })).toBeEnabled();
  await page.getByRole("button", { name: "Enviar" }).click();
}

test.describe.configure({ mode: "serial" });

test.describe("Assistente IA (/ia)", () => {
  test("streams a persona reply from the fake provider, persists history and suggestions fill the input", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setPortuguese(page, baseURL);

    await withAssistantFixture(async (ownerId) => {
      await signInWithMagicLink(page, baseURL, "/ia", E2E_AI_EMAIL);
      await expect(page).toHaveURL(/\/ia$/);

      // Persona header + real day context from the fixture tasks.
      await expect(page.getByRole("heading", { name: "Assistente IA" })).toBeVisible();
      await expect(
        page.getByText("Modo crítico ativado", { exact: false }),
      ).toBeVisible();
      await expect(page.getByText("Sincero & sem filtro")).toBeVisible();
      const context = page.getByTestId("day-context");
      await expect(context).toContainText("Contexto de hoje");
      await expect(context).toContainText("2 prioridades");

      // Empty state before the first message.
      const thread = page.getByRole("log", THREAD);
      await expect(thread).toContainText("Ainda sem conversa.");
      await expect(assistantBodies(page)).toHaveCount(0);
      await screenshot(page, "ia-desktop-empty-1440");

      // Suggestions fill the input and focus it (they do not send on their own).
      const suggestions = page.getByRole("group", { name: "Sugestões rápidas" });
      const input = page.getByRole("textbox", { name: "Mensagem para a IA" });
      await expect(suggestions.getByRole("button")).toHaveCount(3);
      await suggestions.getByRole("button", { name: "Cortar meu backlog" }).click();
      await expect(input).toHaveValue("Cortar meu backlog");
      await expect(input).toBeFocused();
      await suggestions.getByRole("button", { name: "Auditar minhas ideias" }).click();
      await expect(input).toHaveValue("Auditar minhas ideias");
      await expect(assistantBodies(page)).toHaveCount(0);

      // Send a real message: deterministic provider answers with persona + domain numbers.
      const marker = `O que eu estou adiando, E2E-IA-${Date.now().toString(36)}?`;
      await sendMessage(page, marker);
      const reply = assistantBodies(page).first();
      await expect(reply).toBeVisible({ timeout: 15_000 });
      await expect(reply).toContainText(`dias de atraso em "${OVERDUE_TASK_TITLE}"`);
      await expect(reply).toContainText(`"${POSTPONED_TASK_TITLE}"`);
      await expect(reply).toContainText("Ação:");
      await expect(userBodies(page)).toHaveText(marker);
      await expect(page.getByText("Pensando…")).toHaveCount(0);
      await expect(page.getByRole("textbox", { name: "Mensagem para a IA" })).toHaveValue(
        "",
      );
      await screenshot(page, "ia-desktop-thread-1440");

      // Persisted in ai_messages: user question + assistant answer, provider recorded.
      await expect
        .poll(async () => (await listAssistantMessages(ownerId)).length, {
          timeout: 10_000,
        })
        .toBe(2);
      const rows = await listAssistantMessages(ownerId);
      expect(rows[0]?.role).toBe("user");
      expect(rows[0]?.content).toBe(marker);
      expect(rows[1]?.role).toBe("assistant");
      expect(rows[1]?.content).toContain(OVERDUE_TASK_TITLE);
      expect(rows[1]?.context).toMatchObject({ kind: "chat", provider: "deterministic" });

      // History survives a full reload: it is read from the database, not React state.
      await reloadPage(page);
      await expect(page.getByRole("heading", { name: "Assistente IA" })).toBeVisible();
      await expect(userBodies(page)).toHaveText(marker);
      await expect(assistantBodies(page).first()).toContainText(
        `dias de atraso em "${OVERDUE_TASK_TITLE}"`,
      );
      await expect(page.getByText("Ainda sem conversa.")).toHaveCount(0);
    });
  });

  test("shows the localized rate-limit error and recovers on retry without storing the failed turn", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setPortuguese(page, baseURL);

    await withAssistantFixture(async (ownerId) => {
      await signInWithMagicLink(page, baseURL, "/ia", E2E_AI_EMAIL);
      await expect(page.getByRole("heading", { name: "Assistente IA" })).toBeVisible();

      await page.route("**/api/ai/chat", async (route) => {
        await route.fulfill({
          status: 429,
          contentType: "application/json",
          body: JSON.stringify({
            error: "rate_limited",
            limit: 20,
            windowMinutes: 60,
            used: 20,
          }),
        });
      });

      const marker = `Mensagem bloqueada E2E-IA-${Date.now().toString(36)}`;
      await sendMessage(page, marker);

      const alert = page.getByRole("alert").filter({ hasText: "Limite de mensagens" });
      await expect(alert).toContainText(
        "Limite de mensagens por hora atingido. Tente de novo mais tarde.",
      );
      await expect(assistantBodies(page)).toHaveCount(0);
      await expect
        .poll(async () => (await listAssistantMessages(ownerId)).length)
        .toBe(0);
      await screenshot(page, "ia-desktop-error-1440");

      // Retry against the real route: same bubble, persona reply, persisted turn.
      await page.unroute("**/api/ai/chat");
      await alert.getByRole("button", { name: "Tentar de novo" }).click();
      await expect(assistantBodies(page).first()).toContainText(OVERDUE_TASK_TITLE, {
        timeout: 15_000,
      });
      await expect(page.getByText("Limite de mensagens por hora atingido.")).toHaveCount(
        0,
      );
      await expect(userBodies(page)).toHaveCount(1);
      await expect(userBodies(page)).toHaveText(marker);
      await expect
        .poll(async () => (await listAssistantMessages(ownerId)).length, {
          timeout: 10_000,
        })
        .toBe(2);
    });
  });

  test("mobile 390 sends a message without horizontal overflow", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setPortuguese(page, baseURL);

    await withAssistantFixture(async () => {
      await signInWithMagicLink(page, baseURL, "/ia", E2E_AI_EMAIL);
      await expect(page.getByRole("heading", { name: "Assistente IA" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        page.getByRole("navigation", { name: "Navegação inferior" }),
      ).toBeVisible();

      const suggestion = page
        .getByRole("group", { name: "Sugestões rápidas" })
        .getByRole("button", { name: "Cortar meu backlog" });
      await suggestion.click();
      await expect(page.getByRole("textbox", { name: "Mensagem para a IA" })).toHaveValue(
        "Cortar meu backlog",
      );

      await page.getByRole("button", { name: "Enviar" }).click();
      await expect(assistantBodies(page).first()).toContainText(OVERDUE_TASK_TITLE, {
        timeout: 15_000,
      });

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);

      const bubble = await assistantBodies(page).first().boundingBox();
      expect(bubble).not.toBeNull();
      expect((bubble?.x ?? 0) + (bubble?.width ?? 0)).toBeLessThanOrEqual(390);
      await screenshot(page, "ia-mobile-390");
    });
  });
});
