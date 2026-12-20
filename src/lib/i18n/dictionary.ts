import { en } from "./en";
import { pt } from "./pt";

/** Supported UI languages. pt-BR is the default and the key source of truth. */
export const LOCALES = ["pt-BR", "en-US"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "pt-BR";

/** Cookie the app reads and writes to remember the visitor's language. */
export const LOCALE_COOKIE = "milife.locale";

/** One year, in seconds — a language is a preference, not a session. */
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Every message key, derived from the pt-BR dictionary. */
export type TranslationKey = keyof typeof pt;

export type Messages = Record<TranslationKey, string>;

const DICTIONARIES: Record<Locale, Messages> = {
  "pt-BR": pt,
  "en-US": en,
};

export function isLocale(value: unknown): value is Locale {
  return value === "pt-BR" || value === "en-US";
}

export function messagesFor(locale: Locale): Messages {
  return DICTIONARIES[locale];
}

/** Translate one key. Missing keys are a type error, not a runtime fallback. */
export function t(locale: Locale, key: TranslationKey): string {
  return DICTIONARIES[locale][key];
}

/**
 * Maps an Accept-Language header to a supported locale, or null when the
 * visitor's preferences say nothing we speak.
 *
 * Fractions are honoured: `en;q=0.4,pt;q=0.9` picks pt-BR. A q=0 entry is an
 * explicit "no", not a weak yes, so it is dropped instead of matched. Unknown
 * tags (`fr`, `*`) are skipped and the next candidate is tried.
 */
export function matchAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;

  const candidates = header
    .split(",")
    .map((part, index) => {
      const [rawTag, ...rawParams] = part.split(";");
      const tag = (rawTag ?? "").trim().toLowerCase();
      const qParam = rawParams
        .map((param) => param.trim())
        .find((param) => param.toLowerCase().startsWith("q="));
      const parsedQ = qParam ? Number.parseFloat(qParam.slice(2)) : 1;
      const q = Number.isFinite(parsedQ) ? parsedQ : 0;
      return { tag, q, index };
    })
    .filter((entry) => entry.tag.length > 0 && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);

  for (const { tag } of candidates) {
    if (tag === "pt" || tag === "pt-br" || tag.startsWith("pt-")) return "pt-BR";
    if (tag === "en" || tag === "en-us" || tag.startsWith("en-")) return "en-US";
  }
  return null;
}

export interface LocaleSources {
  /** Raw value of the `milife.locale` cookie, if any. */
  cookie?: string | null;
  /** Raw `Accept-Language` request header, if any. */
  acceptLanguage?: string | null;
}

/**
 * Resolution order: valid `milife.locale` cookie → best supported
 * Accept-Language → pt-BR. An invalid cookie is ignored, never trusted and
 * never a hard failure — the visitor still gets a language they can read.
 */
export function resolveLocale({ cookie, acceptLanguage }: LocaleSources = {}): Locale {
  if (isLocale(cookie)) return cookie;
  return matchAcceptLanguage(acceptLanguage) ?? DEFAULT_LOCALE;
}
