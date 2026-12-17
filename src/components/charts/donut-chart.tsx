import { type CSSProperties, type ReactNode, useId } from "react";
import { cn } from "@/lib/utils";
import type { DonutSlice } from "./slices";

type DonutChartProps = {
  slices: readonly DonutSlice[];
  /** Summary read by screen readers (see `donutSummary`). */
  summary: string;
  /** The summary in privacy mode, amounts hidden ("valor oculto"). */
  hiddenSummary: string;
  /** Shown in the hole (a label and the total). */
  center?: ReactNode;
  size?: 128 | 160;
  className?: string;
};

const THICKNESS = 20;
const GAP = 2;
const MIN_LENGTH = 0.6;

/**
 * Donut for few parts of a whole (doc 02 §9.1): one arc per slice, a 2px gap
 * between them, drawn on a 100-unit path so each arc is its share. Static:
 * renders on the server; the legend beside it carries values and percentages.
 */
export function DonutChart({
  slices,
  summary,
  hiddenSummary,
  center,
  size = 160,
  className,
}: DonutChartProps) {
  const summaryId = useId();
  const radius = (size - THICKNESS) / 2;
  const gap = (GAP / (2 * Math.PI * radius)) * 100;
  const single = slices.length === 1;

  let start = 0;
  const arcs = slices.map((slice) => {
    const length = single ? 100 : Math.max(slice.share * 100 - gap, MIN_LENGTH);
    const arc = { slice, length, offset: start };
    start += slice.share * 100;
    return arc;
  });

  return (
    <div
      role="img"
      aria-labelledby={summaryId}
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <span id={summaryId} className="sr-only">
        <span data-privacy-value="">{summary}</span>
        <span data-privacy-mask="">{hiddenSummary}</span>
      </span>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 size-full -rotate-90"
      >
        {slices.length === 0 ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={THICKNESS}
            className="stroke-surface-2"
          />
        ) : (
          arcs.map(({ slice, length, offset }) => (
            <circle
              key={slice.key}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              strokeWidth={THICKNESS}
              pathLength={100}
              className="donut-arc"
              style={
                {
                  "--slice": slice.color,
                  stroke: "var(--slice)",
                  strokeDasharray: `${length} ${100 - length}`,
                  strokeDashoffset: single ? 0 : -offset,
                } as CSSProperties
              }
            />
          ))
        )}
      </svg>
      {center ? (
        <div
          aria-hidden="true"
          className="@container absolute inset-5 flex min-w-0 flex-col items-center justify-center text-center"
        >
          {center}
        </div>
      ) : null}
    </div>
  );
}
