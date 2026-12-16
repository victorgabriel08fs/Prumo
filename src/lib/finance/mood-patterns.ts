import { addDays, dayOfWeek, daysBetween, iso, parse } from "./dates";
import { assertInteger, show } from "./guards";
import { assertCents } from "./money";

/**
 * Patterns of the mood with spending and income (Assistente, flag
 * `assistente_pessoal`): what tends to go together in a person's records over
 * a window, only when the data is enough and no single atypical day (or week)
 * creates the difference. Never a cause. Extends `spendingByMood`, which stays
 * as it is for the "Dinheiro e humor" card.
 */

/** Recorded days each group needs (spending, category, income days). */
export const PATTERN_MIN_DAYS = 5;
/** Most patterns returned, and most of them about a category. */
export const PATTERN_MAX = 8;
export const PATTERN_CATEGORY_MAX = 3;

export const SPENDING_MIN_RATIO = 0.2;
/** R$ 10 per day. */
export const SPENDING_MIN_DIFF_CENTS = 1000;

export const CATEGORY_MIN_RATIO = 0.5;
/** R$ 5 per day. */
export const CATEGORY_MIN_DIFF_CENTS = 500;
/** R$ 50 of the category within the window. */
export const CATEGORY_MIN_TOTAL_CENTS = 5000;
/** Days with spending of the category in the group that spends more. */
export const CATEGORY_MIN_ACTIVE_DAYS = 3;

/** An income of at least R$ 100 makes an "income day". */
export const INCOME_MIN_CENTS = 10000;
/** The income day and the 2 after it. */
export const INCOME_AFTER_DAYS = 2;
/** Distinct income days within the window. */
export const INCOME_MIN_EVENTS = 2;
/** Points of mood (1..5) between the groups. */
export const MOOD_MIN_DIFF = 0.4;

/** Moods a week needs to have an average. */
export const WEEK_MIN_MOOD_DAYS = 2;
export const WEEKS_MIN_PER_GROUP = 3;

export const WEEKDAY_MIN_DAYS = 6;
export const WEEKDAY_MIN_DIFF = 0.5;
/** Records of the weekday each half of the window needs. */
export const WEEKDAY_HALF_MIN_DAYS = 3;

export type MoodPatternsInput = {
  /** Inclusive window, `YYYY-MM-DD`. */
  from: string;
  to: string;
  /** Levels 1..5, one per date. */
  moods: readonly { date: string; level: number }[];
  /** Paid expenses per day, cents ≥ 0. */
  spentByDay: ReadonlyMap<string, number>;
  /** Main category (subcategories rolled in) → day → cents ≥ 0. */
  spentByCategoryDay: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** Paid income per day, cents ≥ 0. */
  incomeByDay: ReadonlyMap<string, number>;
};

export type SpendingDirection = "more_on_low" | "more_on_high";
export type MoodDirection = "higher" | "lower";

/** Shared with sleep-patterns.ts. */
export type MoneyPatternData = {
  direction: SpendingDirection;
  /** Average per bad day (levels 1–2), rounded cents. */
  lowAverageCents: number;
  /** Average per good day (levels 4–5), rounded cents. */
  highAverageCents: number;
  /** (more − less) / less; null when the smaller average is 0. */
  ratio: number | null;
  lowDays: number;
  highDays: number;
};

/** Shared with sleep-patterns.ts. */
export type MoodPatternData = {
  direction: MoodDirection;
  /** Average mood of the group (income days, weeks with income, the weekday). */
  withAverage: number;
  /** Average mood of the rest. */
  withoutAverage: number;
};

export type MoodPattern =
  | ({
      id: "spending";
      kind: "spending_mood";
      score: number;
    } & MoneyPatternData)
  | ({
      id: `category:${string}`;
      kind: "category_mood";
      score: number;
      categoryId: string;
    } & MoneyPatternData)
  | ({
      id: "income:days";
      kind: "income_days_mood";
      score: number;
      withDays: number;
      withoutDays: number;
      events: number;
    } & MoodPatternData)
  | ({
      id: "income:weeks";
      kind: "income_weeks_mood";
      score: number;
      weeksWith: number;
      weeksWithout: number;
    } & MoodPatternData)
  | ({
      id: `weekday:${number}`;
      kind: "weekday_mood";
      score: number;
      weekday: number;
      days: number;
    } & MoodPatternData);

export type MoodPatternKind = MoodPattern["kind"];

function sum(values: readonly number[]): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

function mean(values: readonly number[]): number {
  return values.length === 0 ? 0 : sum(values) / values.length;
}

/** mean(a) − mean(b) (0 for an empty group). */
export function meanGap(a: readonly number[], b: readonly number[]): number {
  return mean(a) - mean(b);
}

/**
 * The effect closest to the opposite direction (the smallest `s · effect`,
 * with s the observed sign) after removing any ONE value from either group.
 * O(n) with running sums; a group of one keeps its value.
 */
function leaveOneOut(
  a: readonly number[],
  b: readonly number[],
  effect: (meanA: number, meanB: number) => number,
): number {
  const sumA = sum(a);
  const sumB = sum(b);
  const meanA = mean(a);
  const meanB = mean(b);
  const observed = effect(meanA, meanB);
  const sign = Math.sign(observed);
  if (sign === 0) return 0;
  let worst = observed;
  const consider = (value: number) => {
    if (sign * value < sign * worst) worst = value;
  };
  if (a.length > 1) {
    for (const value of a) {
      consider(effect((sumA - value) / (a.length - 1), meanB));
    }
  }
  if (b.length > 1) {
    for (const value of b) {
      consider(effect(meanA, (sumB - value) / (b.length - 1)));
    }
  }
  return worst;
}

/**
 * The smallest difference of means, in the observed direction, after
 * removing any one value of either group: "um único dia atípico não cria
 * padrão". Same sign as `meanGap` when robust, otherwise 0 or opposite.
 */
export function leaveOneOutDiff(
  a: readonly number[],
  b: readonly number[],
): number {
  return leaveOneOut(a, b, (x, y) => x - y);
}

/** (a − b) / b, Infinity when b is 0 and a is not. */
function relative(a: number, b: number): number {
  if (b === 0) return a === 0 ? 0 : a > 0 ? Number.POSITIVE_INFINITY : -1;
  return (a - b) / b;
}

function shift(day: string, count: number): string {
  return iso(addDays(parse(day), count));
}

export type Thresholds = { ratio: number; diff: number };

/** Shared with sleep-patterns.ts and impulse-patterns.ts. */
export type SeriesPatternData = {
  direction: SpendingDirection;
  /** Average of the low group, not rounded. */
  lowAverage: number;
  /** Average of the high group, not rounded. */
  highAverage: number;
  /** (more − less) / less; null when the smaller average is 0. */
  ratio: number | null;
  lowDays: number;
  highDays: number;
};

/**
 * The low group against the high group for one series of values per day;
 * null when any threshold or the leave-one-out check fails. Shared with
 * sleep-patterns.ts and impulse-patterns.ts.
 */
export function comparedSeries(
  low: readonly number[],
  high: readonly number[],
  thresholds: Thresholds,
): (SeriesPatternData & { score: number }) | null {
  if (low.length < PATTERN_MIN_DAYS || high.length < PATTERN_MIN_DAYS) {
    return null;
  }
  const lowMean = mean(low);
  const highMean = mean(high);
  if (lowMean === highMean) return null;
  const onLow = lowMean > highMean;
  const [more, less] = onLow ? [low, high] : [high, low];
  const moreMean = Math.max(lowMean, highMean);
  const lessMean = Math.min(lowMean, highMean);
  const diff = moreMean - lessMean;
  const ratio = lessMean === 0 ? null : diff / lessMean;
  if (diff < thresholds.diff) return null;
  if (ratio !== null && ratio < thresholds.ratio) return null;
  // Robust: without any single day, the side that has more still does, by
  // at least half of each threshold.
  if (leaveOneOutDiff(more, less) < thresholds.diff / 2) return null;
  if (leaveOneOut(more, less, relative) < thresholds.ratio / 2) return null;
  const smaller = Math.min(low.length, high.length);
  const multiple =
    ratio === null ? diff / thresholds.diff : ratio / thresholds.ratio;
  return {
    direction: onLow ? "more_on_low" : "more_on_high",
    lowAverage: lowMean,
    highAverage: highMean,
    ratio,
    lowDays: low.length,
    highDays: high.length,
    score: confidence(multiple, smaller, PATTERN_MIN_DAYS),
  };
}

/**
 * Bad days against good days for one series of cents; null when any
 * threshold or the leave-one-out check fails. Shared with sleep-patterns.ts.
 */
export function comparedMoney(
  low: readonly number[],
  high: readonly number[],
  thresholds: Thresholds,
): (MoneyPatternData & { score: number }) | null {
  const result = comparedSeries(low, high, thresholds);
  if (!result) return null;
  const { lowAverage, highAverage, ...rest } = result;
  return {
    ...rest,
    lowAverageCents: Math.round(lowAverage),
    highAverageCents: Math.round(highAverage),
  };
}

/** |effect| / threshold, scaled down while the smaller group is short. */
export function confidence(multiple: number, smaller: number, minimum: number) {
  return Math.min(multiple, 10) * Math.min(1, smaller / (2 * minimum));
}

/**
 * Mood of one group against the rest; null below the thresholds. Shared with
 * sleep-patterns.ts.
 */
export function comparedMood(
  group: readonly number[],
  rest: readonly number[],
  minDiff: number,
  minimum: number,
): (MoodPatternData & { score: number }) | null {
  const diff = meanGap(group, rest);
  if (Math.abs(diff) < minDiff) return null;
  const robust = leaveOneOutDiff(group, rest);
  if (Math.sign(robust) !== Math.sign(diff)) return null;
  if (Math.abs(robust) < minDiff / 2) return null;
  return {
    direction: diff > 0 ? "higher" : "lower",
    withAverage: mean(group),
    withoutAverage: mean(rest),
    score: confidence(
      Math.abs(diff) / minDiff,
      Math.min(group.length, rest.length),
      minimum,
    ),
  };
}

export function checkedCents(map: ReadonlyMap<string, number>, label: string) {
  for (const [day, cents] of map) {
    assertCents(cents, `${label}[${day}]`);
    if (cents < 0) {
      throw new RangeError(
        `${label}[${day}] must not be negative (received ${cents})`,
      );
    }
  }
}

/**
 * The patterns of the window, highest score first (ties by id), at most
 * PATTERN_MAX and PATTERN_CATEGORY_MAX about a category:
 * - spending: average paid expenses per bad day (1–2) × good day (4–5); a
 *   recorded day without spending counts as 0;
 * - category: the same for one main category;
 * - income days: mood on an income day (≥ R$ 100) and the 2 after it × the
 *   other recorded days;
 * - income weeks: average mood of weeks (Monday–Sunday, ≥ 2 moods) with an
 *   income day × without;
 * - weekday: mood on one weekday × the others, also in each half of the
 *   window; at most one.
 */
export function moodPatterns(input: MoodPatternsInput): MoodPattern[] {
  const { from, to } = input;
  const seen = new Set<string>();
  const moods: { date: string; level: number }[] = [];
  for (const { date, level } of input.moods) {
    assertInteger(level, "level", 1, 5);
    if (seen.has(date)) {
      throw new RangeError(`date must not repeat (received ${show(date)})`);
    }
    seen.add(date);
    if (date >= from && date <= to) moods.push({ date, level });
  }
  checkedCents(input.spentByDay, "spentByDay");
  checkedCents(input.incomeByDay, "incomeByDay");
  for (const [category, days] of input.spentByCategoryDay) {
    checkedCents(days, `spentByCategoryDay[${category}]`);
  }
  // Same result whatever the order of the input.
  moods.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const lowDays = moods.filter((mood) => mood.level <= 2);
  const highDays = moods.filter((mood) => mood.level >= 4);
  const patterns: MoodPattern[] = [];

  const money = (series: ReadonlyMap<string, number>) => ({
    low: lowDays.map((mood) => series.get(mood.date) ?? 0),
    high: highDays.map((mood) => series.get(mood.date) ?? 0),
  });

  const spending = money(input.spentByDay);
  const spendingResult = comparedMoney(spending.low, spending.high, {
    ratio: SPENDING_MIN_RATIO,
    diff: SPENDING_MIN_DIFF_CENTS,
  });
  if (spendingResult) {
    patterns.push({ id: "spending", kind: "spending_mood", ...spendingResult });
  }

  const categories: MoodPattern[] = [];
  for (const [categoryId, days] of input.spentByCategoryDay) {
    let total = 0;
    for (const [day, cents] of days)
      if (day >= from && day <= to) total += cents;
    if (total < CATEGORY_MIN_TOTAL_CENTS) continue;
    const series = money(days);
    const result = comparedMoney(series.low, series.high, {
      ratio: CATEGORY_MIN_RATIO,
      diff: CATEGORY_MIN_DIFF_CENTS,
    });
    if (!result) continue;
    const more = result.direction === "more_on_low" ? series.low : series.high;
    if (more.filter((cents) => cents > 0).length < CATEGORY_MIN_ACTIVE_DAYS) {
      continue;
    }
    categories.push({
      id: `category:${categoryId}`,
      kind: "category_mood",
      categoryId,
      ...result,
    });
  }
  patterns.push(...byScore(categories).slice(0, PATTERN_CATEGORY_MAX));

  // Income days: each day with ≥ R$ 100 in, and the 2 after it.
  const incomeDays = [...input.incomeByDay]
    .filter(
      ([day, cents]) => day >= from && day <= to && cents >= INCOME_MIN_CENTS,
    )
    .map(([day]) => day);
  if (incomeDays.length >= INCOME_MIN_EVENTS) {
    const covered = new Set<string>();
    for (const day of incomeDays) {
      for (let after = 0; after <= INCOME_AFTER_DAYS; after += 1) {
        covered.add(shift(day, after));
      }
    }
    const withLevels = moods
      .filter((mood) => covered.has(mood.date))
      .map((mood) => mood.level);
    const withoutLevels = moods
      .filter((mood) => !covered.has(mood.date))
      .map((mood) => mood.level);
    if (
      withLevels.length >= PATTERN_MIN_DAYS &&
      withoutLevels.length >= PATTERN_MIN_DAYS
    ) {
      const result = comparedMood(
        withLevels,
        withoutLevels,
        MOOD_MIN_DIFF,
        PATTERN_MIN_DAYS,
      );
      if (result) {
        patterns.push({
          id: "income:days",
          kind: "income_days_mood",
          withDays: withLevels.length,
          withoutDays: withoutLevels.length,
          events: incomeDays.length,
          ...result,
        });
      }
    }

    // Weeks with an income day against weeks without.
    const incomeWeeks = new Set(incomeDays.map((day) => mondayOf(day)));
    const weeks = new Map<string, number[]>();
    for (const mood of moods) {
      const monday = mondayOf(mood.date);
      const list = weeks.get(monday) ?? [];
      list.push(mood.level);
      weeks.set(monday, list);
    }
    const weeksWith: number[] = [];
    const weeksWithout: number[] = [];
    for (const [monday, levels] of weeks) {
      if (levels.length < WEEK_MIN_MOOD_DAYS) continue;
      (incomeWeeks.has(monday) ? weeksWith : weeksWithout).push(mean(levels));
    }
    if (
      weeksWith.length >= WEEKS_MIN_PER_GROUP &&
      weeksWithout.length >= WEEKS_MIN_PER_GROUP
    ) {
      const result = comparedMood(
        weeksWith,
        weeksWithout,
        MOOD_MIN_DIFF,
        WEEKS_MIN_PER_GROUP,
      );
      if (result) {
        patterns.push({
          id: "income:weeks",
          kind: "income_weeks_mood",
          weeksWith: weeksWith.length,
          weeksWithout: weeksWithout.length,
          ...result,
        });
      }
    }
  }

  // Weekdays: at most one, and only when both halves of the window agree.
  const middle = windowMiddle(from, to);
  const weekdays: MoodPattern[] = [];
  for (let weekday = 0; weekday <= 6; weekday += 1) {
    const on = (mood: { date: string }) =>
      dayOfWeek(parse(mood.date)) === weekday;
    const group = moods.filter(on).map((mood) => mood.level);
    const rest = moods.filter((mood) => !on(mood)).map((mood) => mood.level);
    if (group.length < WEEKDAY_MIN_DAYS || rest.length < PATTERN_MIN_DAYS) {
      continue;
    }
    const result = comparedMood(
      group,
      rest,
      WEEKDAY_MIN_DIFF,
      WEEKDAY_MIN_DAYS,
    );
    if (!result) continue;
    const sign = result.direction === "higher" ? 1 : -1;
    const halvesAgree = [
      moods.filter((mood) => mood.date <= middle),
      moods.filter((mood) => mood.date > middle),
    ].every((half) => {
      const halfGroup = half.filter(on).map((mood) => mood.level);
      const halfRest = half.filter((mood) => !on(mood)).map((m) => m.level);
      if (halfGroup.length < WEEKDAY_HALF_MIN_DAYS || halfRest.length === 0) {
        return false;
      }
      return sign * meanGap(halfGroup, halfRest) >= WEEKDAY_MIN_DIFF / 2;
    });
    if (!halvesAgree) continue;
    weekdays.push({
      id: `weekday:${weekday}`,
      kind: "weekday_mood",
      weekday,
      days: group.length,
      ...result,
    });
  }
  patterns.push(...byScore(weekdays).slice(0, 1));

  return byScore(patterns).slice(0, PATTERN_MAX);
}

/** The last day of the window's first half: halves agree or no pattern. */
export function windowMiddle(from: string, to: string): string {
  return shift(from, Math.floor(daysBetween(parse(from), parse(to)) / 2));
}

function mondayOf(day: string): string {
  const date = parse(day);
  return iso(addDays(date, -((dayOfWeek(date) + 6) % 7)));
}

export function byScore<T extends { id: string; score: number }>(
  list: T[],
): T[] {
  return [...list].sort((a, b) =>
    b.score !== a.score
      ? b.score - a.score
      : a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0,
  );
}
