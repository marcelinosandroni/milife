import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { loadEnvFile } from "./tests/support/env-file.ts";

// Same contract as playwright.config.ts: a local `.env.local` feeds the live
// Supabase suites, while values already in the environment (CI secrets) win.
loadEnvFile(resolve(process.cwd(), ".env.local"));

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.{ts,tsx}", "tests/integration/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["src/features/**/application/**", "src/features/**/domain/**"],
    },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
