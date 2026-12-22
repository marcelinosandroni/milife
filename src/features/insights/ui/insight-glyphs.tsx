import { cn } from "@/shared/lib/cn";

/**
 * Pure SVG glyphs for the four insight cards. No chart library: bars, rings
 * and a split bar drawn from the domain numbers, coloured only through theme
 * tokens (currentColor + text-* utilities).
 */

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/** Five ascending bars: one per postponement, rounded from the 4,2x ratio. */
export function ProcrastinationMeter({
  ratio,
  className,
}: {
  ratio: number;
  className?: string;
}) {
  const filled = Math.max(0, Math.min(5, Math.round(Number.isFinite(ratio) ? ratio : 0)));
  return (
    <svg
      data-testid="insight-chart-procrastination"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 76 44"
      className={cn("h-11 w-20 shrink-0", className)}
    >
      {[0, 1, 2, 3, 4].map((index) => {
        const height = 10 + index * 7;
        return (
          <rect
            key={index}
            x={index * 14 + 3}
            y={42 - height}
            width={10}
            height={height}
            rx={3}
            fill="currentColor"
            className={index < filled ? "text-primary-container" : "text-border-subtle"}
          />
        );
      })}
    </svg>
  );
}

/** Ring gauge for a 0..100 domain percentage (consistency, conversion). */
export function RatioRing({
  percent,
  tone = "primary",
  testId,
  className,
}: {
  percent: number;
  tone?: "primary" | "secondary" | "tertiary";
  testId?: string;
  className?: string;
}) {
  const value = clampPercent(percent);
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - value / 100);
  const toneClass =
    tone === "secondary"
      ? "text-secondary"
      : tone === "tertiary"
        ? "text-tertiary"
        : "text-primary-container";

  return (
    <svg
      data-testid={testId}
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 64 64"
      className={cn("h-16 w-16 shrink-0 -rotate-90", className)}
    >
      <circle
        cx={32}
        cy={32}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={7}
        className="text-border-subtle"
      />
      <circle
        cx={32}
        cy={32}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={7}
        strokeLinecap="round"
        strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={dashOffset}
        className={toneClass}
      />
    </svg>
  );
}

/** Two-segment bar for the balance split (top areas vs the rest). */
export function SplitBar({
  topPercent,
  restPercent,
  className,
}: {
  topPercent: number;
  restPercent: number;
  className?: string;
}) {
  const top = clampPercent(topPercent);
  const rest = clampPercent(restPercent);
  const total = top + rest;
  const topWidth = total === 0 ? 0 : (top / total) * 160;
  const restWidth = total === 0 ? 0 : 160 - topWidth;

  return (
    <svg
      data-testid="insight-chart-balance"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 160 12"
      className={cn("h-3 w-36 shrink-0", className)}
    >
      {topWidth > 0 ? (
        <rect
          x={0}
          y={0}
          width={topWidth}
          height={12}
          rx={6}
          fill="currentColor"
          className="text-primary-container"
        />
      ) : null}
      {restWidth > 0 ? (
        <rect
          x={topWidth}
          y={0}
          width={restWidth}
          height={12}
          rx={6}
          fill="currentColor"
          className="text-secondary-container"
        />
      ) : null}
    </svg>
  );
}
