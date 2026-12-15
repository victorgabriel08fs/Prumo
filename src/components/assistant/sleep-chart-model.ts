/**
 * The numbers behind the "Horas por noite" chart (pure, no React): the axis,
 * the bars (oldest night first), the 7h reference, the labels and the
 * sentences for screen readers. A night is dated by the day it ended.
 */
import { percentOf, type Ticks, topPercent } from "@/components/charts/scale";
import { fullDateLabel, shortDateLabel } from "@/lib/format/date";
import { SLEEP_TARGET_MINUTES } from "@/lib/sleep/analysis";
import {
  ENERGY_LABELS,
  formatSleepAverage,
  formatSleepDuration,
  SLEEP_QUALITY_PHRASES,
  type SleepLevel,
  sleepDurationSpoken,
} from "@/lib/sleep/rules";
import type { SleepHistoryDay } from "@/server/domain/sleep";

/** Axis steps of 4h; the chart always reaches 8h so 7h is on it. */
const AXIS_STEP_MINUTES = 240;
const AXIS_MIN_MINUTES = 480;

/** Ticks at 0, 4h, 8h … up to the longest night (at most 16h: 4 intervals). */
export function sleepAxisTicks(maxMinutes: number): Ticks {
  const top = Math.max(maxMinutes, AXIS_MIN_MINUTES);
  const max = Math.ceil(top / AXIS_STEP_MINUTES) * AXIS_STEP_MINUTES;
  const values: number[] = [];
  for (let value = 0; value <= max; value += AXIS_STEP_MINUTES) {
    values.push(value);
  }
  return { min: 0, max, step: AXIS_STEP_MINUTES, values };
}

export type SleepBar = {
  day: string;
  /** Null: no record that day. */
  minutes: number | null;
  quality: SleepLevel | null;
  energy: SleepLevel | null;
  /** Height in the plot, 0–100. */
  heightPercent: number;
};

type Extreme = { day: string; minutes: number };

export type SleepChartModel = {
  /** Oldest day first, today last. */
  bars: SleepBar[];
  ticks: Ticks;
  /** Position of the 7h rule from the top of the plot, 0–100. */
  targetTopPercent: number;
  recorded: number;
  averageMinutes: number | null;
  /** Nights of 7h or more. */
  enough: number;
  longest: Extreme | null;
  shortest: Extreme | null;
  xLabels: { index: number; label: string }[];
};

/** `days` come today first (sleepHistory); the chart reads left to right. */
export function sleepChartModel(
  days: readonly SleepHistoryDay[],
): SleepChartModel {
  const ordered = [...days].reverse();
  const longestMinutes = ordered.reduce(
    (max, item) => Math.max(max, item.entry?.minutes ?? 0),
    0,
  );
  const ticks = sleepAxisTicks(longestMinutes);
  const bars = ordered.map<SleepBar>((item) => ({
    day: item.day,
    minutes: item.entry?.minutes ?? null,
    quality: item.entry?.quality ?? null,
    energy: item.entry?.energy ?? null,
    heightPercent: percentOf(item.entry?.minutes ?? 0, ticks.max),
  }));
  const nights = bars.flatMap((bar) =>
    bar.minutes === null ? [] : [{ day: bar.day, minutes: bar.minutes }],
  );
  let longest: Extreme | null = null;
  let shortest: Extreme | null = null;
  for (const night of nights) {
    // The most recent night wins a tie (the loop runs oldest first).
    if (longest === null || night.minutes >= longest.minutes) longest = night;
    if (shortest === null || night.minutes <= shortest.minutes)
      shortest = night;
  }
  const last = bars.length - 1;
  const middle = Math.floor(bars.length / 2);
  const first = bars[0];
  const center = bars[middle];
  return {
    bars,
    ticks,
    targetTopPercent: topPercent(SLEEP_TARGET_MINUTES, ticks),
    recorded: nights.length,
    averageMinutes:
      nights.length === 0
        ? null
        : nights.reduce((total, night) => total + night.minutes, 0) /
          nights.length,
    enough: nights.filter((night) => night.minutes >= SLEEP_TARGET_MINUTES)
      .length,
    longest,
    shortest,
    xLabels:
      first && center && last > middle
        ? [
            { index: 0, label: shortDateLabel(first.day) },
            { index: middle, label: shortDateLabel(center.day) },
            { index: last, label: "Hoje" },
          ]
        : [],
  };
}

/** What a screen reader hears for the whole chart. */
export function sleepChartSummary(model: SleepChartModel): string {
  const intro = "Horas de sono nos últimos 30 dias:";
  const { averageMinutes, longest, recorded, shortest } = model;
  if (recorded === 0 || averageMinutes === null || !longest || !shortest) {
    return `${intro} nenhuma noite registrada.`;
  }
  if (recorded === 1) {
    return `${intro} 1 noite registrada, ${formatSleepDuration(longest.minutes)}.`;
  }
  return `${intro} ${recorded} noites registradas, média de ${formatSleepAverage(averageMinutes)}, ${model.enough} com 7h ou mais. Mais longa: ${formatSleepDuration(longest.minutes)}, em ${shortDateLabel(longest.day)}; mais curta: ${formatSleepDuration(shortest.minutes)}, em ${shortDateLabel(shortest.day)}.`;
}

/** The spoken value of one bar (the range input's aria-valuetext). */
export function sleepNightValueText(bar: SleepBar, todayIso: string): string {
  const date = `${bar.day === todayIso ? "Hoje, " : ""}${fullDateLabel(bar.day)}`;
  if (bar.minutes === null || bar.quality === null || bar.energy === null) {
    return `${date}: sem registro`;
  }
  return `${date}: ${sleepDurationSpoken(bar.minutes)}, ${SLEEP_QUALITY_PHRASES[bar.quality].toLowerCase()}, energia ${ENERGY_LABELS[bar.energy].toLowerCase()}`;
}
