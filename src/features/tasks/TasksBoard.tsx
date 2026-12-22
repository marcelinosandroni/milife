"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useId, useMemo, useState } from "react";
import { completeTask, postponeTask } from "@/features/tasks/actions";
import type { Area } from "@/lib/domain/areas";
import type { CalendarDate } from "@/lib/domain/kernel";
import { ENERGIES, type Energy, type Task } from "@/lib/domain/tasks";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { type ChipItem, ChipSelect } from "@/shared/ui/chip";
import { VirtualList } from "@/shared/ui/virtual-list";
import { TaskRow } from "./TaskRow";
import {
  ALL_FILTER,
  areaCounts,
  countByEnergy,
  ENERGY_LABEL_KEYS,
  filterTasks,
  groupTasksByStatus,
  STATUS_LABEL_KEYS,
  statusDotClass,
} from "./task-view";

const ROW_HEIGHT = 80;

interface Notice {
  tone: "ok" | "error";
  text: string;
}

export interface TasksBoardProps {
  tasks: Task[];
  areas: Area[];
  today: CalendarDate;
}

export function TasksBoard({ tasks: initialTasks, areas, today }: TasksBoardProps) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const headingId = useId();

  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [areaFilter, setAreaFilter] = useState<string>(ALL_FILTER);
  const [energyFilter, setEnergyFilter] = useState<Energy | typeof ALL_FILTER>(
    ALL_FILTER,
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    setTasks(initialTasks);
  }, [initialTasks]);

  const areaById = useMemo(() => new Map(areas.map((area) => [area.id, area])), [areas]);

  const activeCount = useMemo(
    () => tasks.filter((task) => task.status !== "concluida").length,
    [tasks],
  );

  const areaItems = useMemo<ChipItem[]>(() => {
    const allLabel = t("tasks.filter.all");
    return [
      {
        value: ALL_FILTER,
        label: `${allLabel} (${countByEnergy(tasks, energyFilter)})`,
      },
      ...areaCounts(tasks, areas, energyFilter, locale).map((area) => ({
        value: area.id,
        label: `${area.name} (${area.count})`,
      })),
    ];
  }, [tasks, areas, energyFilter, locale, t]);

  const energyItems = useMemo<ChipItem[]>(
    () => [
      { value: ALL_FILTER, label: t("tasks.filter.all") },
      ...ENERGIES.map((energy) => ({
        value: energy,
        label: t(ENERGY_LABEL_KEYS[energy]),
      })),
    ],
    [t],
  );

  const filtered = useMemo(
    () => filterTasks(tasks, { areaId: areaFilter, energy: energyFilter }),
    [tasks, areaFilter, energyFilter],
  );

  const groups = useMemo(() => groupTasksByStatus(filtered), [filtered]);

  const clearFilters = useCallback(() => {
    setAreaFilter(ALL_FILTER);
    setEnergyFilter(ALL_FILTER);
  }, []);

  const getRowKey = useCallback((task: Task) => task.id, []);

  async function handleComplete(task: Task) {
    if (busyId) return;
    setBusyId(task.id);
    setNotice(null);
    const result = await completeTask({ taskId: task.id });
    if (result.ok) {
      setTasks((current) =>
        current.map((item) =>
          item.id === task.id
            ? {
                ...item,
                status: "concluida",
                completedAt: new Date(),
                updatedAt: new Date(),
              }
            : item,
        ),
      );
      setNotice({
        tone: "ok",
        text: `${t("tasks.completed")} · +${result.data.xp} XP`,
      });
      router.refresh();
    } else {
      setNotice({ tone: "error", text: t("tasks.actionError") });
    }
    setBusyId(null);
  }

  async function handlePostpone(task: Task) {
    if (busyId) return;
    setBusyId(task.id);
    setNotice(null);
    const result = await postponeTask({ taskId: task.id });
    if (result.ok) {
      setTasks((current) =>
        current.map((item) =>
          item.id === task.id
            ? {
                ...item,
                status: "adiada",
                postponedCount: result.data.postponedCount,
                dueOn: result.data.dueOn,
                updatedAt: new Date(),
              }
            : item,
        ),
      );
      setNotice({ tone: "ok", text: t("tasks.postponedNotice") });
      router.refresh();
    } else {
      setNotice({ tone: "error", text: t("tasks.actionError") });
    }
    setBusyId(null);
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-1">
          <p className="label-mono text-text-secondary">
            {t("tasks.eyebrow")} · {activeCount} {t("tasks.active")}
          </p>
          <h1 id={headingId} className="text-headline-md text-text-primary">
            <span aria-hidden="true" className="md:hidden">
              {t("tasks.title")}
            </span>
            <span className="hidden md:inline">{t("tasks.heading")}</span>
          </h1>
        </div>
      </header>

      <section
        aria-label={t("tasks.filters")}
        className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-center md:justify-between"
      >
        <ChipSelect
          aria-label={t("tasks.filter.area")}
          items={areaItems}
          value={areaFilter}
          onValueChange={setAreaFilter}
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="label-mono text-text-secondary">{t("tasks.energy")}:</span>
          <ChipSelect
            aria-label={t("tasks.filter.energy")}
            items={energyItems}
            value={energyFilter}
            onValueChange={(next) =>
              setEnergyFilter(
                (ENERGIES as readonly string[]).includes(next)
                  ? (next as Energy)
                  : ALL_FILTER,
              )
            }
          />
        </div>
      </section>

      {notice ? (
        <p
          role="status"
          className={cn(
            "rounded-sm border px-3 py-2 text-body-sm",
            notice.tone === "ok"
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-error/40 bg-error/10 text-error",
          )}
        >
          {notice.text}
        </p>
      ) : null}

      <section
        aria-label={t("tasks.title")}
        className="overflow-hidden rounded-lg border border-border-subtle bg-surface-raised"
      >
        {tasks.length === 0 ? (
          <EmptyMessage title={t("tasks.empty")} hint={t("tasks.emptyHint")} />
        ) : filtered.length === 0 ? (
          <EmptyMessage
            title={t("tasks.emptyFiltered")}
            hint={t("tasks.emptyFilteredHint")}
            action={
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                {t("tasks.clearFilters")}
              </Button>
            }
          />
        ) : (
          <>
            <div className="hidden grid-cols-12 gap-4 border-b border-border-subtle bg-surface-container-low/60 px-5 py-3 md:grid">
              <span className="label-mono col-span-4 text-text-secondary">
                {t("tasks.col.task")}
              </span>
              <span className="label-mono col-span-2 text-text-secondary">
                {t("tasks.col.area")}
              </span>
              <span className="label-mono col-span-2 text-text-secondary">
                {t("tasks.due")}
              </span>
              <span className="label-mono col-span-1 text-text-secondary">
                {t("tasks.energy")}
              </span>
              <span className="label-mono col-span-3 text-right text-text-secondary">
                {t("tasks.col.status")}
              </span>
            </div>

            {groups.map((group) => {
              const groupLabel = t(STATUS_LABEL_KEYS[group.status]);
              return (
                <section
                  key={group.status}
                  aria-labelledby={`${headingId}-${group.status}`}
                  className="border-b border-border-subtle last:border-b-0"
                >
                  <h2
                    id={`${headingId}-${group.status}`}
                    className="flex items-center justify-between gap-2 border-b border-border-subtle bg-surface-base/40 px-3 py-2 md:px-5"
                  >
                    <span className="label-mono flex items-center gap-2 text-text-secondary">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          statusDotClass(group.status),
                        )}
                      />
                      {groupLabel}
                    </span>
                    <span className="label-mono tabular-nums text-text-muted">
                      {group.tasks.length}
                    </span>
                  </h2>
                  <VirtualList
                    aria-label={groupLabel}
                    items={group.tasks}
                    estimateSize={ROW_HEIGHT}
                    getKey={getRowKey}
                    className="[&_li]:border-b [&_li]:border-border-subtle [&_li:last-child]:border-b-0"
                  >
                    {(task) => (
                      <TaskRow
                        task={task}
                        area={task.areaId ? areaById.get(task.areaId) : undefined}
                        today={today}
                        busy={busyId === task.id}
                        onComplete={handleComplete}
                        onPostpone={handlePostpone}
                      />
                    )}
                  </VirtualList>
                </section>
              );
            })}
          </>
        )}
      </section>
    </div>
  );
}

function EmptyMessage({
  title,
  hint,
  action,
}: {
  title: string;
  hint: string;
  action?: ReactNode;
}) {
  const t = useT();
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <p className="label-mono text-text-muted">{t("tasks.eyebrow")}</p>
      <h2 className="text-headline-sm text-text-primary">{title}</h2>
      <p className="max-w-sm text-body-sm text-text-secondary">{hint}</p>
      {action}
    </div>
  );
}
