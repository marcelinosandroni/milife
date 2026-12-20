import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getSession } from "@/shared/server/auth";
import { ThemeSwitcher } from "@/shared/ui/theme-switcher";

export const metadata: Metadata = {
  title: "App",
  description: "Signed-in area of the application.",
};

/**
 * Defense in depth: proxy.ts already redirects unauthenticated requests, but
 * the layout refuses to render the app without a valid, allowlisted session.
 * `getSession` reads cookies, so it lives inside Suspense for `cacheComponents`.
 */
async function AuthGate({ children }: { children: React.ReactNode }) {
  const user = await getSession();
  if (!user) redirect("/login");
  return <>{children}</>;
}

export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="min-h-screen">
      {/* Nav rail: glassmorphism. See SDD/DESIGN.md §3 */}
      <header className="sticky top-0 z-50 border-b border-border-subtle bg-surface-raised/80 backdrop-blur-xl">
        <div className="container-grid flex h-14 items-center justify-between">
          <span className="text-headline-sm font-semibold">[APP]</span>
          <nav className="flex items-center gap-1">
            <a href="/app" className="btn-ghost">
              App
            </a>
            <ThemeSwitcher />
          </nav>
        </div>
      </header>
      <Suspense fallback={null}>
        <AuthGate>{children}</AuthGate>
      </Suspense>
    </div>
  );
}
