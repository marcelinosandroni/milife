/**
 * Request origin resolution for magic-link redirects.
 *
 * Uses the proxy-forwarded host when present (Vercel), otherwise the Host
 * header. Local hosts default to http; everything else to https so a link
 * generated in production is never downgraded.
 */
export function resolveOrigin(headerBag: Pick<Headers, "get">): string | null {
  const forwardedHost = headerBag.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || headerBag.get("host")?.trim();
  if (!host) return null;

  const forwardedProto = headerBag.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto =
    forwardedProto ||
    (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) ? "http" : "https");
  if (proto !== "http" && proto !== "https") return null;

  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return null;
  }
}
