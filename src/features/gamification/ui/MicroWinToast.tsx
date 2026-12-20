"use client";

import { Check } from "lucide-react";

import { type Locale, t } from "@/lib/i18n/dictionary";
import {
  createToaster,
  Toast,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle,
} from "@/shared/ui";

/** Toast payload for a task completion or a mission completion. */
export type MicroWinToastData =
  | { kind: "task_completed"; xp: number; title: string }
  | { kind: "mission_done"; xp: number; code: string };

export function createMicroWinToaster() {
  return createToaster<string>({ duration: 4500 });
}

export type MicroWinToaster = ReturnType<typeof createMicroWinToaster>;

export function pushMicroWinToast(
  toaster: MicroWinToaster,
  award: MicroWinToastData,
  locale: Locale,
): void {
  toaster({
    title: `+${award.xp} XP ✓`,
    description:
      award.kind === "task_completed"
        ? award.title
        : t(locale, "gamification.dailyMission"),
    type: "success",
    data: award,
  });
}

function readData(data: unknown): MicroWinToastData | null {
  if (typeof data !== "object" || data === null || !("kind" in data)) {
    return null;
  }
  const candidate = data as { kind: unknown };
  return candidate.kind === "task_completed" || candidate.kind === "mission_done"
    ? (data as MicroWinToastData)
    : null;
}

export interface MicroWinToastProps {
  toaster: MicroWinToaster;
  locale?: Locale;
}

/** "+XP ✓" micro-win toast. No sound — visual confirmation only. */
export function MicroWinToast({ toaster, locale = "pt-BR" }: MicroWinToastProps) {
  return (
    <ToastRegion
      toaster={toaster}
      side="bottom"
      align="end"
      maxVisible={3}
      aria-label={t(locale, "gamification.microWin")}
    >
      {(item) => {
        const data = readData(item.data);
        return (
          <Toast data-testid="xp-toast" data-kind={data?.kind}>
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container"
            >
              <Check className="size-4" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <ToastTitle>{`+${data?.xp ?? 0} XP ✓`}</ToastTitle>
              {data ? (
                <ToastDescription>
                  {data.kind === "task_completed"
                    ? data.title
                    : t(locale, "gamification.dailyMission")}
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

/** Plan alias: the XP toast is the micro-win toast. */
export const XpToast = MicroWinToast;
