import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const DOMAIN_DIR = join(ROOT, "src/lib/domain");

function domainSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...domainSourceFiles(full));
    } else if (entry.endsWith(".ts") && !entry.endsWith(".test.ts")) {
      files.push(full);
    }
  }
  return files;
}

function importedSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const patterns = [
    /^\s*(?:import|export)\s[^;]*?from\s+["']([^"']+)["']/gm,
    /^\s*import\s+["']([^"']+)["']/gm,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (specifier) specifiers.push(specifier);
    }
  }
  return specifiers;
}

function isAllowedDomainImport(specifier: string): boolean {
  return specifier === "zod" || specifier.startsWith("./") || specifier.startsWith("../");
}

describe("domain dependency boundary", () => {
  it("fails if src/lib/domain imports supabase, next/*, react or any non-domain package", () => {
    const files = domainSourceFiles(DOMAIN_DIR);
    expect(files.length).toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const file of files) {
      for (const specifier of importedSpecifiers(readFileSync(file, "utf8"))) {
        if (!isAllowedDomainImport(specifier)) {
          offenders.push(`${relative(ROOT, file)} -> ${specifier}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it("scanner catches the forbidden layer imports when they exist", () => {
    const sample = [
      'import { createClient } from "@supabase/supabase-js";',
      'import { NextResponse } from "next/server";',
      'import { useState } from "react";',
      'import { z } from "zod";',
      'import type { Id } from "./kernel";',
    ].join("\n");

    const offenders = importedSpecifiers(sample).filter(
      (specifier) => !isAllowedDomainImport(specifier),
    );

    expect(offenders).toEqual(["@supabase/supabase-js", "next/server", "react"]);
  });
});
