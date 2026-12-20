import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RepoClient } from "@/lib/adapters/supabase/errors";
import { probeSupabase } from "@/lib/adapters/supabase/health";

const hoisted = vi.hoisted(() => ({
  checkDatabase: vi.fn<() => Promise<"ok" | "error">>(),
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => {}),
}));

vi.mock("@/lib/server/health", () => ({
  checkDatabase: hoisted.checkDatabase,
}));

import { GET } from "@/app/api/health/route";

function fakeClient(result: { error: { message: string } | null } | Error) {
  return {
    from: () => ({
      select: () => ({
        limit: async () => {
          if (result instanceof Error) throw result;
          return result;
        },
      }),
    }),
  } as unknown as RepoClient;
}

beforeEach(() => {
  hoisted.checkDatabase.mockReset();
});

describe("probeSupabase", () => {
  it("returns ok when the query resolves without a PostgREST error", async () => {
    await expect(probeSupabase(fakeClient({ error: null }))).resolves.toBe("ok");
  });

  it("returns error on a PostgREST error or a thrown transport failure", async () => {
    await expect(
      probeSupabase(fakeClient({ error: { message: "relation does not exist" } })),
    ).resolves.toBe("error");
    await expect(probeSupabase(fakeClient(new Error("fetch failed")))).resolves.toBe(
      "error",
    );
  });
});

describe("GET /api/health", () => {
  it("returns 200 with { ok: true, db: 'ok' } when the database answers", async () => {
    hoisted.checkDatabase.mockResolvedValue("ok");

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ ok: true, db: "ok" });
  });

  it("returns 503 with { ok: false, db: 'error' } when the database is down", async () => {
    hoisted.checkDatabase.mockResolvedValue("error");

    const response = await GET();

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ ok: false, db: "error" });
  });
});
