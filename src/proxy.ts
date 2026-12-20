import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import {
  isProtectedPath,
  LOGIN_PATH,
  loginPathFor,
  safeNextPath,
} from "@/shared/server/route-guard";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Network boundary. NOT a security boundary — see SDD/stacks/next.md §7.
 * Real authorization lives in the data layer (actions and queries), closest to
 * the database. This file exists for the cheap rejections, the session cookie
 * refresh, and the headers.
 *
 * Next.js 16 renamed `middleware.ts` to `proxy.ts`. A file named
 * `middleware.ts` is silently ignored at build time.
 */

/** Applied to EVERY response. Extracted so no branch can accidentally skip it. */
function withSecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return response;
}

/** Supabase SSR session cookie: `sb-<ref>-auth-token` plus `.N` chunks. */
const AUTH_COOKIE_PATTERN = /^sb-.+-auth-token(\.\d+)?$/;

function hasSessionCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some(({ name, value }) => AUTH_COOKIE_PATTERN.test(name) && value.length > 0);
}

interface SessionProbe {
  userId: string | null;
  response: NextResponse;
}

async function probeSession(
  request: NextRequest,
  requestHeaders: Headers,
): Promise<SessionProbe> {
  let response = NextResponse.next({ request: { headers: requestHeaders } });

  try {
    const config = parseSupabaseEnv();
    const supabase = createServerClient(
      config.NEXT_PUBLIC_SUPABASE_URL,
      config.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        db: { schema: config.SUPABASE_DB_SCHEMA },
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            for (const { name, value } of cookiesToSet) {
              request.cookies.set(name, value);
            }
            const headers = new Headers(requestHeaders);
            const cookies = request.cookies.getAll();
            if (cookies.length > 0) {
              headers.set(
                "cookie",
                cookies.map(({ name, value }) => `${name}=${value}`).join("; "),
              );
            }
            response = NextResponse.next({ request: { headers } });
            for (const { name, value, options } of cookiesToSet) {
              response.cookies.set(name, value, options);
            }
          },
        },
      },
    );

    const { data, error } = await supabase.auth.getUser();
    return { userId: error ? null : (data.user?.id ?? null), response };
  } catch {
    // Missing/invalid Supabase env or unreachable provider: fail closed.
    return { userId: null, response };
  }
}

function redirectWithCookies(target: URL, source: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(target);
  for (const cookie of source.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  return redirect;
}

export async function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);

  // Defense in depth against CVE-2025-29927: a forged `x-middleware-subrequest`
  // made older Next versions skip this function entirely. Strip it so nothing
  // downstream can read a value that looks trusted.
  requestHeaders.delete("x-middleware-subrequest");
  requestHeaders.set("x-request-id", crypto.randomUUID());

  const { pathname, search } = request.nextUrl;
  const guarded = isProtectedPath(pathname);
  const isLogin = pathname === LOGIN_PATH;

  if (!guarded && !isLogin) {
    return withSecurityHeaders(
      NextResponse.next({ request: { headers: requestHeaders } }),
    );
  }

  // No session cookie → nobody to validate. Skip the provider round-trip.
  const probe: SessionProbe = hasSessionCookie(request)
    ? await probeSession(request, requestHeaders)
    : {
        userId: null,
        response: NextResponse.next({ request: { headers: requestHeaders } }),
      };

  if (guarded && !probe.userId) {
    const target = new URL(loginPathFor(pathname, search), request.url);
    return withSecurityHeaders(redirectWithCookies(target, probe.response));
  }

  if (isLogin && probe.userId) {
    const next = safeNextPath(request.nextUrl.searchParams.get("next"));
    const target = new URL(next, request.url);
    return withSecurityHeaders(redirectWithCookies(target, probe.response));
  }

  return withSecurityHeaders(probe.response);
}

export const config = {
  matcher: ["/((?!_next|api|favicon.ico|.*\\..*).*)"],
};
