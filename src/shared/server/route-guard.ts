/**
 * Pure route-guard rules shared by the proxy (fast redirect) and the auth
 * callback (post-login destination).
 */
export const LOGIN_PATH = "/login";
export const AUTH_CALLBACK_PATH = "/auth/callback";
export const DEFAULT_AFTER_LOGIN = "/";

/** Internal app area. The root (`/`) is the Hoje dashboard; `/landing` stays public. */
export const PROTECTED_PREFIXES = [
  "/",
  "/app",
  "/inbox",
  "/tarefas",
  "/ideias",
  "/areas",
  "/habilidades",
  "/planos",
  "/revisao",
  "/ia",
  "/insights",
  "/settings",
] as const;

export function isProtectedPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return PROTECTED_PREFIXES.some(
    (prefix) =>
      prefix !== "/" && (pathname === prefix || pathname.startsWith(`${prefix}/`)),
  );
}

/**
 * Only same-origin absolute paths survive as a post-login destination.
 * Anything else (`//evil.com`, `https://evil.com`, backslashes) falls back to
 * the app root — no open redirect through `?next=`.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next?.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return DEFAULT_AFTER_LOGIN;
  }
  return next;
}

/** `/login?next=%2Fapp` — keeps the requested path through the sign-in detour. */
export function loginPathFor(pathname: string, search = ""): string {
  const next = `${pathname}${search}`;
  if (!next) return LOGIN_PATH;
  return `${LOGIN_PATH}?${new URLSearchParams({ next }).toString()}`;
}
