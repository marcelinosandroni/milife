import { randomUUID } from "node:crypto";
import { mkdir, utimes, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  type CachedCookie,
  clearCachedSession,
  isCacheableNext,
  parseCachedCookies,
  readCachedSession,
  SESSION_CACHE_TTL_MS,
  saveCachedSession,
  sessionCachePath,
} from "../e2e/helpers/session-cache";

const keys: { baseURL: string; email: string }[] = [];

function uniqueKey(): { baseURL: string; email: string } {
  const key = {
    baseURL: `http://localhost:${3000 + Math.floor(Math.random() * 900)}`,
    email: `${randomUUID()}@milife.test`,
  };
  keys.push(key);
  return key;
}

function cookie(overrides: Partial<CachedCookie> = {}): CachedCookie {
  return {
    name: "sb-proj-auth-token.0",
    value: "session-data",
    domain: "localhost",
    path: "/",
    expires: -1,
    httpOnly: false,
    secure: false,
    sameSite: "Lax",
    ...overrides,
  };
}

afterEach(async () => {
  for (const key of keys.splice(0)) {
    await clearCachedSession(key.baseURL, key.email);
  }
});

describe("isCacheableNext", () => {
  it("accepts same-origin app paths", () => {
    expect(isCacheableNext("/")).toBe(true);
    expect(isCacheableNext("/app")).toBe(true);
    expect(isCacheableNext("/ideias?tab=all")).toBe(true);
  });

  it("rejects redirects and paths the callback guard must sanitize", () => {
    expect(isCacheableNext("//evil.example")).toBe(false);
    expect(isCacheableNext("https://evil.example")).toBe(false);
    expect(isCacheableNext("/\\evil.example")).toBe(false);
    expect(isCacheableNext("")).toBe(false);
  });
});

describe("cached E2E sessions", () => {
  it("saves only Supabase auth cookies and reads them back", async () => {
    const key = uniqueKey();
    await saveCachedSession(key.baseURL, key.email, [
      cookie(),
      cookie({ name: "milife.locale", value: "pt-BR" }),
    ]);

    const cached = await readCachedSession(key.baseURL, key.email);
    expect(cached?.cookies).toHaveLength(1);
    expect(cached?.cookies[0]?.name).toBe("sb-proj-auth-token.0");
    expect(cached?.cookies[0]?.value).toBe("session-data");
  });

  it("rejects malformed entries and entries without an auth cookie", async () => {
    const key = uniqueKey();
    const path = sessionCachePath(key.baseURL, key.email);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, "{not json");
    expect(await readCachedSession(key.baseURL, key.email)).toBeNull();

    await writeFile(
      path,
      JSON.stringify([cookie({ name: "milife.locale", value: "pt-BR" })]),
    );
    expect(await readCachedSession(key.baseURL, key.email)).toBeNull();
    expect(parseCachedCookies("[]")).toBeNull();
  });

  it("ignores caches older than the TTL", async () => {
    const key = uniqueKey();
    await saveCachedSession(key.baseURL, key.email, [cookie()]);
    const path = sessionCachePath(key.baseURL, key.email);
    const old = new Date(Date.now() - SESSION_CACHE_TTL_MS - 60_000);
    await utimes(path, old, old);

    expect(await readCachedSession(key.baseURL, key.email)).toBeNull();
  });

  it("clearCachedSession removes the entry", async () => {
    const key = uniqueKey();
    await saveCachedSession(key.baseURL, key.email, [cookie()]);
    await clearCachedSession(key.baseURL, key.email);
    expect(await readCachedSession(key.baseURL, key.email)).toBeNull();
  });
});
