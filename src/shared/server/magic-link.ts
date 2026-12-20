import { z } from "zod";
import { EmailSchema, isEmailAllowed } from "./allowlist";

export type MagicLinkError =
  | "invalid_email"
  | "not_allowed"
  | "send_failed"
  | "misconfigured";

export type MagicLinkResult =
  | { ok: true; redirectTo: string }
  | { ok: false; error: MagicLinkError };

/** Narrow slice of the Supabase client this use case needs (injectable in tests). */
export interface MagicLinkAuthClient {
  auth: {
    signInWithOtp(input: {
      email: string;
      options: { emailRedirectTo: string };
    }): Promise<{ error: { message: string } | null }>;
  };
}

export const MagicLinkRequestSchema = z.object({ email: EmailSchema });

export interface RequestMagicLinkInput {
  email: unknown;
  origin: string;
  nextPath: string;
  allowlist: readonly string[];
  client: MagicLinkAuthClient;
}

/**
 * Allowlist gate BEFORE Supabase is asked to send anything: an email outside
 * the list never triggers an OTP, so it cannot even probe the provider.
 */
export async function requestMagicLink(
  input: RequestMagicLinkInput,
): Promise<MagicLinkResult> {
  const parsed = MagicLinkRequestSchema.safeParse({ email: input.email });
  if (!parsed.success) return { ok: false, error: "invalid_email" };

  if (!isEmailAllowed(parsed.data.email, input.allowlist)) {
    return { ok: false, error: "not_allowed" };
  }

  const callback = new URL("/auth/callback", input.origin);
  callback.searchParams.set("next", input.nextPath);
  const redirectTo = callback.toString();

  const { error } = await input.client.auth.signInWithOtp({
    email: parsed.data.email,
    options: { emailRedirectTo: redirectTo },
  });
  if (error) return { ok: false, error: "send_failed" };

  return { ok: true, redirectTo };
}
