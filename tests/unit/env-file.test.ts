import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadEnvFile } from "../support/env-file";

const dirs: string[] = [];

async function tempEnv(contents: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "milife-env-"));
  dirs.push(dir);
  const file = join(dir, ".env.local");
  await writeFile(file, contents, "utf8");
  return file;
}

afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("loadEnvFile", () => {
  it("returns 0 when the file is absent", () => {
    expect(loadEnvFile(join(tmpdir(), "milife-does-not-exist.env"), {})).toBe(0);
  });

  it("applies KEY=VALUE pairs, strips quotes and skips comments and blank lines", async () => {
    const file = await tempEnv(
      [
        "# comment",
        "",
        'A="quoted value"',
        "B='single'",
        "C=plain",
        "  # indented comment",
      ].join("\n"),
    );
    const target: Record<string, string | undefined> = {};
    expect(loadEnvFile(file, target)).toBe(3);
    expect(target).toEqual({ A: "quoted value", B: "single", C: "plain" });
  });

  it("never overrides a variable that is already set (CI secrets win)", async () => {
    const file = await tempEnv("EXISTING=from-file\nNEW=from-file\n");
    const target: Record<string, string | undefined> = { EXISTING: "from-ci" };
    expect(loadEnvFile(file, target)).toBe(1);
    expect(target).toEqual({ EXISTING: "from-ci", NEW: "from-file" });
  });
});
