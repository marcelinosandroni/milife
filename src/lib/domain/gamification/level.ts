/**
 * Level curve from plan §6: cumulative threshold `XP(n) = 50 · n · (n − 1)`
 * (L2=100, L3=300, L4=600, L5=1000, L6=1500…). `level` is the largest n whose
 * threshold is at most the total XP.
 */

function assertXp(xp: number): void {
  if (!Number.isFinite(xp) || xp < 0) {
    throw new RangeError(`XP must be a finite non-negative number: ${xp}`);
  }
}

function assertLevel(level: number): void {
  if (!Number.isInteger(level) || level < 1) {
    throw new RangeError(`Level must be an integer >= 1: ${level}`);
  }
}

export function levelThreshold(level: number): number {
  assertLevel(level);
  return 50 * level * (level - 1);
}

export function levelForXp(xp: number): number {
  assertXp(xp);
  let level = Math.max(1, Math.floor((1 + Math.sqrt(1 + xp / 12.5)) / 2));
  while (levelThreshold(level + 1) <= xp) {
    level += 1;
  }
  while (level > 1 && levelThreshold(level) > xp) {
    level -= 1;
  }
  return level;
}

export interface LevelProgress {
  level: number;
  xpTotal: number;
  /** Threshold of the current level. */
  levelFloor: number;
  /** Threshold of the next level (always exists on the infinite curve). */
  nextLevelAt: number;
  /** XP earned since the current level started. */
  xpIntoLevel: number;
  /** XP still missing to reach the next level. */
  xpToNextLevel: number;
  /** Fraction of the current level bar filled: 0 ≤ progress < 1. */
  progress: number;
}

export function levelProgress(xp: number): LevelProgress {
  const level = levelForXp(xp);
  const levelFloor = levelThreshold(level);
  const nextLevelAt = levelThreshold(level + 1);
  const span = nextLevelAt - levelFloor;
  const xpIntoLevel = xp - levelFloor;
  return {
    level,
    xpTotal: xp,
    levelFloor,
    nextLevelAt,
    xpIntoLevel,
    xpToNextLevel: nextLevelAt - xp,
    progress: xpIntoLevel / span,
  };
}
