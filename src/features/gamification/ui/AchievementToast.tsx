"use client";

import { Trophy } from "lucide-react";

import type { AchievementCode } from "@/lib/domain/gamification";
import { type Locale, t } from "@/lib/i18n/dictionary";
import {
  createToaster,
  Toast,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle,
} from "@/shared/ui";

import { achievementLabel } from "./achievement-labels";

export interface AchievementToastData {
  code: AchievementCode;
  xp: number;
}

export function createAchievementToaster() {
  return createToaster<string>({ duration: 6000 });
}

export type AchievementToaster = ReturnType<typeof createAchievementToaster>;

export function pushAchievementToast(
  toaster: AchievementToaster,
  award: AchievementToastData,
  locale: Locale,
): void {
  toaster({
    title: t(locale, "gamification.achievementUnlocked"),
    description: `${achievementLabel(locale, award.code)} · +${award.xp} XP`,
    type: "info",
    data: award,
  });
}

function readData(data: unknown): AchievementToastData | null {
  if (typeof data !== "object" || data === null || !("code" in data)) {
    return null;
  }
  return data as AchievementToastData;
}

export interface AchievementToastProps {
  toaster: AchievementToaster;
  locale?: Locale;
}

/** Unlocked-achievement toast. Fires once per code — the ledger dedupes. */
export function AchievementToast({ toaster, locale = "pt-BR" }: AchievementToastProps) {
  return (
    <ToastRegion
      toaster={toaster}
      side="top"
      align="end"
      maxVisible={2}
      aria-label={t(locale, "gamification.achievements")}
    >
      {(item) => {
        const data = readData(item.data);
        return (
          <Toast
            data-testid="achievement-toast"
            data-code={data?.code}
            className="border-primary/60"
          >
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"
            >
              <Trophy className="size-4" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <ToastTitle>{t(locale, "gamification.achievementUnlocked")}</ToastTitle>
              {data ? (
                <ToastDescription>
                  {achievementLabel(locale, data.code)} · +{data.xp} XP
                </ToastDescription>
              ) : null}
            </div>
            <ToastClose aria-label={t(locale, "common.close")}>×</ToastClose>
          </Toast>
        );
      }}
    </ToastRegion>
  );
}
