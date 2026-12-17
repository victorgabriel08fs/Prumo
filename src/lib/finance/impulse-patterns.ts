import { addDays, dayOfWeek, iso, parse } from "./dates";
import { assertInteger, show } from "./guards";
import { assertCents } from "./money";
import {
  byScore,
  comparedSeries,
  confidence,
  leaveOneOutDiff,
  meanGap,
  PATTERN_MIN_DAYS,
  type SeriesPatternData,
  WEEKDAY_HALF_MIN_DAYS,
  WEEKDAY_MIN_DAYS,
  windowMiddle,
} from "./mood-patterns";

/**
 * Patterns of the small expenses (Assistente, flag `assistente_pessoal`):
 * when they tend to show up (late at night, in a streak, in a category, on
 * days of low mood or energy, on a weekday), with the same cautious engine as
 * the mood patterns: distinct nights and days, both halves of the window,
 * leave-one-out, never a cause. The time is the one of the entry in the app,
 * trusted only when it was made on the day of the expense and not in a batch.
 *
 * `smallExpenseLimit` and `classifyExpenses` work on any list of expenses, so
 * a later real-time notice can classify the day's expenses with the window's
 * limit without the patterns.
 */

/** Late at night: from 22h to 4h59 (local time of the entry). */
export const LATE_FROM_HOUR = 22;
export const LATE_UNTIL_HOUR = 5;
/** A small expense: up to the median of the window's expenses, R$ 15–100. */
export const SMALL_MIN_CENTS = 1500;
export const SMALL_MAX_CENTS = 10000;
/** Small expenses the window needs before any pattern. */
export const IMPULSE_MIN_EXPENSES = 20;
/** Entries under 2 min from another of the same day: a batch, no reliable time. */
export const BURST_GAP_MS = 120_000;
/** A streak: STREAK_SIZE small expenses within STREAK_SPAN_MS on one day. */
export const STREAK_SIZE = 3;
export const STREAK_SPAN_MS = 7_200_000;
/** Distinct nights with a small expense late at night, and in each half. */
export const LATE_MIN_NIGHTS = 6;
export const LATE_HALF_MIN_NIGHTS = 2;
/** R$ 50 of small expenses late at night within the window. */
export const LATE_MIN_TOTAL_CENTS = 5000;
/** Distinct days with a streak, and in each half. */
export const STREAK_MIN_DAYS = 4;
export const STREAK_HALF_MIN_DAYS = 1;
/** Small expenses of a category late at night or in a streak, and their share. */
export const CATEGORY_TIMING_MIN = 5;
export const CATEGORY_TIMING_SHARE = 0.5;
/** Small expenses per day between the groups. */
export const COUNT_MIN_DIFF = 0.75;
export const COUNT_MIN_RATIO = 0.5;
export const IMPULSE_PATTERN_MAX = 4;

export type ImpulseExpense = {
  id: string;
  /** `YYYY-MM-DD`, the day of the expense. */
  date: string;
  /** Magnitude, cents > 0. */
  cents: number;
  /** Main category (a subcategory rolled into its parent). */
  categoryId: string | null;
  /**
   * Epoch ms of the entry and its local hour; both null when imported or
   * entered on another local day.
   */
  createdAtMs: number | null;
  localHour: number | null;
};

export type ImpulseFlags = {
  small: boolean;
  /** A reliable time: entered on the day of the expense and not in a batch. */
  timed: boolean;
  /** Small, with a reliable time between 22h and 4h59. */
  late: boolean;
  /** Small, one of STREAK_SIZE within STREAK_SPAN_MS on the same day. */
  streak: boolean;
};

export type ImpulsePatternsInput = {
  /** Inclusive window, `YYYY-MM-DD` (90 days up to today). */
  from: string;
  to: string;
  expenses: readonly ImpulseExpense[];
  /** Marked "Não foi": out of every count. */
  excluded: ReadonlySet<string>;
  /** Levels 1..5, one per date. */
  moods: readonly { date: string; level: number }[];
  /** The day's energy 1..5 (sleep entries), one per date. */
  energy: readonly { date: string; level: number }[];
};

/** Averages are small expenses per day. */
export type CountPatternData = SeriesPatternData;

export type ImpulsePattern =
  | {
      id: "late_night";
      kind: "late_night";
      score: number;
      nights: number;
      count: number;
      totalCents: number;
    }
  | { id: "streaks"; kind: "streaks"; score: number; days: number }
  | {
      id: `category:${string}`;
      kind: "category_timing";
      score: number;
      categoryId: string;
      /** Small expenses late at night or in a streak. */
      matching: number;
      /** Small expenses of the category with a reliable time. */
      small: number;
    }
  // low = mood 1–2, high = mood 4–5.
  | ({ id: "mood:small"; kind: "mood_small"; score: number } & CountPatternData)
  // low = energy 1–2, high = energy 4–5.
  | ({
      id: "energy:small";
      kind: "energy_small";
      score: number;
    } & CountPatternData)
  | {
      id: `weekday:${number}`;
      kind: "weekday_small";
      score: number;
      weekday: number;
      average: number;
      restAverage: number;
      days: number;
    };

export type ImpulsePatternKind = ImpulsePattern["kind"];

export type ImpulsePatterns = {
  /** The small-expense limit of the window, cents. */
  limitCents: number;
  /** Small expenses are enough for patterns. */
  enough: boolean;
  patterns: ImpulsePattern[];
};

export function isLateHour(hour: number): boolean {
  return hour >= LATE_FROM_HOUR || hour < LATE_UNTIL_HOUR;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Validated and sorted by date, entry time (untimed first) and id. */
function checkedExpenses(
  expenses: readonly ImpulseExpense[],
): ImpulseExpense[] {
  const seen = new Set<string>();
  for (const expense of expenses) {
    assertCents(expense.cents, "cents");
    if (expense.cents <= 0) {
      throw new RangeError(
        `cents must be positive (received ${show(expense.cents)})`,
      );
    }
    parse(expense.date);
    if ((expense.createdAtMs === null) !== (expense.localHour === null)) {
      throw new RangeError(
        `createdAtMs and localHour must both be null or both be set (received ${show(expense)})`,
      );
    }
    if (expense.localHour !== null) {
      assertInteger(expense.localHour, "localHour", 0, 23);
      assertInteger(expense.createdAtMs as number, "createdAtMs");
    }
    if (seen.has(expense.id)) {
      throw new RangeError(`id must not repeat (received ${show(expense.id)})`);
    }
    seen.add(expense.id);
  }
  return [...expenses].sort(
    (a, b) =>
      compareText(a.date, b.date) ||
      (a.createdAtMs ?? -1) - (b.createdAtMs ?? -1) ||
      compareText(a.id, b.id),
  );
}

function checkedLevels(
  levels: readonly { date: string; level: number }[],
  label: string,
): Map<string, number> {
  const byDate = new Map<string, number>();
  for (const { date, level } of levels) {
    assertInteger(level, `${label}.level`, 1, 5);
    if (byDate.has(date)) {
      throw new RangeError(
        `${label} date must not repeat (received ${show(date)})`,
      );
    }
    byDate.set(date, level);
  }
  return byDate;
}

/**
 * The small-expense limit: the (lower) median of the expenses, kept between
 * SMALL_MIN_CENTS and SMALL_MAX_CENTS; SMALL_MIN_CENTS without any.
 */
export function smallExpenseLimit(expenses: readonly ImpulseExpense[]): number {
  if (expenses.length === 0) return SMALL_MIN_CENTS;
  const sorted = expenses.map((expense) => expense.cents).sort((a, b) => a - b);
  const median = sorted[Math.floor((sorted.length - 1) / 2)] as number;
  return Math.min(SMALL_MAX_CENTS, Math.max(SMALL_MIN_CENTS, median));
}

/**
 * The flags of each expense, by id. An entry under BURST_GAP_MS from the
 * previous or the next timed entry of the same date (any amount) was made in
 * a batch and loses its time: neither late nor in a streak.
 */
export function classifyExpenses(
  expenses: readonly ImpulseExpense[],
  limitCents: number,
): Map<string, ImpulseFlags> {
  assertCents(limitCents, "limitCents");
  const sorted = checkedExpenses(expenses);
  const flags = new Map<string, ImpulseFlags>();
  const byDate = new Map<string, ImpulseExpense[]>();
  for (const expense of sorted) {
    flags.set(expense.id, {
      small: expense.cents <= limitCents,
      timed: false,
      late: false,
      streak: false,
    });
    if (expense.createdAtMs === null) continue;
    const list = byDate.get(expense.date) ?? [];
    list.push(expense);
    byDate.set(expense.date, list);
  }
  for (const timed of byDate.values()) {
    const reliable = timed.filter((expense, at) => {
      const before = timed[at - 1];
      const after = timed[at + 1];
      const ms = expense.createdAtMs as number;
      const near = (other: ImpulseExpense | undefined) =>
        other !== undefined &&
        Math.abs(ms - (other.createdAtMs as number)) < BURST_GAP_MS;
      return !near(before) && !near(after);
    });
    for (const expense of reliable) {
      (flags.get(expense.id) as ImpulseFlags).timed = true;
    }
    const small = reliable.filter((expense) => expense.cents <= limitCents);
    for (const expense of small) {
      if (isLateHour(expense.localHour as number)) {
        (flags.get(expense.id) as ImpulseFlags).late = true;
      }
    }
    for (let first = 0; first + STREAK_SIZE <= small.length; first += 1) {
      const window = small.slice(first, first + STREAK_SIZE);
      const span =
        (window[STREAK_SIZE - 1]?.createdAtMs as number) -
        (window[0]?.createdAtMs as number);
      if (span > STREAK_SPAN_MS) continue;
      for (const expense of window) {
        (flags.get(expense.id) as ImpulseFlags).streak = true;
      }
    }
  }
  return flags;
}

/** Distinct dates in [from, to] with a small expense late at night. */
export function lateNights(
  expenses: readonly ImpulseExpense[],
  flags: ReadonlyMap<string, ImpulseFlags>,
  from: string,
  to: string,
  excluded: ReadonlySet<string> = new Set(),
): number {
  const nights = new Set<string>();
  for (const expense of expenses) {
    if (expense.date < from || expense.date > to) continue;
    if (excluded.has(expense.id)) continue;
    if (flags.get(expense.id)?.late) nights.add(expense.date);
  }
  return nights.size;
}

export type SmallExpensesSummary = {
  count: number;
  totalCents: number;
  lateNights: number;
  streakDays: number;
};

/**
 * Small expenses dated in [from, to]: how many, how much, distinct nights
 * late at night and distinct days with a streak. `excluded` (marked "Não
 * foi") counts in nothing. `flags` come from `classifyExpenses`.
 */
export function smallExpensesSummary(
  expenses: readonly ImpulseExpense[],
  flags: ReadonlyMap<string, ImpulseFlags>,
  from: string,
  to: string,
  excluded: ReadonlySet<string> = new Set(),
): SmallExpensesSummary {
  let count = 0;
  let totalCents = 0;
  const nights = new Set<string>();
  const streaks = new Set<string>();
  for (const expense of expenses) {
    if (expense.date < from || expense.date > to) continue;
    if (excluded.has(expense.id)) continue;
    const flag = flags.get(expense.id);
    if (!flag?.small) continue;
    assertCents(expense.cents, "cents");
    count += 1;
    totalCents += expense.cents;
    if (flag.late) nights.add(expense.date);
    if (flag.streak) streaks.add(expense.date);
  }
  assertCents(totalCents, "totalCents");
  return {
    count,
    totalCents,
    lateNights: nights.size,
    streakDays: streaks.size,
  };
}

export type Daypart = "dawn" | "morning" | "afternoon" | "evening";

/** Madrugada 0–5, Manhã 6–11, Tarde 12–17, Noite 18–23, in this order. */
export const DAYPARTS: readonly Daypart[] = [
  "dawn",
  "morning",
  "afternoon",
  "evening",
];

/** The band of a local hour (0–23). */
export function daypartOf(hour: number): Daypart {
  assertInteger(hour, "hour", 0, 23);
  if (hour < 6) return "dawn";
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

/**
 * Small expenses (up to `limitCents`) by band of the day, in the order of
 * DAYPARTS (always four entries). Only the ones with a reliable time count
 * (entered on the day and not in a batch, like `late`); `excluded` (marked
 * "Não foi") count in nothing, but still tell a batch from a lone entry.
 */
export function smallExpensesByDaypart(
  expenses: readonly ImpulseExpense[],
  limitCents: number,
  excluded: ReadonlySet<string> = new Set(),
): { daypart: Daypart; count: number }[] {
  const flags = classifyExpenses(expenses, limitCents);
  const counts = new Map<Daypart, number>(DAYPARTS.map((part) => [part, 0]));
  for (const expense of expenses) {
    const flag = flags.get(expense.id);
    if (!flag?.small || !flag.timed || excluded.has(expense.id)) continue;
    const part = daypartOf(expense.localHour as number);
    counts.set(part, (counts.get(part) ?? 0) + 1);
  }
  return DAYPARTS.map((daypart) => ({
    daypart,
    count: counts.get(daypart) ?? 0,
  }));
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let total = 0;
  for (const value of values) total += value;
  return total / values.length;
}

/** Distinct dates, and whether both halves of the window have `halfMin`. */
function spread(
  dates: ReadonlySet<string>,
  middle: string,
  halfMin: number,
): boolean {
  let first = 0;
  for (const date of dates) if (date <= middle) first += 1;
  return first >= halfMin && dates.size - first >= halfMin;
}

/**
 * The patterns of the window, highest score first (ties by id), at most
 * IMPULSE_PATTERN_MAX, none before IMPULSE_MIN_EXPENSES small expenses:
 * - late night: distinct nights with a small expense from 22h to 4h59, in
 *   both halves of the window;
 * - streaks: distinct days with STREAK_SIZE small expenses within 2h;
 * - category timing: the category whose small expenses are mostly late at
 *   night or in a streak (at most one);
 * - mood / energy: small expenses per day on low (1–2) × high (4–5) days;
 * - weekday: small expenses per day on one weekday × the others, in both
 *   halves too (at most one, only "more").
 */
export function impulsePatterns(input: ImpulsePatternsInput): ImpulsePatterns {
  const { from, to, excluded } = input;
  const moods = checkedLevels(input.moods, "moods");
  const energy = checkedLevels(input.energy, "energy");
  const eligible = checkedExpenses(input.expenses).filter(
    (expense) =>
      expense.date >= from && expense.date <= to && !excluded.has(expense.id),
  );
  const limitCents = smallExpenseLimit(eligible);
  const flags = classifyExpenses(eligible, limitCents);
  const small = eligible.filter((expense) => flags.get(expense.id)?.small);
  if (small.length < IMPULSE_MIN_EXPENSES) {
    return { limitCents, enough: false, patterns: [] };
  }
  const flagOf = (expense: ImpulseExpense) =>
    flags.get(expense.id) as ImpulseFlags;
  const middle = windowMiddle(from, to);
  const patterns: ImpulsePattern[] = [];

  const late = small.filter((expense) => flagOf(expense).late);
  const nights = new Set(late.map((expense) => expense.date));
  const totalCents = late.reduce((total, expense) => total + expense.cents, 0);
  if (
    nights.size >= LATE_MIN_NIGHTS &&
    spread(nights, middle, LATE_HALF_MIN_NIGHTS) &&
    totalCents >= LATE_MIN_TOTAL_CENTS
  ) {
    patterns.push({
      id: "late_night",
      kind: "late_night",
      score: confidence(
        nights.size / LATE_MIN_NIGHTS,
        nights.size,
        LATE_MIN_NIGHTS,
      ),
      nights: nights.size,
      count: late.length,
      totalCents,
    });
  }

  const streakDays = new Set(
    small
      .filter((expense) => flagOf(expense).streak)
      .map((expense) => expense.date),
  );
  if (
    streakDays.size >= STREAK_MIN_DAYS &&
    spread(streakDays, middle, STREAK_HALF_MIN_DAYS)
  ) {
    patterns.push({
      id: "streaks",
      kind: "streaks",
      score: confidence(
        streakDays.size / STREAK_MIN_DAYS,
        streakDays.size,
        STREAK_MIN_DAYS,
      ),
      days: streakDays.size,
    });
  }

  // Small expenses of each category with a reliable time (the batches lose
  // it, so they count in neither side of the share).
  const timedByCategory = new Map<
    string,
    { timed: number; matching: number }
  >();
  for (const expense of small) {
    const flag = flagOf(expense);
    if (expense.categoryId === null || !flag.timed) continue;
    const row = timedByCategory.get(expense.categoryId) ?? {
      timed: 0,
      matching: 0,
    };
    row.timed += 1;
    if (flag.late || flag.streak) row.matching += 1;
    timedByCategory.set(expense.categoryId, row);
  }
  const categories: ImpulsePattern[] = [];
  for (const [categoryId, row] of timedByCategory) {
    if (row.matching < CATEGORY_TIMING_MIN) continue;
    const share = row.matching / row.timed;
    if (share < CATEGORY_TIMING_SHARE) continue;
    categories.push({
      id: `category:${categoryId}`,
      kind: "category_timing",
      score: confidence(
        share / CATEGORY_TIMING_SHARE,
        row.matching,
        CATEGORY_TIMING_MIN,
      ),
      categoryId,
      matching: row.matching,
      small: row.timed,
    });
  }
  patterns.push(...byScore(categories).slice(0, 1));

  const smallByDate = new Map<string, number>();
  for (const expense of small) {
    smallByDate.set(expense.date, (smallByDate.get(expense.date) ?? 0) + 1);
  }
  const counts = { ratio: COUNT_MIN_RATIO, diff: COUNT_MIN_DIFF };
  const compared = (levels: ReadonlyMap<string, number>) => {
    const low: number[] = [];
    const high: number[] = [];
    for (const [date, level] of [...levels].sort(([a], [b]) =>
      compareText(a, b),
    )) {
      if (date < from || date > to) continue;
      const count = smallByDate.get(date) ?? 0;
      if (level <= 2) low.push(count);
      else if (level >= 4) high.push(count);
    }
    return comparedSeries(low, high, counts);
  };
  const mood = compared(moods);
  if (mood) patterns.push({ id: "mood:small", kind: "mood_small", ...mood });
  const energyResult = compared(energy);
  if (energyResult) {
    patterns.push({
      id: "energy:small",
      kind: "energy_small",
      ...energyResult,
    });
  }

  const weekday = weekdayPattern(eligible, smallByDate, from, to);
  if (weekday) patterns.push(weekday);

  return {
    limitCents,
    enough: true,
    patterns: byScore(patterns).slice(0, IMPULSE_PATTERN_MAX),
  };
}

/**
 * The weekday with more small expenses per day, from the first expense (or
 * the window's start) to yesterday: today is still going.
 */
function weekdayPattern(
  eligible: readonly ImpulseExpense[],
  smallByDate: ReadonlyMap<string, number>,
  from: string,
  to: string,
): ImpulsePattern | null {
  const first = eligible[0]?.date;
  if (first === undefined) return null;
  const start = first > from ? first : from;
  const end = iso(addDays(parse(to), -1));
  if (end < start) return null;
  const days: { date: string; weekday: number; count: number }[] = [];
  for (let day = parse(start); iso(day) <= end; day = addDays(day, 1)) {
    const date = iso(day);
    days.push({
      date,
      weekday: dayOfWeek(day),
      count: smallByDate.get(date) ?? 0,
    });
  }
  const middle = windowMiddle(start, end);
  const found: ImpulsePattern[] = [];
  for (let weekday = 0; weekday <= 6; weekday += 1) {
    const group = days.filter((day) => day.weekday === weekday);
    const rest = days.filter((day) => day.weekday !== weekday);
    if (group.length < WEEKDAY_MIN_DAYS || rest.length < PATTERN_MIN_DAYS) {
      continue;
    }
    const groupCounts = group.map((day) => day.count);
    const restCounts = rest.map((day) => day.count);
    const average = mean(groupCounts);
    const restAverage = mean(restCounts);
    const diff = average - restAverage;
    if (diff < COUNT_MIN_DIFF) continue;
    const ratio = restAverage === 0 ? null : diff / restAverage;
    if (ratio !== null && ratio < COUNT_MIN_RATIO) continue;
    if (leaveOneOutDiff(groupCounts, restCounts) < COUNT_MIN_DIFF / 2) {
      continue;
    }
    const halvesAgree = [
      days.filter((day) => day.date <= middle),
      days.filter((day) => day.date > middle),
    ].every((half) => {
      const halfGroup = half
        .filter((day) => day.weekday === weekday)
        .map((day) => day.count);
      const halfRest = half
        .filter((day) => day.weekday !== weekday)
        .map((day) => day.count);
      if (halfGroup.length < WEEKDAY_HALF_MIN_DAYS || halfRest.length === 0) {
        return false;
      }
      return meanGap(halfGroup, halfRest) >= COUNT_MIN_DIFF / 2;
    });
    if (!halvesAgree) continue;
    found.push({
      id: `weekday:${weekday}`,
      kind: "weekday_small",
      score: confidence(
        ratio === null ? diff / COUNT_MIN_DIFF : ratio / COUNT_MIN_RATIO,
        group.length,
        WEEKDAY_MIN_DAYS,
      ),
      weekday,
      average,
      restAverage,
      days: group.length,
    });
  }
  return byScore(found)[0] ?? null;
}
