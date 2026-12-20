import type { CalendarDate, Id } from "@/lib/domain/kernel";
import type { InsightsRepo, InsightsSnapshotRecord } from "@/lib/domain/ports";
import { type RepoClient, unwrap, unwrapMaybe } from "./errors";
import type { InsightsSnapshotRow } from "./mappers";

export class SupabaseInsightsRepo implements InsightsRepo {
  constructor(private readonly client: RepoClient) {}

  async findSnapshot(
    ownerId: Id,
    computedOn: CalendarDate,
    windowDays: number,
  ): Promise<InsightsSnapshotRecord | null> {
    const result = await this.client
      .from("insights_snapshots")
      .select("owner_id, computed_on, window_days, metrics")
      .eq("owner_id", ownerId)
      .eq("computed_on", computedOn)
      .eq("window_days", windowDays)
      .maybeSingle<InsightsSnapshotRow>();
    const row = unwrapMaybe(result, "insights_snapshots", "findSnapshot");
    if (!row) {
      return null;
    }
    return {
      ownerId: row.owner_id,
      computedOn: row.computed_on,
      windowDays: row.window_days,
      metrics: row.metrics,
    };
  }

  async saveSnapshot(snapshot: InsightsSnapshotRecord): Promise<InsightsSnapshotRecord> {
    const result = await this.client
      .from("insights_snapshots")
      .upsert(
        {
          owner_id: snapshot.ownerId,
          computed_on: snapshot.computedOn,
          window_days: snapshot.windowDays,
          metrics: snapshot.metrics,
        },
        { onConflict: "owner_id,computed_on,window_days" },
      )
      .select("owner_id, computed_on, window_days, metrics")
      .single<InsightsSnapshotRow>();
    const row = unwrap(result, "insights_snapshots", "saveSnapshot");
    return {
      ownerId: row.owner_id,
      computedOn: row.computed_on,
      windowDays: row.window_days,
      metrics: row.metrics,
    };
  }
}
