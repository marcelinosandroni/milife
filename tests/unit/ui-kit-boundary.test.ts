import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const UI_DIR = join(ROOT, "src/shared/ui");
const BEHAVIORS_DIR = join(UI_DIR, "behaviors");

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...sourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith(".test.ts")) {
      files.push(full);
    }
  }
  return files;
}

describe("UI SDK isolation boundary", () => {
  it("only src/shared/ui/behaviors imports @ui-sdk/*", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(UI_DIR)) {
      if (file.startsWith(BEHAVIORS_DIR)) continue;
      if (/from\s+["']@ui-sdk\//.test(readFileSync(file, "utf8"))) {
        offenders.push(relative(ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("behaviors wraps the required primitives from the SDK", () => {
    const required: Record<string, string[]> = {
      "tabs.tsx": ["@ui-sdk/react/tabs"],
      "listbox.tsx": ["@ui-sdk/react/listbox"],
      "popup.tsx": ["@ui-sdk/react/dialog", "@ui-sdk/react/popover"],
      "command.tsx": ["@ui-sdk/react/command"],
      "progress.tsx": ["@ui-sdk/react/progress"],
      "toast.tsx": ["@ui-sdk/react/toast"],
      "virtual-list.tsx": ["createVirtualizer", "@ui-sdk/core"],
    };
    for (const [file, needles] of Object.entries(required)) {
      const source = readFileSync(join(BEHAVIORS_DIR, file), "utf8");
      for (const needle of needles) {
        expect(source, `${file} should reference ${needle}`).toContain(needle);
      }
    }
  });

  it("pins the SDK version in package.json", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.["@ui-sdk/core"]).toMatch(/^\d+\.\d+\.\d+/);
    expect(pkg.dependencies?.["@ui-sdk/react"]).toMatch(/^\d+\.\d+\.\d+/);
  });
});
