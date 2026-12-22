import { expect, test } from "@playwright/test";
import { E2E_EMAIL, signInWithMagicLink } from "./helpers/session";

test.describe("Single-user magic-link auth", () => {
  test("an internal route without a session redirects to /login with next", async ({
    page,
  }) => {
    await page.goto("/app");

    await expect(page).toHaveURL(/\/login\?next=%2Fapp$/);
    await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
    await expect(page.getByLabel("E-mail")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Enviar link de acesso" }),
    ).toBeVisible();
    // Dogfood regression: the Suspense fallback must not render a second form/id.
    await expect(page.locator("#email")).toHaveCount(1);
    await expect(page.locator("form")).toHaveCount(1);
  });

  test("an email outside the allowlist is rejected before any link is sent", async ({
    page,
  }) => {
    await page.goto("/login");

    await page.getByLabel("E-mail").fill("intruder@example.com");
    await page.getByRole("button", { name: "Enviar link de acesso" }).click();

    await expect(page.locator("#login-error")).toHaveText(
      "Este e-mail não está na allowlist.",
    );
    await expect(page.getByRole("status")).toHaveCount(0);
  });

  test("clicking the magic link signs the allowlisted owner in", async ({
    page,
    baseURL,
  }) => {
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp$/);

    await signInWithMagicLink(page, baseURL, "/app", E2E_EMAIL, { fresh: true });

    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: "App" })).toBeVisible();
  });

  test("an expired or forged link returns to /login with an error", async ({ page }) => {
    await page.goto("/auth/callback?token_hash=forged&type=magiclink&next=/app");

    await expect(page).toHaveURL(/\/login\?error=invalid_link$/);
    await expect(page.locator("#login-error")).toHaveText(
      "Link inválido ou expirado. Peça um novo.",
    );
  });

  test("next cannot be abused as an open redirect", async ({ page, baseURL }) => {
    await signInWithMagicLink(page, baseURL, "//evil.example");

    // Fallback is Hoje (/), not the template example screen (/app).
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("today-screen")).toBeVisible();
  });
});
