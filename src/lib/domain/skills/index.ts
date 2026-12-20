/**
 * Pure skill matrix rules: L1–L5 levels, mandatory evidence per level and
 * matrix ordering. Only sibling domain modules — never I/O.
 */
import { err, type Id, ok, type Result } from "../kernel";

export const SKILL_LEVELS = [1, 2, 3, 4, 5] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];

export const MIN_SKILL_LEVEL = 1;
export const MAX_SKILL_LEVEL = 5;

export interface Skill {
  id: Id;
  ownerId: Id;
  name: string;
  level: SkillLevel;
  description: string | null;
  evidence: string;
  sort: number;
}

export interface NewSkill {
  id: Id;
  ownerId: Id;
  name: string;
  level: number;
  description?: string | null;
  evidence: string;
  sort?: number;
}

export type SkillError =
  | { code: "name_required" }
  | { code: "invalid_level"; level: number }
  | { code: "evidence_required"; level: SkillLevel };

export function isSkillLevel(value: number): value is SkillLevel {
  return Number.isInteger(value) && value >= MIN_SKILL_LEVEL && value <= MAX_SKILL_LEVEL;
}

/**
 * Builds a skill. Every level L1–L5 needs proof: a skill without evidence is a
 * wish, so blank evidence is rejected at every level.
 */
export function createSkill(input: NewSkill): Result<Skill, SkillError> {
  const name = input.name.trim();
  if (name.length === 0) {
    return err({ code: "name_required" });
  }
  if (!isSkillLevel(input.level)) {
    return err({ code: "invalid_level", level: input.level });
  }
  const evidence = input.evidence.trim();
  if (evidence.length === 0) {
    return err({ code: "evidence_required", level: input.level });
  }
  return ok({
    id: input.id,
    ownerId: input.ownerId,
    name,
    level: input.level,
    description: input.description?.trim() || null,
    evidence,
    sort: input.sort ?? 0,
  });
}

/** Matrix order: highest level first, then manual sort, then name, then id. */
export function compareSkills(a: Skill, b: Skill): number {
  if (a.level !== b.level) return b.level - a.level;
  if (a.sort !== b.sort) return a.sort - b.sort;
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

export function sortSkills(skills: readonly Skill[]): Skill[] {
  return [...skills].sort(compareSkills);
}
