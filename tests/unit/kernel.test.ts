import { describe, expect, it } from "vitest";
import {
  addDays,
  diffCalendarDays,
  endOfWeek,
  err,
  isCalendarDate,
  ok,
  TIME_ZONE,
  toCalendarDate,
} from "@/lib/domain/kernel";

describe("calendar dates in São Paulo time", () => {
  it("keeps the São Paulo calendar day for late-night UTC instants", () => {
    expect(TIME_ZONE).toBe("America/Sao_Paulo");
    expect(toCalendarDate(new Date("2026-12-21T02:30:00.000Z"))).toBe("2026-12-20");
    expect(toCalendarDate(new Date("2026-12-21T03:00:00.000Z"))).toBe("2026-12-21");
    expect(toCalendarDate(new Date("2026-12-20T23:59:59-03:00"))).toBe("2026-12-20");
  });

  it("rejects an invalid instant", () => {
    expect(() => toCalendarDate(new Date("not-a-date"))).toThrow(RangeError);
  });

  it("recognises only real YYYY-MM-DD calendar days", () => {
    expect(isCalendarDate("2026-12-20")).toBe(true);
    expect(isCalendarDate("2028-02-29")).toBe(true);
    expect(isCalendarDate("2026-02-29")).toBe(false);
    expect(isCalendarDate("2026-02-30")).toBe(false);
    expect(isCalendarDate("2026-13-01")).toBe(false);
    expect(isCalendarDate("20-12-2026")).toBe(false);
    expect(isCalendarDate("2026-12-20T00:00:00Z")).toBe(false);
  });

  it("adds days across month, year and leap boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-12-20", 0)).toBe("2026-12-20");
  });

  it("rejects non-integer day offsets and invalid dates", () => {
    expect(() => addDays("2026-12-20", 1.5)).toThrow(RangeError);
    expect(() => addDays("2026-02-30", 1)).toThrow(RangeError);
    expect(() => diffCalendarDays("2026-02-30", "2026-03-01")).toThrow(RangeError);
  });

  it("counts whole days between calendar dates", () => {
    expect(diffCalendarDays("2026-12-09", "2026-12-20")).toBe(11);
    expect(diffCalendarDays("2026-12-20", "2026-12-09")).toBe(-11);
    expect(diffCalendarDays("2026-12-20", "2026-12-20")).toBe(0);
    expect(diffCalendarDays("2025-12-30", "2026-01-02")).toBe(3);
  });

  it("closes the ISO week on Sunday", () => {
    expect(endOfWeek("2026-12-16")).toBe("2026-12-20"); // Wednesday → Sunday
    expect(endOfWeek("2026-12-20")).toBe("2026-12-20"); // Sunday stays
    expect(endOfWeek("2026-12-21")).toBe("2026-12-27"); // Monday → next Sunday
  });
});

describe("Result helpers", () => {
  it("wraps values and errors in discriminated results", () => {
    expect(ok(7)).toEqual({ ok: true, value: 7 });
    expect(err("nope")).toEqual({ ok: false, error: "nope" });
  });
});
