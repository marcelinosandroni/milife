import {
  type Experience,
  type Skill,
  sortSkills,
  type TimelineWindow,
  timelineWindow,
} from "@/lib/domain/content";
import type { Repositories } from "@/lib/domain/ports";

export interface SkillsScreenData {
  skills: Skill[];
  timeline: TimelineWindow | null;
}

/**
 * Loads everything the /habilidades screen renders: skills sorted by level
 * (highest first) and the recent experience timeline windowed from the
 * current year. No counts or years are hardcoded in the UI.
 */
export async function loadSkillsScreen(
  repos: Pick<Repositories, "content">,
  now: Date,
): Promise<SkillsScreenData> {
  const [skills, experiences]: [Skill[], Experience[]] = await Promise.all([
    repos.content.listSkills(),
    repos.content.listExperiences(),
  ]);

  return {
    skills: sortSkills(skills),
    timeline: timelineWindow(experiences, now.getFullYear()),
  };
}
