import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Supabase SSR session cookies: `sb-<ref>-auth-token` and its `.N` chunks.
 * Only these are cached — app cookies (locale, etc.) belong to the test that
 * set them and must not leak into the next test through the session cache.
 */
export const AUTH_COOKIE_PATTERN = /^sb-.+-auth-token(\.\d+)?$/;

const SESSION_CACHE_DIR = join(tmpdir(), "milife-e2e-sessions");
/**
 * Access tokens live for one hour; keep a wide safety margin so a cached
 * session never needs a refresh mid-run (rotating refresh tokens would make
 * sibling workers replay a stale token and trip reuse detection).
 */
export const SESSION_CACHE_TTL_MS = 45 * 60_000;

const SAME_SITE_VALUES = new Set(["Strict", "Lax", "None"]);

export interface CachedCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "Strict" | "Lax" | "None";
}

export interface CachedSession {
  /** Exact file contents, so callers can tell whether another worker rewrote it. */
  raw: string;
  cookies: CachedCookie[];
}

/**
 * `/auth/callback` only ever redirects to a same-origin absolute path
 * (`safeNextPath`). Anything else (`//evil.example`, absolute URLs,
 * backslashes) must go through the real callback so the guard stays tested.
 */
export function isCacheableNext(next: string): boolean {
  return next.startsWith("/") && !next.startsWith("//") && !next.includes("\\");
}

export function sessionCachePath(baseURL: string, email: string): string {
  const digest = createHash("sha256")
    .update(`${baseURL}\n${email.toLowerCase()}`)
    .digest("hex")
    .slice(0, 24);
  return join(SESSION_CACHE_DIR, `${digest}.json`);
}

function isCachedCookie(value: unknown): value is CachedCookie {
  if (!value || typeof value !== "object") return false;
  const cookie = value as Record<string, unknown>;
  return (
    typeof cookie.name === "string" &&
    typeof cookie.value === "string" &&
    typeof cookie.domain === "string" &&
    typeof cookie.path === "string" &&
    typeof cookie.expires === "number" &&
    typeof cookie.httpOnly === "boolean" &&
    typeof cookie.secure === "boolean" &&
    typeof cookie.sameSite === "string" &&
    SAME_SITE_VALUES.has(cookie.sameSite)
  );
}

export function parseCachedCookies(raw: string): CachedCookie[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  if (!parsed.every(isCachedCookie)) return null;
  const cookies = parsed as CachedCookie[];
  if (!cookies.some((cookie) => AUTH_COOKIE_PATTERN.test(cookie.name))) return null;
  return cookies;
}

/** Reads a fresh, well-formed session cache entry, or null when absent/stale. */
export async function readCachedSession(
  baseURL: string,
  email: string,
  now = Date.now(),
): Promise<CachedSession | null> {
  const path = sessionCachePath(baseURL, email);
  try {
    const info = await stat(path);
    if (now - info.mtimeMs > SESSION_CACHE_TTL_MS) return null;
    const raw = await readFile(path, "utf8");
    const cookies = parseCachedCookies(raw);
    if (!cookies) return null;
    return { raw, cookies };
  } catch {
    return null;
  }
}

/** Atomically replaces the cache entry so parallel readers never see half a file. */
export async function saveCachedSession(
  baseURL: string,
  email: string,
  cookies: CachedCookie[],
): Promise<void> {
  const authCookies = cookies.filter((cookie) => AUTH_COOKIE_PATTERN.test(cookie.name));
  if (authCookies.length === 0) return;
  const path = sessionCachePath(baseURL, email);
  const temp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await mkdir(SESSION_CACHE_DIR, { recursive: true, mode: 0o700 });
  await writeFile(temp, JSON.stringify(authCookies), { mode: 0o600 });
  await rename(temp, path);
}

export async function clearCachedSession(baseURL: string, email: string): Promise<void> {
  await rm(sessionCachePath(baseURL, email), { force: true });
}
