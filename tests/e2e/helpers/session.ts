import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Dedicated E2E identity. Playwright's webServer allowlists it via MILIFE_ALLOWED_EMAILS. */
export const E2E_EMAIL = "e2e@milife.test";

const MAGIC_LINK_LOCK = join(tmpdir(), "milife-e2e-magiclink.lock");
const LOCK_TIMEOUT_MS = 20_000;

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
        if (Date.now() - info.mtimeMs > LOCK_TIMEOUT_MS) {
          await rm(MAGIC_LINK_LOCK, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - startedAt > LOCK_TIMEOUT_MS) {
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

async function findE2eUsers(admin: SupabaseClient) {
  const matches: { id: string; email?: string }[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    matches.push(
      ...data.users
        .filter((user) => user.email?.toLowerCase() === E2E_EMAIL)
        .map((user) => ({ id: user.id, email: user.email })),
    );
    if (data.users.length < 200) break;
  }
  return matches;
}

/** Creates the allowlisted E2E identity if missing and returns its user id. */
export async function ensureE2eUserId(): Promise<string> {
  const admin = adminClient();
  const existing = await findE2eUsers(admin);
  if (existing[0]) return existing[0].id;
  const { data, error } = await admin.auth.admin.createUser({
    email: E2E_EMAIL,
    email_confirm: true,
  });
  if (error || !data.user) {
    if (error && /already/i.test(error.message)) {
      const retry = await findE2eUsers(admin);
      if (retry[0]) return retry[0].id;
    }
    throw new Error(error?.message ?? "Could not create the E2E user");
  }
  return data.user.id;
}

/**
 * A real Supabase session for the allowlisted E2E email — without sending mail.
 * The admin API mints a magic-link token hash; the app's own `/auth/callback`
 * verifies it exactly like a clicked email link.
 */
export async function magicLinkCallbackUrl(
  baseURL: string,
  next = "/app",
): Promise<string> {
  const admin = adminClient();
  await ensureE2eUserId();

  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: E2E_EMAIL,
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

/** Ensures the E2E identity exists and returns its auth id (used to seed rows). */
export async function ensureE2eUser(): Promise<string> {
  const admin = adminClient();
  const existing = await findE2eUsers(admin);
  if (existing[0]) return existing[0].id;

  const { data, error } = await admin.auth.admin.createUser({
    email: E2E_EMAIL,
    email_confirm: true,
  });
  if (error) {
    if (/already/i.test(error.message)) {
      const again = await findE2eUsers(admin);
      if (again[0]) return again[0].id;
    }
    throw new Error(error.message);
  }
  if (!data.user) throw new Error("createUser returned no user");
  return data.user.id;
}

/** Lands on the callback as the browser would after the email link is clicked. */
export async function signInWithMagicLink(
  page: Page,
  baseURL: string | undefined,
  next = "/app",
): Promise<void> {
  if (!baseURL) throw new Error("Playwright baseURL is required");
  const attempts = 3;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const release = await acquireMagicLinkLock();
    try {
      await page.goto(await magicLinkCallbackUrl(baseURL, next));
    } finally {
      await release();
    }
    if (new URL(page.url()).pathname !== "/login") return;
  }
  throw new Error(
    `Magic-link sign-in failed after ${attempts} attempts (landed on ${page.url()})`,
  );
}

/** Removes the E2E identity from the shared Supabase Auth project. */
export async function deleteE2eUsers(): Promise<void> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return;
  }
  const admin = adminClient();
  for (const user of await findE2eUsers(admin)) {
    await admin.auth.admin.deleteUser(user.id);
  }
}
