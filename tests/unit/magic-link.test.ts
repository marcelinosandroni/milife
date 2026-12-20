import { describe, expect, it, vi } from "vitest";
import { type MagicLinkAuthClient, requestMagicLink } from "@/shared/server/magic-link";
import { resolveOrigin } from "@/shared/server/origin";

function fakeClient(error: { message: string } | null = null) {
  const signInWithOtp = vi.fn(
    async (_input: { email: string; options: { emailRedirectTo: string } }) => ({
      error,
    }),
  );
  const client: MagicLinkAuthClient = { auth: { signInWithOtp } };
  return { client, signInWithOtp };
}

describe("requestMagicLink", () => {
  const base = {
    origin: "http://localhost:3000",
    nextPath: "/app",
    allowlist: ["owner@example.com"],
  };

  it("sends the link for an allowlisted email with a callback redirect", async () => {
    const { client, signInWithOtp } = fakeClient();

    const result = await requestMagicLink({
      ...base,
      email: " Owner@Example.com ",
      client,
    });

    expect(result).toEqual({
      ok: true,
      redirectTo: "http://localhost:3000/auth/callback?next=%2Fapp",
    });
    expect(signInWithOtp).toHaveBeenCalledTimes(1);
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: "owner@example.com",
      options: { emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Fapp" },
    });
  });

  it("denies any email outside the allowlist without calling Supabase", async () => {
    const { client, signInWithOtp } = fakeClient();

    const result = await requestMagicLink({
      ...base,
      email: "intruder@example.com",
      client,
    });

    expect(result).toEqual({ ok: false, error: "not_allowed" });
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("denies everyone when the allowlist is empty", async () => {
    const { client, signInWithOtp } = fakeClient();

    const result = await requestMagicLink({
      ...base,
      email: "owner@example.com",
      allowlist: [],
      client,
    });

    expect(result).toEqual({ ok: false, error: "not_allowed" });
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("rejects malformed emails before the allowlist", async () => {
    const { client, signInWithOtp } = fakeClient();

    const result = await requestMagicLink({
      ...base,
      email: "not-an-email",
      client,
    });

    expect(result).toEqual({ ok: false, error: "invalid_email" });
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("reports a provider failure", async () => {
    const { client } = fakeClient({ message: "rate limit" });

    const result = await requestMagicLink({
      ...base,
      email: "owner@example.com",
      client,
    });

    expect(result).toEqual({ ok: false, error: "send_failed" });
  });

  it("preserves the requested next path in the redirect", async () => {
    const { client, signInWithOtp } = fakeClient();

    const result = await requestMagicLink({
      ...base,
      email: "owner@example.com",
      nextPath: "/inbox?filter=pending",
      client,
    });

    expect(result.ok).toBe(true);
    expect(signInWithOtp.mock.calls[0]?.[0]?.options.emailRedirectTo).toBe(
      "http://localhost:3000/auth/callback?next=%2Finbox%3Ffilter%3Dpending",
    );
  });
});

describe("resolveOrigin", () => {
  it("uses the forwarded host and proto behind a proxy", () => {
    const headers = new Headers({
      host: "internal:3000",
      "x-forwarded-host": "milife.vercel.app",
      "x-forwarded-proto": "https",
    });
    expect(resolveOrigin(headers)).toBe("https://milife.vercel.app");
  });

  it("defaults local hosts to http", () => {
    expect(resolveOrigin(new Headers({ host: "localhost:3000" }))).toBe(
      "http://localhost:3000",
    );
    expect(resolveOrigin(new Headers({ host: "127.0.0.1:3000" }))).toBe(
      "http://127.0.0.1:3000",
    );
  });

  it("defaults non-local hosts to https", () => {
    expect(resolveOrigin(new Headers({ host: "milife.vercel.app" }))).toBe(
      "https://milife.vercel.app",
    );
  });

  it("returns null without a host or with a bogus proto", () => {
    expect(resolveOrigin(new Headers())).toBeNull();
    expect(
      resolveOrigin(
        new Headers({ host: "milife.vercel.app", "x-forwarded-proto": "javascript" }),
      ),
    ).toBeNull();
  });
});
