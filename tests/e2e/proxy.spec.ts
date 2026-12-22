import { expect, test } from "@playwright/test";

test.describe("Security headers", () => {
  test("the redirect to /login sends the hardening headers", async ({ page }) => {
    const response = await page.request.get("/app", { maxRedirects: 0 });

    expect(response.status()).toBe(307);
    expect(response.headers().location).toContain("/login?next=%2Fapp");
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response.headers()["x-frame-options"]).toBe("DENY");
    expect(response.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(response.headers()["permissions-policy"]).toContain("camera=()");
  });

  test("public pages send the hardening headers", async ({ page }) => {
    const response = await page.goto("/landing");

    expect(response?.status()).toBe(200);
    expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response?.headers()["x-frame-options"]).toBe("DENY");
  });

  test("a forged x-middleware-subrequest does not bypass the proxy", async ({ page }) => {
    // CVE-2025-29927: older Next versions trusted this header and skipped
    // middleware entirely. If the proxy did NOT run, the request would not be
    // redirected by the proxy and the hardening headers would be missing — so
    // the redirect plus the headers prove the request still passed through it.
    const response = await page.request.get("/app", {
      maxRedirects: 0,
      headers: { "x-middleware-subrequest": "1" },
    });

    expect(response.status()).toBe(307);
    expect(response.headers().location).toContain("/login?next=%2Fapp");
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response.headers()["x-frame-options"]).toBe("DENY");
  });
});
