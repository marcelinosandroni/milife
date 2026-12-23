import type { Experience } from "@/lib/domain/experiences";
import type { Habit } from "@/lib/domain/habits";
import type { Id } from "@/lib/domain/kernel";
import type { ContentRepo, HabitLogFilter, StoredHabitLog } from "@/lib/domain/ports";
import type { Skill } from "@/lib/domain/skills";
import { type RepoClient, unwrap, unwrapList, unwrapMaybe } from "./errors";
import {
  type ExperienceRow,
  experienceFromRow,
  experienceToRow,
  type HabitLogRow,
  type HabitRow,
  habitFromRow,
  habitToRow,
  type SkillRow,
  skillFromRow,
  skillToRow,
} from "./mappers";

function habitLogFromRow(row: HabitLogRow): StoredHabitLog {
  return {
    ownerId: row.owner_id,
    habitId: row.habit_id,
    onDate: row.on_date,
    done: row.done,
  };
}

export class SupabaseContentRepo implements ContentRepo {
  constructor(private readonly client: RepoClient) {}

  // ------------------------------------------------------------------ skills

  async listSkills(filter: { ownerId?: Id } = {}): Promise<Skill[]> {
    let query = this.client
      .from("skills")
      .select("*")
      .order("sort", { ascending: true })
      .order("name", { ascending: true });
    if (filter.ownerId !== undefined) {
      query = query.eq("owner_id", filter.ownerId);
    }
    const result = await query.overrideTypes<SkillRow[], { merge: false }>();
    return unwrapList(result, "skills", "listSkills").map(skillFromRow);
  }

  async findSkill(id: Id): Promise<Skill | null> {
    const result = await this.client
      .from("skills")
      .select("*")
      .eq("id", id)
      .maybeSingle<SkillRow>();
    const row = unwrapMaybe(result, "skills", "findSkill");
    return row ? skillFromRow(row) : null;
  }

  async createSkill(skill: Skill): Promise<Skill> {
    const result = await this.client
      .from("skills")
      .insert(skillToRow(skill))
      .select("*")
      .single<SkillRow>();
    return skillFromRow(unwrap(result, "skills", "createSkill"));
  }

  async saveSkill(skill: Skill): Promise<Skill> {
    const result = await this.client
      .from("skills")
      .update(skillToRow(skill))
      .eq("id", skill.id)
      .eq("owner_id", skill.ownerId)
      .select("*")
      .single<SkillRow>();
    return skillFromRow(unwrap(result, "skills", "saveSkill"));
  }

  // ------------------------------------------------------------- experiences

  async listExperiences(filter: { ownerId?: Id } = {}): Promise<Experience[]> {
    let query = this.client
      .from("experiences")
      .select("*")
      .order("sort", { ascending: true })
      .order("start_year", { ascending: false });
    if (filter.ownerId !== undefined) {
      query = query.eq("owner_id", filter.ownerId);
    }
    const result = await query.overrideTypes<ExperienceRow[], { merge: false }>();
    return unwrapList(result, "experiences", "listExperiences").map(experienceFromRow);
  }

  async createExperience(experience: Experience): Promise<Experience> {
    const result = await this.client
      .from("experiences")
      .insert(experienceToRow(experience))
      .select("*")
      .single<ExperienceRow>();
    return experienceFromRow(unwrap(result, "experiences", "createExperience"));
  }

  async saveExperience(experience: Experience): Promise<Experience> {
    const result = await this.client
      .from("experiences")
      .update(experienceToRow(experience))
      .eq("id", experience.id)
      .eq("owner_id", experience.ownerId)
      .select("*")
      .single<ExperienceRow>();
    return experienceFromRow(unwrap(result, "experiences", "saveExperience"));
  }

  // ------------------------------------------------------------------ habits

  async listHabits(filter: { active?: boolean; ownerId?: Id } = {}): Promise<Habit[]> {
    let query = this.client
      .from("habits")
      .select("*")
      .order("sort", { ascending: true })
      .order("name", { ascending: true });
    if (filter.active !== undefined) {
      query = query.eq("active", filter.active);
    }
    if (filter.ownerId !== undefined) {
      query = query.eq("owner_id", filter.ownerId);
    }
    const result = await query.overrideTypes<HabitRow[], { merge: false }>();
    return unwrapList(result, "habits", "listHabits").map(habitFromRow);
  }

  async findHabit(id: Id): Promise<Habit | null> {
    const result = await this.client
      .from("habits")
      .select("*")
      .eq("id", id)
      .maybeSingle<HabitRow>();
    const row = unwrapMaybe(result, "habits", "findHabit");
    return row ? habitFromRow(row) : null;
  }

  async createHabit(habit: Habit): Promise<Habit> {
    const result = await this.client
      .from("habits")
      .insert(habitToRow(habit))
      .select("*")
      .single<HabitRow>();
    return habitFromRow(unwrap(result, "habits", "createHabit"));
  }

  async saveHabit(habit: Habit): Promise<Habit> {
    const result = await this.client
      .from("habits")
      .update(habitToRow(habit))
      .eq("id", habit.id)
      .eq("owner_id", habit.ownerId)
      .select("*")
      .single<HabitRow>();
    return habitFromRow(unwrap(result, "habits", "saveHabit"));
  }

  // -------------------------------------------------------------- habit logs

  async listHabitLogs(filter: HabitLogFilter = {}): Promise<StoredHabitLog[]> {
    let query = this.client
      .from("habit_logs")
      .select("*")
      .order("on_date", { ascending: true });
    if (filter.habitId !== undefined) {
      query = query.eq("habit_id", filter.habitId);
    }
    if (filter.from !== undefined) {
      query = query.gte("on_date", filter.from);
    }
    if (filter.to !== undefined) {
      query = query.lte("on_date", filter.to);
    }
    if (filter.ownerId !== undefined) {
      query = query.eq("owner_id", filter.ownerId);
    }
    const result = await query.overrideTypes<HabitLogRow[], { merge: false }>();
    return unwrapList(result, "habit_logs", "listHabitLogs").map(habitLogFromRow);
  }

  async saveHabitLog(log: StoredHabitLog): Promise<StoredHabitLog> {
    const result = await this.client
      .from("habit_logs")
      .upsert(
        {
          owner_id: log.ownerId,
          habit_id: log.habitId,
          on_date: log.onDate,
          done: log.done,
        },
        { onConflict: "habit_id,on_date" },
      )
      .select("*")
      .single<HabitLogRow>();
    return habitLogFromRow(unwrap(result, "habit_logs", "saveHabitLog"));
  }
}
