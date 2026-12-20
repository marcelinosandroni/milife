"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { useT } from "@/lib/i18n/client";
import { Button } from "@/shared/ui";

/**
 * "Atualizar análise": re-reads the owner's data from the server by refreshing
 * the route. The label reflects the transition and a polite status announces
 * the result.
 */
export function RefreshAnalysisButton() {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [refreshed, setRefreshed] = useState(false);
  const requested = useRef(false);

  useEffect(() => {
    if (!requested.current || pending) return;
    requested.current = false;
    setRefreshed(true);
    const timer = setTimeout(() => setRefreshed(false), 4000);
    return () => clearTimeout(timer);
  }, [pending]);

  function refresh() {
    if (pending) return;
    setRefreshed(false);
    requested.current = true;
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span
        role="status"
        aria-live="polite"
        data-testid="insights-refresh-status"
        className="text-body-sm text-secondary"
      >
        {pending ? t("insights.refreshing") : refreshed ? t("insights.refreshed") : ""}
      </span>
      <Button
        type="button"
        variant="secondary"
        onClick={refresh}
        disabled={pending}
        data-testid="insights-refresh"
      >
        {pending ? t("insights.refreshing") : t("insights.refresh")}
      </Button>
    </div>
  );
}
