import { type CalendarDate, isCalendarDate } from "../kernel";

export const DAILY_MISSION_XP = 20;

export interface MissionTemplate {
  code: string;
  titlePt: string;
  titleEn: string;
  xp: number;
}

/** Plan §6 daily mission templates; the day's mission is one of these. */
export const MISSION_TEMPLATES = [
  {
    code: "close_inbox_item",
    titlePt: "Feche 1 item do inbox",
    titleEn: "Close 1 inbox item",
    xp: DAILY_MISSION_XP,
  },
  {
    code: "complete_p1",
    titlePt: "Conclua 1 P1",
    titleEn: "Complete 1 P1",
    xp: DAILY_MISSION_XP,
  },
  {
    code: "low_energy_task",
    titlePt: "Faça 1 tarefa de energia baixa",
    titleEn: "Do 1 low-energy task",
    xp: DAILY_MISSION_XP,
  },
  {
    code: "archive_dead_idea",
    titlePt: "Arquive 1 ideia morta",
    titleEn: "Archive 1 dead idea",
    xp: DAILY_MISSION_XP,
  },
  {
    code: "log_habit",
    titlePt: "Registre 1 hábito",
    titleEn: "Log 1 habit",
    xp: DAILY_MISSION_XP,
  },
] as const satisfies readonly MissionTemplate[];

/** FNV-1a 32-bit: stable across engines and runs, never Math.random(). */
function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Deterministic template index from `hash(owner_id, on_date)`. */
export function missionIndexForDay(ownerId: string, onDate: CalendarDate): number {
  if (ownerId.length === 0) {
    throw new RangeError("ownerId is required to pick a daily mission");
  }
  if (!isCalendarDate(onDate)) {
    throw new RangeError(`Invalid calendar date: ${onDate}`);
  }
  return fnv1a32(`${ownerId}:${onDate}`) % MISSION_TEMPLATES.length;
}

export interface DailyMission {
  onDate: CalendarDate;
  code: string;
  titlePt: string;
  titleEn: string;
  xp: number;
}

/**
 * The mission for `(ownerId, onDate)`: same inputs always give the same
 * mission, so re-rendering or re-loading the page never reshuffles it.
 */
export function missionForDay(ownerId: string, onDate: CalendarDate): DailyMission {
  const template = MISSION_TEMPLATES[missionIndexForDay(ownerId, onDate)];
  if (!template) {
    throw new RangeError("No mission template available");
  }
  return {
    onDate,
    code: template.code,
    titlePt: template.titlePt,
    titleEn: template.titleEn,
    xp: template.xp,
  };
}
