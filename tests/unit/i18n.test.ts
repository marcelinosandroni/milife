import { beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n/actions";
import {
  isLocale,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  LOCALES,
  matchAcceptLanguage,
  messagesFor,
  resolveLocale,
  type TranslationKey,
  t,
} from "@/lib/i18n/dictionary";
import { en } from "@/lib/i18n/en";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatLongDate,
  formatNumber,
  formatPercent,
  TIME_ZONE,
} from "@/lib/i18n/formatters";
import { pt } from "@/lib/i18n/pt";
import { getLocale } from "@/lib/i18n/server";

const mocks = vi.hoisted(() => ({
  cookieValue: undefined as string | undefined,
  setCookie: vi.fn(),
  acceptLanguage: undefined as string | undefined,
  revalidatePath: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: vi.fn((name: string) =>
      name === LOCALE_COOKIE && mocks.cookieValue !== undefined
        ? { name, value: mocks.cookieValue }
        : undefined,
    ),
    set: mocks.setCookie,
  })),
  headers: vi.fn(
    async () =>
      new Headers(
        mocks.acceptLanguage ? { "accept-language": mocks.acceptLanguage } : {},
      ),
  ),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

beforeEach(() => {
  mocks.cookieValue = undefined;
  mocks.acceptLanguage = undefined;
  mocks.setCookie.mockClear();
  mocks.revalidatePath.mockClear();
});

describe("dictionary parity", () => {
  const ptKeys = Object.keys(pt);
  const enKeys = Object.keys(en);

  it("declares exactly the same key set in pt-BR and en-US", () => {
    expect([...enKeys].sort()).toEqual([...ptKeys].sort());
    expect(new Set(ptKeys).size).toBe(ptKeys.length);
  });

  it("ships a non-empty string for every key in both locales", () => {
    for (const locale of LOCALES) {
      const messages = messagesFor(locale);
      for (const key of ptKeys) {
        expect(
          messages[key as TranslationKey]?.trim().length,
          `${locale} is missing text for ${key}`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it("translates the same key to different copy when the word differs", () => {
    expect(t("pt-BR", "nav.today")).toBe("Hoje");
    expect(t("en-US", "nav.today")).toBe("Today");
    expect(t("pt-BR", "nav.tasks")).toBe("Tarefas");
    expect(t("en-US", "nav.tasks")).toBe("Tasks");
  });
});

describe("locale resolution", () => {
  it("recognises only the two supported locales", () => {
    expect(isLocale("pt-BR")).toBe(true);
    expect(isLocale("en-US")).toBe(true);
    expect(isLocale("pt")).toBe(false);
    expect(isLocale("fr-FR")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it("prefers a valid cookie over Accept-Language", () => {
    expect(resolveLocale({ cookie: "en-US", acceptLanguage: "pt-BR,pt;q=0.9" })).toBe(
      "en-US",
    );
  });

  it("ignores an unsupported cookie and falls back to Accept-Language", () => {
    expect(resolveLocale({ cookie: "fr-FR", acceptLanguage: "en-US,en;q=0.9" })).toBe(
      "en-US",
    );
  });

  it("defaults to pt-BR when neither source names a supported language", () => {
    expect(resolveLocale({})).toBe("pt-BR");
    expect(resolveLocale({ cookie: "de-DE", acceptLanguage: "fr-FR,fr;q=0.9" })).toBe(
      "pt-BR",
    );
  });

  it.each([
    ["en-US,en;q=0.9", "en-US"],
    ["pt-BR,pt;q=0.9,en;q=0.8", "pt-BR"],
    ["pt", "pt-BR"],
    ["pt-PT", "pt-BR"],
    ["en", "en-US"],
    ["EN-us", "en-US"],
    ["fr-FR,fr;q=0.9,en;q=0.8", "en-US"],
    ["fr;q=1.0,en;q=0.5,pt-BR;q=0.7", "pt-BR"],
    ["en;q=0.4,pt;q=0.9", "pt-BR"],
    ["en;q=0,pt;q=0.5", "pt-BR"],
    ["de-DE", null],
    ["*", null],
    ["en-US;q=0", null],
    ["en;q=abc", null],
    ["", null],
  ] as const)("maps Accept-Language %j to %s", (header, expected) => {
    expect(matchAcceptLanguage(header)).toBe(expected);
  });
});

describe("getLocale on the server", () => {
  it("reads the language from the milife.locale cookie", async () => {
    mocks.cookieValue = "en-US";
    mocks.acceptLanguage = "pt-BR,pt;q=0.9";
    await expect(getLocale()).resolves.toBe("en-US");
  });

  it("uses Accept-Language when the cookie is absent", async () => {
    mocks.acceptLanguage = "en-US,en;q=0.9,pt;q=0.8";
    await expect(getLocale()).resolves.toBe("en-US");
  });

  it("ignores an invalid cookie value", async () => {
    mocks.cookieValue = "fr-FR";
    mocks.acceptLanguage = "en";
    await expect(getLocale()).resolves.toBe("en-US");
  });

  it("defaults to pt-BR when the request carries neither source", async () => {
    await expect(getLocale()).resolves.toBe("pt-BR");
  });
});

describe("setLocale server action", () => {
  it("writes milife.locale for one year and revalidates the shell", async () => {
    await setLocale("en-US");

    expect(mocks.setCookie).toHaveBeenCalledTimes(1);
    expect(mocks.setCookie).toHaveBeenCalledWith(LOCALE_COOKIE, "en-US", {
      path: "/",
      maxAge: LOCALE_COOKIE_MAX_AGE,
      sameSite: "lax",
      httpOnly: false,
      secure: false,
    });
    expect(LOCALE_COOKIE).toBe("milife.locale");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("rejects a locale it does not support without touching the cookie", async () => {
    await expect(setLocale("fr-FR" as never)).rejects.toThrow(RangeError);
    expect(mocks.setCookie).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("Intl formatters", () => {
  // 01:30 UTC on Dec 21 is still 22:30 on Dec 20 in São Paulo.
  const instant = new Date("2026-12-21T01:30:00Z");

  it("pins display time to America/Sao_Paulo", () => {
    expect(TIME_ZONE).toBe("America/Sao_Paulo");
  });

  it("formats a date-only string as the same calendar day in both locales", () => {
    expect(formatDate("2026-12-20", "pt-BR")).toBe("20/12/2026");
    expect(formatDate("2026-12-20", "en-US")).toBe("12/20/2026");
  });

  it("formats an instant in São Paulo time, not UTC", () => {
    expect(formatDate(instant, "pt-BR")).toBe("20/12/2026");
    expect(formatDate(instant, "en-US")).toBe("12/20/2026");
  });

  it("formats date and time per locale in São Paulo time", () => {
    expect(formatDateTime(instant, "pt-BR")).toBe("20/12/2026, 22:30");
    expect(formatDateTime(instant, "en-US")).toBe("12/20/2026, 10:30 PM");
  });

  it("formats compact day and month for card meta", () => {
    expect(formatDayMonth(new Date("2026-12-14T12:00:00Z"), "pt-BR")).toBe("14 dez");
    expect(formatDayMonth(new Date("2026-12-14T12:00:00Z"), "en-US")).toBe("Dec 14");
  });

  it("formats long dates per locale", () => {
    expect(formatLongDate("2026-12-20", "pt-BR")).toBe("20 de dezembro de 2026");
    expect(formatLongDate("2026-12-20", "en-US")).toBe("December 20, 2026");
  });

  it("formats numbers with locale grouping and decimal separators", () => {
    expect(formatNumber(1234567.89, "pt-BR")).toBe("1.234.567,89");
    expect(formatNumber(1234567.89, "en-US")).toBe("1,234,567.89");
  });

  it("formats percentages per locale", () => {
    expect(formatPercent(0.842, "pt-BR")).toBe("84,2%");
    expect(formatPercent(0.842, "en-US")).toBe("84.2%");
  });

  it("formats currency per locale and keeps BRL as the default", () => {
    expect(formatCurrency(1234.56, "pt-BR")).toBe("R$\u00a01.234,56");
    expect(formatCurrency(1234.56, "en-US")).toBe("R$1,234.56");
    expect(formatCurrency(1234.56, "en-US", "USD")).toBe("$1,234.56");
    expect(formatCurrency(1234.56, "pt-BR", "USD")).toBe("US$\u00a01.234,56");
  });

  it("rejects invalid dates instead of rendering Invalid Date", () => {
    expect(() => formatDate("2026-02-31", "pt-BR")).toThrow(RangeError);
    expect(() => formatDate("not-a-date", "pt-BR")).toThrow(RangeError);
    expect(() => formatDate(new Date("nope"), "pt-BR")).toThrow(RangeError);
  });
});
