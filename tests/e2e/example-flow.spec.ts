import { expect, test } from "@playwright/test";
import { reloadPage } from "./helpers/reload";
import { signInWithMagicLink } from "./helpers/session";

test.describe("Example creation flow", () => {
  test("shows the field error and does not create anything", async ({
    page,
    baseURL,
  }) => {
    // Signed in, so the request reaches validation instead of stopping at auth.
    await signInWithMagicLink(page, baseURL);
    await page.goto("/app");

    await page.getByLabel("Title").fill("ab");
    await page
      .getByLabel("Content")
      .fill("This content is long enough to pass validation.");
    await page.getByRole("button", { name: "Create example" }).click();

    await expect(page.getByText("Title needs at least 3 characters")).toBeVisible();
    await expect(page.getByLabel("Title")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Title")).toHaveAttribute(
      "aria-describedby",
      "title-error",
    );
    // A field error must not create a row: the success line never appears.
    await expect(page.getByText("Example created.")).toHaveCount(0);
  });

  test("creates the example and lists it back for the owner", async ({
    page,
    baseURL,
  }) => {
    await signInWithMagicLink(page, baseURL);
    await page.goto("/app");

    const title = `Ledger ${Date.now()}`;
    await page.getByLabel("Title").fill(title);
    await page
      .getByLabel("Content")
      .fill("This content is long enough to pass validation.");
    await page.getByRole("button", { name: "Create example" }).click();

    await expect(page.getByText("Example created.")).toBeVisible();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  });

  test("the signed-in session survives a reload and gates /login away", async ({
    page,
    baseURL,
  }) => {
    await signInWithMagicLink(page, baseURL);
    await expect(page).toHaveURL(/\/app$/);

    await reloadPage(page);
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: "App" })).toBeVisible();

    // A signed-in visitor is sent from /login to Hoje, not the /app demo.
    await page.goto("/login");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("today-screen")).toBeVisible();
  });
});
