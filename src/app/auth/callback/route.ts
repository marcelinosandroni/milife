import { type NextRequest, NextResponse } from "next/server";
import { completeMagicLinkSignIn } from "@/shared/server/auth";
import { LOGIN_PATH, safeNextPath } from "@/shared/server/route-guard";

/**
 * Magic-link landing. Supabase redirects here with `?code=` (PKCE) or
 * `?token_hash=&type=`; either path ends in an allowlist check before the
 * session cookie is kept.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;

  const result = await completeMagicLinkSignIn({
    code: searchParams.get("code"),
    tokenHash: searchParams.get("token_hash"),
    type: searchParams.get("type"),
  });

  if (!result.ok) {
    const loginUrl = new URL(LOGIN_PATH, request.url);
    loginUrl.searchParams.set("error", result.error);
    if (result.retryable) loginUrl.searchParams.set("retry", "rate_limit");
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.redirect(
    new URL(safeNextPath(searchParams.get("next")), request.url),
  );
}
