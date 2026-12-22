// Relatórios › Fixas e variáveis (doc 03 §16): what a closed month was made
// of, month by month, and the entries behind each type. Same expenses as the
// other reports (paid, purchase date).
import { and, between, eq, isNull, sql } from "drizzle-orm";
import { type ExpenseMix, expenseMix, shiftPeriod } from "@/lib/finance";
import { db } from "@/server/db/client";
import {
  expenseTypeRules,
  installmentPlans,
  type RecurrenceFreq,
  recurrences,
  transactions,
} from "@/server/db/schema";
import { toRange, type UserContext } from "./context";
import {
  DESCRIPTION_KEY,
  EXPENSE_TYPE,
  EXPENSE_TYPE_SOURCE,
  type ExpenseType,
  type ExpenseTypeSource,
  NAME_RULE_JOIN,
  SERIES_JOIN,
} from "./expense-type";
import { closingRange } from "./month-closing";
import { periodMonthBucket } from "./reports";
import { expenseMonths, expenseTypeAmounts } from "./savings";

/** Months in "Mês a mês", the one on screen included. */
export const EXPENSE_TYPE_MONTHS = 6;

/** A series, a purchase in installments, or the other entries with a name. */
export type ExpenseTypeItem = {
  /** Unique and stable within its type (React key). */
  key: string;
  type: ExpenseType;
  /** Who decided the type of the latest entry; null: automatic. */
  source: ExpenseTypeSource;
  /** Of the latest entry. */
  description: string;
  /** Σ in the month; a refund alone makes it negative. */
  cents: number;
  count: number;
  /** The latest entry in the month: the Tipo de gasto sheet opens on it. */
  transactionId: string;
  /** "Repete todo mês"; null outside a series. */
  recurrence: { id: string; freq: RecurrenceFreq; interval: number } | null;
  /** "Parcela 3 de 10"; null outside a plan. */
  installment: { number: number; count: number } | null;
  /**
   * What the same name of the same type added up to in the month before, to
   * say "Subiu R$ 11,00"; null when it had none, or when the name stands for
   * more than one item.
   */
  previousCents: number | null;
};

export type ExpenseTypeReport = {
  /** The closed month on screen (`YYYY-MM`). */
  month: string;
  start: string;
  end: string;
  mix: ExpenseMix;
  /** 6 months, oldest first; the last one is `month`. */
  months: ({ month: string } & ExpenseMix)[];
  /** Largest first within each type. */
  items: Record<ExpenseType, ExpenseTypeItem[]>;
};

/**
 * The report of a closed financial month: `month` null, malformed, current or
 * in the future means the last closed one, as in Fechamento.
 */
export async function expenseTypeReport(
  ctx: UserContext,
  month: string | null,
): Promise<ExpenseTypeReport> {
  const { range, current } = closingRange(ctx, month);
  const ranges = Array.from({ length: EXPENSE_TYPE_MONTHS }, (_, index) =>
    toRange(
      shiftPeriod(range.period, index + 1 - EXPENSE_TYPE_MONTHS),
      current.period,
    ),
  );
  const previous = ranges[EXPENSE_TYPE_MONTHS - 2] ?? range;
  const [rows, groups] = await Promise.all([
    expenseMonths(ctx, ranges),
    itemGroups(ctx, previous.start, range.end),
  ]);
  const months = ranges.map((item) => ({
    month: item.month,
    ...expenseMix(expenseTypeAmounts(rows, item.month)),
  }));

  const nameOf = (group: (typeof groups)[number]) =>
    `${group.type}:${group.nameKey}`;
  const mine = groups.filter((group) => group.month === range.month);
  const inMonth = new Map<string, number>();
  for (const group of mine) {
    inMonth.set(nameOf(group), (inMonth.get(nameOf(group)) ?? 0) + 1);
  }
  const before = new Map<string, number>();
  for (const group of groups) {
    if (group.month !== previous.month) continue;
    before.set(nameOf(group), (before.get(nameOf(group)) ?? 0) + group.cents);
  }

  const items: ExpenseTypeReport["items"] = {
    fixed: [],
    installment: [],
    variable: [],
  };
  for (const group of mine) {
    items[group.type].push({
      key:
        group.recurrenceId ?? group.installmentPlanId ?? `n:${group.nameKey}`,
      type: group.type,
      source: group.source,
      description: group.description,
      cents: group.cents,
      count: group.count,
      transactionId: group.transactionId,
      recurrence:
        group.recurrenceId && group.freq && group.interval !== null
          ? {
              id: group.recurrenceId,
              freq: group.freq,
              interval: group.interval,
            }
          : null,
      installment:
        group.installmentNumber !== null && group.installmentCount !== null
          ? { number: group.installmentNumber, count: group.installmentCount }
          : null,
      previousCents:
        inMonth.get(nameOf(group)) === 1
          ? (before.get(nameOf(group)) ?? null)
          : null,
    });
  }
  for (const list of Object.values(items)) {
    list.sort(
      (a, b) =>
        b.cents - a.cents ||
        a.description.localeCompare(b.description, "pt-BR") ||
        (a.key < b.key ? -1 : 1),
    );
  }
  return {
    month: range.month,
    start: range.start,
    end: range.end,
    mix: expenseMix(expenseTypeAmounts(rows, range.month)),
    months,
    items,
  };
}

/** The value of the latest entry of the group. */
const latest = <T>(column: unknown) =>
  sql<T>`(array_agg(${column} order by ${transactions.occurredOn} desc, ${transactions.id} desc))[1]`;

/**
 * Paid expenses of the financial months in [start, end], added up by month,
 * type and what they are: the series, the purchase, or the name.
 */
function itemGroups(ctx: UserContext, start: string, end: string) {
  return db
    .select({
      month: periodMonthBucket(ctx),
      type: EXPENSE_TYPE,
      recurrenceId: transactions.recurrenceId,
      installmentPlanId: transactions.installmentPlanId,
      // One name for a whole series or purchase, renamed entries included.
      groupName: sql<
        string | null
      >`case when ${transactions.recurrenceId} is null and ${transactions.installmentPlanId} is null then ${DESCRIPTION_KEY} end`,
      nameKey: latest<string>(DESCRIPTION_KEY),
      source: latest<ExpenseTypeSource>(EXPENSE_TYPE_SOURCE),
      description: latest<string>(transactions.description),
      transactionId: latest<string>(transactions.id),
      installmentNumber: latest<number | null>(transactions.installmentNumber),
      cents: sql<number>`-sum(${transactions.amountCents})`.mapWith(Number),
      count: sql<number>`count(*)`.mapWith(Number),
      // One series and one purchase per group: any value is the value.
      freq: sql<RecurrenceFreq | null>`min(${recurrences.freq})`,
      interval: sql<number | null>`min(${recurrences.interval})`,
      installmentCount: sql<number | null>`min(${installmentPlans.count})`,
    })
    .from(transactions)
    .leftJoin(recurrences, SERIES_JOIN)
    .leftJoin(expenseTypeRules, NAME_RULE_JOIN)
    .leftJoin(
      installmentPlans,
      and(
        eq(installmentPlans.id, transactions.installmentPlanId),
        eq(installmentPlans.userId, ctx.userId),
      ),
    )
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.kind, "expense"),
        eq(transactions.status, "paid"),
        between(transactions.occurredOn, start, end),
      ),
    )
    .groupBy(sql`1`, sql`2`, sql`3`, sql`4`, sql`5`);
}
