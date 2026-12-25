import type { Id } from "@/lib/domain/kernel";
import type { TaskFilter, TaskRepo } from "@/lib/domain/ports";
import type { Task } from "@/lib/domain/tasks";
import { type RepoClient, unwrap, unwrapList, unwrapMaybe } from "./errors";
import { type TaskRow, taskFromRow, taskToRow } from "./mappers";

export class SupabaseTaskRepo implements TaskRepo {
  constructor(private readonly client: RepoClient) {}

  async list(filter: TaskFilter = {}): Promise<Task[]> {
    let query = this.client
      .from("tasks")
      .select("*")
      .order("created_at", { ascending: false });
    if (filter.status !== undefined) {
      query = query.eq("status", filter.status);
    }
    if (filter.areaId !== undefined) {
      query = query.eq("area_id", filter.areaId);
    }
    if (filter.ownerId !== undefined) {
      query = query.eq("owner_id", filter.ownerId);
    }
    if (filter.energy !== undefined) {
      query = query.eq("energy", filter.energy);
    }
    if (filter.priority !== undefined) {
      query =
        filter.priority === null
          ? query.is("priority", null)
          : query.eq("priority", filter.priority);
    }
    // Inclusive date range on the calendar day; NULL due dates never match.
    if (filter.dueFrom !== undefined) {
      query = query.gte("due_on", filter.dueFrom);
    }
    if (filter.dueTo !== undefined) {
      query = query.lte("due_on", filter.dueTo);
    }
    if (filter.limit !== undefined) {
      query = query.limit(filter.limit);
    }
    const rows = unwrapList(
      await query.overrideTypes<TaskRow[], { merge: false }>(),
      "tasks",
      "list",
    );
    return rows.map(taskFromRow);
  }

  async findById(id: Id): Promise<Task | null> {
    const result = await this.client
      .from("tasks")
      .select("*")
      .eq("id", id)
      .maybeSingle<TaskRow>();
    const row = unwrapMaybe(result, "tasks", "findById");
    return row ? taskFromRow(row) : null;
  }

  async create(task: Task): Promise<Task> {
    const result = await this.client
      .from("tasks")
      .insert(taskToRow(task))
      .select("*")
      .single<TaskRow>();
    return taskFromRow(unwrap(result, "tasks", "create"));
  }

  async save(task: Task): Promise<Task> {
    const result = await this.client
      .from("tasks")
      .update(taskToRow(task))
      .eq("id", task.id)
      .eq("owner_id", task.ownerId)
      .select("*")
      .single<TaskRow>();
    return taskFromRow(unwrap(result, "tasks", "save"));
  }
}
