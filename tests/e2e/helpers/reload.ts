import type { Page } from "@playwright/test";

/**
 * Firefox can abort a reload with NS_BINDING_ABORTED when a navigation is still
 * pending (e.g. a Next.js server action refresh right before the reload).
 * Retry the reload until the document actually loads.
 */
export async function reloadPage(page: Page): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await page.reload({ waitUntil: "domcontentloaded" });
      return;
    } catch (error) {
      lastError = error;
      if (!String(error).includes("NS_BINDING_ABORTED")) throw error;
      await page.waitForLoadState("domcontentloaded").catch(() => undefined);
    }
  }
  throw lastError;
}
