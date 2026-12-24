import type { AchievementCode } from "@/lib/domain/gamification";
import type { CalendarDate, Id, XpEvent } from "@/lib/domain/kernel";
import type {
  AchievementRecord,
  DailyMissionRecord,
  GamificationRepo,
  StreakRecord,
  XpEventRecord,
} from "@/lib/domain/ports";
import {
  assertNoError,
  type RepoClient,
  unwrap,
  unwrapList,
  unwrapMaybe,
} from "./errors";
import {
  type AchievementRow,
  achievementFromRow,
  type DailyMissionRow,
  dailyMissionFromRow,
  type ProfileStreakRow,
  type XpEventRow,
  xpEventFromRow,
} from "./mappers";

export class SupabaseGamificationRepo implements GamificationRepo {
  constructor(private readonly client: RepoClient) {}

  async record(events: readonly XpEvent[], ownerId?: Id): Promise<void> {
    if (events.length === 0) {
      return;
    }
    const result = await this.client.from("xp_events").insert(
      events.map((event) => ({
        ...(ownerId === undefined ? {} : { owner_id: ownerId }),
        kind: event.kind,
        points: event.points,
        ref_id: event.refId,
        on_date: event.onDate,
      })),
    );
    assertNoError(result, "xp_events", "record");
  }

  async listXpEvents(filter: { ownerId?: Id } = {}): Promise<XpEventRecord[]> {
    let query = this.client
      .from("xp_events")
      .select("*")
      .order("created_at", { ascending: false });
    if (filter.ownerId !== undefined) {
      query = query.eq("owner_id", filter.ownerId);
    }
    const result = await query.overrideTypes<XpEventRow[], { merge: false }>();
    return unwrapList(result, "xp_events", "listXpEvents").map(xpEventFromRow);
  }

  async listAchievements(): Promise<AchievementRecord[]> {
    const result = await this.client
      .from("achievements")
      .select("code, unlocked_at")
      .order("unlocked_at", { ascending: true })
      .overrideTypes<AchievementRow[], { merge: false }>();
    return unwrapList(result, "achievements", "listAchievements").map(achievementFromRow);
  }

  async unlockAchievement(
    ownerId: Id,
    code: AchievementCode,
    now: Date = new Date(),
  ): Promise<void> {
    const result = await this.client.from("achievements").upsert(
      {
        owner_id: ownerId,
        code,
        unlocked_at: now.toISOString(),
      },
      { onConflict: "owner_id,code", ignoreDuplicates: true },
    );
    assertNoError(result, "achievements", "unlockAchievement");
  }

  async findDailyMission(
    ownerId: Id,
    onDate: CalendarDate,
  ): Promise<DailyMissionRecord | null> {
    const result = await this.client
      .from("daily_missions")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("on_date", onDate)
      .maybeSingle<DailyMissionRow>();
    const row = unwrapMaybe(result, "daily_missions", "findDailyMission");
    return row ? dailyMissionFromRow(row) : null;
  }

  async saveDailyMission(mission: DailyMissionRecord): Promise<DailyMissionRecord> {
    const result = await this.client
      .from("daily_missions")
      .upsert(
        {
          owner_id: mission.ownerId,
          on_date: mission.onDate,
          code: mission.code,
          title: mission.title,
          xp: mission.xp,
          done: mission.done,
        },
        { onConflict: "owner_id,on_date" },
      )
      .select("*")
      .single<DailyMissionRow>();
    return dailyMissionFromRow(unwrap(result, "daily_missions", "saveDailyMission"));
  }

  async markDailyMissionDone(ownerId: Id, onDate: CalendarDate): Promise<void> {
    const result = await this.client
      .from("daily_missions")
      .update({ done: true })
      .eq("owner_id", ownerId)
      .eq("on_date", onDate)
      .select("on_date")
      .maybeSingle<{ on_date: CalendarDate }>();
    unwrapMaybe(result, "daily_missions", "markDailyMissionDone");
  }

  async getStreak(ownerId: Id): Promise<StreakRecord> {
    const result = await this.client
      .from("profiles")
      .select("id, streak_current, streak_longest, last_active_on")
      .eq("id", ownerId)
      .maybeSingle<ProfileStreakRow>();
    const row = unwrapMaybe(result, "profiles", "getStreak");
    if (!row) {
      return { current: 0, longest: 0, lastActiveOn: null };
    }
    return {
      current: row.streak_current,
      longest: row.streak_longest,
      lastActiveOn: row.last_active_on,
    };
  }

  async saveStreak(ownerId: Id, streak: StreakRecord): Promise<void> {
    const result = await this.client
      .from("profiles")
      .upsert(
        {
          id: ownerId,
          streak_current: streak.current,
          streak_longest: streak.longest,
          last_active_on: streak.lastActiveOn,
        },
        { onConflict: "id" },
      )
      .select("id")
      .single<{ id: Id }>();
    unwrap(result, "profiles", "saveStreak");
  }
}
