import type { Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Dedicated E2E identity. Playwright's webServer allowlists it via MILIFE_ALLOWED_EMAILS. */
export const E2E_EMAIL = "e2e@milife.test";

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

  if ((await findE2eUsers(admin)).length === 0) {
    const { error } = await admin.auth.admin.createUser({
      email: E2E_EMAIL,
      email_confirm: true,
    });
    if (error && !/already/i.test(error.message)) throw new Error(error.message);
  }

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

/** Lands on the callback as the browser would after the email link is clicked. */
export async function signInWithMagicLink(
  page: Page,
  baseURL: string | undefined,
  next = "/app",
): Promise<void> {
  if (!baseURL) throw new Error("Playwright baseURL is required");
  await page.goto(await magicLinkCallbackUrl(baseURL, next));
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
