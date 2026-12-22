import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

function requestFor(path: string, headers: Record<string, string> = {}) {
  return new NextRequest(new URL(path, "http://localhost:3000"), { headers });
}

describe("proxy auth gate", () => {
  it("redirects unauthenticated app requests to /login preserving the path", async () => {
    const response = await proxy(requestFor("/app"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fapp",
    );
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("redirects nested protected routes and keeps the query string", async () => {
    const response = await proxy(requestFor("/inbox?filter=pending"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Finbox%3Ffilter%3Dpending",
    );
  });

  it("lets public routes through with security headers", async () => {
    for (const path of ["/landing", "/login", "/auth/callback?code=abc"]) {
      const response = await proxy(requestFor(path));
      expect(response.status, path).toBe(200);
      expect(response.headers.get("x-middleware-next"), path).toBe("1");
      expect(response.headers.get("referrer-policy"), path).toBe(
        "strict-origin-when-cross-origin",
      );
    }
  });

  it("protects the dashboard root and sends it to /login", async () => {
    const response = await proxy(requestFor("/"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login?next=%2F");
  });

  it("does not let a forged x-middleware-subrequest bypass the gate", async () => {
    const response = await proxy(
      requestFor("/app", { "x-middleware-subrequest": "middleware:middleware:1" }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/login?next=%2Fapp");
    const override = response.headers.get("x-middleware-override-headers") ?? "";
    expect(override).not.toContain("x-middleware-subrequest");
  });

  it("does not trust a forged session cookie without a valid Supabase session", async () => {
    // No Supabase env in the test process → fail closed, redirect to /login.
    const response = await proxy(
      requestFor("/app", {
        cookie: "sb-sxepnbsjhcpapbjkfgao-auth-token=forged-token",
      }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fapp",
    );
  });
});
