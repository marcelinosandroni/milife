import type { Id } from "@/lib/domain/kernel";
import type { Repositories } from "@/lib/domain/ports";

/**
 * Repositories an MCP tool is allowed to read. The MCP handler authenticates
 * with a bearer token and talks to Supabase through the service-role client,
 * which bypasses RLS — so every read must be scoped back to the token owner
 * here before a tool touches it.
 */
export type McpReadRepos = Pick<
  Repositories,
  | "tasks"
  | "areas"
  | "ideas"
  | "inbox"
  | "content"
  | "reviews"
  | "gamification"
  | "insights"
>;

/** Raised when code behind an MCP token tries to write or read across owners. */
export class OwnerScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OwnerScopeError";
  }
}

/**
 * Wraps service-role repositories so they behave like the owner-scoped client
 * an authenticated user would get through RLS. Reads keep only rows owned by
 * `ownerId`; writes that cannot be stamped with that owner are rejected.
 *
 * Gamification rows are keyed by owner in the queries except achievements,
 * which have no owner column. Those methods throw here instead of leaking.
 */
export function scopeReposToOwner(repos: McpReadRepos, ownerId: Id): McpReadRepos {
  const assertOwner = (owner: Id, operation: string): void => {
    if (owner !== ownerId) {
      throw new OwnerScopeError(`${operation} cannot access another owner's data`);
    }
  };
  const owned = <T extends { ownerId: Id }>(row: T | null): T | null =>
    row !== null && row.ownerId === ownerId ? row : null;

  return {
    tasks: {
      async list(filter = {}) {
        const { limit, ...query } = filter;
        const rows = await repos.tasks.list({ ...query, ownerId });
        const mine = rows.filter((row) => row.ownerId === ownerId);
        return limit === undefined ? mine : mine.slice(0, limit);
      },
      async findById(id) {
        return owned(await repos.tasks.findById(id));
      },
      async create(task) {
        assertOwner(task.ownerId, "tasks.create");
        return repos.tasks.create(task);
      },
      async save(task) {
        assertOwner(task.ownerId, "tasks.save");
        return repos.tasks.save(task);
      },
    },
    areas: {
      async list() {
        const rows = await repos.areas.list(ownerId);
        return rows.filter((row) => row.ownerId === ownerId);
      },
      async findById(id) {
        return owned(await repos.areas.findById(id));
      },
      async findBySlug(slug) {
        const rows = await repos.areas.list(ownerId);
        return rows.find((row) => row.ownerId === ownerId && row.slug === slug) ?? null;
      },
      async create(area) {
        assertOwner(area.ownerId, "areas.create");
        return repos.areas.create(area);
      },
      async save(area) {
        assertOwner(area.ownerId, "areas.save");
        return repos.areas.save(area);
      },
    },
    ideas: {
      async list(filter = {}) {
        const rows = await repos.ideas.list({ ...filter, ownerId });
        return rows.filter((row) => row.ownerId === ownerId);
      },
      async findById(id) {
        return owned(await repos.ideas.findById(id));
      },
      async create(idea) {
        assertOwner(idea.ownerId, "ideas.create");
        return repos.ideas.create(idea);
      },
      async save(idea) {
        assertOwner(idea.ownerId, "ideas.save");
        return repos.ideas.save(idea);
      },
    },
    inbox: {
      async list(filter = {}) {
        const { limit, status } = filter;
        const rows = await repos.inbox.list(status === undefined ? {} : { status });
        const mine = rows.filter((row) => row.ownerId === ownerId);
        return limit === undefined ? mine : mine.slice(0, limit);
      },
      async findById(id) {
        return owned(await repos.inbox.findById(id));
      },
      async create(item) {
        assertOwner(item.ownerId, "inbox.create");
        return repos.inbox.create(item);
      },
      async save(item) {
        assertOwner(item.ownerId, "inbox.save");
        return repos.inbox.save(item);
      },
    },
    content: {
      async listSkills() {
        const rows = await repos.content.listSkills({ ownerId });
        return rows.filter((row) => row.ownerId === ownerId);
      },
      async findSkill(id) {
        return owned(await repos.content.findSkill(id));
      },
      async createSkill(skill) {
        assertOwner(skill.ownerId, "content.createSkill");
        return repos.content.createSkill(skill);
      },
      async saveSkill(skill) {
        assertOwner(skill.ownerId, "content.saveSkill");
        return repos.content.saveSkill(skill);
      },
      async listExperiences() {
        const rows = await repos.content.listExperiences({ ownerId });
        return rows.filter((row) => row.ownerId === ownerId);
      },
      async createExperience(experience) {
        assertOwner(experience.ownerId, "content.createExperience");
        return repos.content.createExperience(experience);
      },
      async saveExperience(experience) {
        assertOwner(experience.ownerId, "content.saveExperience");
        return repos.content.saveExperience(experience);
      },
      async listHabits(filter = {}) {
        const rows = await repos.content.listHabits({ ...filter, ownerId });
        return rows.filter((row) => row.ownerId === ownerId);
      },
      async findHabit(id) {
        return owned(await repos.content.findHabit(id));
      },
      async createHabit(habit) {
        assertOwner(habit.ownerId, "content.createHabit");
        return repos.content.createHabit(habit);
      },
      async saveHabit(habit) {
        assertOwner(habit.ownerId, "content.saveHabit");
        return repos.content.saveHabit(habit);
      },
      async listHabitLogs(filter = {}) {
        const rows = await repos.content.listHabitLogs({ ...filter, ownerId });
        return rows.filter((row) => row.ownerId === ownerId);
      },
      async saveHabitLog(log) {
        assertOwner(log.ownerId, "content.saveHabitLog");
        return repos.content.saveHabitLog(log);
      },
    },
    reviews: {
      async list() {
        const rows = await repos.reviews.list({ ownerId });
        return rows.filter((row) => row.ownerId === ownerId);
      },
      async findById(id) {
        return owned(await repos.reviews.findById(id));
      },
      async findByWeek(weekStart) {
        const rows = await repos.reviews.list({ ownerId });
        return (
          rows.find((row) => row.ownerId === ownerId && row.weekStart === weekStart) ??
          null
        );
      },
      async create(review) {
        assertOwner(review.ownerId, "reviews.create");
        return repos.reviews.create(review);
      },
      async save(review) {
        assertOwner(review.ownerId, "reviews.save");
        return repos.reviews.save(review);
      },
    },
    gamification: {
      async record(events) {
        if (events.length > 0) {
          throw new OwnerScopeError(
            "gamification.record has no owner on the event and cannot be scoped",
          );
        }
      },
      async listXpEvents() {
        const rows = await repos.gamification.listXpEvents({ ownerId });
        return rows.filter((row) => row.ownerId === ownerId);
      },
      async listAchievements() {
        throw new OwnerScopeError(
          "gamification.listAchievements has no owner column and cannot be scoped",
        );
      },
      async unlockAchievement(owner, code, now) {
        assertOwner(owner, "gamification.unlockAchievement");
        return repos.gamification.unlockAchievement(owner, code, now);
      },
      async findDailyMission(owner, onDate) {
        assertOwner(owner, "gamification.findDailyMission");
        return repos.gamification.findDailyMission(owner, onDate);
      },
      async saveDailyMission(mission) {
        assertOwner(mission.ownerId, "gamification.saveDailyMission");
        return repos.gamification.saveDailyMission(mission);
      },
      async markDailyMissionDone(owner, onDate) {
        assertOwner(owner, "gamification.markDailyMissionDone");
        return repos.gamification.markDailyMissionDone(owner, onDate);
      },
      async getStreak(owner) {
        assertOwner(owner, "gamification.getStreak");
        return repos.gamification.getStreak(owner);
      },
      async saveStreak(owner, streak) {
        assertOwner(owner, "gamification.saveStreak");
        return repos.gamification.saveStreak(owner, streak);
      },
    },
    insights: {
      async findSnapshot(owner, computedOn, windowDays) {
        assertOwner(owner, "insights.findSnapshot");
        return repos.insights.findSnapshot(owner, computedOn, windowDays);
      },
      async saveSnapshot(snapshot) {
        assertOwner(snapshot.ownerId, "insights.saveSnapshot");
        return repos.insights.saveSnapshot(snapshot);
      },
    },
  };
}
