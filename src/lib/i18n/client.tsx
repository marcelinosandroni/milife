"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useTransition,
} from "react";

import { setLocale } from "./actions";
import {
  DEFAULT_LOCALE,
  LOCALES,
  type Locale,
  type TranslationKey,
  t as translate,
} from "./dictionary";

export type Translator = (key: TranslationKey) => string;

interface LocaleContextValue {
  locale: Locale;
  t: Translator;
}

const DEFAULT_CONTEXT: LocaleContextValue = {
  locale: DEFAULT_LOCALE,
  t: (key) => translate(DEFAULT_LOCALE, key),
};

const LocaleContext = createContext<LocaleContextValue>(DEFAULT_CONTEXT);

/**
 * Hands the server-resolved locale to client components. The provider takes
 * the value as a prop — it never fetches or guesses a language — so a client
 * subtree starts in the same language the server rendered it in.
 */
export function LocaleProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const value = useMemo<LocaleContextValue>(
    () => ({ locale, t: (key) => translate(locale, key) }),
    [locale],
  );

  // The root layout ships `lang="pt-BR"` because it cannot read the locale
  // cookie (cacheComponents). Once the signed-in shell knows the real locale,
  // mirror it onto <html> so screen readers and spellcheck stop announcing
  // English copy with a Portuguese voice.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext).locale;
}

export function useT(): Translator {
  return useContext(LocaleContext).t;
}

/**
 * PT/EN toggle. Writes the cookie through the `setLocale` Server Action and
 * refreshes the server components so the new language lands immediately.
 * Render it inside a `LocaleProvider` (the app shell owns that).
 */
export function LocaleSwitcher() {
  const locale = useLocale();
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(next: Locale) {
    if (next === locale || pending) return;
    startTransition(async () => {
      await setLocale(next);
      router.refresh();
    });
  }

  return (
    <fieldset className="m-0 flex items-center gap-1 border-0 p-0">
      <legend className="sr-only">{t("shell.locale")}</legend>
      {LOCALES.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => choose(option)}
          aria-pressed={option === locale}
          aria-label={option === "pt-BR" ? t("shell.localePt") : t("shell.localeEn")}
          disabled={pending}
          className="label-mono tap-target px-2 text-text-secondary transition-colors hover:text-primary aria-pressed:text-primary"
        >
          {option === "pt-BR" ? "PT" : "EN"}
        </button>
      ))}
    </fieldset>
  );
}
