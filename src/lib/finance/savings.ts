import { compareAmounts } from "./comparison";
import { daysBetween, type LocalDate, monthsBetween } from "./dates";
import { type GoalInput, type GoalProjection, projectGoal } from "./goals";
import { assertInteger, assertOneOf } from "./guards";
import { assertCents, sumCents } from "./money";
import { type Period, periodContaining, shiftPeriod } from "./period";
import type { RecurrenceFrequency } from "./recurrence";

/** Closed months a category is compared with (doc 03 §16.1). */
export const SAVING_HISTORY_MONTHS = 3;
/** Closed months an opportunity needs: the last one and its history. */
export const SAVING_MONTHS_NEEDED = SAVING_HISTORY_MONTHS + 1;
/** An opportunity: spending in at least 2 of the 3 months before… */
export const SAVING_MIN_ACTIVE_MONTHS = 2;
/** …an average of at least R$ 50,00… */
export const SAVING_MIN_AVERAGE_CENTS = 5_000;
/** …at least R$ 30,00 over it… */
export const SAVING_MIN_EXCESS_CENTS = 3_000;
/** …and at least 15% over it. */
export const SAVING_MIN_EXCESS_PERCENT = 15;
/** Limits go in steps of R$ 10,00, which is also the smallest one. */
export const SAVING_LIMIT_STEP_CENTS = 1_000;
/** Up to this day of the financial month a limit is for that month; then, the next. */
export const SAVING_CURRENT_MONTH_DAYS = 10;
/** The reserve's target is rounded up to R$ 100,00. */
export const RESERVE_TARGET_STEP_CENTS = 10_000;
/** A target this far from the recalculated one is out of date. */
export const RESERVE_STALE_PERCENT = 10;

function assertMagnitude(value: number, label: string): void {
  assertCents(value, label);
  if (value < 0) {
    throw new RangeError(`${label} must not be negative (received ${value})`);
  }
}

function assertPositive(value: number, label: string): void {
  assertCents(value, label);
  if (value <= 0) {
    throw new RangeError(`${label} must be positive (received ${value})`);
  }
}

const roundUpTo = (cents: number, step: number) =>
  Math.ceil(cents / step) * step;

// Oportunidades ----------------------------------------------------------------

/**
 * Variable spending of a main category: the last closed month and each of
 * the {@link SAVING_HISTORY_MONTHS} before it (their order does not matter).
 */
export type SavingInput = {
  lastCents: number;
  historyCents: readonly number[];
};

export type SavingComparison = {
  lastCents: number;
  /** round(Σ history / 3), months without spending included. */
  averageCents: number;
  /** last − average; negative below the average. */
  excessCents: number;
  /** The average rounded up to R$ 10,00. */
  suggestedLimitCents: number;
  /** What staying at the suggested limit saves in a month, >= 0. */
  savingCents: number;
  /** Over the average by enough to point out (the four thresholds). */
  isOpportunity: boolean;
};

/** A category's last closed month against the person's own average (doc 03 §16.1). */
export function compareToOwnAverage({
  lastCents,
  historyCents,
}: SavingInput): SavingComparison {
  assertMagnitude(lastCents, "lastCents");
  if (historyCents.length !== SAVING_HISTORY_MONTHS) {
    throw new RangeError(
      `historyCents must have ${SAVING_HISTORY_MONTHS} months (received ${historyCents.length})`,
    );
  }
  historyCents.forEach((cents, index) => {
    assertMagnitude(cents, `historyCents[${index}]`);
  });
  const averageCents = Math.round(
    sumCents(historyCents) / SAVING_HISTORY_MONTHS,
  );
  const excessCents = lastCents - averageCents;
  const suggestedLimitCents = roundUpTo(averageCents, SAVING_LIMIT_STEP_CENTS);
  return {
    lastCents,
    averageCents,
    excessCents,
    suggestedLimitCents,
    savingCents: Math.max(0, lastCents - suggestedLimitCents),
    isOpportunity:
      historyCents.filter((cents) => cents > 0).length >=
        SAVING_MIN_ACTIVE_MONTHS &&
      averageCents >= SAVING_MIN_AVERAGE_CENTS &&
      excessCents >= SAVING_MIN_EXCESS_CENTS &&
      excessCents * 100 >= averageCents * SAVING_MIN_EXCESS_PERCENT,
  };
}

export type SavingOpportunity<K extends string = string> = SavingComparison & {
  key: K;
};

/**
 * The categories over the person's own average, largest saving first, then by
 * key. The total is the sum of the savings listed, the same amount each
 * category shows and applies.
 */
export function findSavingOpportunities<K extends string>(
  rows: readonly (SavingInput & { key: K })[],
): { items: SavingOpportunity<K>[]; totalCents: number } {
  const items = rows
    .map((row) => ({ key: row.key, ...compareToOwnAverage(row) }))
    .filter((item) => item.isOpportunity)
    .sort(
      (a, b) =>
        b.savingCents - a.savingCents ||
        (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    );
  return { items, totalCents: sumCents(items.map((item) => item.savingCents)) };
}

// Limite -----------------------------------------------------------------------

/**
 * The financial month a limit applied today is for: the current one up to
 * its {@link SAVING_CURRENT_MONTH_DAYS}th day, the next one after that.
 */
export function savingTargetMonth(today: LocalDate, startDay: number): Period {
  const current = periodContaining(today, startDay);
  const dayOfPeriod = daysBetween(current.start, today) + 1;
  return dayOfPeriod <= SAVING_CURRENT_MONTH_DAYS
    ? current
    : shiftPeriod(current, 1);
}

export type SavingLimitRange = {
  minCents: number;
  maxCents: number;
  stepCents: number;
};

/**
 * The limits offered for a category: from R$ 10,00 to what it spent in the
 * last closed month, in steps of R$ 10,00. Null when it spent less than that.
 */
export function savingLimitRange(lastCents: number): SavingLimitRange | null {
  assertMagnitude(lastCents, "lastCents");
  const step = SAVING_LIMIT_STEP_CENTS;
  const maxCents = Math.floor(lastCents / step) * step;
  return maxCents < step ? null : { minCents: step, maxCents, stepCents: step };
}

export function isLimitInRange(
  limitCents: number,
  range: SavingLimitRange | null,
): boolean {
  return (
    range !== null &&
    Number.isSafeInteger(limitCents) &&
    limitCents >= range.minCents &&
    limitCents <= range.maxCents &&
    limitCents % range.stepCents === 0
  );
}

export type LimitPlanInput = {
  /** Variable spending of the category in the last closed month. */
  lastCents: number;
  limitCents: number;
  /** Fixed and installments of the category in the target month. */
  committedCents: number;
  /** Planned monthly contribution of the reserve; null without a reserve. */
  monthlyPlanCents: number | null;
  /**
   * The limit applied to the category before, if any: applying again
   * replaces it. `savingCents` is the part of `monthlyPlanCents` it already
   * holds (0 when it went to another goal, or to none).
   */
  previous: { baselineCents: number; savingCents: number } | null;
};

export type LimitPlan = {
  /** What the saving is measured from: the highest month since the first limit. */
  baselineCents: number;
  /** What goes to the reserve every month; 0 without a reserve. */
  savingCents: number;
  /** The category's budget: it counts everything, not only variable spending. */
  budgetCents: number;
  /** The reserve's new planned contribution; null without a reserve. */
  monthlyPlanCents: number | null;
};

/**
 * What applying a limit writes (doc 03 §16.2). The screen's preview and the
 * server run this same function. Applying the same limit twice is applying it
 * once, and the contribution never goes below 0.
 */
export function limitPlan(input: LimitPlanInput): LimitPlan {
  const { lastCents, limitCents, committedCents, monthlyPlanCents, previous } =
    input;
  assertMagnitude(lastCents, "lastCents");
  assertPositive(limitCents, "limitCents");
  assertMagnitude(committedCents, "committedCents");
  if (monthlyPlanCents !== null) {
    assertMagnitude(monthlyPlanCents, "monthlyPlanCents");
  }
  if (previous) {
    assertMagnitude(previous.baselineCents, "previous.baselineCents");
    assertMagnitude(previous.savingCents, "previous.savingCents");
  }
  const baselineCents = Math.max(previous?.baselineCents ?? 0, lastCents);
  const savingCents =
    monthlyPlanCents === null ? 0 : Math.max(0, baselineCents - limitCents);
  return {
    baselineCents,
    savingCents,
    budgetCents: sumCents([limitCents, committedCents]),
    monthlyPlanCents:
      monthlyPlanCents === null
        ? null
        : Math.max(
            0,
            monthlyPlanCents - (previous?.savingCents ?? 0) + savingCents,
          ),
  };
}

// Custo do mês -----------------------------------------------------------------

/** Occurrences per month of each frequency, as a fraction (365 ÷ 12 days…). */
const PER_MONTH: Record<RecurrenceFrequency, [number, number]> = {
  daily: [365, 12],
  weekly: [52, 12],
  monthly: [1, 1],
  yearly: [1, 12],
};

/** What a recurrence of `amountCents` costs in an average month, rounded to the cent. */
export function monthlyEquivalent(rule: {
  amountCents: number;
  freq: RecurrenceFrequency;
  interval: number;
}): number {
  assertMagnitude(rule.amountCents, "amountCents");
  assertOneOf(
    rule.freq,
    Object.keys(PER_MONTH) as RecurrenceFrequency[],
    "freq",
  );
  assertInteger(rule.interval, "interval", 1);
  const [times, months] = PER_MONTH[rule.freq];
  const cents = Math.round(
    (rule.amountCents * times) / (months * rule.interval),
  );
  assertCents(cents, "monthly equivalent");
  return cents;
}

export type MonthlyCost = {
  /** Today's recurrences plus the average of the other fixed spending. */
  fixedCents: number;
  /** Average of the variable spending. */
  variableCents: number;
  totalCents: number;
};

/** One closed month, without what the recurrences already count. */
export type CostMonth = { fixedCents: number; variableCents: number };

/**
 * What the person's month costs (doc 03 §16.3): the fixed recurrences they
 * have today plus the average of the closed months given (the last ones,
 * {@link SAVING_HISTORY_MONTHS} at most). Installments stay out: they end.
 * Null without a closed month, or when nothing was spent.
 */
export function monthlyCost(input: {
  recurrences: readonly {
    amountCents: number;
    freq: RecurrenceFrequency;
    interval: number;
  }[];
  months: readonly CostMonth[];
}): MonthlyCost | null {
  const { recurrences, months } = input;
  for (const [index, month] of months.entries()) {
    assertMagnitude(month.fixedCents, `months[${index}].fixedCents`);
    assertMagnitude(month.variableCents, `months[${index}].variableCents`);
  }
  const recurring = sumCents(recurrences.map(monthlyEquivalent));
  if (months.length === 0) return null;
  const average = (cents: number[]) =>
    Math.round(sumCents(cents) / months.length);
  const fixedCents = sumCents([
    recurring,
    average(months.map((month) => month.fixedCents)),
  ]);
  const variableCents = average(months.map((month) => month.variableCents));
  const totalCents = sumCents([fixedCents, variableCents]);
  return totalCents === 0 ? null : { fixedCents, variableCents, totalCents };
}

// Reserva ----------------------------------------------------------------------

/** cost × months, rounded up to R$ 100,00 (doc 03 §16.4). */
export function reserveTarget(costCents: number, months: number): number {
  assertPositive(costCents, "costCents");
  assertInteger(months, "months", 1, 12);
  return roundUpTo(sumCents([costCents * months]), RESERVE_TARGET_STEP_CENTS);
}

/** Months of the person's cost the reserve covers, cut (not rounded) to one decimal. */
export function monthsCovered(savedCents: number, costCents: number): number {
  assertMagnitude(savedCents, "savedCents");
  assertPositive(costCents, "costCents");
  return Math.floor((savedCents * 10) / costCents) / 10;
}

/** The month's cost moved the target by 10% or more: "Atualizar o alvo". */
export function targetIsStale(
  targetCents: number,
  recalculatedCents: number,
): boolean {
  assertPositive(targetCents, "targetCents");
  assertPositive(recalculatedCents, "recalculatedCents");
  const { diffCents } = compareAmounts(recalculatedCents, targetCents);
  return Math.abs(diffCents) * 100 >= targetCents * RESERVE_STALE_PERCENT;
}

export type ReserveProjections = {
  /** At the planned contribution. */
  current: GoalProjection;
  /** With the total of the opportunities on top; equals `current` when it is 0. */
  withSavings: GoalProjection;
  /** Months `withSavings` is ready before `current`; null unless both arrive. */
  monthsSooner: number | null;
};

/** The reserve's projection now and with what the opportunities would save. */
export function reserveProjections(
  goal: GoalInput,
  extraMonthlyCents: number,
): ReserveProjections {
  assertMagnitude(extraMonthlyCents, "extraMonthlyCents");
  const current = projectGoal(goal);
  const withSavings = projectGoal({
    ...goal,
    monthlyCents: sumCents([goal.monthlyCents, extraMonthlyCents]),
  });
  return {
    current,
    withSavings,
    monthsSooner:
      current.eta && withSavings.eta
        ? monthsBetween(withSavings.eta, current.eta)
        : null,
  };
}

// Composição -------------------------------------------------------------------

/** Spending by Tipo de gasto, each >= 0. */
export type ExpenseTypeAmounts = {
  fixedCents: number;
  installmentCents: number;
  variableCents: number;
};

export type ExpenseMix = ExpenseTypeAmounts & {
  totalCents: number;
  /** Whole percentages that add up to 100; all 0 when nothing was spent. */
  fixedPercent: number;
  installmentPercent: number;
  variablePercent: number;
};

/**
 * Fixed, installments and variable as whole percentages, by the largest
 * remainder (a tie goes to the first in that order), so they add up to 100.
 */
export function expenseMix(amounts: ExpenseTypeAmounts): ExpenseMix {
  const { fixedCents, installmentCents, variableCents } = amounts;
  assertMagnitude(fixedCents, "fixedCents");
  assertMagnitude(installmentCents, "installmentCents");
  assertMagnitude(variableCents, "variableCents");
  const cents = [fixedCents, installmentCents, variableCents];
  const totalCents = sumCents(cents);
  const percents = [0, 0, 0];
  if (totalCents > 0) {
    // rest = value · 100 mod total, exact in integers.
    const rests = cents.map((value, index) => {
      const scaled = value * 100;
      assertCents(scaled, "amount");
      percents[index] = Math.floor(scaled / totalCents);
      return scaled % totalCents;
    });
    const missing = 100 - percents.reduce((sum, value) => sum + value, 0);
    const byRest = [0, 1, 2].sort((a, b) => rests[b] - rests[a] || a - b);
    for (const index of byRest.slice(0, missing)) {
      percents[index] += 1;
    }
  }
  const [fixedPercent, installmentPercent, variablePercent] = percents;
  return {
    fixedCents,
    installmentCents,
    variableCents,
    totalCents,
    fixedPercent,
    installmentPercent,
    variablePercent,
  };
}
