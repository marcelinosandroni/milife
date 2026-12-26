"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { type Locale, type TranslationKey, t } from "@/lib/i18n/dictionary";
import type { ActionResult } from "@/lib/server/action-result";
import { Button } from "@/shared/ui";
import { type AreaActionData, createAreaAction, renameAreaAction } from "./actions";
import type { AreaGroupModel, AreaNodeModel } from "./areas-view";

/**
 * Hierarchy manager for `/areas`: create a subarea under a parent (name in
 * pt-BR, slug derived server-side) and rename any existing subarea in place.
 * Subareas are grouped under their mother area; the 6 pillar cards above stay
 * read-only (screen 05 fidelity).
 */

type FormState = { status: "idle" | "ok" | "error"; detail?: string };

const IDLE: FormState = { status: "idle" };

const ERROR_KEYS: Record<string, TranslationKey> = {
  slug_taken: "areas.hierarchy.error.slugTaken",
  unknown_parent: "areas.hierarchy.error.unknownParent",
  cycle: "areas.hierarchy.error.cycle",
  name_required: "areas.hierarchy.error.nameRequired",
  invalid_slug: "areas.hierarchy.error.invalidSlug",
  area_not_found: "areas.hierarchy.error.notFound",
  not_found: "areas.hierarchy.error.notFound",
};

function toFormState(result: ActionResult<AreaActionData>): FormState {
  if (result.ok) return { status: "ok" };
  return {
    status: "error",
    detail: result.error.detail ?? result.error.code,
  };
}

function errorMessage(state: FormState, locale: Locale): string | null {
  if (state.status !== "error") return null;
  const key = state.detail ? ERROR_KEYS[state.detail] : undefined;
  return t(locale, key ?? "areas.hierarchy.error.generic");
}

export interface AreaHierarchyProps {
  locale: Locale;
  groups: AreaGroupModel[];
}

export function AreaHierarchy({ locale, groups }: AreaHierarchyProps) {
  return (
    <section
      data-area-hierarchy=""
      aria-labelledby="areas-hierarchy-heading"
      className="flex flex-col gap-4 md:gap-6"
    >
      <div className="flex flex-col gap-1">
        <p className="font-mono text-label-mono uppercase text-text-secondary">
          {t(locale, "areas.hierarchy.eyebrow")}
        </p>
        <h2
          id="areas-hierarchy-heading"
          className="text-headline-sm font-semibold text-text-primary md:text-headline-md"
        >
          {t(locale, "areas.hierarchy.heading")}
        </h2>
        <p className="text-body-sm text-text-secondary">
          {t(locale, "areas.hierarchy.hint")}
        </p>
      </div>

      <CreateAreaForm locale={locale} groups={groups} />

      <div data-area-groups="" className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
        {groups.map((group) => (
          <section
            key={group.root.id}
            data-area-group={group.root.slug}
            className="flex min-w-0 flex-col gap-3 rounded-lg border border-border-subtle bg-surface-raised p-4 lg:p-5"
          >
            <header className="flex items-center justify-between gap-2">
              <h3 className="text-headline-sm font-semibold text-text-primary">
                {group.root.name}
              </h3>
              <span className="shrink-0 font-mono text-code-inline text-text-muted">
                {group.root.path}
              </span>
            </header>
            {group.children.length === 0 ? (
              <p data-area-group-empty="" className="text-body-sm text-text-secondary">
                {t(locale, "areas.hierarchy.noChildren")}
              </p>
            ) : (
              <ul data-area-children="" className="flex flex-col">
                {group.children.map((child) => (
                  <ChildRow key={child.id} child={child} locale={locale} />
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </section>
  );
}

function CreateAreaForm({
  locale,
  groups,
}: {
  locale: Locale;
  groups: AreaGroupModel[];
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    async (_prev, formData) => {
      const result = await createAreaAction({
        namePt: String(formData.get("namePt") ?? ""),
        parentId: String(formData.get("parentId") ?? "") || null,
      });
      return toFormState(result);
    },
    IDLE,
  );
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "ok") formRef.current?.reset();
  }, [state]);
  const error = errorMessage(state, locale);

  return (
    <div className="flex flex-col gap-2">
      <form
        ref={formRef}
        action={formAction}
        data-area-create-form=""
        className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface-raised p-4 md:flex-row md:items-end lg:p-5"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="area-name" className="field-label">
            {t(locale, "areas.hierarchy.nameLabel")}
          </label>
          <input
            id="area-name"
            name="namePt"
            required
            maxLength={60}
            placeholder={t(locale, "areas.hierarchy.namePlaceholder")}
            aria-invalid={error ? true : undefined}
            className="field"
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="area-parent" className="field-label">
            {t(locale, "areas.hierarchy.parentLabel")}
          </label>
          <select
            id="area-parent"
            name="parentId"
            defaultValue={groups[0]?.root.id ?? ""}
            className="field"
          >
            <option value="">{t(locale, "areas.hierarchy.rootOption")}</option>
            {groups.map((group) => (
              <option key={group.root.id} value={group.root.id}>
                {group.root.name}
              </option>
            ))}
          </select>
        </div>
        <Button
          type="submit"
          size="md"
          disabled={pending}
          aria-busy={pending}
          data-area-create-submit=""
          className="w-full md:w-auto"
        >
          {pending
            ? t(locale, "areas.hierarchy.creating")
            : t(locale, "areas.hierarchy.create")}
        </Button>
      </form>
      {state.status === "ok" ? (
        <p
          role="status"
          data-area-create-status="ok"
          className="text-body-sm text-secondary"
        >
          {t(locale, "areas.hierarchy.created")}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          data-area-create-status="error"
          className="text-body-sm text-error"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ChildRow({ child, locale }: { child: AreaNodeModel; locale: Locale }) {
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    async (_prev, formData) => {
      const result = await renameAreaAction({
        areaId: child.id,
        namePt: String(formData.get("namePt") ?? ""),
      });
      return toFormState(result);
    },
    IDLE,
  );
  useEffect(() => {
    if (state.status === "ok") setEditing(false);
  }, [state]);
  const error = errorMessage(state, locale);

  return (
    <li
      data-area-child={child.slug}
      data-area-child-id={child.id}
      className="flex min-w-0 flex-col gap-1.5 border-border-subtle border-t py-2.5 first:border-t-0 first:pt-0 last:pb-0"
    >
      {editing ? (
        <form action={formAction} className="flex flex-wrap items-center gap-2">
          <label htmlFor={`rename-${child.id}`} className="sr-only">
            {t(locale, "areas.hierarchy.childNameLabel")}
          </label>
          <input
            id={`rename-${child.id}`}
            name="namePt"
            defaultValue={child.name}
            required
            maxLength={60}
            className="field min-w-0 flex-1"
          />
          <Button type="submit" size="sm" disabled={pending} aria-busy={pending}>
            {pending
              ? t(locale, "areas.hierarchy.saving")
              : t(locale, "areas.hierarchy.save")}
          </Button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="px-2 py-1 font-mono text-label-mono uppercase text-text-secondary hover:text-text-primary"
          >
            {t(locale, "areas.hierarchy.cancel")}
          </button>
        </form>
      ) : (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 flex-col">
            <span
              data-area-child-name=""
              className="truncate text-body-md text-text-primary"
            >
              {child.name}
            </span>
            <span className="truncate font-mono text-code-inline text-text-muted">
              {child.path}
            </span>
          </div>
          <button
            type="button"
            data-area-rename={child.slug}
            onClick={() => setEditing(true)}
            className="shrink-0 rounded-full border border-border-subtle px-3 py-1 font-mono text-label-mono uppercase text-text-secondary hover:border-secondary/40 hover:text-text-primary"
          >
            {t(locale, "areas.hierarchy.rename")}
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      ) : null}
    </li>
  );
}
