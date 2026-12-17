import type { ReactNode } from "react";
import { Money } from "@/components/money/money";
import { CLAMP_TITLE } from "@/components/ui/clamp";
import { formatPercent } from "@/lib/format/number";
import { cn } from "@/lib/utils";
import { ChartViewSwitch } from "./chart-view-switch";
import { DataTable } from "./data-table";
import { DonutChart } from "./donut-chart";
import { LegendSwatch } from "./legend";
import type { DonutSlice } from "./slices";

type DonutBreakdownProps = {
  slices: readonly DonutSlice[];
  totalCents: number;
  /** Small label over the total in the hole ("Despesas"). */
  centerLabel: string;
  summary: string;
  hiddenSummary: string;
  /** Name of the table twin. */
  tableCaption: string;
  /** Header of the first table column ("Categoria"). */
  nameHeader: string;
  className?: string;
};

/**
 * A donut with its legend (name, value, share) and the table twin behind
 * "Ver como tabela" (doc 02 §9.1, §9.5). Text stays in text tokens; the
 * swatch carries the series color.
 */
export function DonutBreakdown({
  slices,
  totalCents,
  centerLabel,
  summary,
  hiddenSummary,
  tableCaption,
  nameHeader,
  className,
}: DonutBreakdownProps) {
  const chart = (
    <div className="flex flex-col items-center gap-4 @min-[22rem]:flex-row @min-[22rem]:items-center">
      <DonutChart
        slices={slices}
        summary={summary}
        hiddenSummary={hiddenSummary}
        center={
          <>
            <span className="text-caption text-fg-3 @max-tight:hidden">
              {centerLabel}
            </span>
            <Money
              cents={totalCents}
              variant="callout"
              tone="neutral"
              sign="never"
              fit
              className="max-w-full font-bold"
            />
          </>
        }
      />
      <ul className="flex w-full min-w-0 flex-1 flex-col">
        {slices.map((slice) => (
          <li
            key={slice.key}
            className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 border-b border-border py-2 last:border-b-0"
          >
            <LegendSwatch
              color={slice.color}
              shape={slice.other ? "empty" : "square"}
            />
            <span
              className={cn(
                "min-w-0 flex-[1_1_8rem] text-callout font-semibold text-fg",
                CLAMP_TITLE,
              )}
            >
              {slice.label}
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-2.5">
              <Money
                cents={slice.value}
                variant="caption"
                tone="neutral"
                sign="never"
                className="font-bold"
              />
              <span className="w-12 shrink-0 text-right text-caption text-fg-3 tabular-nums">
                {formatPercent(slice.share)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );

  const table = (
    <DataTable
      caption={tableCaption}
      columns={[
        { key: "name", header: nameHeader },
        { key: "value", header: "Valor", align: "end" },
        { key: "share", header: "Parte", align: "end" },
      ]}
      rows={slices.map(
        (slice): { key: string; header: ReactNode; cells: ReactNode[] } => ({
          key: slice.key,
          header: slice.label,
          cells: [
            <Money
              key="v"
              cents={slice.value}
              variant="caption"
              tone="neutral"
              sign="never"
            />,
            formatPercent(slice.share),
          ],
        }),
      )}
    />
  );

  return (
    <ChartViewSwitch
      chart={chart}
      table={table}
      className={cn("@container", className)}
    />
  );
}
