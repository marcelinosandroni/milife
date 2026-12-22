import "server-only";

import { cookies, headers } from "next/headers";

import { LOCALE_COOKIE, type Locale, resolveLocale } from "./dictionary";

/**
 * The request's language, resolved on the server:
 * `milife.locale` cookie → `Accept-Language` → pt-BR.
 *
 * Both `cookies()` and `headers()` are async in Next 16. This module is
 * server-only by contract; client components read the locale through
 * `LocaleProvider` / `useLocale` instead.
 */
export async function getLocale(): Promise<Locale> {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);

  return resolveLocale({
    cookie: cookieStore.get(LOCALE_COOKIE)?.value,
    acceptLanguage: headerList.get("accept-language"),
  });
}
