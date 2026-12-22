import type { CalendarDate, Id } from "@/lib/domain/kernel";
import type { ReviewRepo } from "@/lib/domain/ports";
import type { Review } from "@/lib/domain/reviews";
import { type RepoClient, unwrap, unwrapList, unwrapMaybe } from "./errors";
import { type ReviewRow, reviewFromRow, reviewToRow } from "./mappers";

export class SupabaseReviewRepo implements ReviewRepo {
  constructor(private readonly client: RepoClient) {}

  async list(filter: { ownerId?: Id } = {}): Promise<Review[]> {
    let query = this.client
      .from("reviews")
      .select("*")
      .order("week_start", { ascending: false });
    if (filter.ownerId !== undefined) {
      query = query.eq("owner_id", filter.ownerId);
    }
    const result = await query.overrideTypes<ReviewRow[], { merge: false }>();
    return unwrapList(result, "reviews", "list").map(reviewFromRow);
  }

  async findById(id: Id): Promise<Review | null> {
    const result = await this.client
      .from("reviews")
      .select("*")
      .eq("id", id)
      .maybeSingle<ReviewRow>();
    const row = unwrapMaybe(result, "reviews", "findById");
    return row ? reviewFromRow(row) : null;
  }

  async findByWeek(weekStart: CalendarDate): Promise<Review | null> {
    const result = await this.client
      .from("reviews")
      .select("*")
      .eq("week_start", weekStart)
      .maybeSingle<ReviewRow>();
    const row = unwrapMaybe(result, "reviews", "findByWeek");
    return row ? reviewFromRow(row) : null;
  }

  async create(review: Review): Promise<Review> {
    const result = await this.client
      .from("reviews")
      .insert(reviewToRow(review))
      .select("*")
      .single<ReviewRow>();
    return reviewFromRow(unwrap(result, "reviews", "create"));
  }

  async save(review: Review): Promise<Review> {
    const result = await this.client
      .from("reviews")
      .update(reviewToRow(review))
      .eq("id", review.id)
      .eq("owner_id", review.ownerId)
      .select("*")
      .single<ReviewRow>();
    return reviewFromRow(unwrap(result, "reviews", "save"));
  }
}
