"use client";

import type { Experience, Skill, SkillLevel, TimelineWindow } from "@/lib/domain/content";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { cn } from "@/shared/lib/cn";
import { useIsDesktop } from "@/shared/lib/use-media-query";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/shared/ui";

const LEVEL_LABEL_KEYS: Record<number, TranslationKey> = {
  1: "skills.level1",
  2: "skills.level2",
  3: "skills.level3",
  4: "skills.level4",
  5: "skills.level5",
};

/** Stitch tones: mastery (L4–L5) mint, in-progress (L1–L2) lime, L3 neutral. */
const LEVEL_TONES: Record<number, string> = {
  1: "border-primary-container/30 bg-primary-container/10 text-primary",
  2: "border-primary-container/30 bg-primary-container/10 text-primary",
  3: "border-border-prominent bg-surface-container-low text-text-secondary",
  4: "border-secondary/30 bg-secondary/10 text-secondary",
  5: "border-secondary/30 bg-secondary/10 text-secondary",
};

const TIMELINE_DOT_TONES = ["bg-primary-container", "bg-secondary", "bg-text-secondary"];

function evidenceParts(evidence: string): string[] {
  return evidence
    .split("·")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function levelLabelKey(level: SkillLevel): TranslationKey {
  return LEVEL_LABEL_KEYS[level] ?? "skills.level";
}

function SkillCard({ skill }: { skill: Skill }) {
  const t = useT();
  const parts = evidenceParts(skill.evidence);

  return (
    <article className="card flex flex-col gap-3" data-skill-level={skill.level}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-headline-sm text-text-primary">{skill.name}</h3>
        <span
          className={cn(
            "label-mono shrink-0 rounded border px-2 py-1",
            LEVEL_TONES[skill.level] ?? LEVEL_TONES[3],
          )}
        >
          {t(levelLabelKey(skill.level))}
        </span>
      </div>
      {skill.description ? (
        <p className="text-body-sm text-text-secondary">{skill.description}</p>
      ) : null}
      {parts.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border-subtle pt-3">
          <span className="label-mono">{t("skills.evidence")}</span>
          <ul className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {parts.map((part, index) => (
              <li
                key={part}
                className="flex items-center gap-2 font-mono text-code-inline text-primary-container"
              >
                {index > 0 ? (
                  <span aria-hidden="true" className="text-text-muted">
                    ·
                  </span>
                ) : null}
                <span>{part}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}

function SkillList({ skills }: { skills: readonly Skill[] }) {
  const t = useT();

  if (skills.length === 0) {
    return <p className="card text-body-sm text-text-secondary">{t("skills.empty")}</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {skills.map((skill) => (
        <SkillCard key={skill.id} skill={skill} />
      ))}
    </div>
  );
}

function SkillsBlock({ skills }: { skills: readonly Skill[] }) {
  const t = useT();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-headline-md text-text-primary">{t("skills.matrix")}</h2>
        <span className="font-mono text-code-inline text-text-secondary">
          {skills.length} {t("skills.mapped")}
        </span>
      </div>
      <SkillList skills={skills} />
    </div>
  );
}

function periodLabel(experience: Experience, presentLabel: string): string {
  const end = experience.endYear === null ? presentLabel : String(experience.endYear);
  return `${experience.startYear} — ${end}`;
}

function TimelineBlock({ timeline }: { timeline: TimelineWindow | null }) {
  const t = useT();

  if (timeline === null) {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-headline-md text-text-primary">
          {t("experiences.timeline")}
        </h2>
        <p className="card text-body-sm text-text-secondary">{t("experiences.empty")}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-headline-md text-text-primary">
          {t("experiences.timeline")}
        </h2>
        <span className="font-mono text-code-inline text-text-secondary">
          {timeline.startYear} — {timeline.endYear}
        </span>
      </div>
      <div className="card">
        <ol className="relative ml-2 flex flex-col gap-6 border-l border-border-prominent pl-6">
          {timeline.items.map((experience, index) => (
            <li key={experience.id} className="relative">
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-1.5 -left-[31px] h-2.5 w-2.5 rounded-full",
                  TIMELINE_DOT_TONES[index % TIMELINE_DOT_TONES.length],
                )}
              />
              <p className="label-mono text-text-secondary">
                {periodLabel(experience, t("experiences.present"))}
              </p>
              <h3 className="mt-1 text-headline-sm text-text-primary">
                {experience.role} · {experience.company}
              </h3>
              {experience.impact ? (
                <p className="mt-1 text-body-sm text-text-secondary">
                  {experience.impact}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export interface SkillsScreenProps {
  skills: Skill[];
  timeline: TimelineWindow | null;
}

/**
 * Screen 06 from Stitch. Desktop puts the skill matrix and the experience
 * timeline side by side; below 768px the same two sections become UI SDK tabs
 * with arrow/Home/End keyboard navigation.
 */
export function SkillsScreen({ skills, timeline }: SkillsScreenProps) {
  const t = useT();
  const isDesktop = useIsDesktop();

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="label-mono">{t("skills.eyebrow")}</p>
        <h1 className="text-headline-md text-text-primary md:text-headline-lg">
          {t("skills.screenTitle")}
        </h1>
      </header>

      {isDesktop ? (
        <div className="grid grid-cols-12 items-start gap-8">
          <section
            aria-label={t("skills.matrix")}
            className="col-span-7 flex flex-col gap-4"
          >
            <SkillsBlock skills={skills} />
          </section>
          <section
            aria-label={t("experiences.timeline")}
            className="col-span-5 flex flex-col gap-4"
          >
            <TimelineBlock timeline={timeline} />
          </section>
        </div>
      ) : (
        <Tabs defaultValue="skills">
          <TabsList aria-label={t("skills.tabsLabel")}>
            <TabsTab value="skills">{t("skills.title")}</TabsTab>
            <TabsTab value="experiences">{t("experiences.title")}</TabsTab>
          </TabsList>
          <TabsPanel value="skills">
            <SkillsBlock skills={skills} />
          </TabsPanel>
          <TabsPanel value="experiences">
            <TimelineBlock timeline={timeline} />
          </TabsPanel>
        </Tabs>
      )}
    </div>
  );
}
