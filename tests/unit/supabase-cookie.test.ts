import { describe, expect, it } from "vitest";

import { extractSupabaseAccessToken } from "@/lib/server/supabase-cookie";

const TOKEN = "eyJhbGciOiJIUzI1NiJ9.payload.signature";

const toBase64Url = (value: string): string =>
  Buffer.from(value, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

describe("extractSupabaseAccessToken", () => {
  it("reads a base64-url session cookie", () => {
    const session = JSON.stringify({ access_token: TOKEN, refresh_token: "r" });
    const cookie = `milife.locale=pt-BR; sb-plataforma-auth-token=base64-${toBase64Url(session)}`;
    expect(extractSupabaseAccessToken(cookie)).toBe(TOKEN);
  });

  it("reads an URL-encoded JSON session cookie", () => {
    const session = JSON.stringify({ access_token: TOKEN, refresh_token: "r" });
    const cookie = `sb-plataforma-auth-token=${encodeURIComponent(session)}`;
    expect(extractSupabaseAccessToken(cookie)).toBe(TOKEN);
  });

  it("reads a plain JSON session cookie", () => {
    const session = JSON.stringify({ access_token: TOKEN });
    const cookie = `sb-plataforma-auth-token=${session}`;
    expect(extractSupabaseAccessToken(cookie)).toBe(TOKEN);
  });

  it("joins chunked cookie parts before decoding", () => {
    const session = JSON.stringify({
      access_token: TOKEN,
      refresh_token: "r".repeat(40),
    });
    const encoded = `base64-${toBase64Url(session)}`;
    const middle = Math.floor(encoded.length / 2);
    const cookie = [
      `sb-plataforma-auth-token.0=${encoded.slice(0, middle)}`,
      `sb-plataforma-auth-token.1=${encoded.slice(middle)}`,
    ].join("; ");
    expect(extractSupabaseAccessToken(cookie)).toBe(TOKEN);
  });

  it("returns null when there is no session cookie or no token", () => {
    expect(extractSupabaseAccessToken(null)).toBeNull();
    expect(extractSupabaseAccessToken("")).toBeNull();
    expect(extractSupabaseAccessToken("milife.locale=pt-BR")).toBeNull();
    expect(extractSupabaseAccessToken("sb-plataforma-auth-token=")).toBeNull();
    expect(
      extractSupabaseAccessToken(
        `sb-plataforma-auth-token=${JSON.stringify({ refresh_token: "only" })}`,
      ),
    ).toBeNull();
    expect(extractSupabaseAccessToken("sb-plataforma-auth-token=base64-%%%")).toBeNull();
  });

  it("ignores unrelated cookies and falls through empty Supabase candidates", () => {
    const session = JSON.stringify({ access_token: TOKEN });
    const cookie = [
      `theme=dark`,
      `sb-other-auth-token=${JSON.stringify({ refresh_token: "no-token" })}`,
      `sb-plataforma-auth-token=base64-${toBase64Url(session)}`,
    ].join("; ");
    expect(extractSupabaseAccessToken(cookie)).toBe(TOKEN);
  });
});
