import type { Area } from "@/lib/domain/areas";
import type { AchievementCode } from "@/lib/domain/gamification";
import type { Habit } from "@/lib/domain/habits";
import type { Idea } from "@/lib/domain/ideas";
import type { CalendarDate, Id, XpEvent } from "@/lib/domain/kernel";
import type { Milestone } from "@/lib/domain/plans";
import type {
  AchievementRecord,
  InboxItem,
  Repositories,
  StoredHabitLog,
} from "@/lib/domain/ports";
import type { Review } from "@/lib/domain/reviews";
import type { Task } from "@/lib/domain/tasks";

/** In-memory backing state for action tests (a fake repository client). */
export interface FakeState {
  areas: Area[];
  inbox: InboxItem[];
  tasks: Task[];
  ideas: Idea[];
  milestones: Milestone[];
  habits: Habit[];
  habitLogs: StoredHabitLog[];
  reviews: Review[];
  xpEvents: XpEvent[];
  achievements: AchievementRecord[];
}

export function createFakeState(): FakeState {
  return {
    areas: [],
    inbox: [],
    tasks: [],
    ideas: [],
    milestones: [],
    habits: [],
    habitLogs: [],
    reviews: [],
    xpEvents: [],
    achievements: [],
  };
}

function upsertById<T extends { id: Id }>(rows: T[], row: T): T {
  const index = rows.findIndex((item) => item.id === row.id);
  if (index >= 0) {
    rows[index] = row;
  } else {
    rows.push(row);
  }
  return row;
}

/**
 * Builds a `Repositories` implementation over an in-memory state. Only the
 * methods the actions call are implemented; everything else is absent and
 * would fail loudly if an action reached for it.
 */
export function createFakeRepos(state: FakeState = createFakeState()): {
  repos: Repositories;
  state: FakeState;
} {
  const inbox = {
    list: async (filter?: { status?: InboxItem["status"]; limit?: number }) =>
      state.inbox.filter((item) => !filter?.status || item.status === filter.status),
    findById: async (id: Id) => state.inbox.find((item) => item.id === id) ?? null,
    create: async (item: InboxItem) => {
      state.inbox.push(item);
      return item;
    },
    save: async (item: InboxItem) => upsertById(state.inbox, item),
  };

  const tasks = {
    list: async (filter?: {
      status?: Task["status"];
      areaId?: Id | null;
      energy?: Task["energy"];
      priority?: Task["priority"];
      dueFrom?: string;
      dueTo?: string;
    }) =>
      state.tasks.filter(
        (task) =>
          (filter?.status === undefined || task.status === filter.status) &&
          (filter?.areaId === undefined || task.areaId === filter.areaId) &&
          (filter?.energy === undefined || task.energy === filter.energy) &&
          (filter?.priority === undefined || task.priority === filter.priority) &&
          (filter?.dueFrom === undefined ||
            (task.dueOn !== null && task.dueOn >= filter.dueFrom)) &&
          (filter?.dueTo === undefined ||
            (task.dueOn !== null && task.dueOn <= filter.dueTo)),
      ),
    findById: async (id: Id) => state.tasks.find((task) => task.id === id) ?? null,
    create: async (task: Task) => {
      state.tasks.push(task);
      return task;
    },
    save: async (task: Task) => upsertById(state.tasks, task),
  };

  const ideas = {
    list: async () => [...state.ideas],
    findById: async (id: Id) => state.ideas.find((idea) => idea.id === id) ?? null,
    create: async (idea: Idea) => {
      state.ideas.push(idea);
      return idea;
    },
    save: async (idea: Idea) => upsertById(state.ideas, idea),
  };

  const areas = {
    list: async () => [...state.areas],
    findById: async (id: Id) => state.areas.find((area) => area.id === id) ?? null,
    findBySlug: async (slug: string) =>
      state.areas.find((area) => area.slug === slug) ?? null,
    create: async (area: Area) => {
      state.areas.push(area);
      return area;
    },
    save: async (area: Area) => upsertById(state.areas, area),
  };

  const plans = {
    list: async () => [],
    findById: async () => null,
    create: async () => {
      throw new Error("fake plans.create not implemented");
    },
    save: async () => {
      throw new Error("fake plans.save not implemented");
    },
    listMilestones: async (planId?: Id) =>
      state.milestones.filter(
        (milestone) => planId === undefined || milestone.planId === planId,
      ),
    findMilestone: async (id: Id) =>
      state.milestones.find((milestone) => milestone.id === id) ?? null,
    createMilestone: async (milestone: Milestone) => {
      state.milestones.push(milestone);
      return milestone;
    },
    saveMilestone: async (milestone: Milestone) =>
      upsertById(state.milestones, milestone),
  };

  const content = {
    listHabits: async (filter?: { active?: boolean; ownerId?: Id }) =>
      state.habits.filter(
        (habit) =>
          (filter?.active === undefined || habit.active === filter.active) &&
          (filter?.ownerId === undefined || habit.ownerId === filter.ownerId),
      ),
    findHabit: async (id: Id) => state.habits.find((habit) => habit.id === id) ?? null,
    createHabit: async (habit: Habit) => {
      state.habits.push(habit);
      return habit;
    },
    saveHabit: async (habit: Habit) => upsertById(state.habits, habit),
    listHabitLogs: async (filter?: {
      habitId?: Id;
      from?: CalendarDate;
      to?: CalendarDate;
    }) =>
      state.habitLogs.filter(
        (log) =>
          (filter?.habitId === undefined || log.habitId === filter.habitId) &&
          (filter?.from === undefined || log.onDate >= filter.from) &&
          (filter?.to === undefined || log.onDate <= filter.to),
      ),
    saveHabitLog: async (log: StoredHabitLog) => {
      const index = state.habitLogs.findIndex(
        (row) => row.habitId === log.habitId && row.onDate === log.onDate,
      );
      if (index >= 0) {
        state.habitLogs[index] = log;
      } else {
        state.habitLogs.push(log);
      }
      return log;
    },
  };

  const reviews = {
    list: async () => [...state.reviews],
    findById: async (id: Id) => state.reviews.find((review) => review.id === id) ?? null,
    findByWeek: async (weekStart: CalendarDate) =>
      state.reviews.find((review) => review.weekStart === weekStart) ?? null,
    create: async (review: Review) => {
      state.reviews.push(review);
      return review;
    },
    save: async (review: Review) => upsertById(state.reviews, review),
  };

  const gamification = {
    record: async (events: readonly XpEvent[]) => {
      state.xpEvents.push(...events);
    },
    listXpEvents: async () => [],
    listAchievements: async () => [...state.achievements],
    unlockAchievement: async (_ownerId: Id, code: AchievementCode, now = new Date()) => {
      if (!state.achievements.some((record) => record.code === code)) {
        state.achievements.push({ code, unlockedAt: now });
      }
    },
    findDailyMission: async () => null,
    saveDailyMission: async () => {
      throw new Error("fake gamification.saveDailyMission not implemented");
    },
    markDailyMissionDone: async () => {
      throw new Error("fake gamification.markDailyMissionDone not implemented");
    },
    getStreak: async () => ({ current: 0, longest: 0, lastActiveOn: null }),
    saveStreak: async () => {},
  };

  const repos = {
    tasks,
    areas,
    ideas,
    inbox,
    plans,
    content,
    reviews,
    gamification,
  } as unknown as Repositories;

  return { repos, state };
}
