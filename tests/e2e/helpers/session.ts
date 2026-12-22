import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Dedicated E2E identities. Playwright's webServer allowlists them via MILIFE_ALLOWED_EMAILS. */
export const E2E_EMAIL = "e2e-t13-default@milife.test";
/** Today specs own their rows so shell specs can count the shell counters freely. */
export const E2E_TODAY_EMAIL = "e2e-t13-today@milife.test";
/** Inbox specs own their rows so shell specs can count the shell inbox freely. */
export const E2E_INBOX_EMAIL = "e2e-t13-inbox@milife.test";
/**
 * Second allowlisted E2E identity, owned by the /ideias suite: it seeds its own
 * nine ideas and never collides with the shell/auth specs sharing E2E_EMAIL.
 */
export const IDEAS_E2E_EMAIL = "e2e-t13-ideas@milife.test";
/** Assistant specs own their chat rows so the hourly limit never leaks into other specs. */
export const E2E_AI_EMAIL = "e2e-t13-ai@milife.test";
/** Golden-flow suite owns its full seeded dataset and mutates it through the UI. */
export const E2E_GOLDEN_EMAIL = "e2e-t13-golden@milife.test";
/** Visual-QA owner: full golden dataset re-anchored on today, screenshots only. */
export const VISUAL_QA_EMAIL = "visual-qa@milife.test";
/** Per-screen fixtures own their areas/tasks/plans so merging suites cannot collide on owner+slug. */
export const E2E_AREAS_EMAIL = "e2e-t13-areas@milife.test";
export const E2E_TASKS_EMAIL = "e2e-t13-tasks@milife.test";
export const E2E_INSIGHTS_EMAIL = "e2e-t13-insights@milife.test";
export const E2E_PLANS_EMAIL = "e2e-t13-plans@milife.test";
export const E2E_REVIEW_EMAIL = "e2e-t13-review@milife.test";
export const E2E_SKILLS_EMAIL = "e2e-t13-skills@milife.test";
export const E2E_EMAILS = [
  E2E_EMAIL,
  E2E_TODAY_EMAIL,
  E2E_INBOX_EMAIL,
  IDEAS_E2E_EMAIL,
  E2E_AI_EMAIL,
  E2E_GOLDEN_EMAIL,
  VISUAL_QA_EMAIL,
  E2E_AREAS_EMAIL,
  E2E_TASKS_EMAIL,
  E2E_INSIGHTS_EMAIL,
  E2E_PLANS_EMAIL,
  E2E_REVIEW_EMAIL,
  E2E_SKILLS_EMAIL,
] as const;

const MAGIC_LINK_LOCK = "/tmp/milife-e2e-magiclink.lock";
const SESSION_CACHE_DIR = "/tmp/milife-e2e-sessions";
const SESSION_CACHE_TTL_MS = 45 * 60 * 1000;
const E2E_USER_PASSWORD = "Milife-E2E-Passw0rd!2026";
// A held lock must outlive a slow `page.goto` under parallel worktree load: if
// another worker treated it as stale too early it would mint a new token and
// invalidate the in-flight one (Supabase keeps one active token per user).
const LOCK_STALE_MS = 180_000;
const LOCK_WAIT_MS = 240_000;

/**
 * Supabase keeps a single active magic-link token per user, so generating a new
 * link invalidates the previous one. Playwright runs specs in parallel (and
 * several worktrees share one Supabase project), so mint+consume must be
 * serialized or a sibling test steals the token.
 */
async function acquireMagicLinkLock(): Promise<() => Promise<void>> {
  const startedAt = Date.now();
  for (;;) {
    try {
      await mkdir(MAGIC_LINK_LOCK);
      return async () => {
        await rm(MAGIC_LINK_LOCK, { recursive: true, force: true });
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        const info = await stat(MAGIC_LINK_LOCK);
        if (Date.now() - info.mtimeMs > LOCK_STALE_MS) {
          await rm(MAGIC_LINK_LOCK, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - startedAt > LOCK_WAIT_MS) {
        throw new Error("Timed out waiting for the E2E magic-link lock");
      }
      await new Promise((resolve) => setTimeout(resolve, 40 + Math.random() * 80));
    }
  }
}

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

type CachedCookie = {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "Strict" | "Lax" | "None";
};

function sessionCachePath(email: string): string {
  return join(
    SESSION_CACHE_DIR,
    `${email.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.json`,
  );
}

async function readCachedSession(email: string, userId: string): Promise<CachedCookie[]> {
  try {
    const parsed = JSON.parse(await readFile(sessionCachePath(email), "utf8")) as {
      savedAt: number;
      userId?: string;
      cookies: CachedCookie[];
    };
    if (Date.now() - parsed.savedAt > SESSION_CACHE_TTL_MS) return [];
    // Another suite's teardown can delete and re-create the auth user: the old
    // JWT still renders a logged-in shell (email + "Foco ativo") but RLS sees
    // no identity, so the screens come back empty. Only trust a cached cookie
    // minted for the same Supabase user id.
    if (parsed.userId !== userId) return [];
    return parsed.cookies ?? [];
  } catch {
    return [];
  }
}

async function writeCachedSession(
  email: string,
  cookies: CachedCookie[],
  userId: string,
): Promise<void> {
  const authCookies = cookies.filter((cookie) => cookie.name.startsWith("sb-"));
  if (authCookies.length === 0) return;
  await mkdir(SESSION_CACHE_DIR, { recursive: true, mode: 0o700 });
  const target = sessionCachePath(email);
  const temp = `${target}.${process.pid}.tmp`;
  await writeFile(
    temp,
    JSON.stringify({ savedAt: Date.now(), userId, cookies: authCookies }),
    { mode: 0o600 },
  );
  await rename(temp, target);
}

function isSafeInternalNext(next: string): boolean {
  return next.startsWith("/") && !next.startsWith("//");
}

/**
 * Supabase's hosted /auth/v1/verify endpoint rate-limits bursts per IP. Build
 * the same `sb-*-auth-token` cookie chunks the app writes after a callback, but
 * via the password grant (no OTP consumed), then reuse/cache them per identity.
 */
async function createPasswordSessionCookies(
  baseURL: string,
  email: string,
): Promise<CachedCookie[]> {
  const admin = adminClient();
  const userId = await ensureE2eUser(email);
  const { error: passwordError } = await admin.auth.admin.updateUserById(userId, {
    password: E2E_USER_PASSWORD,
    email_confirm: true,
  });
  if (passwordError)
    throw new Error(`E2E password setup failed: ${passwordError.message}`);

  const jar = new Map<string, string>();
  const supabase = createServerClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: (list) => {
          for (const { name, value } of list) {
            if (value) jar.set(name, value);
            else jar.delete(name);
          }
        },
      },
    },
  );
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: E2E_USER_PASSWORD,
  });
  if (error) throw new Error(`E2E password sign-in failed: ${error.message}`);
  const origin = new URL(baseURL);
  return [...jar].map(([name, value]) => ({
    name,
    value,
    domain: origin.hostname,
    path: "/",
    expires: -1,
    httpOnly: true,
    secure: origin.protocol === "https:",
    sameSite: "Lax" as const,
  }));
}

async function installSessionCookies(
  page: Page,
  baseURL: string,
  next: string,
  cookies: CachedCookie[],
): Promise<boolean> {
  if (cookies.length === 0) return false;
  try {
    await page.context().addCookies(cookies);
    await page.goto(new URL(next, baseURL).toString());
    return new URL(page.url()).pathname !== "/login";
  } catch {
    return false;
  }
}

/** Uses a session cached earlier in this run instead of spending a verifyOtp call. */
async function reuseCachedSession(
  page: Page,
  baseURL: string,
  next: string,
  email: string,
  userId: string,
): Promise<boolean> {
  const cookies = await readCachedSession(email, userId);
  if (cookies.length === 0) return false;
  return installSessionCookies(page, baseURL, next, cookies);
}

/**
 * Lands on the callback as the browser would after the email link is clicked.
 *
 * Supabase's hosted /auth/v1/verify endpoint rate-limits per IP, while the
 * suite signs in on every test. Reuse the session cookies captured from the
 * first real magic-link sign-in per identity, and only mint a fresh OTP when
 * no valid cached session exists (or the caller asks for a real link flow).
 */
export async function signInWithMagicLink(
  page: Page,
  baseURL: string | undefined,
  next = "/app",
  email: string = E2E_EMAIL,
  options: { fresh?: boolean } = {},
): Promise<void> {
  if (!baseURL) throw new Error("Playwright baseURL is required");
  const safeNext = isSafeInternalNext(next);
  const userId = await ensureE2eUser(email);
  if (!options.fresh && safeNext) {
    if (await reuseCachedSession(page, baseURL, next, email, userId)) return;
    try {
      const cookies = await createPasswordSessionCookies(baseURL, email);
      await writeCachedSession(email, cookies, userId);
      if (await installSessionCookies(page, baseURL, next, cookies)) return;
    } catch {
      // Fall through to the real magic-link flow below.
    }
  }
  const attempts = 5;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const release = await acquireMagicLinkLock();
    try {
      await page.goto(await magicLinkCallbackUrl(baseURL, next, email));
    } finally {
      await release();
    }
    if (new URL(page.url()).pathname !== "/login") {
      // A real callback success also warms the cache for sibling tests.
      await writeCachedSession(email, await page.context().cookies(), userId);
      return;
    }
    // 429s come back as invalid_link; leave a beat before minting a new token.
    await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
  }
  if (safeNext) {
    if (await reuseCachedSession(page, baseURL, next, email, userId)) return;
    try {
      const cookies = await createPasswordSessionCookies(baseURL, email);
      await writeCachedSession(email, cookies, userId);
      if (await installSessionCookies(page, baseURL, next, cookies)) return;
    } catch {
      // Report the original magic-link failure below.
    }
  }
  throw new Error(
    `Magic-link sign-in failed after ${attempts} attempts (landed on ${page.url()})`,
  );
}

/**
 * Firefox aborts `page.reload()` with NS_BINDING_ABORTED when the router refresh
 * fired by a Server Action's `revalidatePath` is still in flight. Retry the
 * reload (state-based, no fixed sleep) instead of failing on that navigation
 * race.
 */
export async function reloadPage(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await page.reload({ waitUntil: "domcontentloaded" });
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes("NS_BINDING_ABORTED") || attempt === 2) throw error;
      await page.waitForLoadState("domcontentloaded", { timeout: 5_000 }).catch(() => {});
    }
  }
}

/** Removes the E2E identities from the shared Supabase Auth project. */
export async function deleteE2eUsers(): Promise<void> {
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
