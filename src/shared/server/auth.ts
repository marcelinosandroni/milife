import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { isEmailAllowed, normalizeEmail, resolveAllowedEmails } from "./allowlist";
import { type MagicLinkResult, requestMagicLink } from "./magic-link";
import { resolveOrigin } from "./origin";
import { DEFAULT_AFTER_LOGIN } from "./route-guard";
import { createSupabaseAdminClient } from "./supabase";
import { parseSupabaseEnv } from "./supabase-config";

export interface AuthUser {
  id: string;
  email: string;
  role: "admin" | "member" | "banned";
}

export class UnauthorizedError extends Error {
  readonly code = "UNAUTHORIZED";
}

export class ForbiddenError extends Error {
  readonly code = "FORBIDDEN";
}

/**
 * Session client for Server Components, Server Actions and Route Handlers.
 * `cookies()` is async in Next 16; writes throw inside Server Components, so
 * the catch lets the proxy own session refresh there.
 */
export async function createServerAuthClient() {
  const config = parseSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(
    config.NEXT_PUBLIC_SUPABASE_URL,
    config.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      db: { schema: config.SUPABASE_DB_SCHEMA },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Server Component render: read-only cookies. proxy.ts refreshes
            // the session on the next protected request.
          }
        },
      },
    },
  );
}

/**
 * Allowlist source of truth: `MILIFE_ALLOWED_EMAILS` when set, otherwise the
 * `milife.allowed_emails` table through the service-role client (the table has
 * no RLS policy on purpose). Both empty or unreachable → empty list → nobody
 * signs in.
 */
export async function loadAllowedEmails(): Promise<readonly string[]> {
  return resolveAllowedEmails({
    envRaw: process.env.MILIFE_ALLOWED_EMAILS,
    loadFromTable: async () => {
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin.from("allowed_emails").select("email");
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => String(row.email));
    },
  });
}

/**
 * The signed-in owner, or null. Validates the JWT with Supabase (`getUser`,
 * never `getSession` alone) and re-checks the allowlist on every call so
 * removing an email locks the account out immediately.
 */
export const getSession = cache(async (): Promise<AuthUser | null> => {
  const supabase = await createServerAuthClient();
  const { data, error } = await supabase.auth.getUser();
  const email = data.user?.email;
  if (error || !data.user || !email) return null;

  const allowlist = await loadAllowedEmails();
  if (!isEmailAllowed(email, allowlist)) return null;

  return {
    id: data.user.id,
    email: normalizeEmail(email) ?? email,
    role: "admin",
  };
});

export async function requireUser(): Promise<AuthUser> {
  const user = await getSession();
  if (!user) {
    throw new UnauthorizedError("UNAUTHORIZED");
  }
  return user;
}

export async function requireRole(...roles: AuthUser["role"][]): Promise<AuthUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) {
    throw new ForbiddenError("FORBIDDEN");
  }
  return user;
}

/**
 * Send the magic link. The allowlist is checked before the provider is called;
 * the callback URL points at `/auth/callback` on this request's origin.
 */
export async function sendMagicLink(
  email: unknown,
  nextPath = DEFAULT_AFTER_LOGIN,
): Promise<MagicLinkResult> {
  const [headerList, client, allowlist] = await Promise.all([
    headers(),
    createServerAuthClient(),
    loadAllowedEmails(),
  ]);

  const origin =
    resolveOrigin(headerList) ?? process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (!origin) return { ok: false, error: "misconfigured" };

  return requestMagicLink({
    email,
    origin,
    nextPath,
    allowlist,
    client,
  });
}

const EMAIL_OTP_TYPES: readonly EmailOtpType[] = [
  "magiclink",
  "email",
  "signup",
  "invite",
  "recovery",
  "email_change",
];

function isEmailOtpType(value: string | null): value is EmailOtpType {
  return value !== null && EMAIL_OTP_TYPES.includes(value as EmailOtpType);
}

export type MagicLinkCallbackResult =
  | { ok: true; userId: string }
  | { ok: false; error: "invalid_link" | "not_allowed"; retryable?: boolean };

/**
 * Supabase `/auth/v1/verify` rate limiting (429 `over_request_rate_limit`)
 * looks like any other failed verification to the user, but the caller can
 * back off instead of treating it as a dead link.
 */
function isRateLimitError(error: { status?: number; code?: string }): boolean {
  return error.status === 429 || error.code === "over_request_rate_limit";
}

/**
 * Finish the magic-link sign-in from `/auth/callback`: exchange the PKCE code
 * (or verify the token hash), then enforce the allowlist. An authenticated
 * user outside the allowlist is signed straight back out.
 */
export async function completeMagicLinkSignIn(params: {
  code: string | null;
  tokenHash: string | null;
  type: string | null;
}): Promise<MagicLinkCallbackResult> {
  const supabase = await createServerAuthClient();
  let authError: { message: string; status?: number; code?: string } | null = null;

  if (params.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(params.code);
    authError = error;
  } else if (params.tokenHash && isEmailOtpType(params.type)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: params.tokenHash,
      type: params.type,
    });
    authError = error;
  } else {
    return { ok: false, error: "invalid_link" };
  }

  if (authError) {
    // Status/code only: enough to tell a rate limit from a dead token in CI
    // logs without echoing the token hash or the email.
    console.warn(
      "[auth/callback] magic-link verification failed",
      JSON.stringify({ status: authError.status ?? null, code: authError.code ?? null }),
    );
    if (isRateLimitError(authError)) {
      return { ok: false, error: "invalid_link", retryable: true };
    }
    return { ok: false, error: "invalid_link" };
  }

  const { data, error } = await supabase.auth.getUser();
  const email = data.user?.email;
  if (error || !data.user || !email) return { ok: false, error: "invalid_link" };

  const allowlist = await loadAllowedEmails();
  if (!isEmailAllowed(email, allowlist)) {
    await supabase.auth.signOut();
    return { ok: false, error: "not_allowed" };
  }

  return { ok: true, userId: data.user.id };
}
