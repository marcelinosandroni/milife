import { describe, expect, it } from "vitest";
import { REDACTED, scrubText, summarizeResult } from "@/lib/mcp/audit";
import { canonicalJson, hashPayload } from "@/lib/mcp/idempotency";

describe("mcp write audit helpers", () => {
  it("scrubs bearer credentials and MCP tokens from free text", () => {
    const scrubbed = scrubText(
      "Authorization: Bearer abc.def.ghi token mlf_abcdefghijklmnop and mm_abcdefghijkl",
    );
    expect(scrubbed).not.toContain("abc.def.ghi");
    expect(scrubbed).not.toContain("mlf_abcdefghijklmnop");
    expect(scrubbed).not.toContain("mm_abcdefghijkl");
    expect(scrubbed).toContain(REDACTED);
  });

  it("redacts sensitive keys and keeps the result summary small", () => {
    const summary = summarizeResult({
      ok: true,
      inboxItemId: "item-1",
      token: "mlf_abcdefghijklmnop",
      nested: { authorization: "Bearer top-secret-value", note: "plain" },
      items: Array.from({ length: 30 }, (_, index) => ({
        index,
        text: "x".repeat(100),
      })),
    });
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain("mlf_abcdefghijklmnop");
    expect(serialized).not.toContain("top-secret-value");
    expect(summary.ok).toBe(true);
    expect(summary.token).toBe(REDACTED);
    expect(summary.nested).toEqual({
      authorization: REDACTED,
      note: "plain",
    });
    expect(serialized.length).toBeLessThanOrEqual(1600);
    expect(summary._truncated).toEqual(expect.stringContaining("OMITTED"));
    expect(summary.items).toEqual(expect.stringContaining("OMITTED"));
  });

  it("handles null, primitives and depth limits", () => {
    expect(summarizeResult(null)).toEqual({});
    expect(summarizeResult(undefined)).toEqual({});
    expect(summarizeResult("hello")).toEqual({ value: "hello" });
    let deep: unknown = "leaf";
    for (let i = 0; i < 10; i += 1) deep = { next: deep };
    expect(JSON.stringify(summarizeResult(deep))).toContain("TRUNCATED_DEPTH");
  });

  it("hashes canonical args independent of key order", () => {
    expect(canonicalJson({ b: { d: 1, c: 2 }, a: 3 })).toBe(
      canonicalJson({ a: 3, b: { c: 2, d: 1 } }),
    );
    const first = hashPayload({ area_slug: "estudos", title: "Ideia" });
    const second = hashPayload({ title: "Ideia", area_slug: "estudos" });
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(first).toBe(second);
    expect(hashPayload({ title: "Outra", area_slug: "estudos" })).not.toBe(first);
  });
});
