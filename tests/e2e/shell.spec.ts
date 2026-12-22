import { expect, type Page, test } from "@playwright/test";
import { type CapturedInboxRow, deleteInboxRow, findInboxByText } from "./helpers/db";
import { signInWithMagicLink } from "./helpers/session";

const POSITIONAL_COUNTERS = ["today", "inbox", "tasks", "ideas"] as const;
const SCREENSHOT_DIR = process.env.SHELL_SCREENSHOT_DIR;

async function setPortuguese(page: Page, baseURL: string | undefined): Promise<void> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  await page
    .context()
    .addCookies([{ name: "milife.locale", value: "pt-BR", url: origin }]);
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Presses a page shortcut until the capture dialog answers. The first key can
 * land before hydration attaches registerShortcut on a cold page, so retry.
 */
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

test.describe("App shell", () => {
  test("desktop 1440 matches the Stitch shell", async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/app");
    await expect(page.getByRole("heading", { name: "App" })).toBeVisible();

    const nav = page.getByRole("navigation", { name: "Navegação principal" });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link")).toHaveCount(10);
    for (const label of [
      "Hoje",
      "Inbox",
      "Tarefas",
      "Ideias",
      "Áreas",
      "Habilidades",
      "Planos",
      "Revisão",
      "IA",
      "Insights",
    ]) {
      await expect(
        nav.getByRole("link", { name: new RegExp(`^${label}\\b`) }),
      ).toBeVisible();
    }

    // Desktop sidebar: sticky, 256px wide, on the left; mobile tabs hidden.
    const sidebar = page.locator("aside");
    await expect(sidebar).toBeVisible();
    const sidebarBox = await sidebar.boundingBox();
    expect(sidebarBox?.x).toBe(0);
    expect(Math.round(sidebarBox?.width ?? 0)).toBe(256);
    expect(await sidebar.evaluate((el) => getComputedStyle(el).position)).toBe("sticky");
    await expect(
      page.getByRole("navigation", { name: "Navegação inferior" }),
    ).toBeHidden();
    await expect(sidebar.getByText("milife", { exact: true })).toBeVisible();
    await expect(sidebar.getByText("OS v2.4", { exact: true })).toBeVisible();

    // Brand capture CTA in the sidebar and the header quick capture share the primary lime token.
    const sidebarCapture = nav
      .locator("xpath=preceding-sibling::button[1]")
      .filter({ hasText: "Capturar" });
    await expect(sidebarCapture).toBeVisible();
    const quickCapture = page.getByRole("button", { name: /^Captura rápida/ });
    await expect(quickCapture).toBeVisible();
    const [sidebarBg, headerBg] = await Promise.all([
      sidebarCapture.evaluate((el) => getComputedStyle(el).backgroundColor),
      quickCapture.evaluate((el) => getComputedStyle(el).backgroundColor),
    ]);
    expect(sidebarBg).toBe(headerBg);
    expect(sidebarBg).not.toBe("rgba(0, 0, 0, 0)");

    // Counters render for all four Stitch destinations and are two-digit formatted.
    for (const key of POSITIONAL_COUNTERS) {
      await expect(page.locator(`[data-counter="${key}"]`)).toHaveText(/^\d{2,}$/);
    }

    // Language selector in the header, with PT active by default; theme switcher on desktop.
    await expect(
      page.getByRole("button", { name: "Português (Brasil)" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "English (US)" })).toBeVisible();
    await expect(page.getByRole("button", { name: /switch theme/i })).toBeVisible();

    // Main is a 12-column grid capped at 1320px, to the right of the sidebar.
    const main = page.locator("main#main-content");
    await expect(main).toBeVisible();
    const layout = await main.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        display: style.display,
        maxWidth: style.maxWidth,
        columns: style.gridTemplateColumns.split(" ").filter(Boolean).length,
        x: el.getBoundingClientRect().x,
      };
    });
    expect(layout.display).toBe("grid");
    expect(layout.maxWidth).toBe("1320px");
    expect(layout.columns).toBe(12);
    expect(layout.x).toBeGreaterThanOrEqual(256);

    // No horizontal overflow at 1440.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/shell-desktop-1440.png` });
    }

    // The language selector actually switches the translated shell.
    await page.getByRole("button", { name: "English (US)" }).click();
    const englishNav = page.getByRole("navigation", { name: "Main navigation" });
    await expect(englishNav.getByRole("link", { name: /^Today\b/ })).toBeVisible();
    await page.getByRole("button", { name: "Português (Brasil)" }).click();
    await expect(
      page
        .getByRole("navigation", { name: "Navegação principal" })
        .getByRole("link", { name: /^Hoje\b/ }),
    ).toBeVisible();
  });

  test("mobile 390 uses bottom tabs and the Mais sheet", async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/app");
    await expect(page.getByRole("heading", { name: "App" })).toBeVisible();

    const bottomNav = page.getByRole("navigation", { name: "Navegação inferior" });
    await expect(bottomNav).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Navegação principal" }),
    ).toBeHidden();

    const tabHrefs: Record<string, string> = {
      Hoje: "/",
      Inbox: "/inbox",
      Tarefas: "/tarefas",
      IA: "/ia",
    };
    for (const [label, href] of Object.entries(tabHrefs)) {
      const tab = bottomNav.getByRole("link", { name: new RegExp(`^${label}$`) });
      await expect(tab).toBeVisible();
      await expect(tab).toHaveAttribute("href", href);
    }
    await expect(bottomNav.getByRole("button", { name: "Mais" })).toBeVisible();

    // Fixed to the bottom edge, all five tabs >= 44px targets.
    const navBox = await bottomNav.boundingBox();
    expect(navBox ? Math.round(navBox.y + navBox.height) : 0).toBe(844);
    const targets = await bottomNav
      .locator("a, button")
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(targets).toHaveLength(5);
    for (const height of targets) expect(height).toBeGreaterThanOrEqual(44);

    // Mobile header keeps brand, language selector and Capturar; no desktop quick capture.
    const header = page.locator("header");
    await expect(header.getByText("milife", { exact: true }).first()).toBeVisible();
    await expect(
      header.getByRole("button", { name: "Português (Brasil)" }),
    ).toBeVisible();
    await expect(header.getByRole("button", { name: "English (US)" })).toBeVisible();
    await expect(header.getByRole("button", { name: "Capturar" })).toBeVisible();
    await expect(header.getByRole("button", { name: /^Captura rápida/ })).toBeHidden();

    // No horizontal overflow, and no visible text under the 13px floor except mono chrome labels.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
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
        if (parseFloat(style.fontSize) < 13) offenders.push(`${el.tagName}:${ownText}`);
      }
      return offenders;
    });
    expect(tinyText).toEqual([]);

    // "Mais" popover lists the six remaining destinations plus theme control.
    await bottomNav.getByRole("button", { name: "Mais" }).click();
    const more = page.getByRole("dialog", { name: "Mais" });
    await expect(more).toBeVisible();
    await expect(more.getByRole("link")).toHaveCount(6);
    for (const label of [
      "Ideias",
      "Áreas",
      "Habilidades",
      "Planos",
      "Revisão",
      "Insights",
    ]) {
      await expect(
        more.getByRole("link", { name: new RegExp(`^${label}\\b`) }),
      ).toBeVisible();
    }
    await expect(more.getByRole("button", { name: /switch theme/i })).toBeVisible();
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/shell-mobile-390-mais.png` });
    }
    await page.keyboard.press("Escape");
    await expect(more).toBeHidden();
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/shell-mobile-390.png` });
    }
  });

  test("mod+k and N open the overlay; Esc closes it and returns focus", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/app");
    await expect(page.getByRole("heading", { name: "App" })).toBeVisible();

    const inboxLink = page
      .getByRole("navigation", { name: "Navegação principal" })
      .getByRole("link", { name: /^Inbox/ });
    await inboxLink.focus();
    await expect(inboxLink).toBeFocused();

    const dialog = await openCaptureByShortcut(page, "Control+K");
    await expect(dialog.getByRole("textbox", { name: "Nova captura" })).toBeFocused();
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/capture-overlay-1440.png` });
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(inboxLink).toBeFocused();

    await page.keyboard.press("n");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("input, textarea, select")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(inboxLink).toBeFocused();

    // A plain "n" typed into another field types, it does not open the overlay, while
    // Control+K still opens it from inside the field.
    await openCaptureByShortcut(page, "Control+K");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    const titleField = page.locator("#title");
    await titleField.click();
    await page.keyboard.type("n");
    await expect(titleField).toHaveValue("n");
    await expect(dialog).toBeHidden();
  });

  test("one field + Enter saves through capture and bumps the Inbox counter", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/app");
    await expect(page.getByRole("heading", { name: "App" })).toBeVisible();

    const counterLocator = page.locator('[data-counter="inbox"]');
    const before = Number.parseInt((await counterLocator.textContent()) ?? "0", 10);
    const rawText = `E2E captura ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`;

    let row: CapturedInboxRow | null = null;
    try {
      const dialog = await openCaptureByShortcut(page, "Control+K");

      const input = dialog.getByRole("textbox", { name: "Nova captura" });
      await input.fill(rawText);
      await input.press("Enter");

      await expect(dialog).toBeHidden();
      await expect(
        page.getByRole("status").filter({ hasText: "Capturado no Inbox" }),
      ).toBeVisible();
      await expect(counterLocator).toHaveText(pad2(before + 1));

      row = await findInboxByText(rawText);
      expect(row?.status).toBe("pending");
      expect(row?.rawText).toBe(rawText);

      // The server-refreshed layout keeps the new count (no rollback after refresh).
      await expect(counterLocator).toHaveText(pad2(before + 1));
    } finally {
      if (!row) row = await findInboxByText(rawText);
      if (row) await deleteInboxRow(row);
    }
  });

  test("capture of blank text is rejected without touching counters", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/app");

    const counterLocator = page.locator('[data-counter="inbox"]');
    const before = await counterLocator.textContent();
    await page.getByRole("heading", { name: "App" }).click();
    const dialog = await openCaptureByShortcut(page, "n");

    const submit = dialog.getByRole("button", { name: "Capturar" });
    await expect(submit).toBeDisabled();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await expect(counterLocator).toHaveText(before ?? "00");
  });
});
