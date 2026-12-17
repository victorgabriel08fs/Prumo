import { type CSSProperties, useId } from "react";
import { cn } from "@/lib/utils";

export type CompareBar = {
  key: string;
  value: number;
  /** CSS color of the bar, e.g. `var(--chart-2)`. */
  color: string;
};

export type CompareBarRow = {
  key: string;
  label?: string;
  bars: readonly CompareBar[];
};

type CompareBarsProps = {
  rows: readonly CompareBarRow[];
  /** Summary read by screen readers. */
  summary: string;
  /** The summary in privacy mode, amounts hidden ("valor oculto"). */
  hiddenSummary: string;
  className?: string;
};

/**
 * Horizontal bars of a few values on one scale (the largest fills the row):
 * "this month against last" (doc 02 §9.1). No numbers: the text around it
 * carries them. Static, renders on the server.
 */
export function CompareBars({
  rows,
  summary,
  hiddenSummary,
  className,
}: CompareBarsProps) {
  const summaryId = useId();
  const max = Math.max(
    0,
    ...rows.flatMap((row) => row.bars.map((bar) => bar.value)),
  );
  const hasLabels = rows.some((row) => row.label);

  return (
    <div
      role="img"
      aria-labelledby={summaryId}
      className={cn(
        "grid items-center gap-x-3 gap-y-2",
        hasLabels ? "grid-cols-[max-content_1fr]" : "grid-cols-1",
        className,
      )}
    >
      <span id={summaryId} className="sr-only">
        <span data-privacy-value="">{summary}</span>
        <span data-privacy-mask="">{hiddenSummary}</span>
      </span>
      {rows.map((row) => (
        <Row key={row.key} row={row} max={max} hasLabels={hasLabels} />
      ))}
    </div>
  );
}

function Row({
  row,
  max,
  hasLabels,
}: {
  row: CompareBarRow;
  max: number;
  hasLabels: boolean;
}) {
  return (
    <>
      {hasLabels ? (
        <span aria-hidden="true" className="text-caption text-fg-3">
          {row.label}
        </span>
      ) : null}
      <span aria-hidden="true" className="flex min-w-0 flex-col gap-0.5">
        {row.bars.map((bar) => (
          <span key={bar.key} className="h-2.5">
            {bar.value > 0 && max > 0 ? (
              <span
                className="meter-grow block h-full min-w-1 rounded-r-[4px] bg-(--bar)"
                style={
                  {
                    "--bar": bar.color,
                    width: `${(bar.value / max) * 100}%`,
                  } as CSSProperties
                }
              />
            ) : null}
          </span>
        ))}
      </span>
    </>
  );
}
