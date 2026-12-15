"use client";

import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useId,
  useRef,
  useState,
} from "react";
import { plural } from "@/components/admin/labels";
import { dashStyle } from "@/components/charts/dash";
import {
  ENERGY_LABELS,
  formatSleepAverage,
  formatSleepDuration,
  SLEEP_QUALITY_PHRASES,
} from "@/lib/sleep/rules";
import { cn } from "@/lib/utils";
import type { SleepHistoryDay } from "@/server/domain/sleep";
import {
  sleepChartModel,
  sleepChartSummary,
  sleepNightValueText,
} from "./sleep-chart-model";
import { sleepDayLabel } from "./sleep-levels-ui";

/** The one series: a validated chart token, light and dark (doc 02 §3.1). */
const BAR_COLOR = "var(--chart-7)";

const ANCHOR_SHIFT = { start: "0%", middle: "-50%", end: "-100%" } as const;

/**
 * "Horas por noite" (doc 02 §9): one column per day of the last 30 (the night
 * that ended on it), a dashed 7h reference, the hours on the axis in a gutter
 * on the right. The reading above the plot is fixed (the mean, or the night
 * picked), and a transparent range input over the columns picks one: drag,
 * tap, arrow keys and screen readers. Nothing colours a night as good or bad:
 * quality and energy are said in words. No animation.
 */
export function SleepNightsChart({
  days,
  todayIso,
  className,
}: {
  /** Today first (sleepHistory). */
  days: readonly SleepHistoryDay[];
  todayIso: string;
  className?: string;
}) {
  const summaryId = useId();
  const dragging = useRef(false);
  const model = sleepChartModel(days);
  const [selected, setSelected] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const count = model.bars.length;
  const last = count - 1;
  const picked =
    selected === null ? null : (model.bars[Math.min(selected, last)] ?? null);
  const index = picked === null ? last : Math.min(selected ?? last, last);
  const yesterday = days[1]?.day ?? "";

  function selectFromPointer(event: PointerEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || count === 0) return;
    const ratio = (event.clientX - rect.left) / rect.width;
    setSelected(Math.min(last, Math.max(0, Math.floor(ratio * count))));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && selected !== null) setSelected(null);
  }

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex min-h-12 flex-col justify-center">
        {picked ? (
          <>
            <span className="text-caption text-fg-3">
              {sleepDayLabel(picked.day, todayIso, yesterday)}
            </span>
            <span className="text-headline text-fg tabular-nums">
              {picked.minutes === null
                ? "Sem registro"
                : formatSleepDuration(picked.minutes)}
            </span>
            <span className="text-caption text-fg-2">
              {picked.quality !== null && picked.energy !== null
                ? `${SLEEP_QUALITY_PHRASES[picked.quality]} · energia ${ENERGY_LABELS[picked.energy].toLowerCase()}`
                : " "}
            </span>
          </>
        ) : (
          <>
            <span className="text-caption text-fg-3">Média por noite</span>
            <span className="text-headline text-fg tabular-nums">
              {model.averageMinutes === null
                ? "–"
                : formatSleepAverage(model.averageMinutes)}
            </span>
            <span className="text-caption text-fg-2">
              {plural(model.recorded, "noite registrada", "noites registradas")}
            </span>
          </>
        )}
      </div>

      <div className="relative pt-1">
        <div className="relative h-44">
          <div
            role="img"
            aria-labelledby={summaryId}
            className="absolute inset-0"
          >
            {model.ticks.values.map((value) => (
              <div
                key={value}
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-0 border-t",
                  value === 0 ? "border-chart-axis" : "border-chart-grid",
                )}
                style={{ top: `${100 - (value / model.ticks.max) * 100}%` }}
              >
                {value === 0 ? null : (
                  <span className="absolute right-0 bottom-0.5 text-micro text-fg-3 tabular-nums">
                    {value / 60}h
                  </span>
                )}
              </div>
            ))}

            <div
              aria-hidden="true"
              className="absolute inset-x-0 h-0.5 -translate-y-1/2"
              style={{ top: `${model.targetTopPercent}%`, ...dashStyle() }}
            />
            <span
              aria-hidden="true"
              className="absolute right-0 text-micro font-bold text-fg-2 tabular-nums"
              style={{
                top: `${model.targetTopPercent}%`,
                transform: "translateY(calc(-100% - 4px))",
              }}
            >
              7h
            </span>

            <div className="absolute inset-y-0 right-11 left-0 flex">
              {model.bars.map((bar, barIndex) => {
                const active = selected === null || selected === barIndex;
                return (
                  <div
                    key={bar.day}
                    aria-hidden="true"
                    className={cn(
                      "relative flex h-full min-w-0 flex-1 items-end justify-center px-px",
                      focused && index === barIndex
                        ? "rounded-chip outline-2 outline-focus -outline-offset-1"
                        : selected === barIndex &&
                            bar.minutes === null &&
                            "rounded-chip outline-1 outline-fg-3 outline-dashed -outline-offset-1",
                    )}
                  >
                    {bar.minutes === null ? null : (
                      <span
                        className={cn(
                          "block w-full max-w-6 rounded-t-[4px] bg-(--bar) min-h-0.5",
                          !active && "opacity-40",
                        )}
                        style={
                          {
                            height: `${bar.heightPercent}%`,
                            "--bar": BAR_COLOR,
                          } as CSSProperties
                        }
                      />
                    )}
                    {selected === barIndex ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0.5 bottom-0 h-0.5 rounded-full bg-fg"
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
          <p id={summaryId} className="sr-only">
            {sleepChartSummary(model)}
          </p>

          {/* Keys and screen readers; outside the image so it is no child of it. */}
          <div className="absolute inset-y-0 right-11 left-0">
            <input
              type="range"
              min={0}
              max={Math.max(0, last)}
              step={1}
              value={index}
              aria-label="Percorrer as noites"
              aria-valuetext={
                model.bars[index]
                  ? sleepNightValueText(model.bars[index], todayIso)
                  : undefined
              }
              onChange={(event) => setSelected(Number(event.target.value))}
              onKeyDown={onKeyDown}
              onFocus={(event) =>
                setFocused(event.currentTarget.matches(":focus-visible"))
              }
              onBlur={() => setFocused(false)}
              className="pointer-events-none absolute inset-0 m-0 size-full appearance-none opacity-0"
            />
            {/* Pointer scrub: iOS range inputs only move by their thumb; this
                layer follows the finger anywhere and lets vertical swipes
                scroll the page. */}
            <div
              aria-hidden="true"
              className="absolute inset-0 cursor-ew-resize"
              style={{ touchAction: "pan-y" }}
              onPointerDown={(event) => {
                dragging.current = true;
                event.currentTarget.setPointerCapture?.(event.pointerId);
                selectFromPointer(event);
              }}
              onPointerMove={(event) => {
                if (dragging.current || event.pointerType === "mouse") {
                  selectFromPointer(event);
                }
              }}
              onPointerUp={() => {
                dragging.current = false;
              }}
              onPointerCancel={() => {
                dragging.current = false;
              }}
            />
          </div>
        </div>

        <div aria-hidden="true" className="relative mt-1.5 mr-11 h-4">
          {model.xLabels.map((item) => {
            const percent = ((item.index + 0.5) / count) * 100;
            const anchor =
              percent < 15 ? "start" : percent > 85 ? "end" : "middle";
            return (
              <span
                key={item.index}
                className="absolute top-0 whitespace-nowrap text-micro text-fg-3"
                style={{
                  left: `${anchor === "start" ? 0 : anchor === "end" ? 100 : percent}%`,
                  transform: `translateX(${ANCHOR_SHIFT[anchor]})`,
                }}
              >
                {item.label}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
