"use client";

import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useRef,
} from "react";
import { cn } from "@/lib/utils";
import { type Ticks, topPercent } from "./scale";

export type ColumnSeries = {
  key: string;
  label: string;
  /** CSS color of the series, e.g. `var(--chart-3)`. */
  color: string;
  /**
   * Color of the series' columns in the groups not selected, e.g.
   * `var(--chart-3-rest)`: duller, but 3:1 against the surface. Without it
   * they fade to 40% opacity.
   */
  restColor?: string;
};

export type ColumnGroup = {
  key: string;
  /** Short label under the group ("out"). */
  label: string;
  /** The period is still running: the label gets an asterisk (doc 02 §6.12). */
  partial?: boolean;
  /** One value per series, same order as `series`. */
  values: readonly number[];
};

type GroupedColumnChartProps = {
  series: readonly ColumnSeries[];
  groups: readonly ColumnGroup[];
  /** Selected group; the others take their series' rest color (doc 02 §9.4). */
  selected: number | null;
  onSelect: (index: number) => void;
  ticks: Ticks;
  formatTick: (value: number) => ReactNode;
  /**
   * Accessible name of each group's button ("setembro de 2026: receitas …");
   * with `hideValues`, the one for privacy mode ("receitas valor oculto, …").
   */
  describeGroup: (index: number, hideValues: boolean) => string;
  /** Accessible name of the whole chart. */
  label: string;
  /**
   * A value to compare the columns with (an average), as a solid line across
   * them: dashes are for projections and targets (doc 02 §9.2). Say what it
   * is in text beside the chart.
   */
  reference?: number;
  plotClassName?: string;
  className?: string;
};

/**
 * Grouped columns (doc 02 §9.1, §9.2): ≤ 24px bars with a 4px rounded top
 * and a square base, a 2px gap inside each group, one value axis with its
 * ticks in a gutter on the right, clear of the columns. Every
 * group is a button at least 24px wide; tapping selects it, arrow keys move
 * the selection.
 */
export function GroupedColumnChart({
  series,
  groups,
  selected,
  onSelect,
  ticks,
  formatTick,
  describeGroup,
  label,
  reference,
  plotClassName = "h-40",
  className,
}: GroupedColumnChartProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const focusIndex = selected ?? groups.length - 1;
  const zero = topPercent(0, ticks);

  function move(index: number) {
    const next = Math.min(Math.max(index, 0), groups.length - 1);
    onSelect(next);
    buttons.current[next]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case "ArrowRight":
        move(focusIndex + 1);
        break;
      case "ArrowLeft":
        move(focusIndex - 1);
        break;
      case "Home":
        move(0);
        break;
      case "End":
        move(groups.length - 1);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  return (
    <div className={cn("@container relative pt-5", className)}>
      <div className={cn("relative", plotClassName)}>
        {ticks.values.map((value) => (
          <div
            key={value}
            aria-hidden="true"
            className={cn(
              "absolute inset-x-0 border-t",
              value === 0 ? "border-chart-axis" : "border-chart-grid",
            )}
            style={{ top: `${topPercent(value, ticks)}%` }}
          >
            {value === 0 ? null : (
              <span className="absolute right-0 bottom-0.5 text-micro text-fg-3 tabular-nums">
                {formatTick(value)}
              </span>
            )}
          </div>
        ))}

        <div
          role="toolbar"
          aria-label={label}
          onKeyDown={onKeyDown}
          className="absolute top-0 right-11 left-0 flex"
          style={{ bottom: `${100 - zero}%` }}
        >
          {groups.map((group, index) => {
            const active = selected === null || selected === index;
            return (
              <button
                key={group.key}
                ref={(node) => {
                  buttons.current[index] = node;
                }}
                type="button"
                aria-pressed={selected === index}
                tabIndex={index === focusIndex ? 0 : -1}
                onClick={() => onSelect(index)}
                className="flex h-full min-w-6 flex-1 items-end @max-tight:min-w-[12px] justify-center gap-0.5 rounded-t-chip px-0.5 -outline-offset-2 transition-colors duration-100 hover:bg-surface-2/50"
              >
                {/* The name, from the content: privacy mode (CSS, like
                    <Money>) swaps it for the one without amounts, which an
                    aria-label could not. */}
                <span data-privacy-value="" className="sr-only">
                  {describeGroup(index, false)}
                </span>
                <span data-privacy-mask="" className="sr-only">
                  {describeGroup(index, true)}
                </span>
                {group.values.map((value, seriesIndex) => {
                  const spec = series[seriesIndex];
                  const color = spec?.color ?? "var(--primary)";
                  const bar = active ? color : (spec?.restColor ?? color);
                  const height =
                    value > 0
                      ? Math.max(
                          0,
                          100 - topPercent(value, { min: 0, max: ticks.max }),
                        )
                      : 0;
                  return (
                    <span
                      key={series[seriesIndex]?.key ?? seriesIndex}
                      aria-hidden="true"
                      className={cn(
                        "block w-full max-w-6 rounded-t-[4px] bg-(--bar) transition-[background-color,opacity] duration-150",
                        value > 0 && "min-h-0.5",
                        !active && !spec?.restColor && "opacity-40",
                      )}
                      style={
                        {
                          height: `${height}%`,
                          "--bar": bar,
                        } as CSSProperties
                      }
                    />
                  );
                })}
              </button>
            );
          })}
        </div>
        {reference !== undefined ? (
          <span
            aria-hidden="true"
            data-reference=""
            data-privacy-value=""
            className="pointer-events-none absolute right-11 left-0 border-t-2 border-fg-2"
            style={{ top: `${topPercent(reference, ticks)}%` }}
          />
        ) : null}
      </div>

      <div aria-hidden="true" className="mt-1.5 mr-11 flex">
        {groups.map((group, index) => (
          <span
            key={group.key}
            className={cn(
              "min-w-6 flex-1 truncate text-center text-micro @max-tight:min-w-[12px] @max-tight:overflow-visible @max-tight:text-clip @max-tight:[&:not(:nth-child(3n+1))]:invisible @max-tighter:[&:not(:nth-child(6n+1))]:invisible",
              selected === index ? "font-bold text-fg" : "text-fg-3",
            )}
          >
            {group.label}
            {group.partial ? "*" : ""}
            {/* Selected by more than the weight and the colors. */}
            <span
              className={cn(
                "mx-auto mt-0.5 block h-0.5 w-4 rounded-full bg-fg transition-opacity duration-150",
                selected === index ? "opacity-100" : "opacity-0",
              )}
            />
          </span>
        ))}
      </div>
    </div>
  );
}
