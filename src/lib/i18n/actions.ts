"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import {
  isLocale,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  type Locale,
} from "./dictionary";

/**
 * Server Action that remembers the visitor's language in `milife.locale`.
 *
 * The argument arrives over HTTP, so it is validated even though the type says
 * `Locale`: the type disappears at runtime and a forged POST is still a POST.
 * `revalidatePath` re-renders the shell so every server component picks up the
 * new language on the same request cycle.
 */
export async function setLocale(locale: Locale): Promise<void> {
  if (!isLocale(locale)) {
    throw new RangeError(`Unsupported locale: ${String(locale)}`);
  }

  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: LOCALE_COOKIE_MAX_AGE,
    sameSite: "lax",
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
  });

  revalidatePath("/", "layout");
}
