import { assertInteger, show } from "./guards";
import { assertCents } from "./money";

/** Fewest recorded days each group (bad, good) needs before comparing. */
export const MOOD_MIN_DAYS_PER_GROUP = 3;

/** Below this relative difference the two groups count as "similar". */
export const MOOD_SIMILAR_RATIO = 0.1;

export type MoodDay = {
  /** Local day as `YYYY-MM-DD`, the key of `spentByDay`. */
  date: string;
  /** 1 (Muito mal) to 5 (Muito bem). */
  level: number;
};

export type MoodLevelSpending = {
  level: number;
  days: number;
  totalCents: number;
  /** Null when no day has this level. */
  averageCents: number | null;
};

export type MoodGroup = { days: number; averageCents: number | null };

export type MoodSpendingVerdict =
  | "more_on_low"
  | "more_on_high"
  | "similar"
  | "insufficient";

export type MoodSpending = {
  /** Always five rows, levels 1 to 5 in order. */
  levels: MoodLevelSpending[];
  /** Bad days: levels 1 and 2. */
  low: MoodGroup;
  /** Good days: levels 4 and 5. */
  high: MoodGroup;
  verdict: MoodSpendingVerdict;
  /** `low.averageCents − high.averageCents`; null when insufficient. */
  differenceCents: number | null;
  /** `differenceCents / high.averageCents`; null when insufficient or high is 0. */
  ratio: number | null;
  /** Recorded bad days still missing to compare (0 when enough). */
  missingLow: number;
  /** Recorded good days still missing to compare (0 when enough). */
  missingHigh: number;
};

const LEVELS = [1, 2, 3, 4, 5] as const;

function average(total: number, days: number): number | null {
  return days === 0 ? null : Math.round(total / days);
}

/**
 * Bad days against good days by their average cents: "similar" when both are
 * 0 or the difference is under MOOD_SIMILAR_RATIO of the good days' average;
 * "more_on_low" when the good days' average is 0.
 */
export function moneyVerdict(
  lowAverageCents: number,
  highAverageCents: number,
): Exclude<MoodSpendingVerdict, "insufficient"> {
  if (lowAverageCents === 0 && highAverageCents === 0) return "similar";
  if (highAverageCents === 0) return "more_on_low";
  const ratio = (lowAverageCents - highAverageCents) / highAverageCents;
  if (Math.abs(ratio) < MOOD_SIMILAR_RATIO) return "similar";
  return ratio > 0 ? "more_on_low" : "more_on_high";
}

/**
 * "Você gasta mais em dias ruins?" (doc 03 §15): average spending per day for
 * each mood level, and bad days (1–2) against good days (4–5). A recorded day
 * with nothing in `spentByDay` counts as 0; level 3 is listed but stays out of
 * the verdict. Spending of days without a mood is ignored.
 */
export function spendingByMood(
  days: readonly MoodDay[],
  spentByDay: ReadonlyMap<string, number>,
): MoodSpending {
  const totals = [0, 0, 0, 0, 0];
  const counts = [0, 0, 0, 0, 0];
  const seen = new Set<string>();
  for (const { date, level } of days) {
    assertInteger(level, "level", 1, 5);
    if (seen.has(date)) {
      throw new RangeError(`date must not repeat (received ${show(date)})`);
    }
    seen.add(date);
    const spent = spentByDay.get(date) ?? 0;
    assertCents(spent, `spentByDay[${date}]`);
    if (spent < 0) {
      throw new RangeError(
        `spentByDay[${date}] must not be negative (received ${spent})`,
      );
    }
    totals[level - 1] += spent;
    counts[level - 1] += 1;
  }

  const levels = LEVELS.map((level) => ({
    level,
    days: counts[level - 1],
    totalCents: totals[level - 1],
    averageCents: average(totals[level - 1], counts[level - 1]),
  }));

  const lowDays = counts[0] + counts[1];
  const highDays = counts[3] + counts[4];
  const low = {
    days: lowDays,
    averageCents: average(totals[0] + totals[1], lowDays),
  };
  const high = {
    days: highDays,
    averageCents: average(totals[3] + totals[4], highDays),
  };
  const missingLow = Math.max(0, MOOD_MIN_DAYS_PER_GROUP - lowDays);
  const missingHigh = Math.max(0, MOOD_MIN_DAYS_PER_GROUP - highDays);

  if (
    missingLow > 0 ||
    missingHigh > 0 ||
    low.averageCents === null ||
    high.averageCents === null
  ) {
    return {
      levels,
      low,
      high,
      verdict: "insufficient",
      differenceCents: null,
      ratio: null,
      missingLow,
      missingHigh,
    };
  }

  const differenceCents = low.averageCents - high.averageCents;
  const ratio =
    high.averageCents === 0 ? null : differenceCents / high.averageCents;
  const verdict = moneyVerdict(low.averageCents, high.averageCents);

  return {
    levels,
    low,
    high,
    verdict,
    differenceCents,
    ratio,
    missingLow,
    missingHigh,
  };
}
