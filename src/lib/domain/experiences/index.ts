/**
 * Pure experience timeline rules: year range, open-ended current roles and
 * newest-first ordering. Only sibling domain modules — never I/O.
 */
import { err, type Id, ok, type Result } from "../kernel";

export const MIN_EXPERIENCE_YEAR = 1900;
export const MAX_EXPERIENCE_YEAR = 2100;

export interface Experience {
  id: Id;
  ownerId: Id;
  role: string;
  company: string;
  startYear: number;
  /** `null` means the role is still current. */
  endYear: number | null;
  impact: string;
  sort: number;
}

export interface NewExperience {
  id: Id;
  ownerId: Id;
  role: string;
  company: string;
  startYear: number;
  endYear?: number | null;
  impact?: string;
  sort?: number;
}

export type ExperienceError =
  | { code: "role_required" }
  | { code: "company_required" }
  | { code: "invalid_start_year"; startYear: number }
  | { code: "invalid_end_year"; endYear: number }
  | { code: "end_year_before_start_year"; startYear: number; endYear: number };

function isYear(value: number): boolean {
  return (
    Number.isInteger(value) &&
    value >= MIN_EXPERIENCE_YEAR &&
    value <= MAX_EXPERIENCE_YEAR
  );
}

export function isCurrentExperience(experience: Experience): boolean {
  return experience.endYear === null;
}

/** Builds an experience. `endYear: null` (or omitted) marks a current role. */
export function createExperience(
  input: NewExperience,
): Result<Experience, ExperienceError> {
  const role = input.role.trim();
  if (role.length === 0) {
    return err({ code: "role_required" });
  }
  const company = input.company.trim();
  if (company.length === 0) {
    return err({ code: "company_required" });
  }
  if (!isYear(input.startYear)) {
    return err({ code: "invalid_start_year", startYear: input.startYear });
  }
  const endYear = input.endYear ?? null;
  if (endYear !== null) {
    if (!isYear(endYear)) {
      return err({ code: "invalid_end_year", endYear });
    }
    if (endYear < input.startYear) {
      return err({
        code: "end_year_before_start_year",
        startYear: input.startYear,
        endYear,
      });
    }
  }
  return ok({
    id: input.id,
    ownerId: input.ownerId,
    role,
    company,
    startYear: input.startYear,
    endYear,
    impact: input.impact?.trim() || "",
    sort: input.sort ?? 0,
  });
}

/**
 * Timeline order: current roles first, then newest start year, then latest end
 * year, then manual sort, then id.
 */
export function compareTimeline(a: Experience, b: Experience): number {
  const aCurrent = a.endYear === null;
  const bCurrent = b.endYear === null;
  if (aCurrent !== bCurrent) return aCurrent ? -1 : 1;

  if (a.startYear !== b.startYear) return b.startYear - a.startYear;

  const aEnd = a.endYear ?? 0;
  const bEnd = b.endYear ?? 0;
  if (aEnd !== bEnd) return bEnd - aEnd;

  if (a.sort !== b.sort) return a.sort - b.sort;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

export function sortTimeline(experiences: readonly Experience[]): Experience[] {
  return [...experiences].sort(compareTimeline);
}
