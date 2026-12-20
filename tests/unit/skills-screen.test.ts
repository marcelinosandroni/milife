import { describe, expect, it } from "vitest";
import { loadSkillsScreen } from "@/features/skills/load-skills-screen";
import {
  type Experience,
  type Skill,
  TIMELINE_WINDOW_YEARS,
  timelineWindow,
} from "@/lib/domain/content";
import type { Repositories } from "@/lib/domain/ports";

const OWNER = "00000000-0000-4000-8000-000000000001";

function makeExperience(overrides: Partial<Experience> & { id: string }): Experience {
  return {
    ownerId: OWNER,
    role: "Engineer",
    company: "Acme",
    startYear: 2020,
    endYear: 2021,
    impact: "",
    sort: 0,
    ...overrides,
  };
}

function makeSkill(overrides: Partial<Skill> & { id: string }): Skill {
  return {
    ownerId: OWNER,
    name: "TypeScript",
    level: 3,
    description: null,
    evidence: "Shipped an app",
    sort: 0,
    ...overrides,
  };
}

const NOW = new Date("2026-12-20T12:00:00Z");

describe("timelineWindow", () => {
  it("shows the last eight years newest first and derives the range from the roles shown", () => {
    const experiences = [
      makeExperience({ id: "old-2017", startYear: 2017, endYear: 2019 }),
      makeExperience({ id: "c", startYear: 2024, endYear: null }),
      makeExperience({ id: "a", startYear: 2019, endYear: 2021 }),
      makeExperience({ id: "b", startYear: 2021, endYear: 2024 }),
    ];

    expect(TIMELINE_WINDOW_YEARS).toBe(8);
    const window = timelineWindow(experiences, 2026);

    expect(window).not.toBeNull();
    expect(window?.startYear).toBe(2019);
    expect(window?.endYear).toBe(2026);
    expect(window?.items.map((item) => item.id)).toEqual(["c", "b", "a"]);
  });

  it("derives the end year from closed roles when no role is open", () => {
    const window = timelineWindow(
      [makeExperience({ id: "only", startYear: 2020, endYear: 2022 })],
      2026,
    );

    expect(window?.startYear).toBe(2020);
    expect(window?.endYear).toBe(2022);
  });

  it("returns null when nothing starts inside the window", () => {
    expect(
      timelineWindow(
        [makeExperience({ id: "ancient", startYear: 2010, endYear: 2014 })],
        2026,
      ),
    ).toBeNull();
    expect(timelineWindow([], 2026)).toBeNull();
  });

  it("honours a custom span and falls back to the default on a non-positive value", () => {
    const experiences = [
      makeExperience({ id: "c", startYear: 2024, endYear: null }),
      makeExperience({ id: "b", startYear: 2021, endYear: 2024 }),
    ];

    expect(timelineWindow(experiences, 2026, 3)?.items.map((item) => item.id)).toEqual([
      "c",
    ]);
    expect(timelineWindow(experiences, 2026, 0)?.startYear).toBe(2021);
  });
});

describe("loadSkillsScreen", () => {
  it("sorts skills highest level first and windows the timeline from the current year", async () => {
    const content = {
      listSkills: async () => [
        makeSkill({ id: "low", level: 2 }),
        makeSkill({ id: "high", level: 5 }),
        makeSkill({ id: "mid", level: 4 }),
      ],
      listExperiences: async () => [
        makeExperience({ id: "old", startYear: 2015, endYear: 2017 }),
        makeExperience({ id: "recent", startYear: 2021, endYear: 2024 }),
        makeExperience({ id: "current", startYear: 2024, endYear: null }),
      ],
    } as unknown as Repositories["content"];
    const repos = { content } as Pick<Repositories, "content">;

    const data = await loadSkillsScreen(repos, NOW);

    expect(data.skills.map((skill) => skill.id)).toEqual(["high", "mid", "low"]);
    expect(data.timeline?.startYear).toBe(2021);
    expect(data.timeline?.endYear).toBe(2026);
    expect(data.timeline?.items.map((item) => item.id)).toEqual(["current", "recent"]);
  });
});
