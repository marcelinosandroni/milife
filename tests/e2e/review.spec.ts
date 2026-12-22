import { closeSync, openSync, statSync, unlinkSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { findReviewForWeek, findReviewXpEvents, resetReviewWeek } from "./helpers/db";
import { reloadPage } from "./helpers/reload";
import { E2E_REVIEW_EMAIL, signInWithMagicLink } from "./helpers/session";

const REVIEW_LOCK = join(tmpdir(), "milife-e2e-review.lock");

async function setPortuguese(page: Page, baseURL: string | undefined): Promise<void> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  await page
    .context()
    .addCookies([{ name: "milife.locale", value: "pt-BR", url: origin }]);
}

/**
 * The review test completes a real review row and its unique week for the
 * shared E2E user, so only one worker (project) may hold the week at a time.
 */
async function acquireReviewLock(timeoutMs = 180_000): Promise<() => void> {
  const startedAt = Date.now();
  for (;;) {
    try {
      const fd = openSync(REVIEW_LOCK, "wx");
      writeSync(fd, `${process.pid} ${new Date().toISOString()}`);
      closeSync(fd);
      return () => {
        try {
          unlinkSync(REVIEW_LOCK);
        } catch {
          // Already released or removed after a stale lock was cleared.
        }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        if (Date.now() - statSync(REVIEW_LOCK).mtimeMs > 600_000) {
          unlinkSync(REVIEW_LOCK);
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - startedAt > timeoutMs) {
        throw new Error("Timed out waiting for the weekly review E2E lock");
      }
      await new Promise((resolve) => setTimeout(resolve, 250 + Math.random() * 250));
    }
  }
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Today's calendar date in America/Sao_Paulo (the app's timezone). */
function saoPauloDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "01";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Monday of the current ISO week in São Paulo, as YYYY-MM-DD. */
function currentWeekStart(): string {
  const [year, month, day] = saoPauloDate().split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

test("weekly review wizard saves draft, renders AI audit and completes with XP", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const release = await acquireReviewLock();
  const weekStart = currentWeekStart();
  const runId = Date.now();

  try {
    await resetReviewWeek(weekStart);
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setPortuguese(page, baseURL);
    await signInWithMagicLink(page, baseURL, "/revisao", E2E_REVIEW_EMAIL);
    await expect(page).toHaveURL(/\/revisao$/);

    await expect(
      page.getByRole("heading", { level: 1, name: "Revisão semanal" }),
    ).toBeVisible();
    await expect(page.getByTestId("review-status")).toHaveText("Rascunho");
    await expect(page.getByText("Etapa 1 de 4", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Auditoria da IA" })).toBeVisible();
    await expect(page.getByTestId("review-audit-button")).toBeVisible();

    // Step 1 → 2 persists the draft through the server action.
    await page.getByTestId("review-next").click();
    await expect(page.getByText("Etapa 2 de 4", { exact: true })).toBeVisible();
    await expect(page.getByTestId("review-save-state")).toHaveAttribute(
      "data-state",
      "saved",
    );
    await expect(page.getByTestId("review-save-state")).toHaveText("Rascunho salvo");

    const blockers = `Trava E2E ${runId}: reuniões tardias`;
    await page.getByTestId("blockers-input").fill(blockers);

    // Back to step 1: the blockers typed in step 2 must survive in the draft.
    await page.getByTestId("review-back").click();
    await expect(page.getByText("Etapa 1 de 4", { exact: true })).toBeVisible();

    const advance = `Entrega E2E ${runId}: CLI log-slicer-rs`;
    await page.getByTestId("advance-input").fill(advance);
    await page.getByTestId("advance-add").click();
    await expect(page.getByTestId("advance-list")).toContainText(advance);

    await page.getByTestId("review-next").click();
    await expect(page.getByText("Etapa 2 de 4", { exact: true })).toBeVisible();
    await expect(page.getByTestId("blockers-input")).toHaveValue(blockers);

    // The saved draft is on the server, not only in client state.
    const savedDraft = await findReviewForWeek(weekStart);
    expect(savedDraft?.status).toBe("draft");
    expect(savedDraft?.advances).toContain(advance);
    expect(savedDraft?.blockers).toBe(blockers);

    // Step 3: what to drop.
    await page.getByTestId("review-next").click();
    await expect(page.getByText("Etapa 3 de 4", { exact: true })).toBeVisible();
    const drops = `Corte E2E ${runId}: refatoração infinita`;
    await page.getByTestId("drops-input").fill(drops);

    // Step 4: next week.
    await page.getByTestId("review-next").click();
    await expect(page.getByText("Etapa 4 de 4", { exact: true })).toBeVisible();
    await expect(page.getByTestId("drops-input")).toHaveCount(0);
    const nextWeek = `Plano E2E ${runId}: 2 blocos de estudo`;
    await page.getByTestId("next-week-input").fill(nextWeek);
    await page.getByTestId("save-draft").click();
    await expect(page.getByTestId("review-save-state")).toHaveAttribute(
      "data-state",
      "saved",
    );

    // AI audit: the route answers and its text renders in the audit panel.
    const auditResponse = page.waitForResponse(
      (response) =>
        response.url().includes("/api/ai/review-audit") &&
        response.request().method() === "POST",
    );
    await page.getByTestId("review-audit-button").click();
    const audit = await auditResponse;
    expect(audit.status()).toBe(200);
    expect(audit.headers()["x-ai-audit-persisted"]).toBe("true");
    await expect(page.getByTestId("ai-audit-text")).toBeVisible();
    await expect(page.getByTestId("ai-audit-text")).not.toBeEmpty();

    const afterAudit = await findReviewForWeek(weekStart);
    expect(afterAudit?.advances).toContain(advance);
    expect(afterAudit?.blockers).toBe(blockers);
    expect(afterAudit?.drops).toBe(drops);
    expect(afterAudit?.nextWeek).toBe(nextWeek);
    expect(afterAudit?.aiAudit?.trim().length ?? 0).toBeGreaterThan(0);

    // Reload: rendered audit and all four steps come back from the database.
    await reloadPage(page);
    await expect(page.getByText("Etapa 1 de 4", { exact: true })).toBeVisible();
    await expect(page.getByTestId("ai-audit-text")).toBeVisible();
    await expect(page.getByTestId("advance-list")).toContainText(advance);
    await page.getByTestId("review-next").click();
    await expect(page.getByTestId("blockers-input")).toHaveValue(blockers);
    await page.getByTestId("review-next").click();
    await expect(page.getByTestId("drops-input")).toHaveValue(drops);
    await page.getByTestId("review-next").click();
    await expect(page.getByTestId("next-week-input")).toHaveValue(nextWeek);

    // Finish: status becomes done, XP is awarded and the review freezes.
    await page.getByTestId("complete-review").click();
    await expect(page.getByTestId("review-complete-banner")).toBeVisible();
    await expect(page.getByTestId("review-status")).toHaveText("Concluída");
    const banner = await page.getByTestId("review-complete-banner").innerText();
    const awarded = Number(banner.match(/\+(\d+) XP/)?.[1] ?? "0");
    expect(awarded).toBeGreaterThanOrEqual(50);
    await expect(page.getByTestId("next-week-input")).toHaveAttribute("readonly", "");
    await expect(page.getByTestId("review-audit-button")).toHaveCount(0);

    await expect
      .poll(async () => (await findReviewForWeek(weekStart))?.status)
      .toBe("done");
    const doneReview = await findReviewForWeek(weekStart);
    expect(doneReview?.completedAt).not.toBeNull();
    expect(doneReview?.blockers).toBe(blockers);
    expect(doneReview?.drops).toBe(drops);
    expect(doneReview?.nextWeek).toBe(nextWeek);
    expect(doneReview?.aiAudit?.trim().length ?? 0).toBeGreaterThan(0);

    const xpEvents = await findReviewXpEvents(doneReview?.id ?? "");
    const reviewDone = xpEvents.find((event) => event.kind === "review_done");
    expect(reviewDone?.points).toBe(50);

    // The done state survives a reload.
    await reloadPage(page);
    await expect(page.getByTestId("review-status")).toHaveText("Concluída");
    await expect(page.getByTestId("review-complete-banner")).toBeVisible();
    await expect(page.getByTestId("ai-audit-text")).toBeVisible();
  } finally {
    try {
      await resetReviewWeek(weekStart);
    } finally {
      await release();
    }
  }
});
