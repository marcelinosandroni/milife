import { describe, expect, it } from "vitest";
import {
  createExperience,
  createHabit,
  createSkill,
  type Experience,
  HABIT_DONE_XP,
  type Habit,
  type HabitLog,
  habitStatus,
  habitsOfDay,
  isHabitCadence,
  isSkillLevel,
  logHabit,
  SKILL_LEVELS,
  type Skill,
  sortSkills,
  sortTimeline,
  weekCompletionCount,
} from "@/lib/domain/content";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const AREA_ID = "00000000-0000-4000-8000-000000000002";
const SKILL_ID = "00000000-0000-4000-8000-000000000003";
const EXP_ID = "00000000-0000-4000-8000-000000000004";
const HABIT_ID = "00000000-0000-4000-8000-000000000005";

/** 2026-12-20 is a Sunday: ISO week 2026-12-14 (Mon) .. 2026-12-20 (Sun). */
const SUNDAY = "2026-12-20";
const SATURDAY = "2026-12-19";
const MONDAY = "2026-12-21";
const TUESDAY = "2026-12-22";
const WEDNESDAY = "2026-12-23";

function makeSkill(overrides: Partial<Skill> = {}): Skill {
  return {
    id: SKILL_ID,
    ownerId: OWNER_ID,
    name: "TypeScript",
    level: 4,
    description: null,
    evidence: "Shipped 3 apps",
    sort: 0,
    ...overrides,
  };
}

function makeExperience(overrides: Partial<Experience> = {}): Experience {
  return {
    id: EXP_ID,
    ownerId: OWNER_ID,
    role: "Engineer",
    company: "Acme",
    startYear: 2024,
    endYear: 2026,
    impact: "",
    sort: 0,
    ...overrides,
  };
}

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: HABIT_ID,
    ownerId: OWNER_ID,
    name: "Read 20 min",
    areaId: AREA_ID,
    cadence: "daily",
    targetPerWeek: 7,
    active: true,
    sort: 0,
    ...overrides,
  };
}

describe("skills", () => {
  it("pins the L1–L5 range", () => {
    expect(SKILL_LEVELS).toEqual([1, 2, 3, 4, 5]);
    expect(SKILL_LEVELS.every((level) => isSkillLevel(level))).toBe(true);
    expect([0, 6, -1, 2.5, Number.NaN].some((level) => isSkillLevel(level))).toBe(false);
  });

  it.each(SKILL_LEVELS)("accepts an evidence-backed L%i skill", (level) => {
    const result = createSkill({
      id: SKILL_ID,
      ownerId: OWNER_ID,
      name: "  TypeScript  ",
      level,
      description: "  typed runtime  ",
      evidence: "  shipped 3 apps  ",
      sort: 4,
    });

    expect(result).toEqual({
      ok: true,
      value: {
        id: SKILL_ID,
        ownerId: OWNER_ID,
        name: "TypeScript",
        level,
        description: "typed runtime",
        evidence: "shipped 3 apps",
        sort: 4,
      },
    });
  });

  it("defaults description to null and sort to 0", () => {
    const result = createSkill({
      id: SKILL_ID,
      ownerId: OWNER_ID,
      name: "SQL",
      level: 2,
      evidence: "query tuning",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        id: SKILL_ID,
        ownerId: OWNER_ID,
        name: "SQL",
        level: 2,
        description: null,
        evidence: "query tuning",
        sort: 0,
      },
    });
  });

  it.each([0, 6, -1, 2.5, Number.NaN])("rejects invalid level %s", (level) => {
    const result = createSkill({
      id: SKILL_ID,
      ownerId: OWNER_ID,
      name: "SQL",
      level,
      evidence: "query tuning",
    });

    expect(result).toEqual({ ok: false, error: { code: "invalid_level", level } });
  });

  it.each(SKILL_LEVELS)("requires evidence at L%i", (level) => {
    const result = createSkill({
      id: SKILL_ID,
      ownerId: OWNER_ID,
      name: "SQL",
      level,
      evidence: "   ",
    });

    expect(result).toEqual({ ok: false, error: { code: "evidence_required", level } });
  });

  it("rejects a blank name", () => {
    const result = createSkill({
      id: SKILL_ID,
      ownerId: OWNER_ID,
      name: "  ",
      level: 3,
      evidence: "proof",
    });

    expect(result).toEqual({ ok: false, error: { code: "name_required" } });
  });

  it("sorts the matrix by level desc, then sort, then name", () => {
    const skills = [
      makeSkill({
        id: "00000000-0000-4000-8000-000000000013",
        name: "SQL",
        level: 2,
        sort: 0,
      }),
      makeSkill({
        id: "00000000-0000-4000-8000-000000000012",
        name: "System design",
        level: 5,
        sort: 2,
      }),
      makeSkill({
        id: "00000000-0000-4000-8000-000000000011",
        name: "TypeScript",
        level: 4,
        sort: 1,
      }),
      makeSkill({
        id: "00000000-0000-4000-8000-000000000014",
        name: "Go",
        level: 4,
        sort: 0,
      }),
      makeSkill({
        id: "00000000-0000-4000-8000-000000000015",
        name: "Docker",
        level: 5,
        sort: 0,
      }),
    ];

    const order = sortSkills(skills).map((skill) => skill.name);

    expect(order).toEqual(["Docker", "System design", "Go", "TypeScript", "SQL"]);
    expect(skills.map((skill) => skill.name)).toEqual([
      "SQL",
      "System design",
      "TypeScript",
      "Go",
      "Docker",
    ]);
  });
});

describe("experiences", () => {
  it("builds a current role when endYear is omitted", () => {
    const result = createExperience({
      id: EXP_ID,
      ownerId: OWNER_ID,
      role: "  Staff Engineer  ",
      company: "  Acme  ",
      startYear: 2024,
      impact: "  led the migration  ",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        id: EXP_ID,
        ownerId: OWNER_ID,
        role: "Staff Engineer",
        company: "Acme",
        startYear: 2024,
        endYear: null,
        impact: "led the migration",
        sort: 0,
      },
    });
  });

  it("accepts a role held for a single year", () => {
    const result = createExperience({
      id: EXP_ID,
      ownerId: OWNER_ID,
      role: "Intern",
      company: "Acme",
      startYear: 2019,
      endYear: 2019,
    });

    expect(result.ok).toBe(true);
  });

  it("rejects blank role and blank company", () => {
    expect(
      createExperience({
        id: EXP_ID,
        ownerId: OWNER_ID,
        role: "  ",
        company: "Acme",
        startYear: 2020,
      }),
    ).toEqual({ ok: false, error: { code: "role_required" } });

    expect(
      createExperience({
        id: EXP_ID,
        ownerId: OWNER_ID,
        role: "Dev",
        company: "  ",
        startYear: 2020,
      }),
    ).toEqual({ ok: false, error: { code: "company_required" } });
  });

  it("rejects endYear before startYear", () => {
    const result = createExperience({
      id: EXP_ID,
      ownerId: OWNER_ID,
      role: "Dev",
      company: "Acme",
      startYear: 2024,
      endYear: 2021,
    });

    expect(result).toEqual({
      ok: false,
      error: { code: "end_year_before_start_year", startYear: 2024, endYear: 2021 },
    });
  });

  it.each([1899, 2101, 2020.5])("rejects startYear %s", (startYear) => {
    const result = createExperience({
      id: EXP_ID,
      ownerId: OWNER_ID,
      role: "Dev",
      company: "Acme",
      startYear,
    });

    expect(result).toEqual({
      ok: false,
      error: { code: "invalid_start_year", startYear },
    });
  });

  it("rejects an out-of-range endYear", () => {
    const result = createExperience({
      id: EXP_ID,
      ownerId: OWNER_ID,
      role: "Dev",
      company: "Acme",
      startYear: 2020,
      endYear: 2101,
    });

    expect(result).toEqual({
      ok: false,
      error: { code: "invalid_end_year", endYear: 2101 },
    });
  });

  it("orders the timeline: current role first, then newest first", () => {
    const experiences = [
      makeExperience({
        id: "00000000-0000-4000-8000-000000000021",
        role: "2019–2021",
        startYear: 2019,
        endYear: 2021,
      }),
      makeExperience({
        id: "00000000-0000-4000-8000-000000000022",
        role: "Current",
        startYear: 2026,
        endYear: null,
      }),
      makeExperience({
        id: "00000000-0000-4000-8000-000000000023",
        role: "2024–2026",
        startYear: 2024,
        endYear: 2026,
      }),
      makeExperience({
        id: "00000000-0000-4000-8000-000000000024",
        role: "2021–2023",
        startYear: 2021,
        endYear: 2023,
      }),
      makeExperience({
        id: "00000000-0000-4000-8000-000000000025",
        role: "2024–2025",
        startYear: 2024,
        endYear: 2025,
      }),
    ];

    const timeline = sortTimeline(experiences);

    expect(timeline.map((item) => item.role)).toEqual([
      "Current",
      "2024–2026",
      "2024–2025",
      "2021–2023",
      "2019–2021",
    ]);
    expect(timeline.map((item) => item.startYear)).toEqual([
      2026, 2024, 2024, 2021, 2019,
    ]);
    expect(experiences[0]?.role).toBe("2019–2021");
  });

  it("puts a current role ahead of a later-starting ended role", () => {
    const current = makeExperience({
      id: "00000000-0000-4000-8000-000000000031",
      role: "Founder",
      startYear: 2020,
      endYear: null,
    });
    const recent = makeExperience({
      id: "00000000-0000-4000-8000-000000000032",
      role: "Contractor",
      startYear: 2025,
      endYear: 2026,
    });

    expect(sortTimeline([recent, current]).map((item) => item.role)).toEqual([
      "Founder",
      "Contractor",
    ]);
  });

  it("breaks same-year ties by manual sort then id", () => {
    const experiences = [
      makeExperience({
        id: "00000000-0000-4000-8000-000000000044",
        role: "B",
        startYear: 2022,
        endYear: 2023,
        sort: 2,
      }),
      makeExperience({
        id: "00000000-0000-4000-8000-000000000042",
        role: "A",
        startYear: 2022,
        endYear: 2023,
        sort: 1,
      }),
      makeExperience({
        id: "00000000-0000-4000-8000-000000000043",
        role: "C",
        startYear: 2022,
        endYear: 2023,
        sort: 1,
      }),
    ];

    expect(sortTimeline(experiences).map((item) => item.role)).toEqual(["A", "C", "B"]);
  });
});

describe("habits", () => {
  describe("createHabit", () => {
    it("normalizes daily habits to 7 days per week", () => {
      const result = createHabit({
        id: HABIT_ID,
        ownerId: OWNER_ID,
        name: "  Read  ",
        areaId: AREA_ID,
        cadence: "daily",
        targetPerWeek: 3,
      });

      expect(result).toEqual({
        ok: true,
        value: {
          id: HABIT_ID,
          ownerId: OWNER_ID,
          name: "Read",
          areaId: AREA_ID,
          cadence: "daily",
          targetPerWeek: 7,
          active: true,
          sort: 0,
        },
      });
    });

    it("keeps the weekly target and defaults it to 1", () => {
      const explicit = createHabit({
        id: HABIT_ID,
        ownerId: OWNER_ID,
        name: "Gym",
        areaId: AREA_ID,
        cadence: "weekly",
        targetPerWeek: 3,
      });
      expect(explicit.ok && explicit.value.targetPerWeek).toBe(3);

      const implicit = createHabit({
        id: HABIT_ID,
        ownerId: OWNER_ID,
        name: "Gym",
        areaId: AREA_ID,
        cadence: "weekly",
      });
      expect(implicit.ok && implicit.value.targetPerWeek).toBe(1);
    });

    it("rejects invalid cadence, target and name", () => {
      expect(
        createHabit({
          id: HABIT_ID,
          ownerId: OWNER_ID,
          name: "Gym",
          areaId: AREA_ID,
          cadence: "monthly",
        }),
      ).toEqual({ ok: false, error: { code: "invalid_cadence", cadence: "monthly" } });

      expect(
        createHabit({
          id: HABIT_ID,
          ownerId: OWNER_ID,
          name: "Gym",
          areaId: AREA_ID,
          cadence: "weekly",
          targetPerWeek: 8,
        }),
      ).toEqual({
        ok: false,
        error: { code: "invalid_target_per_week", targetPerWeek: 8 },
      });

      expect(
        createHabit({
          id: HABIT_ID,
          ownerId: OWNER_ID,
          name: "Gym",
          areaId: AREA_ID,
          cadence: "weekly",
          targetPerWeek: 1.5,
        }),
      ).toEqual({
        ok: false,
        error: { code: "invalid_target_per_week", targetPerWeek: 1.5 },
      });

      expect(
        createHabit({
          id: HABIT_ID,
          ownerId: OWNER_ID,
          name: "   ",
          areaId: AREA_ID,
          cadence: "daily",
        }),
      ).toEqual({ ok: false, error: { code: "name_required" } });

      expect(isHabitCadence("weekly")).toBe(true);
      expect(isHabitCadence("monthly")).toBe(false);
    });
  });

  describe("logHabit — 1×/dia", () => {
    it("logs the habit once and emits a habit_done +5 XP event", () => {
      const result = logHabit(makeHabit(), [], SUNDAY);

      expect(result).toEqual({
        ok: true,
        value: {
          logs: [{ habitId: HABIT_ID, onDate: SUNDAY, done: true }],
          log: { habitId: HABIT_ID, onDate: SUNDAY, done: true },
          created: true,
          events: [{ kind: "habit_done", points: 5, refId: HABIT_ID, onDate: SUNDAY }],
        },
      });
      expect(HABIT_DONE_XP).toBe(5);
    });

    it("counts at most once per day: a second log is a no-op with no XP", () => {
      const habit = makeHabit();
      const first = logHabit(habit, [], SUNDAY);
      if (!first.ok) throw new Error("expected the first log to succeed");

      const second = logHabit(habit, first.value.logs, SUNDAY);

      expect(second).toEqual({
        ok: true,
        value: {
          logs: [{ habitId: HABIT_ID, onDate: SUNDAY, done: true }],
          log: { habitId: HABIT_ID, onDate: SUNDAY, done: true },
          created: false,
          events: [],
        },
      });
      if (!second.ok) throw new Error("expected the replay to be a no-op");
      expect(second.value.logs).toHaveLength(1);
    });

    it("replaces an undone row and counts each day separately", () => {
      const habit = makeHabit();
      const undone: HabitLog[] = [{ habitId: HABIT_ID, onDate: SUNDAY, done: false }];

      const sunday = logHabit(habit, undone, SUNDAY);
      if (!sunday.ok) throw new Error("expected an undone row not to block the log");
      expect(sunday.value.created).toBe(true);
      expect(sunday.value.logs).toEqual([
        { habitId: HABIT_ID, onDate: SUNDAY, done: false },
        { habitId: HABIT_ID, onDate: SUNDAY, done: true },
      ]);

      const saturday = logHabit(habit, sunday.value.logs, SATURDAY);
      if (!saturday.ok) throw new Error("expected a new day to log");
      expect(saturday.value.created).toBe(true);
      expect(saturday.value.events).toHaveLength(1);
      expect(saturday.value.logs).toHaveLength(3);
    });

    it("rejects an inactive habit and an invalid date without touching logs", () => {
      const logs: HabitLog[] = [];

      expect(logHabit(makeHabit({ active: false }), logs, SUNDAY)).toEqual({
        ok: false,
        error: { code: "habit_inactive" },
      });
      expect(logHabit(makeHabit(), logs, "2026-02-30")).toEqual({
        ok: false,
        error: { code: "invalid_on_date", onDate: "2026-02-30" },
      });
      expect(logs).toEqual([]);
    });
  });

  describe("logHabit — cadence", () => {
    it("weekly habit accepts up to targetPerWeek days per week", () => {
      const habit = makeHabit({ cadence: "weekly", targetPerWeek: 2 });

      const first = logHabit(habit, [], MONDAY);
      if (!first.ok) throw new Error("expected the first weekly day to log");

      const second = logHabit(habit, first.value.logs, TUESDAY);
      if (!second.ok) throw new Error("expected the second weekly day to log");
      expect(second.value.created).toBe(true);
      expect(second.value.events).toHaveLength(1);

      const third = logHabit(habit, second.value.logs, WEDNESDAY);
      expect(third).toEqual({
        ok: false,
        error: { code: "cadence_target_reached", targetPerWeek: 2 },
      });
    });

    it("weekly cadence resets on Monday", () => {
      const habit = makeHabit({ cadence: "weekly", targetPerWeek: 2 });
      const logs: HabitLog[] = [
        { habitId: HABIT_ID, onDate: "2026-12-14", done: true },
        { habitId: HABIT_ID, onDate: "2026-12-15", done: true },
      ];

      expect(logHabit(habit, logs, SUNDAY)).toEqual({
        ok: false,
        error: { code: "cadence_target_reached", targetPerWeek: 2 },
      });

      const nextWeek = logHabit(habit, logs, MONDAY);
      if (!nextWeek.ok) throw new Error("expected a new week to reset the target");
      expect(nextWeek.value.created).toBe(true);
      expect(nextWeek.value.events).toEqual([
        { kind: "habit_done", points: 5, refId: HABIT_ID, onDate: MONDAY },
      ]);
    });

    it("weekly default target of 1 blocks the same week but not the next", () => {
      const habit = makeHabit({ cadence: "weekly", targetPerWeek: 1 });
      const first = logHabit(habit, [], MONDAY);
      if (!first.ok) throw new Error("expected the weekly day to log");

      expect(logHabit(habit, first.value.logs, TUESDAY)).toEqual({
        ok: false,
        error: { code: "cadence_target_reached", targetPerWeek: 1 },
      });

      const nextMonday = logHabit(habit, first.value.logs, "2026-12-28");
      expect(nextMonday.ok).toBe(true);
    });

    it("daily habit is due every day and one completion never blocks the next day", () => {
      const habit = makeHabit();
      const saturday = logHabit(habit, [], SATURDAY);
      if (!saturday.ok) throw new Error("expected Saturday to log");

      const sunday = logHabit(habit, saturday.value.logs, SUNDAY);
      if (!sunday.ok) throw new Error("expected Sunday to log");
      expect(sunday.value.created).toBe(true);
      expect(sunday.value.events).toEqual([
        { kind: "habit_done", points: 5, refId: HABIT_ID, onDate: SUNDAY },
      ]);
    });

    it("counts weekly completions inside the ISO week only", () => {
      const logs: HabitLog[] = [
        { habitId: HABIT_ID, onDate: "2026-12-13", done: true },
        { habitId: HABIT_ID, onDate: "2026-12-14", done: true },
        { habitId: HABIT_ID, onDate: SUNDAY, done: true },
        { habitId: HABIT_ID, onDate: MONDAY, done: true },
        { habitId: HABIT_ID, onDate: TUESDAY, done: false },
        { habitId: "00000000-0000-4000-8000-000000000099", onDate: SUNDAY, done: true },
      ];

      expect(weekCompletionCount(logs, HABIT_ID, "2026-12-13")).toBe(1);
      expect(weekCompletionCount(logs, HABIT_ID, SUNDAY)).toBe(2);
      expect(weekCompletionCount(logs, HABIT_ID, MONDAY)).toBe(1);
    });
  });

  describe("habitsOfDay", () => {
    it("lists active habits with today's progress (3/4 done), sorted", () => {
      const READ = "00000000-0000-4000-8000-000000000041";
      const WALK = "00000000-0000-4000-8000-000000000042";
      const GYM = "00000000-0000-4000-8000-000000000043";
      const JOURNAL = "00000000-0000-4000-8000-000000000044";
      const RETIRED = "00000000-0000-4000-8000-000000000045";

      const habits = [
        makeHabit({ id: READ, name: "Read", sort: 1 }),
        makeHabit({ id: WALK, name: "Walk", sort: 2 }),
        makeHabit({ id: GYM, name: "Gym", sort: 3, cadence: "weekly", targetPerWeek: 2 }),
        makeHabit({
          id: JOURNAL,
          name: "Journal",
          sort: 4,
          cadence: "weekly",
          targetPerWeek: 2,
        }),
        makeHabit({ id: RETIRED, name: "Retired", sort: 0, active: false }),
      ];
      const logs: HabitLog[] = [
        { habitId: READ, onDate: SUNDAY, done: true },
        { habitId: GYM, onDate: SATURDAY, done: true },
        { habitId: JOURNAL, onDate: "2026-12-15", done: true },
        { habitId: JOURNAL, onDate: "2026-12-17", done: true },
        { habitId: WALK, onDate: SATURDAY, done: true },
      ];

      const day = habitsOfDay(habits, logs, SUNDAY);

      expect(day.map((entry) => entry.habit.name)).toEqual([
        "Read",
        "Walk",
        "Gym",
        "Journal",
      ]);
      expect(day.filter((entry) => entry.doneToday)).toHaveLength(1);
      expect(day.map((entry) => entry.dueToday)).toEqual([false, true, true, false]);
      expect(day[2]).toMatchObject({
        weekCount: 1,
        targetPerWeek: 2,
        weekTargetMet: false,
      });
      expect(day[3]).toMatchObject({
        weekCount: 2,
        targetPerWeek: 2,
        weekTargetMet: true,
        dueToday: false,
      });
    });

    it("reports a daily habit as due again the next day", () => {
      const habit = makeHabit();
      const logs: HabitLog[] = [{ habitId: HABIT_ID, onDate: SUNDAY, done: true }];

      expect(habitStatus(habit, logs, SUNDAY)).toMatchObject({
        doneToday: true,
        dueToday: false,
      });
      expect(habitStatus(habit, logs, MONDAY)).toMatchObject({
        doneToday: false,
        dueToday: true,
      });
    });

    it("throws on an invalid date", () => {
      expect(() => habitsOfDay([makeHabit()], [], "2026-13-01")).toThrow(RangeError);
    });
  });
});
