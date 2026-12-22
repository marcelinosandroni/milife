import type { Page } from "@playwright/test";

/**
 * Firefox aborts page.reload() with NS_BINDING_ABORTED when the document still
 * has a pending navigation (Next.js server actions refresh the route right
 * before the assertion). Navigating to the same URL does a full document load
 * without hitting that Firefox reload binding; retry if the navigation itself
 * is interrupted by an in-flight one.
 */
export async function reloadPage(page: Page): Promise<void> {
  const url = page.url();
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      return;
    } catch (error) {
      lastError = error;
      const message = String(error);
      if (!message.includes("NS_BINDING_ABORTED") && !message.includes("interrupted")) {
        throw error;
      }
      await page.waitForLoadState("domcontentloaded").catch(() => undefined);
    }
  }
  throw lastError;
}
