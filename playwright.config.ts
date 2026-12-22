import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { E2E_EMAILS } from "./tests/e2e/helpers/session";
import { loadEnvFile } from "./tests/support/env-file.ts";

// Load `.env.local` so local E2E can mint a Supabase session; CI already has
// these variables in the job env and existing values win.
loadEnvFile(resolve(process.cwd(), ".env.local"));

/**
 * E2E runs against the PRODUCTION BUILD by default.
 *
 * `next dev` does not minify, does not run the same render path, and hides
 * bugs that only appear after the build. A green E2E against dev is not proof
 * the build works.
 *
 * Override for a fast inner loop:
 *   E2E_TARGET=dev npm run test:e2e
 */
const target = process.env.E2E_TARGET === "dev" ? "dev" : "build";
const port = Number(process.env.E2E_PORT ?? process.env.PORT ?? 3000);
const baseURL = `http://localhost:${port}`;

const serverEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  ),
);
// Deterministic allowlist for the E2E server: only the dedicated identities can
// sign in, so the "not allowed" path is testable without touching real data.
// Every suite gets its own identity so seeded rows never collide.
serverEnv.MILIFE_ALLOWED_EMAILS = [...E2E_EMAILS].join(",");

export default defineConfig({
  testDir: "./tests/e2e",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  // Server Actions hit the remote Supabase project; on a 2-vCPU box running both
  // browser projects that round trip can exceed the 5s default. Deadlines (not
  // sleeps) stay generous so the assertions still fail fast on a real bug.
  // Remote Supabase + 2-vCPU runners: multi-step specs (today, golden flow)
  // need well over the 30s default; failures still surface via assertions.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    // Cold `/` renders /tarefas + Supabase round trips; a fresh tab's first
    // navigation can exceed the default 30s on a loaded runner.
    navigationTimeout: 60_000,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
  ],
  webServer: {
    command:
      target === "build"
        ? `npm run build && npx next start -p ${port}`
        : `npm run dev -p ${port}`,
    url: baseURL,
    env: serverEnv,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
