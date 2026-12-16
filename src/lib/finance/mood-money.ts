import { addDays, iso, parse } from "./dates";
import { assertInteger, show } from "./guards";
import {
  checkedCents,
  INCOME_AFTER_DAYS,
  INCOME_MIN_CENTS,
  INCOME_MIN_EVENTS,
  MOOD_MIN_DIFF,
  PATTERN_MIN_DAYS,
} from "./mood-patterns";
import {
  MOOD_MIN_DAYS_PER_GROUP,
  type MoodSpending,
  type MoodSpendingVerdict,
  moneyVerdict,
  spendingByMood,
} from "./spending-by-mood";

/**
 * "Dinheiro e humor" (Assistente, flag `assistente_pessoal`): how the mood
 * goes along with variable spending, its categories, the days money comes in
 * and the spending of the next day. Descriptive, never a cause: a section
 * speaks with 3 recorded days on its smaller side ("Primeiros sinais") and
 * firmly with 5. The robust claims stay in `moodPatterns`.
 */

/** Smaller side with 3 or 4 days: a preliminary reading. */
export const MOOD_MONEY_PRELIMINARY_DAYS = MOOD_MIN_DAYS_PER_GROUP;
/** Smaller side with 5 days or more: a firm reading. */
export const MOOD_MONEY_FIRM_DAYS = PATTERN_MIN_DAYS;
export const MOOD_CATEGORY_MAX = 3;
/** R$ 5 per day. */
export const MOOD_CATEGORY_MIN_DIFF_CENTS = 500;
/** R$ 30 of the category within the window. */
export const MOOD_CATEGORY_MIN_TOTAL_CENTS = 3000;
/** Days with spending of the category on the side that spends more. */
export const MOOD_CATEGORY_MIN_ACTIVE_DAYS = 2;
/** Points of mood (1..5) below which both sides count as similar. */
export const MOOD_AFTER_INCOME_SIMILAR = MOOD_MIN_DIFF;

export type MoodMoneyStrength = "preliminary" | "firm";

type Mood = { date: string; level: number };

/** Null while the smaller side has fewer than 3 days; "firm" from 5. */
export function moodMoneyStrength(
  a: number,
  b: number,
): MoodMoneyStrength | null {
  const smaller = Math.min(a, b);
  if (smaller < MOOD_MONEY_PRELIMINARY_DAYS) return null;
  return smaller >= MOOD_MONEY_FIRM_DAYS ? "firm" : "preliminary";
}

export type MoneyGroups = {
  verdict: MoodSpendingVerdict;
  strength: MoodMoneyStrength | null;
  lowDays: number;
  highDays: number;
  /** Rounded average cents; null without days. */
  lowAverageCents: number | null;
  highAverageCents: number | null;
  /** low − high; null when insufficient. */
  differenceCents: number | null;
  /** Days still missing on each side for a preliminary reading. */
  missingLow: number;
  missingHigh: number;
};

function sum(values: readonly number[]): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

function roundedAverage(values: readonly number[]): number | null {
  return values.length === 0 ? null : Math.round(sum(values) / values.length);
}

function average(values: readonly number[]): number | null {
  return values.length === 0 ? null : sum(values) / values.length;
}

function missing(days: number): number {
  return Math.max(0, MOOD_MONEY_PRELIMINARY_DAYS - days);
}

function nextDay(day: string): string {
  return iso(addDays(parse(day), 1));
}

/**
 * Validates the moods (level 1..5 integer, one per date) and returns those in
 * [from, to], sorted by date, so the result never depends on input order.
 */
function checkedMoods(
  moods: readonly Mood[],
  from: string,
  to: string,
): Mood[] {
  const seen = new Set<string>();
  const kept: Mood[] = [];
  for (const { date, level } of moods) {
    assertInteger(level, "level", 1, 5);
    if (seen.has(date)) {
      throw new RangeError(`date must not repeat (received ${show(date)})`);
    }
    seen.add(date);
    if (date >= from && date <= to) kept.push({ date, level });
  }
  return kept.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Bad days × good days of one series of cents (each value is one day). */
export function compareMoneyGroups(
  low: readonly number[],
  high: readonly number[],
): MoneyGroups {
  const lowAverageCents = roundedAverage(low);
  const highAverageCents = roundedAverage(high);
  const base = {
    lowDays: low.length,
    highDays: high.length,
    lowAverageCents,
    highAverageCents,
    missingLow: missing(low.length),
    missingHigh: missing(high.length),
  };
  const strength = moodMoneyStrength(low.length, high.length);
  if (
    strength === null ||
    lowAverageCents === null ||
    highAverageCents === null
  ) {
    return {
      ...base,
      verdict: "insufficient",
      strength: null,
      differenceCents: null,
    };
  }
  return {
    ...base,
    verdict: moneyVerdict(lowAverageCents, highAverageCents),
    strength,
    differenceCents: lowAverageCents - highAverageCents,
  };
}

export type CategoryMoodShift = {
  categoryId: string;
  direction: "more_on_low" | "more_on_high";
  lowAverageCents: number;
  highAverageCents: number;
  /** More − less, > 0. */
  differenceCents: number;
};

/**
 * Main categories whose spending per day shifts between bad and good days,
 * only once the days are enough for a reading. A recorded day without
 * spending of the category counts as 0. Kept when the category spent at
 * least R$ 30 in [from, to], the averages differ by R$ 5 or more and the side
 * that spends more has 2 days with spending. Largest difference first (ties
 * by id), at most 3.
 */
export function categoryShiftsByMood(
  moods: readonly Mood[],
  spentByCategoryDay: ReadonlyMap<string, ReadonlyMap<string, number>>,
  window: { from: string; to: string },
): CategoryMoodShift[] {
  const { from, to } = window;
  const recorded = checkedMoods(moods, from, to);
  const lowDays = recorded.filter((mood) => mood.level <= 2);
  const highDays = recorded.filter((mood) => mood.level >= 4);
  if (moodMoneyStrength(lowDays.length, highDays.length) === null) return [];

  const shifts: CategoryMoodShift[] = [];
  for (const [categoryId, days] of spentByCategoryDay) {
    checkedCents(days, `spentByCategoryDay[${categoryId}]`);
    let total = 0;
    for (const [day, cents] of days) {
      if (day >= from && day <= to) total += cents;
    }
    if (total < MOOD_CATEGORY_MIN_TOTAL_CENTS) continue;
    const low = lowDays.map((mood) => days.get(mood.date) ?? 0);
    const high = highDays.map((mood) => days.get(mood.date) ?? 0);
    const lowAverageCents = roundedAverage(low) ?? 0;
    const highAverageCents = roundedAverage(high) ?? 0;
    const differenceCents = Math.abs(lowAverageCents - highAverageCents);
    if (differenceCents < MOOD_CATEGORY_MIN_DIFF_CENTS) continue;
    const onLow = lowAverageCents > highAverageCents;
    const more = onLow ? low : high;
    const active = more.filter((cents) => cents > 0).length;
    if (active < MOOD_CATEGORY_MIN_ACTIVE_DAYS) continue;
    shifts.push({
      categoryId,
      direction: onLow ? "more_on_low" : "more_on_high",
      lowAverageCents,
      highAverageCents,
      differenceCents,
    });
  }
  return shifts
    .sort(
      (a, b) =>
        b.differenceCents - a.differenceCents ||
        (a.categoryId < b.categoryId
          ? -1
          : a.categoryId > b.categoryId
            ? 1
            : 0),
    )
    .slice(0, MOOD_CATEGORY_MAX);
}

export type MoodAfterIncome = {
  /** Days with an income of R$ 100 or more within the window. */
  events: number;
  /** Recorded moods on an income day or the 2 after it / the others. */
  withDays: number;
  withoutDays: number;
  /** Average level, not rounded; null without days. */
  withAverage: number | null;
  withoutAverage: number | null;
  direction: "higher" | "lower" | "similar" | "insufficient";
  /** "firm" also needs 2 income days. */
  strength: MoodMoneyStrength | null;
  missingWith: number;
  missingWithout: number;
};

/**
 * Mood on the days money comes in (≥ R$ 100) and the 2 after them × the other
 * recorded days. Insufficient without income days or while a side has fewer
 * than 3 days; similar under 0.4 point of difference.
 */
export function moodAfterIncome(
  moods: readonly Mood[],
  incomeByDay: ReadonlyMap<string, number>,
  window: { from: string; to: string },
): MoodAfterIncome {
  const { from, to } = window;
  checkedCents(incomeByDay, "incomeByDay");
  const recorded = checkedMoods(moods, from, to);
  const incomeDays = [...incomeByDay]
    .filter(
      ([day, cents]) => day >= from && day <= to && cents >= INCOME_MIN_CENTS,
    )
    .map(([day]) => day);
  const covered = new Set<string>();
  for (const day of incomeDays) {
    let current = day;
    for (let after = 0; after <= INCOME_AFTER_DAYS; after += 1) {
      covered.add(current);
      current = nextDay(current);
    }
  }
  const withLevels = recorded
    .filter((mood) => covered.has(mood.date))
    .map((mood) => mood.level);
  const withoutLevels = recorded
    .filter((mood) => !covered.has(mood.date))
    .map((mood) => mood.level);
  const base = {
    events: incomeDays.length,
    withDays: withLevels.length,
    withoutDays: withoutLevels.length,
    withAverage: average(withLevels),
    withoutAverage: average(withoutLevels),
    missingWith: missing(withLevels.length),
    missingWithout: missing(withoutLevels.length),
  };
  let strength = moodMoneyStrength(withLevels.length, withoutLevels.length);
  if (
    incomeDays.length === 0 ||
    strength === null ||
    base.withAverage === null ||
    base.withoutAverage === null
  ) {
    return { ...base, direction: "insufficient", strength: null };
  }
  if (strength === "firm" && incomeDays.length < INCOME_MIN_EVENTS) {
    strength = "preliminary";
  }
  const diff = base.withAverage - base.withoutAverage;
  const direction =
    Math.abs(diff) < MOOD_AFTER_INCOME_SIMILAR
      ? "similar"
      : diff > 0
        ? "higher"
        : "lower";
  return { ...base, direction, strength };
}

/**
 * Spending of the day after each recorded bad (1–2) or good (4–5) day d, with
 * from ≤ d and d + 1 ≤ lastNextDay (0 when nothing was spent; d + 1 needs no
 * mood of its own).
 */
export function spendingAfterMood(
  moods: readonly Mood[],
  spentByDay: ReadonlyMap<string, number>,
  window: { from: string; lastNextDay: string },
): MoneyGroups {
  checkedCents(spentByDay, "spentByDay");
  const low: number[] = [];
  const high: number[] = [];
  for (const mood of checkedMoods(moods, window.from, window.lastNextDay)) {
    if (mood.level === 3) continue;
    const after = nextDay(mood.date);
    if (after > window.lastNextDay) continue;
    (mood.level <= 2 ? low : high).push(spentByDay.get(after) ?? 0);
  }
  return compareMoneyGroups(low, high);
}

export type MoodMoney = {
  spending: MoodSpending & { strength: MoodMoneyStrength | null };
  categories: CategoryMoodShift[];
  afterIncome: MoodAfterIncome;
  nextDay: MoneyGroups;
};

export type MoodMoneyInput = {
  /** Inclusive window, `YYYY-MM-DD`. */
  from: string;
  to: string;
  /** Last day whose spending counts as "the next day" (yesterday). */
  lastNextDay: string;
  /** Levels 1..5, one per date. */
  moods: readonly Mood[];
  /** Variable spending per day, cents ≥ 0. */
  spentByDay: ReadonlyMap<string, number>;
  /** Variable spending: main category → day → cents ≥ 0. */
  spentByCategoryDay: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** Paid income per day, cents ≥ 0. */
  incomeByDay: ReadonlyMap<string, number>;
};

/** The four sections of "Dinheiro e humor" for one window. */
export function moodMoney(input: MoodMoneyInput): MoodMoney {
  const { from, to } = input;
  checkedCents(input.spentByDay, "spentByDay");
  checkedCents(input.incomeByDay, "incomeByDay");
  for (const [category, days] of input.spentByCategoryDay) {
    checkedCents(days, `spentByCategoryDay[${category}]`);
  }
  const moods = checkedMoods(input.moods, from, to);
  const spending = spendingByMood(moods, input.spentByDay);
  return {
    spending: {
      ...spending,
      strength:
        spending.verdict === "insufficient"
          ? null
          : moodMoneyStrength(spending.low.days, spending.high.days),
    },
    categories: categoryShiftsByMood(moods, input.spentByCategoryDay, {
      from,
      to,
    }),
    afterIncome: moodAfterIncome(moods, input.incomeByDay, { from, to }),
    nextDay: spendingAfterMood(moods, input.spentByDay, {
      from,
      lastNextDay: input.lastNextDay,
    }),
  };
}
