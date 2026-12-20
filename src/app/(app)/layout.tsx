import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/features/shell/AppShell";
import { loadShellCounters } from "@/features/shell/shell-counters";
import { LocaleProvider } from "@/lib/i18n/client";
import { formatLongDate } from "@/lib/i18n/formatters";
import { getLocale } from "@/lib/i18n/server";
import { createActionContext } from "@/lib/server/action-context";
import { getSession } from "@/shared/server/auth";

export const metadata: Metadata = {
  title: "App",
  description: "Signed-in area of the application.",
};

/**
 * Defense in depth: proxy.ts already redirects unauthenticated requests, but
 * the layout refuses to render the app without a valid, allowlisted session.
 * `getSession`, `getLocale` and the counter queries read cookies/headers, so
 * they live inside Suspense for `cacheComponents`.
 */
async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const [user, locale] = await Promise.all([getSession(), getLocale()]);
  if (!user) redirect("/login");

  const context = await createActionContext();
  const counters = await loadShellCounters(context.repos, context.now);

  return (
    <LocaleProvider locale={locale}>
      <AppShell
        counters={counters}
        userEmail={user.email}
        todayLabel={formatLongDate(context.now, locale)}
      >
        {children}
      </AppShell>
    </LocaleProvider>
  );
}

export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Suspense fallback={null}>
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}
