import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { signInWithMagicLink, VISUAL_QA_EMAIL } from "./helpers/session";
import { seedVisualQaFixture, withVisualQaLock } from "./helpers/visual-qa-fixture";

const EVIDENCE_DIR = resolve(process.cwd(), "docs/evidence/visual-qa");
const TEXT_DUMP_DIR = process.env.VISUAL_QA_TEXT_DIR;

const VIEWPORTS = [
  { key: "desktop-1440", width: 1440, height: 1024 },
  { key: "mobile-390", width: 390, height: 844 },
] as const;

const ROUTES = [
  { slug: "today", path: "/" },
  { slug: "inbox", path: "/inbox" },
  { slug: "tarefas", path: "/tarefas" },
  { slug: "ideias", path: "/ideias" },
  { slug: "areas", path: "/areas" },
  { slug: "habilidades", path: "/habilidades" },
  { slug: "planos", path: "/planos" },
  { slug: "revisao", path: "/revisao" },
  { slug: "ia", path: "/ia" },
  { slug: "insights", path: "/insights" },
] as const;

// Stitch copy is pt-BR; pin the locale so screenshots match the reference.
test.use({ locale: "pt-BR" });

test.describe("Visual QA — 1440 + 390 against the golden seed", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "screenshots come from chromium",
  );

  test.beforeAll(async () => {
    await withVisualQaLock(async () => {
      await seedVisualQaFixture();
    });
    await mkdir(EVIDENCE_DIR, { recursive: true });
    if (TEXT_DUMP_DIR) await mkdir(TEXT_DUMP_DIR, { recursive: true });
  });

  test("captures 10 routes at 1440 and 390 without horizontal overflow", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(240_000);
    await signInWithMagicLink(page, baseURL, "/app", VISUAL_QA_EMAIL);

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      for (const route of ROUTES) {
        await page.goto(route.path, { waitUntil: "load" });
        await page.waitForSelector("[data-app-shell]", { state: "visible" });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForLoadState("networkidle");
        // Let client transitions / charts settle before the screenshot.
        await page.waitForTimeout(350);

        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(
          overflow,
          `horizontal overflow on ${route.path} @ ${viewport.key}`,
        ).toBeLessThanOrEqual(1);

        await page.screenshot({
          path: resolve(EVIDENCE_DIR, `${route.slug}-${viewport.key}.png`),
          fullPage: true,
        });

        if (TEXT_DUMP_DIR) {
          const dump = await page.evaluate(() => {
            const colors = new Set<string>();
            const props = [
              "color",
              "backgroundColor",
              "borderTopColor",
              "borderBottomColor",
              "borderLeftColor",
              "borderRightColor",
            ] as const;
            for (const element of document.querySelectorAll("body *")) {
              const style = getComputedStyle(element);
              for (const prop of props) colors.add(`${prop}:${style[prop]}`);
            }
            return {
              url: location.pathname,
              lang: document.documentElement.lang,
              bodyFont: getComputedStyle(document.body).fontFamily,
              bodyBackground: getComputedStyle(document.body).backgroundColor,
              text: document.body.innerText,
              colors: [...colors].sort(),
            };
          });
          await writeFile(
            resolve(TEXT_DUMP_DIR, `${route.slug}-${viewport.key}.json`),
            JSON.stringify(dump, null, 2),
          );
        }
      }
    }
  });
});
