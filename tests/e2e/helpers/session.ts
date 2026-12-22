import type { Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { acquireE2eLock } from "./lock";
import {
  AUTH_COOKIE_PATTERN,
  type CachedCookie,
  clearCachedSession,
  isCacheableNext,
  readCachedSession,
  saveCachedSession,
} from "./session-cache";

/**
 * Every CI run gets its own identity namespace. CI runs for different branches
 * execute E2E concurrently against one shared Supabase project; fixed emails
 * made them share owners, and one run's global teardown deleted the auth users
 * the other run was still using. The suffix keeps owners, fixture rows and
 * teardown isolated per run, while staying stable inside a single run so that
 * chromium and firefox of the same suite still share the same fixtures.
 */
export const E2E_RUN_NAMESPACE = (
  process.env.E2E_RUN_ID ??
  (process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT ?? "1"}`
    : "local")
)
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "");

function e2eEmail(tag: string): string {
  return `e2e-${tag}-${E2E_RUN_NAMESPACE}@milife.test`;
}

/** Dedicated E2E identities. Playwright's webServer allowlists them via MILIFE_ALLOWED_EMAILS. */
export const E2E_EMAIL = e2eEmail("default");
/** Today specs own their rows so shell specs can count the shell counters freely. */
export const E2E_TODAY_EMAIL = e2eEmail("today");
/** Inbox specs own their rows so shell specs can count the shell inbox freely. */
export const E2E_INBOX_EMAIL = e2eEmail("inbox");
/**
 * Second allowlisted E2E identity, owned by the /ideias suite: it seeds its own
 * nine ideas and never collides with the shell/auth specs sharing E2E_EMAIL.
 */
export const IDEAS_E2E_EMAIL = e2eEmail("ideas");
/** Assistant specs own their chat rows so the hourly limit never leaks into other specs. */
export const E2E_AI_EMAIL = e2eEmail("ai");
/** Visual-QA owner: full golden dataset re-anchored on today, screenshots only. */
export const VISUAL_QA_EMAIL = e2eEmail("visualqa");
/**
 * Each data-seeding spec owns a dedicated identity: every fixture seeds the
 * same 6 area slugs (unique per owner_id, slug), so sharing one owner made
 * suites collide on `areas_owner_slug_key` as soon as they ran together.
 */
export const E2E_AREAS_EMAIL = e2eEmail("areas");
export const E2E_INSIGHTS_EMAIL = e2eEmail("insights");
export const E2E_PLANS_EMAIL = e2eEmail("plans");
export const E2E_REVIEW_EMAIL = e2eEmail("review");
export const E2E_SKILLS_EMAIL = e2eEmail("skills");
export const E2E_TASKS_EMAIL = e2eEmail("tasks");
export const E2E_EMAILS = [
  E2E_EMAIL,
  E2E_TODAY_EMAIL,
  E2E_INBOX_EMAIL,
  IDEAS_E2E_EMAIL,
  E2E_AI_EMAIL,
  VISUAL_QA_EMAIL,
  E2E_AREAS_EMAIL,
  E2E_INSIGHTS_EMAIL,
  E2E_PLANS_EMAIL,
  E2E_REVIEW_EMAIL,
  E2E_SKILLS_EMAIL,
  E2E_TASKS_EMAIL,
] as const;

const LOGIN_PATH = "/login";
/**
 * Supabase keeps a single active magic-link token per user, so generating a new
 * link invalidates the previous one. Playwright runs specs in parallel (and
 * several worktrees share one Supabase project), so mint+consume must be
 * serialized or a sibling test steals the token. The lock must outlive a slow
 * navigation: a holder is only reclaimable after `staleMs` without a beat.
 */
const MAGIC_LINK_LOCK = { timeoutMs: 240_000, staleMs: 180_000 } as const;

/**
 * Every verifyOtp call hits Supabase `/auth/v1/verify`, whose token bucket
 * refills slowly (default 30 requests / 5 min per IP). The cached browser
 * session keeps a run at ~1 sign-in per identity, so retries only cover a
 * sibling invalidating a token or a shared-IP rate limit; on a rate limit,
 * wait for a slot instead of hammering the bucket.
 */
const SIGN_IN_ATTEMPTS = 4;
const RATE_LIMIT_BACKOFF_MS = [2_500, 6_000, 10_000] as const;
const TOKEN_RACE_BACKOFF_MS = 180;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`E2E auth needs ${name} in the environment`);
  return value;
}

function adminClient(): SupabaseClient {
  return createClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

async function findUsersByEmail(admin: SupabaseClient, email: string) {
  const matches: { id: string; email?: string }[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    matches.push(
      ...data.users
        .filter((user) => user.email?.toLowerCase() === email.toLowerCase())
        .map((user) => ({ id: user.id, email: user.email })),
    );
    if (data.users.length < 200) break;
  }
  return matches;
}

/** Creates the allowlisted E2E identity on first use and returns its user id. */
export async function ensureE2eUser(email: string = E2E_EMAIL): Promise<string> {
  const admin = adminClient();
  const existing = await findUsersByEmail(admin, email);
  if (existing[0]) return existing[0].id;

  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  if (error && !/already/i.test(error.message)) throw new Error(error.message);
  if (data.user?.id) return data.user.id;

  const again = await findUsersByEmail(admin, email);
  const id = again[0]?.id;
  if (!id) throw new Error(`Could not create or find E2E user ${email}`);
  return id;
}

/**
 * A real Supabase session for an allowlisted E2E email — without sending mail.
 * The admin API mints a magic-link token hash; the app's own `/auth/callback`
 * verifies it exactly like a clicked email link.
 */
export async function magicLinkCallbackUrl(
  baseURL: string,
  next = "/app",
  email: string = E2E_EMAIL,
): Promise<string> {
  const admin = adminClient();
  await ensureE2eUser(email);

  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  const tokenHash = data.properties?.hashed_token;
  if (error || !tokenHash) {
    throw new Error(error?.message ?? "generateLink returned no hashed_token");
  }

  const url = new URL("/auth/callback", baseURL);
  url.searchParams.set("token_hash", tokenHash);
  url.searchParams.set("type", "magiclink");
  url.searchParams.set("next", next);
  return url.toString();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function authCookies(page: Page): Promise<CachedCookie[]> {
  const cookies = await page.context().cookies();
  return cookies
    .filter((cookie) => AUTH_COOKIE_PATTERN.test(cookie.name))
    .map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      domain: cookie.domain,
      path: cookie.path,
      expires: cookie.expires,
      httpOnly: cookie.httpOnly,
      secure: cookie.secure,
      sameSite: cookie.sameSite,
    }));
}

async function clearAuthCookies(page: Page): Promise<void> {
  await page.context().clearCookies({ name: AUTH_COOKIE_PATTERN });
}

/** Reuses the cached Supabase session when it still lands on an authenticated page. */
async function tryCachedSession(
  page: Page,
  baseURL: string,
  next: string,
  cookies: CachedCookie[],
): Promise<boolean> {
  await page.context().addCookies(cookies);
  await page.goto(new URL(next, baseURL).toString());
  return new URL(page.url()).pathname !== LOGIN_PATH;
}

/**
 * Lands on the callback as the browser would after the email link is clicked.
 * The first sign-in for an identity pays one `/auth/v1/verify`; later tests and
 * sibling browser projects reuse the cached Supabase cookies instead.
 */
export async function signInWithMagicLink(
  page: Page,
  baseURL: string | undefined,
  next = "/app",
  email: string = E2E_EMAIL,
): Promise<void> {
  if (!baseURL) throw new Error("Playwright baseURL is required");
  const cacheable = isCacheableNext(next);
  let triedRaw: string | null = null;

  if (cacheable) {
    const cached = await readCachedSession(baseURL, email);
    if (cached) {
      triedRaw = cached.raw;
      if (await tryCachedSession(page, baseURL, next, cached.cookies)) return;
    }
  }

  let rateLimited = false;
  for (let attempt = 1; attempt <= SIGN_IN_ATTEMPTS; attempt += 1) {
    const release = await acquireE2eLock("magiclink", MAGIC_LINK_LOCK);
    let retryAfterMs = TOKEN_RACE_BACKOFF_MS + Math.random() * TOKEN_RACE_BACKOFF_MS;
    try {
      // Another worker may have filled the cache while this one waited.
      if (cacheable) {
        const cached = await readCachedSession(baseURL, email);
        if (cached && cached.raw !== triedRaw) {
          triedRaw = cached.raw;
          if (await tryCachedSession(page, baseURL, next, cached.cookies)) return;
        }
      }

      await clearAuthCookies(page);
      await page.goto(await magicLinkCallbackUrl(baseURL, next, email));
      const landed = new URL(page.url());
      if (landed.pathname !== LOGIN_PATH) {
        if (cacheable) {
          await saveCachedSession(baseURL, email, await authCookies(page));
        }
        return;
      }
      rateLimited = landed.searchParams.get("retry") === "rate_limit";
      if (rateLimited) {
        const fallback =
          RATE_LIMIT_BACKOFF_MS[RATE_LIMIT_BACKOFF_MS.length - 1] ??
          TOKEN_RACE_BACKOFF_MS;
        retryAfterMs = RATE_LIMIT_BACKOFF_MS[attempt - 1] ?? fallback;
      }
    } finally {
      await release();
    }
    if (attempt < SIGN_IN_ATTEMPTS) await sleep(retryAfterMs);
  }
  throw new Error(
    `Magic-link sign-in failed after ${SIGN_IN_ATTEMPTS} attempts (landed on ${page.url()}${rateLimited ? ", rate limited" : ""})`,
  );
}

/**
 * Forget a cached browser session. Call this from any spec that explicitly
 * signs out (the app-side sign-out revokes the refresh token).
 */
export async function clearCachedE2eSession(
  baseURL: string,
  email: string = E2E_EMAIL,
): Promise<void> {
  await clearCachedSession(baseURL, email);
}

/**
 * Firefox aborts `page.reload()` with NS_BINDING_ABORTED when the router refresh
 * fired by a Server Action's `revalidatePath` is still in flight. Retry the
 * reload (state-based, no fixed sleep) instead of failing on that navigation
 * race.
 */
export async function reloadPage(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      await page.reload({ waitUntil: "domcontentloaded" });
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes("NS_BINDING_ABORTED") || attempt === 5) throw error;
      // Firefox keeps aborting the reload while the post-action router refresh
      // or a pending fetch is still settling; give the page time to go quiet.
      await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => {});
      await page.waitForTimeout(250 * (attempt + 1));
    }
  }
}

/** Removes this run's E2E identities and their cached sessions from the runner. */
export async function deleteE2eUsers(): Promise<void> {
  const baseURL = `http://localhost:${process.env.PORT ?? 3000}`;
  for (const email of E2E_EMAILS) {
    await clearCachedSession(baseURL, email);
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return;
  }
  const admin = adminClient();
  for (const email of E2E_EMAILS) {
    for (const user of await findUsersByEmail(admin, email)) {
      await admin.auth.admin.deleteUser(user.id);
    }
  }
}

/** Alias kept for fixtures that only need the E2E user id. */
export async function ensureE2eUserId(email: string = E2E_EMAIL): Promise<string> {
  return ensureE2eUser(email);
}
