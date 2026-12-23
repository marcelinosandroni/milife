import { describe, expect, it } from "vitest";
import { isProtectedPath, loginPathFor, safeNextPath } from "@/shared/server/route-guard";

describe("isProtectedPath", () => {
  it("protects the app area and its future routes", () => {
    expect(isProtectedPath("/app")).toBe(true);
    expect(isProtectedPath("/app/settings")).toBe(true);
    expect(isProtectedPath("/inbox")).toBe(true);
    expect(isProtectedPath("/tarefas/123")).toBe(true);
    expect(isProtectedPath("/habilitades")).toBe(false);
    expect(isProtectedPath("/habilidades")).toBe(true);
    expect(isProtectedPath("/settings")).toBe(true);
    expect(isProtectedPath("/settings/mcp")).toBe(true);
  });

  it("leaves public routes open", () => {
    expect(isProtectedPath("/")).toBe(true);
    expect(isProtectedPath("/landing")).toBe(false);
    expect(isProtectedPath("/login")).toBe(false);
    expect(isProtectedPath("/auth/callback")).toBe(false);
    expect(isProtectedPath("/application")).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps internal absolute paths", () => {
    expect(safeNextPath("/app")).toBe("/app");
    expect(safeNextPath("/inbox?status=pending")).toBe("/inbox?status=pending");
  });

  it("rejects open-redirect attempts and falls back to Hoje", () => {
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("javascript:alert(1)")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath("")).toBe("/");
  });
});

describe("loginPathFor", () => {
  it("carries the requested path as the next parameter", () => {
    expect(loginPathFor("/app")).toBe("/login?next=%2Fapp");
    expect(loginPathFor("/inbox", "?filter=pending")).toBe(
      "/login?next=%2Finbox%3Ffilter%3Dpending",
    );
  });

  it("keeps the root as next so sign-in lands on Hoje", () => {
    expect(loginPathFor("/")).toBe("/login?next=%2F");
  });
});
