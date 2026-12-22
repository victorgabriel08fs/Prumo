import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

export type SplitSegment = {
  key: string;
  /** CSS color, e.g. `var(--chart-1)`. */
  color: string;
  /** Named in the default summary ("Fixas 47%"). */
  label?: string;
  percent?: number;
} & ({ cents: number; value?: never } | { value: number; cents?: never });

type SplitBarProps = {
  segments: readonly SplitSegment[];
  /**
   * Spoken summary ("Investido R$ 130.000, 51%; juros R$ 122.988, 49%"). By
   * default, the labels and percentages of the segments.
   */
  summary?: string;
  className?: string;
};

/**
 * Part of a whole as one 100% bar (doc 02 §9.1: "investido × juros"): round
 * ends, a 2px surface gap between segments, no text inside the marks.
 */
export function SplitBar({ segments, summary, className }: SplitBarProps) {
  const sizeOf = (segment: SplitSegment) => segment.cents ?? segment.value;
  const visible = segments.filter((segment) => sizeOf(segment) > 0);
  const total = visible.reduce((sum, segment) => sum + sizeOf(segment), 0);
  const spoken =
    summary ??
    segments
      .map((segment) => `${segment.label} ${segment.percent}%`)
      .join(", ");
  return (
    <div
      role="img"
      aria-label={spoken}
      className={cn("flex h-2.5 w-full gap-0.5", className)}
    >
      {visible.map((segment, index) => (
        <span
          key={segment.key}
          aria-hidden="true"
          className={cn(
            "h-full min-w-1 bg-(--segment)",
            index === 0 && "rounded-l-full",
            index === visible.length - 1 && "rounded-r-full",
          )}
          style={
            {
              width: `${total > 0 ? (sizeOf(segment) / total) * 100 : 0}%`,
              "--segment": segment.color,
            } as CSSProperties
          }
        />
      ))}
      {visible.length === 0 ? (
        <span
          aria-hidden="true"
          className="h-full w-full rounded-full bg-surface-2"
        />
      ) : null}
    </div>
  );
}
