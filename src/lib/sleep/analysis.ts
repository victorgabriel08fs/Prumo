/**
 * Analyses of the nights of the last months (Assistente, flag
 * `assistente_pessoal`): period means and regularity, the comparison with the
 * period before, the balance against 7h, the weekday of the longest and the
 * shortest nights and how the energy and the quality follow the hours. Each
 * one has its own minimum of nights and returns null below it, so a screen
 * shows only what the records support. Never a cause. A night is dated by
 * the day it ended. Pure.
 */
import {
  addDays,
  dayOfWeek,
  daysBetween,
  iso,
  parse,
} from "@/lib/finance/dates";
import {
  ENOUGH_SLEEP_MINUTES,
  SHORT_SLEEP_MINUTES,
} from "@/lib/finance/sleep-patterns";

/** The reference of a good night: 7h. */
export const SLEEP_TARGET_MINUTES = ENOUGH_SLEEP_MINUTES;
/** Days read for the analyses, today included. */
export const SLEEP_ANALYSIS_DAYS = 90;
/** Days of the main period (and of the one before it). */
export const SLEEP_PERIOD_DAYS = 30;
/** Fewer nights than this in the period: only an invitation to record more. */
export const SLEEP_STATS_MIN_NIGHTS = 3;
/** Nights needed in each of the two periods to compare them. */
export const SLEEP_COMPARE_MIN_NIGHTS = 7;
/** A difference of the means below this is "parecida". */
export const SLEEP_COMPARE_SAME_MINUTES = 15;
export const SLEEP_REGULARITY_MIN_NIGHTS = 5;
/** Standard deviation up to this (minutes) is regular. */
export const SLEEP_REGULAR_MAX_SD = 45;
/** Up to this "varia um pouco"; above it "varia bastante". */
export const SLEEP_VARIES_MAX_SD = 90;
/** A balance within this of zero is "perto de 7h". */
export const SLEEP_BALANCE_NEAR_MINUTES = 30;
/** Nights a weekday needs to count. */
export const SLEEP_WEEKDAY_MIN_NIGHTS = 3;
/** Weekdays that must count to compare them. */
export const SLEEP_WEEKDAY_MIN_WEEKDAYS = 4;
export const SLEEP_WEEKDAY_MIN_DIFF = 45;
/** Nights needed in each group (7h or more, under 6h). */
export const SLEEP_RELATION_MIN_NIGHTS = 5;
/** Difference of the levels (1..5) worth a sentence. */
export const SLEEP_RELATION_MIN_DIFF = 0.5;

const EPSILON = 1e-9;

export type SleepNight = {
  date: string;
  minutes: number;
  quality: number;
  energy: number;
};

export type SleepPeriodStats = {
  from: string;
  to: string;
  /** Days of the window, both ends included. */
  days: number;
  nights: number;
  averageMinutes: number | null;
  /** Population standard deviation of the hours; null under 5 nights. */
  sdMinutes: number | null;
  /** Nights of 7h or more. */
  enoughNights: number;
  averageQuality: number | null;
  averageEnergy: number | null;
};

function within(night: SleepNight, from: string, to: string): boolean {
  return night.date >= from && night.date <= to;
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

/** The nights from `from` to `to` (inclusive, `YYYY-MM-DD`); others are ignored. */
export function sleepPeriodStats(
  nights: readonly SleepNight[],
  from: string,
  to: string,
): SleepPeriodStats {
  const inside = nights.filter((night) => within(night, from, to));
  const minutes = inside.map((night) => night.minutes);
  const average = mean(minutes);
  const sd =
    average === null || inside.length < SLEEP_REGULARITY_MIN_NIGHTS
      ? null
      : Math.sqrt(
          minutes.reduce((total, value) => total + (value - average) ** 2, 0) /
            minutes.length,
        );
  return {
    from,
    to,
    days: daysBetween(parse(from), parse(to)) + 1,
    nights: inside.length,
    averageMinutes: average,
    sdMinutes: sd,
    enoughNights: minutes.filter((value) => value >= ENOUGH_SLEEP_MINUTES)
      .length,
    averageQuality: mean(inside.map((night) => night.quality)),
    averageEnergy: mean(inside.map((night) => night.energy)),
  };
}

export type SleepRegularity = "regular" | "varies" | "varies_a_lot";

export function sleepRegularity(sdMinutes: number): SleepRegularity {
  if (sdMinutes <= SLEEP_REGULAR_MAX_SD) return "regular";
  if (sdMinutes <= SLEEP_VARIES_MAX_SD) return "varies";
  return "varies_a_lot";
}

export type SleepComparison = {
  /** Current mean minus the previous one. */
  diffMinutes: number;
  direction: "more" | "less" | "same";
};

/** Null when either period has fewer than SLEEP_COMPARE_MIN_NIGHTS nights. */
export function sleepComparison(
  current: SleepPeriodStats,
  previous: SleepPeriodStats,
): SleepComparison | null {
  if (
    current.averageMinutes === null ||
    previous.averageMinutes === null ||
    current.nights < SLEEP_COMPARE_MIN_NIGHTS ||
    previous.nights < SLEEP_COMPARE_MIN_NIGHTS
  ) {
    return null;
  }
  const diffMinutes = current.averageMinutes - previous.averageMinutes;
  const direction =
    Math.abs(diffMinutes) < SLEEP_COMPARE_SAME_MINUTES
      ? "same"
      : diffMinutes > 0
        ? "more"
        : "less";
  return { diffMinutes, direction };
}

export type SleepBalance = { nights: number; balanceMinutes: number };

/**
 * What the recorded nights of the window add up to against `target` each
 * (the nights without a record are not invented). Null without any night.
 */
export function sleepBalance(
  nights: readonly SleepNight[],
  from: string,
  to: string,
  target: number = SLEEP_TARGET_MINUTES,
): SleepBalance | null {
  const inside = nights.filter((night) => within(night, from, to));
  if (inside.length === 0) return null;
  return {
    nights: inside.length,
    balanceMinutes: inside.reduce(
      (total, night) => total + (night.minutes - target),
      0,
    ),
  };
}

export type WeekdayAverage = {
  /** 0 = Sunday: the day the night ended. */
  weekday: number;
  averageMinutes: number;
  nights: number;
};

/** Monday first: the order that settles a tie between weekdays. */
const TIE_ORDER = [1, 2, 3, 4, 5, 6, 0];

/**
 * The weekday (of the day the night ended) with the longest nights and the
 * one with the shortest, among those with at least SLEEP_WEEKDAY_MIN_NIGHTS.
 * Null with fewer than SLEEP_WEEKDAY_MIN_WEEKDAYS of them or a gap under
 * SLEEP_WEEKDAY_MIN_DIFF.
 */
export function sleepByWeekday(
  nights: readonly SleepNight[],
): { longest: WeekdayAverage; shortest: WeekdayAverage } | null {
  const groups = new Map<number, number[]>();
  for (const night of nights) {
    const weekday = dayOfWeek(parse(night.date));
    groups.set(weekday, [...(groups.get(weekday) ?? []), night.minutes]);
  }
  const averages: WeekdayAverage[] = [];
  for (const weekday of TIE_ORDER) {
    const minutes = groups.get(weekday) ?? [];
    const average = mean(minutes);
    if (average !== null && minutes.length >= SLEEP_WEEKDAY_MIN_NIGHTS) {
      averages.push({
        weekday,
        averageMinutes: average,
        nights: minutes.length,
      });
    }
  }
  if (averages.length < SLEEP_WEEKDAY_MIN_WEEKDAYS) return null;
  // The first of the ties (Monday first) wins: strict comparisons.
  let longest = averages[0] as WeekdayAverage;
  let shortest = longest;
  for (const item of averages) {
    if (item.averageMinutes > longest.averageMinutes) longest = item;
    if (item.averageMinutes < shortest.averageMinutes) shortest = item;
  }
  if (
    longest.averageMinutes - shortest.averageMinutes <
    SLEEP_WEEKDAY_MIN_DIFF - EPSILON
  ) {
    return null;
  }
  return { longest, shortest };
}

export type SleepRelation = {
  /** Mean level (1..5) after nights of 7h or more. */
  enoughAverage: number;
  /** Mean level (1..5) after nights under 6h. */
  shortAverage: number;
  enoughNights: number;
  shortNights: number;
};

/**
 * The mean energy or quality of the nights of 7h or more against the ones
 * under 6h (6h to 6h59 is in neither). Null with fewer than
 * SLEEP_RELATION_MIN_NIGHTS in a group or a gap under SLEEP_RELATION_MIN_DIFF.
 */
export function sleepDurationRelation(
  nights: readonly SleepNight[],
  key: "energy" | "quality",
): SleepRelation | null {
  const enough = nights
    .filter((night) => night.minutes >= ENOUGH_SLEEP_MINUTES)
    .map((night) => night[key]);
  const short = nights
    .filter((night) => night.minutes < SHORT_SLEEP_MINUTES)
    .map((night) => night[key]);
  const enoughAverage = mean(enough);
  const shortAverage = mean(short);
  if (
    enoughAverage === null ||
    shortAverage === null ||
    enough.length < SLEEP_RELATION_MIN_NIGHTS ||
    short.length < SLEEP_RELATION_MIN_NIGHTS ||
    Math.abs(enoughAverage - shortAverage) < SLEEP_RELATION_MIN_DIFF - EPSILON
  ) {
    return null;
  }
  return {
    enoughAverage,
    shortAverage,
    enoughNights: enough.length,
    shortNights: short.length,
  };
}

export type SleepAnalysis = {
  month: SleepPeriodStats;
  previous: SleepPeriodStats;
  comparison: SleepComparison | null;
  week: SleepBalance | null;
  weekday: ReturnType<typeof sleepByWeekday>;
  energy: SleepRelation | null;
  quality: SleepRelation | null;
};

/**
 * Month = the last 30 days, previous = the 30 before them, week = the last 7
 * (balance), the weekday, energy and quality relations = the last 90 days.
 */
export function sleepAnalysis(input: {
  nights: readonly SleepNight[];
  todayIso: string;
}): SleepAnalysis {
  const today = parse(input.todayIso);
  const back = (days: number) => iso(addDays(today, -days));
  const month = sleepPeriodStats(
    input.nights,
    back(SLEEP_PERIOD_DAYS - 1),
    input.todayIso,
  );
  const previous = sleepPeriodStats(
    input.nights,
    back(SLEEP_PERIOD_DAYS * 2 - 1),
    back(SLEEP_PERIOD_DAYS),
  );
  const window = input.nights.filter((night) =>
    within(night, back(SLEEP_ANALYSIS_DAYS - 1), input.todayIso),
  );
  return {
    month,
    previous,
    comparison: sleepComparison(month, previous),
    week: sleepBalance(input.nights, back(6), input.todayIso),
    weekday: sleepByWeekday(window),
    energy: sleepDurationRelation(window, "energy"),
    quality: sleepDurationRelation(window, "quality"),
  };
}
