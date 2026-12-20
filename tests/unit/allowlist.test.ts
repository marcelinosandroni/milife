import { describe, expect, it } from "vitest";
import {
  isEmailAllowed,
  normalizeEmail,
  parseAllowedEmails,
  resolveAllowedEmails,
} from "@/shared/server/allowlist";

describe("allowlist", () => {
  it("normalizes emails to trimmed lowercase", () => {
    expect(normalizeEmail("  Owner@Example.COM ")).toBe("owner@example.com");
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
  });

  it("parses comma and whitespace separated env lists", () => {
    expect(
      parseAllowedEmails(" Owner@Example.com, second@example.com  third@example.com "),
    ).toEqual(["owner@example.com", "second@example.com", "third@example.com"]);
  });

  it("drops malformed entries and dedupes", () => {
    expect(parseAllowedEmails("owner@example.com, nope, OWNER@example.com, @x")).toEqual([
      "owner@example.com",
    ]);
    expect(parseAllowedEmails(undefined)).toEqual([]);
    expect(parseAllowedEmails("   ")).toEqual([]);
  });

  it("allows only the exact allowlisted email, case-insensitively", () => {
    const allowlist = ["owner@example.com"];
    expect(isEmailAllowed("owner@example.com", allowlist)).toBe(true);
    expect(isEmailAllowed(" OWNER@example.COM ", allowlist)).toBe(true);
    expect(isEmailAllowed("intruder@example.com", allowlist)).toBe(false);
    expect(isEmailAllowed("owner@example.com.evil.com", allowlist)).toBe(false);
  });

  it("denies everyone when the allowlist is empty", () => {
    expect(isEmailAllowed("owner@example.com", [])).toBe(false);
  });

  it("prefers env over the table when env has valid emails", async () => {
    let called = false;
    const allowed = await resolveAllowedEmails({
      envRaw: "owner@example.com",
      loadFromTable: async () => {
        called = true;
        return ["table@example.com"];
      },
    });
    expect(allowed).toEqual(["owner@example.com"]);
    expect(called).toBe(false);
  });

  it("falls back to the allowed_emails table when env is empty", async () => {
    const allowed = await resolveAllowedEmails({
      envRaw: "",
      loadFromTable: async () => ["Owner@Example.com", "second@example.com"],
    });
    expect(allowed).toEqual(["owner@example.com", "second@example.com"]);
  });

  it("fails closed when the table lookup throws", async () => {
    const allowed = await resolveAllowedEmails({
      envRaw: undefined,
      loadFromTable: async () => {
        throw new Error("database unreachable");
      },
    });
    expect(allowed).toEqual([]);
  });
});
