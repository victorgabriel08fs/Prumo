// Economizar (doc 03 §16): where the person can save, compared with their own
// average, and the limits they apply. The formulas are in
// src/lib/finance/savings.ts; here are the reads and the two writes (apply and
// undo a limit), each one transaction.
import {
  and,
  between,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { cache } from "react";
import { uuidv7 } from "uuidv7";
import {
  compareToOwnAverage,
  type ExpenseMix,
  type ExpenseTypeAmounts,
  expenseMix,
  findSavingOpportunities,
  isLimitInRange,
  type LimitPlan,
  type LimitPlanInput,
  limitPlan,
  type MonthlyCost,
  monthlyCost,
  SAVING_HISTORY_MONTHS,
  SAVING_MONTHS_NEEDED,
  type SavingComparison,
  type SavingLimitRange,
  savingLimitRange,
  savingTargetMonth,
  shiftPeriod,
} from "@/lib/finance";
import { db, type Executor } from "@/server/db/client";
import {
  budgets,
  type ColorToken,
  categories,
  expenseTypeRules,
  goals,
  recurrences,
  savingCommitments,
  transactions,
} from "@/server/db/schema";
import { upsertBudget } from "./budgets";
import {
  type PeriodRange,
  resolvePeriod,
  toRange,
  type UserContext,
} from "./context";
import { DomainError, notFound } from "./errors";
import {
  DESCRIPTION_KEY,
  EXPENSE_TYPE,
  type ExpenseType,
  NAME_RULE_JOIN,
  SERIES_JOIN,
} from "./expense-type";
import { lockPerson } from "./person-lock";
import { categoryRootId, periodMonthBucket } from "./reports";
import { firstRecordOn } from "./request-reads";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Reads -----------------------------------------------------------------------

/** What an expense says of a month's cost, once the recurrences are apart. */
export type ExpenseMonthRow = {
  /** `YYYY-MM` of the financial month. */
  month: string;
  /** The main category; null without one. */
  categoryId: string | null;
  type: ExpenseType;
  /** −Σ paid amounts; refunds may make it negative. */
  cents: number;
  /**
   * The part of `cents` the fixed recurrences of today do not count already
   * (`monthlyCost`): 0 for the entries of a fixed series, and for the ones
   * typed by hand under the name of a series that is running.
   */
  extraCents: number;
};

/** Fixed expense recurrences running today: started, not paused nor ended. */
const runningFixedSeries = (ctx: UserContext) =>
  and(
    eq(recurrences.userId, ctx.userId),
    eq(recurrences.kind, "expense"),
    isNull(recurrences.pausedAt),
    lte(recurrences.startOn, ctx.todayIso),
    or(isNull(recurrences.endOn), gte(recurrences.endOn, ctx.todayIso)),
    or(isNull(recurrences.expenseType), eq(recurrences.expenseType, "fixed")),
  ) as SQL;

/**
 * Paid expenses of the financial months given (in a row), by main category
 * and Tipo de gasto, in one aggregate: the composition, the months, the
 * opportunities and the averages all come from it. The same expenses as the
 * reports (purchase date; transfers and adjustments are other kinds).
 */
export async function expenseMonths(
  ctx: UserContext,
  ranges: readonly PeriodRange[],
  executor: Executor = db,
): Promise<ExpenseMonthRow[]> {
  const first = ranges[0];
  const last = ranges.at(-1);
  if (!first || !last) return [];
  // The name as DESCRIPTION_KEY computes it, one row per name (under a column
  // name of its own: Drizzle does not qualify it outside).
  const seriesName = executor
    .selectDistinct({
      nameKey:
        sql<string>`f_unaccent(lower(btrim(${recurrences.description})))`.as(
          "running_name_key",
        ),
    })
    .from(recurrences)
    .where(runningFixedSeries(ctx))
    .as("series_name");
  const extra = sql`case
    when ${transactions.recurrenceId} is null then ${seriesName.nameKey} is null
    else ${EXPENSE_TYPE} = 'variable'
  end`;
  return executor
    .select({
      month: periodMonthBucket(ctx),
      categoryId: sql<string | null>`${categoryRootId}`,
      type: EXPENSE_TYPE,
      cents: sql<number>`-sum(${transactions.amountCents})`.mapWith(Number),
      extraCents:
        sql<number>`coalesce(-sum(${transactions.amountCents}) filter (where ${extra}), 0)`.mapWith(
          Number,
        ),
    })
    .from(transactions)
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(recurrences, SERIES_JOIN)
    .leftJoin(expenseTypeRules, NAME_RULE_JOIN)
    .leftJoin(seriesName, eq(seriesName.nameKey, DESCRIPTION_KEY))
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.kind, "expense"),
        eq(transactions.status, "paid"),
        between(transactions.occurredOn, first.start, last.end),
      ),
    )
    .groupBy(sql`1`, sql`2`, sql`3`);
}

/** The three amounts of a month, each never below 0. */
export function expenseTypeAmounts(
  rows: readonly ExpenseMonthRow[],
  month: string,
): ExpenseTypeAmounts {
  const total = (type: ExpenseType) =>
    Math.max(
      0,
      rows
        .filter((row) => row.month === month && row.type === type)
        .reduce((sum, row) => sum + row.cents, 0),
    );
  return {
    fixedCents: total("fixed"),
    installmentCents: total("installment"),
    variableCents: total("variable"),
  };
}

/** The last 4 closed financial months, oldest first, and how many are whole. */
async function closedMonths(ctx: UserContext) {
  const current = resolvePeriod(ctx).period;
  const months = Array.from({ length: SAVING_MONTHS_NEEDED }, (_, index) =>
    toRange(shiftPeriod(current, index - SAVING_MONTHS_NEEDED), current),
  );
  const first = await firstRecordOn(ctx);
  const complete =
    first === null ? 0 : months.filter((month) => month.start >= first).length;
  return {
    months,
    last: months[SAVING_MONTHS_NEEDED - 1] as PeriodRange,
    complete,
    hasRecords: first !== null,
  };
}

type ClosedMonths = Awaited<ReturnType<typeof closedMonths>>;

export type PersonMonthlyCost = MonthlyCost & {
  /** The closed months behind the averages (`YYYY-MM`), oldest first. */
  months: string[];
};

async function monthlyCostOf(
  ctx: UserContext,
  closed: ClosedMonths,
  rows: readonly ExpenseMonthRow[],
  executor: Executor,
): Promise<PersonMonthlyCost | null> {
  const count = Math.min(SAVING_HISTORY_MONTHS, closed.complete);
  if (count === 0) return null;
  const months = closed.months.slice(-count).map((range) => range.month);
  const series = await executor
    .select({
      amountCents: recurrences.amountCents,
      freq: recurrences.freq,
      interval: recurrences.interval,
    })
    .from(recurrences)
    .where(runningFixedSeries(ctx));
  const extraOf = (month: string, type: ExpenseType) =>
    Math.max(
      0,
      rows
        .filter((row) => row.month === month && row.type === type)
        .reduce((sum, row) => sum + row.extraCents, 0),
    );
  const cost = monthlyCost({
    recurrences: series.map((rule) => ({
      ...rule,
      amountCents: Math.abs(rule.amountCents),
    })),
    months: months.map((month) => ({
      fixedCents: extraOf(month, "fixed"),
      variableCents: extraOf(month, "variable"),
    })),
  });
  return cost && { ...cost, months };
}

/**
 * What the person's month costs (doc 03 §16.3), for a write: the returned
 * function reads everything with the executor it gets. Call the first part
 * outside the transaction.
 */
export async function monthlyCostReader(ctx: UserContext) {
  const closed = await closedMonths(ctx);
  return async (executor: Executor) =>
    monthlyCostOf(
      ctx,
      closed,
      await expenseMonths(ctx, closed.months, executor),
      executor,
    );
}

type CategoryInfo = {
  categoryId: string;
  name: string;
  icon: string;
  color: ColorToken;
};

export type SavingOpportunityItem = CategoryInfo & SavingComparison;

/** A limit applied to the current financial month or to the next one. */
export type AppliedLimit = CategoryInfo & {
  /** `YYYY-MM` of the budget it set. */
  month: string;
  limitCents: number;
  budgetCents: number;
  savingCents: number;
};

export type SavingsOverview = {
  /** False for an account without a record nor an account: nothing to show. */
  hasRecords: boolean;
  /** Closed months still missing to compare (0 to 4); 0: ready. */
  missingMonths: number;
  /** The last closed month (`YYYY-MM`), the one on screen. */
  month: string;
  /** The month a limit applied today is for (`YYYY-MM`). */
  targetMonth: string;
  /** Largest saving first, without the categories in `applied`. */
  opportunities: SavingOpportunityItem[];
  /** The sum of the savings in `opportunities`. */
  totalCents: number;
  applied: AppliedLimit[];
  /** "Para onde foi {mês}". */
  mix: ExpenseMix;
  /** What a month costs; null without a whole closed month. */
  cost: PersonMonthlyCost | null;
};

/**
 * Everything Economizar and its block read, once per request. Always from
 * today. While rendering only: never after a write in the same action.
 */
export const savingsOverview = cache(
  async (ctx: UserContext): Promise<SavingsOverview> => {
    const closed = await closedMonths(ctx);
    const current = resolvePeriod(ctx);
    const next = shiftPeriod(current.period, 1);
    const [rows, mains, commitments] = await Promise.all([
      expenseMonths(ctx, closed.months),
      db
        .select({
          categoryId: categories.id,
          name: categories.name,
          icon: categories.icon,
          color: categories.color,
        })
        .from(categories)
        .where(
          and(
            eq(categories.userId, ctx.userId),
            eq(categories.kind, "expense"),
            isNull(categories.parentId),
            isNull(categories.archivedAt),
          ),
        ),
      db
        .select()
        .from(savingCommitments)
        .where(
          and(
            eq(savingCommitments.userId, ctx.userId),
            inArray(savingCommitments.month, [
              `${current.month}-01`,
              `${toRange(next, current.period).month}-01`,
            ]),
          ),
        ),
    ]);
    const cost = await monthlyCostOf(ctx, closed, rows, db);
    const byId = new Map(mains.map((item) => [item.categoryId, item]));

    const applied = commitments
      .flatMap((item): AppliedLimit[] => {
        const info = byId.get(item.categoryId);
        return info
          ? [
              {
                ...info,
                month: item.month.slice(0, 7),
                limitCents: item.limitCents,
                budgetCents: item.budgetCents,
                savingCents: item.savingCents,
              },
            ]
          : [];
      })
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    const taken = new Set(applied.map((item) => item.categoryId));

    const missingMonths = SAVING_MONTHS_NEEDED - closed.complete;
    const { items, totalCents } = findSavingOpportunities(
      missingMonths > 0
        ? []
        : mains
            .filter((item) => !taken.has(item.categoryId))
            .map((item) => ({
              key: item.categoryId,
              ...savingInput(variableMonths(rows, closed, item.categoryId)),
            })),
    );
    return {
      hasRecords: closed.hasRecords,
      missingMonths,
      month: closed.last.month,
      targetMonth: targetMonthOf(ctx).month,
      opportunities: items.flatMap(({ key, ...item }) => {
        const info = byId.get(key);
        return info ? [{ ...info, ...item }] : [];
      }),
      totalCents,
      applied,
      mix: expenseMix(expenseTypeAmounts(rows, closed.last.month)),
      cost,
    };
  },
);

/** Variable spending of a main category in each closed month, oldest first. */
function variableMonths(
  rows: readonly ExpenseMonthRow[],
  closed: ClosedMonths,
  categoryId: string,
): number[] {
  return closed.months.map(({ month }) =>
    Math.max(
      0,
      rows.find(
        (row) =>
          row.month === month &&
          row.categoryId === categoryId &&
          row.type === "variable",
      )?.cents ?? 0,
    ),
  );
}

const savingInput = (cents: readonly number[]) => ({
  lastCents: cents.at(-1) ?? 0,
  historyCents: cents.slice(0, -1),
});

function targetMonthOf(ctx: UserContext): PeriodRange {
  return toRange(
    savingTargetMonth(ctx.today, ctx.monthStartDay),
    resolvePeriod(ctx).period,
  );
}

/** The person's reserve: the one active goal with `reserve_months`. */
async function reserveGoal(
  ctx: UserContext,
  executor: Executor,
  { lock = false }: { lock?: boolean } = {},
) {
  const query = executor
    .select({
      id: goals.id,
      name: goals.name,
      monthlyPlanCents: goals.monthlyPlanCents,
    })
    .from(goals)
    .where(
      and(
        eq(goals.userId, ctx.userId),
        isNotNull(goals.reserveMonths),
        isNull(goals.archivedAt),
      ),
    );
  const [row] = await (lock ? query.for("update") : query);
  return row ?? null;
}

/**
 * All a category's detail and "Aplicar" need, read with one executor so the
 * write recalculates it inside its own transaction. Null when the category
 * is not an active main expense category of the person.
 */
async function limitContext(
  ctx: UserContext,
  categoryId: string,
  closed: ClosedMonths,
  executor: Executor,
  options: { lock?: boolean } = {},
) {
  const [category] = await executor
    .select({
      categoryId: categories.id,
      name: categories.name,
      icon: categories.icon,
      color: categories.color,
    })
    .from(categories)
    .where(
      and(
        eq(categories.id, categoryId),
        eq(categories.userId, ctx.userId),
        eq(categories.kind, "expense"),
        isNull(categories.parentId),
        isNull(categories.archivedAt),
      ),
    )
    .limit(1);
  if (!category) return null;
  // Same order in every write: the person, the reserve, the budget.
  const reserve = await reserveGoal(ctx, executor, options);
  const target = targetMonthOf(ctx);
  const budgetQuery = executor
    .select({ amountCents: budgets.amountCents })
    .from(budgets)
    .where(budgetOf(ctx, categoryId, target.month));
  const [budget] = await (options.lock
    ? budgetQuery.for("update")
    : budgetQuery);
  const [commitment] = await executor
    .select()
    .from(savingCommitments)
    .where(commitmentOf(ctx, categoryId));

  const cents = variableMonths(
    await expenseMonths(ctx, closed.months, executor),
    closed,
    categoryId,
  );
  const comparison = compareToOwnAverage(savingInput(cents));

  // The target month, scheduled entries included: the budget covers them.
  const [spent] = await executor
    .select({
      committed:
        sql<number>`coalesce(-sum(${transactions.amountCents}) filter (where ${EXPENSE_TYPE} <> 'variable'), 0)`.mapWith(
          Number,
        ),
      variable:
        sql<number>`coalesce(-sum(${transactions.amountCents}) filter (where ${EXPENSE_TYPE} = 'variable' and ${transactions.status} = 'paid'), 0)`.mapWith(
          Number,
        ),
    })
    .from(transactions)
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(recurrences, SERIES_JOIN)
    .leftJoin(expenseTypeRules, NAME_RULE_JOIN)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.kind, "expense"),
        between(transactions.occurredOn, target.start, target.end),
        or(eq(categories.id, categoryId), eq(categories.parentId, categoryId)),
      ),
    );

  const baselineCents = Math.max(
    commitment?.baselineCents ?? 0,
    comparison.lastCents,
  );
  const plan: Omit<LimitPlanInput, "limitCents"> = {
    lastCents: comparison.lastCents,
    committedCents: Math.max(0, spent?.committed ?? 0),
    monthlyPlanCents: reserve ? (reserve.monthlyPlanCents ?? 0) : null,
    previous: commitment
      ? {
          baselineCents: commitment.baselineCents,
          // A contribution that went to another goal is not in this one.
          savingCents:
            reserve && commitment.goalId === reserve.id
              ? commitment.savingCents
              : 0,
        }
      : null,
  };
  const active =
    commitment !== undefined &&
    commitment.month >= `${resolvePeriod(ctx).month}-01`;
  return {
    category,
    cents,
    comparison,
    status: (closed.complete < SAVING_MONTHS_NEEDED
      ? "history"
      : comparison.isOpportunity
        ? "opportunity"
        : "within") as SavingStatus,
    target,
    targetVariableCents: Math.max(0, spent?.variable ?? 0),
    budgetCents: budget?.amountCents ?? null,
    commitment: commitment ?? null,
    active,
    range: savingLimitRange(baselineCents),
    reserve,
    plan,
  };
}

const budgetOf = (ctx: UserContext, categoryId: string, month: string) =>
  and(
    eq(budgets.userId, ctx.userId),
    eq(budgets.categoryId, categoryId),
    eq(budgets.month, `${month}-01`),
  );

const commitmentOf = (ctx: UserContext, categoryId: string) =>
  and(
    eq(savingCommitments.userId, ctx.userId),
    eq(savingCommitments.categoryId, categoryId),
  );

/**
 * "history": fewer than 4 closed months; "within": not over the average by
 * enough; "opportunity": there is something to save.
 */
export type SavingStatus = "history" | "within" | "opportunity";

/** Descriptions listed in "O que mais pesou". */
const TOP_DESCRIPTIONS = 3;

export type SavingOpportunityDetail = {
  category: CategoryInfo;
  status: SavingStatus;
  /** Closed months still missing to compare (0 to 4). */
  missingMonths: number;
  /** Variable spending of the 4 closed months, oldest first. */
  months: { month: string; cents: number }[];
  comparison: SavingComparison;
  /** Variable spending of the last closed month by name, largest first. */
  topDescriptions: { description: string; cents: number; count: number }[];
  /** `YYYY-MM` of the budget "Aplicar" writes. */
  targetMonth: string;
  /** Fixed and installments of the category in the target month. */
  committedCents: number;
  /** Variable spending already paid in the target month. */
  targetVariableCents: number;
  /** The category's budget in the target month; null without one. */
  currentBudgetCents: number | null;
  /** The limit in force (current or next month); null without one. */
  applied: { month: string; limitCents: number; savingCents: number } | null;
  /** The limits offered; null when there is nothing to limit. */
  range: SavingLimitRange | null;
  /** The person's reserve; null without one. */
  reserve: { id: string; name: string; monthlyPlanCents: number } | null;
  /** What `limitPlan` needs besides the limit, for the preview. */
  plan: Omit<LimitPlanInput, "limitCents">;
};

/**
 * A category's detail in Economizar; null when the id is malformed, unknown,
 * someone else's, or not an active main expense category.
 */
export async function savingOpportunity(
  ctx: UserContext,
  categoryId: string,
): Promise<SavingOpportunityDetail | null> {
  if (!UUID.test(categoryId)) return null;
  const closed = await closedMonths(ctx);
  const spent = sql<number>`-sum(${transactions.amountCents})`.mapWith(Number);
  const [found, top] = await Promise.all([
    limitContext(ctx, categoryId, closed, db),
    db
      .select({
        // The spelling of the latest entry with the name.
        description: sql<string>`(array_agg(${transactions.description} order by ${transactions.occurredOn} desc, ${transactions.id} desc))[1]`,
        cents: spent,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(transactions)
      .innerJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(recurrences, SERIES_JOIN)
      .leftJoin(expenseTypeRules, NAME_RULE_JOIN)
      .where(
        and(
          eq(transactions.userId, ctx.userId),
          isNull(transactions.deletedAt),
          eq(transactions.kind, "expense"),
          eq(transactions.status, "paid"),
          between(transactions.occurredOn, closed.last.start, closed.last.end),
          or(
            eq(categories.id, categoryId),
            eq(categories.parentId, categoryId),
          ),
          sql`${EXPENSE_TYPE} = 'variable'`,
        ),
      )
      .groupBy(DESCRIPTION_KEY)
      .having(sql`-sum(${transactions.amountCents}) > 0`)
      .orderBy(desc(spent), DESCRIPTION_KEY)
      .limit(TOP_DESCRIPTIONS),
  ]);
  if (!found) return null;
  const { commitment, reserve } = found;
  return {
    category: found.category,
    status: found.status,
    missingMonths: SAVING_MONTHS_NEEDED - closed.complete,
    months: closed.months.map(({ month }, index) => ({
      month,
      cents: found.cents[index] ?? 0,
    })),
    comparison: found.comparison,
    topDescriptions: top,
    targetMonth: found.target.month,
    committedCents: found.plan.committedCents,
    targetVariableCents: found.targetVariableCents,
    currentBudgetCents: found.budgetCents,
    applied:
      commitment && found.active
        ? {
            month: commitment.month.slice(0, 7),
            limitCents: commitment.limitCents,
            savingCents: commitment.savingCents,
          }
        : null,
    range: found.status === "opportunity" || found.active ? found.range : null,
    reserve: reserve && {
      id: reserve.id,
      name: reserve.name,
      monthlyPlanCents: reserve.monthlyPlanCents ?? 0,
    },
    plan: found.plan,
  };
}

// Writes ----------------------------------------------------------------------

/** What a commitment held, without its keys. */
type CommitmentState = {
  /** `YYYY-MM`. */
  month: string;
  baselineCents: number;
  limitCents: number;
  budgetCents: number;
  goalId: string | null;
  savingCents: number;
};

/** What "Aplicar" replaced and what it wrote, for "Desfazer". */
export type SavingLimitUndo = {
  categoryId: string;
  /** `YYYY-MM` of the budget it set. */
  month: string;
  before: {
    /** Null: there was no budget. */
    budgetCents: number | null;
    /** The reserve's planned contribution, as stored; null: none. */
    monthlyPlanCents: number | null;
    commitment: CommitmentState | null;
  };
  after: {
    budgetCents: number;
    limitCents: number;
    /** Null: there was no reserve, only the budget changed. */
    goalId: string | null;
    monthlyPlanCents: number | null;
  };
};

const savedCommitment = (row: typeof savingCommitments.$inferSelect) => ({
  month: row.month.slice(0, 7),
  baselineCents: row.baselineCents,
  limitCents: row.limitCents,
  budgetCents: row.budgetCents,
  goalId: row.goalId,
  savingCents: row.savingCents,
});

async function writeCommitment(
  tx: Executor,
  ctx: UserContext,
  categoryId: string,
  { month, ...state }: CommitmentState,
) {
  const values = { ...state, month: `${month}-01` };
  await tx
    .insert(savingCommitments)
    .values({ id: uuidv7(), userId: ctx.userId, categoryId, ...values })
    .onConflictDoUpdate({
      target: [savingCommitments.userId, savingCommitments.categoryId],
      set: { ...values, updatedAt: new Date() },
    });
}

/**
 * "Aplicar em {mês}": the category's budget becomes the limit plus what is
 * already committed, and the saving goes to the reserve's planned
 * contribution. Only the category and the limit come from the client; every
 * other number is read here, with the reserve locked. Applying again replaces
 * the limit before it.
 */
export async function applySavingLimit(
  ctx: UserContext,
  { categoryId, limitCents }: { categoryId: string; limitCents: number },
): Promise<LimitPlan & { month: string; undo: SavingLimitUndo }> {
  const closed = await closedMonths(ctx);
  return db.transaction(async (tx) => {
    await lockPerson(ctx, tx);
    const found = await limitContext(ctx, categoryId, closed, tx, {
      lock: true,
    });
    if (!found) throw notFound("Categoria");
    if (found.status !== "opportunity" && !found.active) {
      throw new DomainError(
        found.status === "history"
          ? "Ainda faltam meses fechados para comparar com a sua média."
          : `${found.category.name} está dentro da sua média.`,
      );
    }
    if (!isLimitInRange(limitCents, found.range)) {
      throw new DomainError("Escolha um limite até o gasto do último mês.");
    }
    const plan = limitPlan({ ...found.plan, limitCents });
    const { reserve, commitment } = found;
    const month = found.target.month;

    await upsertBudget(
      ctx,
      { categoryId, month, amountCents: plan.budgetCents },
      tx,
    );
    // Stored as the goal's form does: no contribution is null, not 0.
    const monthlyPlanCents = plan.monthlyPlanCents || null;
    if (reserve) {
      await tx
        .update(goals)
        .set({ monthlyPlanCents })
        .where(and(eq(goals.id, reserve.id), eq(goals.userId, ctx.userId)));
    }
    await writeCommitment(tx, ctx, categoryId, {
      month,
      baselineCents: plan.baselineCents,
      limitCents,
      budgetCents: plan.budgetCents,
      goalId: reserve?.id ?? null,
      savingCents: plan.savingCents,
    });
    return {
      ...plan,
      month,
      undo: {
        categoryId,
        month,
        before: {
          budgetCents: found.budgetCents,
          monthlyPlanCents: reserve?.monthlyPlanCents ?? null,
          commitment: commitment && savedCommitment(commitment),
        },
        after: {
          budgetCents: plan.budgetCents,
          limitCents,
          goalId: reserve?.id ?? null,
          monthlyPlanCents,
        },
      },
    };
  });
}

/**
 * "Desfazer" of applySavingLimit: all or nothing. `undo` came from the
 * client, so every id is matched with the person's own, and it is refused
 * when the budget, the contribution or the limit changed since.
 */
export async function undoSavingLimit(
  ctx: UserContext,
  undo: SavingLimitUndo,
): Promise<void> {
  const { categoryId, month, before, after } = undo;
  const changed = () =>
    new DomainError(
      "O orçamento ou o aporte mudou depois. Ajuste em Planejar.",
    );
  await db.transaction(async (tx) => {
    await lockPerson(ctx, tx);
    if (after.goalId) {
      const [goal] = await tx
        .select({ monthlyPlanCents: goals.monthlyPlanCents })
        .from(goals)
        .where(and(eq(goals.id, after.goalId), eq(goals.userId, ctx.userId)))
        .for("update");
      if (!goal) throw notFound("Meta");
      if (goal.monthlyPlanCents !== after.monthlyPlanCents) throw changed();
    }
    const [budget] = await tx
      .select({ amountCents: budgets.amountCents })
      .from(budgets)
      .where(budgetOf(ctx, categoryId, month))
      .for("update");
    const [commitment] = await tx
      .select()
      .from(savingCommitments)
      .where(commitmentOf(ctx, categoryId))
      .for("update");
    if (
      budget?.amountCents !== after.budgetCents ||
      commitment?.month !== `${month}-01` ||
      commitment.limitCents !== after.limitCents ||
      commitment.goalId !== after.goalId
    ) {
      throw changed();
    }

    if (before.budgetCents === null) {
      await tx.delete(budgets).where(budgetOf(ctx, categoryId, month));
    } else {
      await upsertBudget(
        ctx,
        { categoryId, month, amountCents: before.budgetCents },
        tx,
      );
    }
    if (after.goalId) {
      await tx
        .update(goals)
        .set({ monthlyPlanCents: before.monthlyPlanCents })
        .where(and(eq(goals.id, after.goalId), eq(goals.userId, ctx.userId)));
    }
    if (before.commitment === null) {
      await tx.delete(savingCommitments).where(commitmentOf(ctx, categoryId));
      return;
    }
    const previousGoal = before.commitment.goalId;
    if (previousGoal && previousGoal !== after.goalId) {
      const [mine] = await tx
        .select({ id: goals.id })
        .from(goals)
        .where(and(eq(goals.id, previousGoal), eq(goals.userId, ctx.userId)));
      if (!mine) throw notFound("Meta");
    }
    await writeCommitment(tx, ctx, categoryId, before.commitment);
  });
}
