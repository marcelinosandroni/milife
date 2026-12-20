import type { ReactNode } from "react";

import { cn } from "@/shared/lib/cn";

export interface MetricStatProps {
  label: string;
  value: string;
  unit?: string;
  delta?: ReactNode;
  hint?: string;
  className?: string;
}

export function MetricStat({
  label,
  value,
  unit,
  delta,
  hint,
  className,
}: MetricStatProps) {
  return (
    <div data-slot="metric-stat" className={cn("flex flex-col gap-1", className)}>
      <span className="label-mono">{label}</span>
      <p className="flex items-baseline gap-1.5 text-metric-stat text-text-primary">
        <span>{value}</span>
        {unit ? (
          <span className="text-headline-sm text-text-secondary">{unit}</span>
        ) : null}
      </p>
      {delta ? <p className="text-body-sm text-text-secondary">{delta}</p> : null}
      {hint ? <p className="text-body-sm text-text-muted">{hint}</p> : null}
    </div>
  );
}
