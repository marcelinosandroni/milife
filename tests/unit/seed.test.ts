import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { planProgress } from "@/lib/domain/plans";
import { prefillAdvances, weekEvidence } from "@/lib/domain/reviews";
import {
  buildSeedDataset,
  DEMO_OWNER_ID,
  SEED_COUNTS,
  SEED_WEEK_START,
} from "@/lib/seed/dataset";
import {
  computeSeedIdeaConversion,
  computeSeedInsights,
  computeSeedStreak,
  GOLDEN,
  GOLDEN_DATASET,
  weekCommitmentsFor,
} from "@/lib/seed/golden";
import { renderSeedSql } from "@/lib/seed/sql";

describe("demo seed fixtures", () => {
  const dataset = GOLDEN_DATASET;
  const insights = computeSeedInsights(dataset);

  it("is deterministic and scoped to the requested owner", () => {
    const again = buildSeedDataset();
    expect(again).toEqual(dataset);
    expect(dataset.ownerId).toBe(DEMO_OWNER_ID);

    const customOwner = "00000000-0000-4000-8000-0000000000aa";
    const forOther = buildSeedDataset(customOwner);
    expect(forOther.ownerId).toBe(customOwner);
    expect(forOther.tasks.every((task) => task.ownerId === customOwner)).toBe(true);
    expect(forOther.tasks.map((task) => task.id)).toEqual(
      dataset.tasks.map((task) => task.id),
    );
  });

  it("has globally unique ids", () => {
    const ids = [
      dataset.ownerId,
      dataset.identityId,
      dataset.snapshot.id,
      ...dataset.areas.map((row) => row.id),
      ...dataset.tasks.map((row) => row.id),
      ...dataset.inboxItems.map((row) => row.id),
      ...dataset.ideas.map((row) => row.id),
      ...dataset.skills.map((row) => row.id),
      ...dataset.experiences.map((row) => row.id),
      ...dataset.plans.map((row) => row.id),
      ...dataset.milestones.map((row) => row.id),
      ...dataset.habits.map((row) => row.id),
      ...dataset.habitLogs.map((row) => row.id),
      ...dataset.xpEvents.map((row) => row.id),
      dataset.review.id,
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("reproduces the Stitch counts: 6 areas · 14 tasks · 7 inbox · 9 ideas · 12 skills · 6 jobs · 4 plans · 4 habits", () => {
    const activeTasks = dataset.tasks.filter((task) => task.status !== "concluida");
    const completed = dataset.tasks.filter((task) => task.status === "concluida");

    expect(dataset.areas).toHaveLength(SEED_COUNTS.areas);
    expect(activeTasks).toHaveLength(SEED_COUNTS.activeTasks);
    expect(completed).toHaveLength(SEED_COUNTS.completedInWindow);
    expect(dataset.inboxItems.filter((item) => item.status === "pending")).toHaveLength(
      SEED_COUNTS.inbox,
    );
    expect(dataset.ideas).toHaveLength(SEED_COUNTS.ideas);
    expect(dataset.ideas.filter((idea) => idea.status === "incubating")).toHaveLength(7);
    expect(dataset.ideas.filter((idea) => idea.status !== "incubating")).toHaveLength(2);
    expect(dataset.skills).toHaveLength(SEED_COUNTS.skills);
    expect(dataset.experiences).toHaveLength(SEED_COUNTS.experiences);
    expect(dataset.plans).toHaveLength(SEED_COUNTS.plans);
    expect(dataset.habits).toHaveLength(SEED_COUNTS.habits);
    expect(new Set(dataset.areas.map((area) => area.slug)).size).toBe(6);
    expect(new Set(dataset.skills.map((skill) => skill.name)).size).toBe(12);
  });

  it("computes the Stitch metrics from facts: 84% · 4,2x · 14h20m · 22% · 68/32 · 3/4 habits", () => {
    expect(insights.labels).toEqual({
      procrastination: GOLDEN.insights.procrastinationLabel,
      focus: GOLDEN.insights.focusLabel,
      ideaConversion: GOLDEN.insights.ideaConversionLabel,
      balance: GOLDEN.insights.balanceLabel,
      consistency: GOLDEN.insights.consistencyLabel,
      habits: GOLDEN.insights.habitsLabel,
    });
    expect(insights.labels).toEqual({
      procrastination: "4,2x",
      focus: "14h20m",
      ideaConversion: "22%",
      balance: "68/32",
      consistency: "84%",
      habits: "3/4",
    });

    expect(insights.procrastination.completed).toBe(25);
    expect(insights.procrastination.postponements).toBe(105);
    expect(insights.procrastination.ratio).toBe(4.2);

    expect(insights.focus.minutes).toBe(860);
    expect(insights.focus.hours).toBe(14);
    expect(insights.focus.minutesPart).toBe(20);
    expect(insights.focus.from).toBe(SEED_WEEK_START);
    expect(insights.focus.to).toBe(dataset.today);

    expect(insights.ideaConversion.total).toBe(9);
    expect(insights.ideaConversion.converted).toBe(2);
    expect(insights.ideaConversion.rate).toBe(22);

    expect(insights.balance.total).toBe(25);
    expect(insights.balance.topPercent).toBe(68);
    expect(insights.balance.restPercent).toBe(32);
    const slugById = new Map(dataset.areas.map((area) => [area.id, area.slug]));
    expect(insights.balance.top.map((share) => slugById.get(share.areaId))).toEqual([
      "carreira",
      "financas",
    ]);

    expect(insights.consistency.commitments).toBe(19);
    expect(insights.consistency.delivered).toBe(16);
    expect(insights.consistency.percent).toBe(84);

    expect(insights.habits).toEqual({ done: 3, total: 4, percent: 75, allDone: false });
  });

  it("derives 16 deliveries and the golden plan progress from milestones: 75/92/40/60%", () => {
    const evidence = weekEvidence(dataset.tasks, SEED_WEEK_START);
    expect(evidence.count).toBe(16);
    expect(evidence.weekStart).toBe("2026-12-14");
    expect(prefillAdvances(evidence)).toHaveLength(16);

    const percentByPlanTitle = Object.fromEntries(
      dataset.plans.map((plan) => [
        plan.title,
        planProgress(
          dataset.milestones.filter((milestone) => milestone.planId === plan.id),
        ).percent,
      ]),
    );
    expect(percentByPlanTitle).toEqual({
      "Arquitetura Multi-Região": 75,
      "Reserva Internacional 35%": 92,
      "Domínio Prático de Rust Async": 40,
      "Base Aeróbica & 10km Sub-48min": 60,
    });

    const totals = dataset.plans.map((plan) => {
      const progress = planProgress(
        dataset.milestones.filter((milestone) => milestone.planId === plan.id),
      );
      return `${progress.done}/${progress.total}`;
    });
    expect(totals).toEqual(["6/8", "11/12", "2/5", "3/5"]);
  });

  it("keeps the 30-day telemetry coherent: 19-day active streak, 30 days with XP events, 3/4 habits today", () => {
    const streak = computeSeedStreak(dataset);
    expect(streak.current).toBe(GOLDEN.streak.current);
    expect(streak.longest).toBe(GOLDEN.streak.longest);
    expect(streak.activeToday).toBe(true);
    expect(dataset.profile.streakCurrent).toBe(streak.current);
    expect(dataset.profile.streakLongest).toBe(streak.longest);
    expect(dataset.profile.lastActiveOn).toBe(dataset.today);

    expect(dataset.habitLogs).toHaveLength(GOLDEN.xp.habitLogs);
    expect(dataset.xpEvents).toHaveLength(GOLDEN.xp.events);
    expect(dataset.xpEvents.every((event) => event.points > 0)).toBe(true);
    expect(new Set(dataset.xpEvents.map((event) => event.onDate)).size).toBe(
      GOLDEN.xp.daysWithEvents,
    );

    const commitments = weekCommitmentsFor(dataset.tasks, dataset.today);
    expect(commitments).toHaveLength(19);
    expect(
      commitments.filter((c) => c.status === "concluida" && c.postponedCount === 0),
    ).toHaveLength(16);
    expect(commitments.filter((c) => c.status !== "concluida")).toHaveLength(3);

    expect(computeSeedIdeaConversion(dataset).rate).toBe(22);
  });

  it("keeps domain invariants: every skill has evidence, review is a 4-step draft at week 51", () => {
    expect(dataset.skills.every((skill) => skill.evidence.trim().length > 0)).toBe(true);
    expect(dataset.skills.every((skill) => skill.level >= 1 && skill.level <= 5)).toBe(
      true,
    );
    expect(dataset.experiences.every((experience) => experience.startYear >= 1900)).toBe(
      true,
    );
    expect(dataset.review.weekStart).toBe("2026-12-14");
    expect(dataset.review.status).toBe("draft");
    expect(dataset.review.advances).toHaveLength(3);
    expect(dataset.review.blockers).toBe("");
    expect(dataset.inboxItems.every((item) => item.status === "pending")).toBe(true);
    expect(dataset.habits.every((habit) => habit.active)).toBe(true);
  });

  it("ships the generated SQL artifact in sync with the fixtures", () => {
    const artifact = readFileSync(resolve(process.cwd(), "supabase/seed.sql"), "utf8");
    expect(artifact).toBe(renderSeedSql(GOLDEN_DATASET));
    expect(artifact).toContain("insert into auth.users");
    expect(artifact).toContain("insert into milife.insights_snapshots");
    expect(artifact).toContain("4,2x");
    expect(artifact).toContain("14h20m");
    expect(artifact).toContain("68/32");
    expect(artifact).toContain("delete from milife.xp_events");
  });
});
