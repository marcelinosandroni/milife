// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "@/lib/i18n/client";

beforeEach(() => {
  document.documentElement.lang = "pt-BR";
});

afterEach(() => {
  cleanup();
});

describe("LocaleProvider <html lang>", () => {
  it("mirrors the active locale onto the document element", () => {
    render(
      <LocaleProvider locale="en-US">
        <span>hello</span>
      </LocaleProvider>,
    );

    expect(document.documentElement.lang).toBe("en-US");
  });

  it("keeps pt-BR for the default locale", () => {
    render(
      <LocaleProvider locale="pt-BR">
        <span>olá</span>
      </LocaleProvider>,
    );

    expect(document.documentElement.lang).toBe("pt-BR");
  });
});
