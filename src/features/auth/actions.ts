"use server";

import { sendMagicLink } from "@/shared/server/auth";
import { MagicLinkRequestSchema } from "@/shared/server/magic-link";
import { safeNextPath } from "@/shared/server/route-guard";

export type LoginActionError = "invalid_email" | "not_allowed" | "send_failed";

export type LoginActionState =
  | { status: "idle" }
  | { status: "sent" }
  | { status: "error"; error: LoginActionError };

/**
 * Public endpoint: validate with Zod first, then let the server-side use case
 * apply the allowlist before Supabase is asked to send anything.
 */
export async function requestMagicLinkAction(
  _prev: LoginActionState,
  formData: FormData,
): Promise<LoginActionState> {
  const parsed = MagicLinkRequestSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { status: "error", error: "invalid_email" };
  }

  const nextPath = safeNextPath(
    typeof formData.get("next") === "string" ? (formData.get("next") as string) : null,
  );

  const result = await sendMagicLink(parsed.data.email, nextPath);
  if (result.ok) return { status: "sent" };

  if (result.error === "not_allowed") {
    return { status: "error", error: "not_allowed" };
  }
  return { status: "error", error: "send_failed" };
}
