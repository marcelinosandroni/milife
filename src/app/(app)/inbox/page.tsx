import type { Metadata } from "next";
import { Suspense } from "react";
import { InboxScreen } from "@/features/inbox/InboxScreen";
import { loadInboxQueue } from "@/features/inbox/queries";
import { formatLongDate } from "@/lib/i18n/formatters";
import { getLocale } from "@/lib/i18n/server";
import { createActionContext } from "@/lib/server/action-context";

export const metadata: Metadata = {
  title: "Inbox de Captura",
  description: "Single-line capture terminal and triage queue.",
};

async function InboxContent() {
  const locale = await getLocale();
  const ctx = await createActionContext();
  const queue = await loadInboxQueue(ctx.repos, ctx.now, locale);

  return (
    <InboxScreen
      initialItems={queue.items}
      areas={queue.areas}
      dateLabel={formatLongDate(ctx.now, locale)}
    />
  );
}

function InboxFallback() {
  return (
    <div aria-busy="true" data-inbox-loading="" className="flex flex-col gap-6">
      <div className="h-16 animate-pulse rounded-lg border border-border-subtle bg-surface-raised md:w-1/2" />
      <div className="h-32 animate-pulse rounded-lg border border-border-prominent bg-surface-raised" />
      <div className="h-56 animate-pulse rounded-lg border border-border-subtle bg-surface-raised" />
    </div>
  );
}

export default function InboxPage() {
  return (
    <Suspense fallback={<InboxFallback />}>
      <InboxContent />
    </Suspense>
  );
}
