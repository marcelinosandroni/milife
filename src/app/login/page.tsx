import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/features/auth/ui/login-form";
import { t } from "@/lib/i18n/dictionary";
import { safeNextPath } from "@/shared/server/route-guard";

export const metadata: Metadata = {
  title: "Entrar",
  description: "Magic-link sign-in for the single milife owner.",
};

interface LoginSearchParams {
  next?: string;
  error?: string;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<LoginSearchParams>;
}) {
  const locale = "pt-BR" as const;

  return (
    <main className="container-grid flex min-h-screen items-center justify-center py-16">
      <section className="card w-full max-w-md p-8">
        <p className="label-mono flex items-center gap-2">
          <span className="status-dot" />
          {t(locale, "app.name")}
        </p>
        <h1 className="mt-4 text-headline-lg">{t(locale, "auth.signIn")}</h1>
        <p className="mt-2 text-body-sm text-text-secondary">
          {t(locale, "auth.subtitle")}
        </p>

        <div className="mt-6">
          {/* `searchParams` is dynamic data; under `cacheComponents` it needs a
              Suspense boundary. See SDD/stacks/next.md §6. */}
          <Suspense
            fallback={
              <div
                aria-hidden="true"
                data-testid="login-form-skeleton"
                className="flex flex-col gap-4"
              >
                <div className="h-12 w-full rounded-md bg-surface-container-low" />
                <div className="h-12 w-full rounded-md bg-surface-container-high" />
              </div>
            }
          >
            <LoginFormWithParams searchParams={searchParams} />
          </Suspense>
        </div>

        <p className="mt-6 text-body-sm text-text-muted">
          <Link
            href="/"
            className="underline-offset-4 hover:text-primary hover:underline"
          >
            {t(locale, "auth.backHome")}
          </Link>
        </p>
      </section>
    </main>
  );
}

async function LoginFormWithParams({
  searchParams,
}: {
  searchParams: Promise<LoginSearchParams>;
}) {
  const params = await searchParams;
  const initialError =
    params.error === "not_allowed" ? "not_allowed" : params.error ? "invalid_link" : null;

  return <LoginForm nextPath={safeNextPath(params.next)} initialError={initialError} />;
}
