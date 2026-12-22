import { expect, type Page, test } from "@playwright/test";
import { findIdeaTitleById, findInboxByText, findTaskTitleById } from "./helpers/db";
import { SEED_TEXTS, withInboxSeed } from "./helpers/inbox-fixture";
import { E2E_INBOX_EMAIL, signInWithMagicLink } from "./helpers/session";

const SHOT_DIR = process.env.INBOX_SCREENSHOT_DIR;

const [DUCKDB, EXAME, ARTIGO, FILTRO, JANTAR, SEGURO, RETRO] = SEED_TEXTS.map(
  (seed) => seed.rawText,
) as [string, string, string, string, string, string, string];

function headingCount(page: Page, count: number) {
  return page.getByRole("heading", {
    name: `Aguardando triagem (${count})`,
    exact: true,
  });
}

function chip(page: Page) {
  return page.getByTestId("inbox-pending-chip");
}

function inboxCounter(page: Page) {
  return page.locator('[data-counter="inbox"]');
}

function itemRow(page: Page, text: string) {
  return page.locator("[data-inbox-item]").filter({ hasText: text });
}

function statusWith(page: Page, text: string) {
  return page.getByRole("status").filter({ hasText: text });
}

async function setPortuguese(page: Page, baseURL: string | undefined): Promise<void> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  await page
    .context()
    .addCookies([{ name: "milife.locale", value: "pt-BR", url: origin }]);
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(() =>
    document.fonts.ready.then(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        }),
    ),
  );
}

/** Retries the shortcut until hydration has attached the shell listener. */
async function openCaptureByShortcut(page: Page, shortcut: string) {
  const dialog = page.getByRole("dialog", { name: "Captura rápida" });
  await expect
    .poll(
      async () => {
        await page.keyboard.press(shortcut);
        return dialog.isVisible();
      },
      { timeout: 5000, intervals: [150, 250, 400, 600] },
    )
    .toBe(true);
  return dialog;
}

async function triageRow(
  page: Page,
  rawText: string,
  action: "Tarefa" | "Ideia" | "Arquivar",
  expectedStatus: string,
  remaining: number,
): Promise<void> {
  const row = itemRow(page, rawText);
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: new RegExp(`^${action}$`, "i") }).click();
  await expect(statusWith(page, expectedStatus)).toBeVisible();
  await expect(headingCount(page, remaining)).toBeVisible();
  await expect(chip(page)).toHaveText(
    new RegExp(`^${remaining} ${remaining === 1 ? "item" : "itens"} sem triagem$`, "i"),
  );
  await expect(inboxCounter(page)).toHaveText(String(remaining).padStart(2, "0"));
  await expect(itemRow(page, rawText)).toHaveCount(0);
}

test.describe("/inbox — Inbox de Captura", () => {
  test.describe.configure({ timeout: 120_000 });

  test("capture, triage Tarefa/Ideia/Arquivar, filter, empty and shortcuts (1440)", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setPortuguese(page, baseURL);

    await withInboxSeed(async (ownerId) => {
      await signInWithMagicLink(page, baseURL, "/inbox", E2E_INBOX_EMAIL);

      await expect(
        page.getByRole("heading", { level: 1, name: "Inbox de Captura" }),
      ).toBeVisible();
      await expect(headingCount(page, 7)).toBeVisible();
      await expect(page.locator("[data-inbox-item]")).toHaveCount(7);
      await expect(chip(page)).toHaveText(/^7 itens sem triagem$/i);
      await expect(inboxCounter(page)).toHaveText("07");
      await expect(
        page
          .getByRole("navigation", { name: "Navegação principal" })
          .getByRole("link", { name: /^Inbox/ }),
      ).toHaveAttribute("aria-current", "page");

      // The seven seeded items render with Stitch relative eyebrow labels.
      for (const rawText of [DUCKDB, EXAME, ARTIGO, FILTRO, JANTAR, SEGURO, RETRO]) {
        await expect(itemRow(page, rawText)).toBeVisible();
      }
      await expect(itemRow(page, DUCKDB)).toContainText(/há \d+ min/i);
      await expect(itemRow(page, EXAME)).toContainText(/há 2 horas/i);

      await settle(page);
      if (SHOT_DIR) {
        await page.screenshot({ path: `${SHOT_DIR}/inbox-desktop-1440.png` });
      }

      // ⌘K / Ctrl+K and N open the capture overlay from the inbox page.
      const dialog = await openCaptureByShortcut(page, "Control+K");
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await page.keyboard.press("n");
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();

      // Single-line capture terminal creates a pending item and bumps 7 → 8.
      const captureText = `Captura E2E inbox ${Date.now()}`;
      const captureInput = page.getByRole("textbox", {
        name: "Captura rápida na inbox",
      });
      await expect(page.getByRole("button", { name: "Salvar no Inbox" })).toBeDisabled();
      await captureInput.fill(captureText);
      await captureInput.press("Enter");

      await expect(statusWith(page, "Capturado no Inbox")).toBeVisible();
      await expect(headingCount(page, 8)).toBeVisible();
      await expect(chip(page)).toHaveText(/^8 itens sem triagem$/i);
      await expect(inboxCounter(page)).toHaveText("08");
      await expect(captureInput).toHaveValue("");
      await expect(itemRow(page, captureText)).toBeVisible();

      const captured = await findInboxByText(captureText, ownerId);
      expect(captured?.status).toBe("pending");
      expect(captured?.ownerId).toBeTruthy();

      // Archiving that captured item removes it from the pending queue (8 → 7).
      await itemRow(page, captureText)
        .getByRole("button", { name: /^Arquivar$/i })
        .click();
      await expect(statusWith(page, "Item arquivado.")).toBeVisible();
      await expect(headingCount(page, 7)).toBeVisible();
      await expect(chip(page)).toHaveText(/^7 itens sem triagem$/i);
      await expect(inboxCounter(page)).toHaveText("07");
      expect((await findInboxByText(captureText, ownerId))?.status).toBe("archived");

      // Tarefa → task row created + counter 7 → 6.
      await triageRow(page, DUCKDB, "Tarefa", "Item virou tarefa.", 6);
      const taskItem = await findInboxByText(DUCKDB, ownerId);
      expect(taskItem).toMatchObject({ status: "triaged", triagedKind: "task" });
      expect(taskItem?.triagedId).toBeTruthy();
      expect(await findTaskTitleById(taskItem?.triagedId ?? "")).toBe(DUCKDB);

      // Ideia → incubating idea created + counter 6 → 5.
      await triageRow(page, EXAME, "Ideia", "Item virou ideia.", 5);
      const ideaItem = await findInboxByText(EXAME, ownerId);
      expect(ideaItem).toMatchObject({ status: "triaged", triagedKind: "idea" });
      expect(ideaItem?.triagedId).toBeTruthy();
      expect(await findIdeaTitleById(ideaItem?.triagedId ?? "")).toBe(EXAME);

      // Arquivar → archived without task/idea + counter 5 → 4.
      await triageRow(page, ARTIGO, "Arquivar", "Item arquivado.", 4);
      expect(await findInboxByText(ARTIGO, ownerId)).toMatchObject({
        status: "archived",
        triagedKind: null,
        triagedId: null,
      });

      // Filter narrows visible rows without changing the pending count.
      const filterInput = page.getByRole("searchbox", {
        name: "Filtrar itens da inbox",
      });
      await filterInput.fill("seguro viagem");
      await expect(page.locator("[data-inbox-item]")).toHaveCount(1);
      await expect(itemRow(page, SEGURO)).toBeVisible();
      await expect(headingCount(page, 4)).toBeVisible();

      await filterInput.fill("nenhum-item-com-esse-termo");
      await expect(page.locator("[data-inbox-item]")).toHaveCount(0);
      await expect(page.getByText("Nenhum item corresponde ao filtro.")).toBeVisible();
      await page.getByRole("button", { name: "Limpar filtro" }).click();
      await expect(filterInput).toHaveValue("");
      await expect(page.locator("[data-inbox-item]")).toHaveCount(4);

      // Empty the queue: 4 → 0 shows the Stitch empty state and 00 counter.
      await triageRow(page, FILTRO, "Arquivar", "Item arquivado.", 3);
      await triageRow(page, JANTAR, "Arquivar", "Item arquivado.", 2);
      await triageRow(page, SEGURO, "Arquivar", "Item arquivado.", 1);
      await triageRow(page, RETRO, "Arquivar", "Item arquivado.", 0);

      await expect(chip(page)).toHaveText(/^0 itens sem triagem$/i);
      await expect(inboxCounter(page)).toHaveText("00");
      await expect(page.getByText("Inbox zerado.")).toBeVisible();
      await expect(
        page.getByText("Capture qualquer coisa no terminal acima", { exact: false }),
      ).toBeVisible();

      if (SHOT_DIR) {
        await settle(page);
        await page.screenshot({ path: `${SHOT_DIR}/inbox-empty-1440.png` });
      }

      // Empty-state CTA returns focus to the capture terminal.
      await page.getByRole("button", { name: "Capturar algo" }).click();
      await expect(captureInput).toBeFocused();
    });
  });

  test("mobile 390 layout, touch targets, capture and triage (390)", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setPortuguese(page, baseURL);

    await withInboxSeed(async (ownerId) => {
      await signInWithMagicLink(page, baseURL, "/inbox", E2E_INBOX_EMAIL);

      await expect(
        page.getByRole("heading", { level: 1, name: "Inbox de Captura" }),
      ).toBeVisible();
      await expect(headingCount(page, 7)).toBeVisible();
      await expect(page.locator("[data-inbox-item]")).toHaveCount(7);

      // Mobile eyebrow carries the count; the desktop chip is hidden.
      const mobileEyebrow = page.getByTestId("inbox-pending-mobile");
      await expect(mobileEyebrow).toBeVisible();
      await expect(mobileEyebrow).toHaveText(/triagem rápida · 7 pendentes/i);
      await expect(chip(page)).toBeHidden();

      // Bottom nav visible with Inbox active; desktop sidebar hidden.
      const bottomNav = page.getByRole("navigation", { name: "Navegação inferior" });
      await expect(bottomNav).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Navegação principal" }),
      ).toBeHidden();
      await expect(bottomNav.getByRole("link", { name: /^Inbox$/ })).toHaveAttribute(
        "aria-current",
        "page",
      );

      // Capture uses the mobile label.
      const mobileSubmit = page.getByRole("button", { name: "Salvar no Inbox" });
      await expect(mobileSubmit).toHaveText(/Salvar no Inbox/i);
      await expect(mobileSubmit).toBeDisabled();
      await expect(page.getByRole("button", { name: "Capturar [Enter]" })).toBeHidden();

      // Every interactive target inside main is at least 44×44.
      const targets = await page.locator("main a, main button").evaluateAll((els) =>
        els
          .filter((el) => {
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          })
          .map((el) => {
            const rect = el.getBoundingClientRect();
            return {
              label: el.textContent?.trim() ?? el.tagName,
              w: rect.width,
              h: rect.height,
            };
          }),
      );
      expect(targets.length).toBeGreaterThan(10);
      for (const target of targets) {
        expect(target.h, target.label).toBeGreaterThanOrEqual(44);
        expect(target.w, target.label).toBeGreaterThanOrEqual(44);
      }

      // No horizontal overflow and no visible text below the 13px floor.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
      const tinyText = await page.evaluate(() => {
        const offenders: string[] = [];
        for (const el of document.querySelectorAll("body *")) {
          const style = getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden") continue;
          // Elements inside a display:none ancestor (e.g. the hidden matrix notice) have no layout box.
          if (el.getClientRects().length === 0) continue;
          const ownText = Array.from(el.childNodes)
            .filter((node) => node.nodeType === Node.TEXT_NODE)
            .map((node) => node.textContent?.trim() ?? "")
            .join("");
          if (!ownText) continue;
          if (el.closest(".label-mono, .field-label, .btn-ghost, .chip")) continue;
          if (Number.parseFloat(style.fontSize) < 13) {
            offenders.push(`${el.tagName}:${ownText}`);
          }
        }
        return offenders;
      });
      expect(tinyText).toEqual([]);

      await settle(page);
      if (SHOT_DIR) {
        await page.screenshot({ path: `${SHOT_DIR}/inbox-mobile-390.png` });
      }

      // Capture at 390 bumps the count and updates both eyebrow and submit state.
      const captureText = `Captura mobile E2E ${Date.now()}`;
      await page
        .getByRole("textbox", { name: "Captura rápida na inbox" })
        .fill(captureText);
      await expect(mobileSubmit).toBeEnabled();
      await page.getByRole("textbox", { name: "Captura rápida na inbox" }).press("Enter");
      await expect(statusWith(page, "Capturado no Inbox")).toBeVisible();
      await expect(headingCount(page, 8)).toBeVisible();
      await expect(mobileEyebrow).toHaveText(/triagem rápida · 8 pendentes/i);
      await expect(itemRow(page, captureText)).toBeVisible();
      await expect(mobileSubmit).toBeDisabled();

      const captured = await findInboxByText(captureText, ownerId);
      expect(captured?.status).toBe("pending");

      // Triage works at 390 too: archive it and return to 7.
      await itemRow(page, captureText)
        .getByRole("button", { name: /^Arquivar$/i })
        .click();
      await expect(statusWith(page, "Item arquivado.")).toBeVisible();
      await expect(headingCount(page, 7)).toBeVisible();
      await expect(mobileEyebrow).toHaveText(/triagem rápida · 7 pendentes/i);
      await expect(itemRow(page, captureText)).toHaveCount(0);
      expect((await findInboxByText(captureText, ownerId))?.status).toBe("archived");
    });
  });
});
