/**
 * Reads the Supabase auth access token out of a `Cookie` header.
 *
 * `@supabase/ssr` stores the session in `sb-<project-ref>-auth-token` as JSON
 * (URL-encoded) or `base64-<payload>`, splitting long sessions into
 * `<name>.0`, `<name>.1`, … chunks. This parser handles all three shapes so
 * the AI routes can act as the signed-in owner without extra dependencies.
 * Server-only by convention: it parses credentials and must never run client-side.
 */

const AUTH_COOKIE = /^sb-[A-Za-z0-9_-]+-auth-token(?:\.\d+)?$/;
const BASE64_PREFIX = "base64-";
const CHUNK_SUFFIX = /\.\d+$/;

const stripQuotes = (value: string): string => {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1);
  }
  return value;
};

const safeDecodeUriComponent = (value: string): string | null => {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
};

const decodeBase64 = (value: string): string | null => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/").trim();
  if (normalized.length === 0) return null;
  try {
    const decoded = Buffer.from(normalized, "base64").toString("utf8");
    return decoded.trimStart().startsWith("{") ? decoded : null;
  } catch {
    return null;
  }
};

const decodeCookiePayload = (value: string): string | null => {
  const trimmed = stripQuotes(value.trim());
  if (trimmed.length === 0) return null;
  if (trimmed.startsWith(BASE64_PREFIX)) {
    return decodeBase64(trimmed.slice(BASE64_PREFIX.length));
  }
  if (trimmed.startsWith("{")) return trimmed;
  const unescaped = safeDecodeUriComponent(trimmed);
  if (unescaped?.trimStart().startsWith("{")) return unescaped;
  return decodeBase64(trimmed);
};

const readAccessToken = (payload: string): string | null => {
  try {
    const parsed: unknown = JSON.parse(payload);
    if (typeof parsed !== "object" || parsed === null) return null;
    const token = (parsed as { access_token?: unknown }).access_token;
    return typeof token === "string" && token.length > 0 ? token : null;
  } catch {
    return null;
  }
};

const parseCookieHeader = (header: string): Map<string, string> => {
  const cookies = new Map<string, string>();
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name.length > 0) cookies.set(name, value);
  }
  return cookies;
};

/** Returns the session access token from `sb-*-auth-token*` cookies, or null. */
export const extractSupabaseAccessToken = (
  cookieHeader: string | null | undefined,
): string | null => {
  if (!cookieHeader) return null;
  const cookies = parseCookieHeader(cookieHeader);
  const baseNames = new Set<string>();
  for (const name of cookies.keys()) {
    if (AUTH_COOKIE.test(name)) baseNames.add(name.replace(CHUNK_SUFFIX, ""));
  }
  for (const base of baseNames) {
    const parts: string[] = [];
    const single = cookies.get(base);
    if (single !== undefined) {
      parts.push(single);
    } else {
      for (let index = 0; ; index += 1) {
        const chunk = cookies.get(`${base}.${index}`);
        if (chunk === undefined) break;
        parts.push(chunk);
      }
    }
    const payload = decodeCookiePayload(parts.join(""));
    const token = payload ? readAccessToken(payload) : null;
    if (token) return token;
  }
  return null;
};
