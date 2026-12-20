import type { Id } from "@/lib/domain/kernel";
import type { Milestone, Plan } from "@/lib/domain/plans";
import type { PlanFilter, PlanRepo } from "@/lib/domain/ports";
import { type RepoClient, unwrap, unwrapList, unwrapMaybe } from "./errors";
import {
  type MilestoneRow,
  milestoneFromRow,
  milestoneToRow,
  type PlanRow,
  planFromRow,
  planToRow,
} from "./mappers";

export class SupabasePlanRepo implements PlanRepo {
  constructor(private readonly client: RepoClient) {}

  async list(filter: PlanFilter = {}): Promise<Plan[]> {
    let query = this.client
      .from("plans")
      .select("*")
      .order("created_at", { ascending: false });
    if (filter.status !== undefined) {
      query = query.eq("status", filter.status);
    }
    if (filter.areaId !== undefined) {
      query = query.eq("area_id", filter.areaId);
    }
    const result = await query.overrideTypes<PlanRow[], { merge: false }>();
    return unwrapList(result, "plans", "list").map(planFromRow);
  }

  async findById(id: Id): Promise<Plan | null> {
    const result = await this.client
      .from("plans")
      .select("*")
      .eq("id", id)
      .maybeSingle<PlanRow>();
    const row = unwrapMaybe(result, "plans", "findById");
    return row ? planFromRow(row) : null;
  }

  async create(plan: Plan): Promise<Plan> {
    const result = await this.client
      .from("plans")
      .insert(planToRow(plan))
      .select("*")
      .single<PlanRow>();
    return planFromRow(unwrap(result, "plans", "create"));
  }

  async save(plan: Plan): Promise<Plan> {
    const result = await this.client
      .from("plans")
      .update(planToRow(plan))
      .eq("id", plan.id)
      .eq("owner_id", plan.ownerId)
      .select("*")
      .single<PlanRow>();
    return planFromRow(unwrap(result, "plans", "save"));
  }

  async listMilestones(planId?: Id): Promise<Milestone[]> {
    let query = this.client
      .from("milestones")
      .select("*")
      .order("sort", { ascending: true });
    if (planId !== undefined) {
      query = query.eq("plan_id", planId);
    }
    const result = await query.overrideTypes<MilestoneRow[], { merge: false }>();
    return unwrapList(result, "milestones", "listMilestones").map(milestoneFromRow);
  }

  async findMilestone(id: Id): Promise<Milestone | null> {
    const result = await this.client
      .from("milestones")
      .select("*")
      .eq("id", id)
      .maybeSingle<MilestoneRow>();
    const row = unwrapMaybe(result, "milestones", "findMilestone");
    return row ? milestoneFromRow(row) : null;
  }

  async createMilestone(milestone: Milestone): Promise<Milestone> {
    const result = await this.client
      .from("milestones")
      .insert(milestoneToRow(milestone))
      .select("*")
      .single<MilestoneRow>();
    return milestoneFromRow(unwrap(result, "milestones", "createMilestone"));
  }

  async saveMilestone(milestone: Milestone): Promise<Milestone> {
    const result = await this.client
      .from("milestones")
      .update(milestoneToRow(milestone))
      .eq("id", milestone.id)
      .eq("owner_id", milestone.ownerId)
      .select("*")
      .single<MilestoneRow>();
    return milestoneFromRow(unwrap(result, "milestones", "saveMilestone"));
  }
}
