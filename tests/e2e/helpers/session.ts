import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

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

const MAGIC_LINK_LOCK = join(tmpdir(), "milife-e2e-magiclink.lock");
// The lock is held across a `page.goto` to the hosted Supabase verify endpoint;
// under load that round trip can exceed 20s. Stealing the lock early let a
// sibling worker mint a new token and invalidate the in-flight one.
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

/** Lands on the callback as the browser would after the email link is clicked. */
export async function signInWithMagicLink(
  page: Page,
  baseURL: string | undefined,
  next = "/app",
  email: string = E2E_EMAIL,
): Promise<void> {
  if (!baseURL) throw new Error("Playwright baseURL is required");
  const attempts = 5;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const release = await acquireMagicLinkLock();
    try {
      await page.goto(await magicLinkCallbackUrl(baseURL, next, email));
    } finally {
      await release();
    }
    if (new URL(page.url()).pathname !== "/login") return;
    // Hosted verify can rate-limit (invalid_link); back off before a new token.
    await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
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
