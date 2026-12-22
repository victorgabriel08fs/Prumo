// Reports (doc 02 §6.12): income × expenses per financial month, where the
// money went, savings rate, net worth, the daily cash flow and spending per
// day. Accrual basis (purchase date).
import {
  and,
  between,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  addDays,
  addMonths,
  type CashMovement,
  dailyCashFlow,
  type InvoiceObligation,
  isCountedSavingsBox,
  iso,
  type PendingEntry,
  parse,
  periodDays,
  type SavingsRate,
  savingsRate,
  shiftPeriod,
} from "@/lib/finance";
import { db } from "@/server/db/client";
import {
  type CategoryKind,
  categories,
  expenseTypeRules,
  recurrences,
  transactions,
} from "@/server/db/schema";
import { type PeriodRange, toRange, type UserContext } from "./context";
import { EXPENSE_TYPE, NAME_RULE_JOIN, SERIES_JOIN } from "./expense-type";
import {
  accountsOf,
  allAccountsOf,
  cardInvoicesOf,
  paidByAccountDaySince,
  pendingUntil,
  spendableAccountsOf,
} from "./request-reads";

export type MonthPoint = {
  month: string;
  start: string;
  end: string;
  incomeCents: number;
  expenseCents: number;
  /** The period that contains today (still running). */
  partial: boolean;
};

/** The `count` financial months ending with `range`'s month, oldest first. */
export function trailingPeriods(
  range: PeriodRange,
  count: number,
): PeriodRange[] {
  return Array.from({ length: count }, (_, k) =>
    toRange(shiftPeriod(range.period, k - count + 1), range.period),
  );
}

/**
 * The financial month (`YYYY-MM`, the `month` of `trailingPeriods`) an entry
 * falls in: shifting by (startDay − 1) days maps every financial month onto a
 * calendar month. It carries a bind parameter, so GROUP BY it by position
 * (`.groupBy(sql\`1\`)`): two parameters would not match.
 */
export function periodMonthBucket(ctx: UserContext) {
  return sql<string>`to_char(date_trunc('month', ${transactions.occurredOn} - ${ctx.monthStartDay - 1}::int), 'YYYY-MM')`;
}

export async function monthlySeries(
  ctx: UserContext,
  current: PeriodRange,
  count = 12,
): Promise<MonthPoint[]> {
  const periods = trailingPeriods(current, count);
  const first = periods[0];
  const last = periods[periods.length - 1];
  if (!first || !last) return [];
  const bucket = periodMonthBucket(ctx);
  const rows = await db
    .select({
      month: bucket,
      income:
        sql<number>`coalesce(sum(${transactions.amountCents}) filter (where ${transactions.kind} = 'income'), 0)`.mapWith(
          Number,
        ),
      expense:
        sql<number>`coalesce(-sum(${transactions.amountCents}) filter (where ${transactions.kind} = 'expense'), 0)`.mapWith(
          Number,
        ),
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.status, "paid"),
        between(transactions.occurredOn, first.start, last.end),
      ),
    )
    .groupBy(sql`1`);
  const byMonth = new Map(rows.map((row) => [row.month, row]));
  return periods.map((period) => {
    const row = byMonth.get(period.month);
    return {
      month: period.month,
      start: period.start,
      end: period.end,
      incomeCents: row?.income ?? 0,
      expenseCents: Math.max(0, row?.expense ?? 0),
      partial: period.start <= ctx.todayIso && ctx.todayIso <= period.end,
    };
  });
}

export function savingsRateOf(
  ctx: UserContext,
  series: MonthPoint[],
): SavingsRate {
  const current = series.find((point) => point.partial);
  // Without a partial month every point is complete: name one after today's.
  const currentMonth = current
    ? {
        year: Number(current.month.slice(0, 4)),
        month: Number(current.month.slice(5, 7)),
      }
    : addMonths(ctx.today, 1);
  return savingsRate({
    months: series.map((point) => ({
      month: {
        year: Number(point.month.slice(0, 4)),
        month: Number(point.month.slice(5, 7)),
      },
      incomeCents: point.incomeCents,
      expenseCents: point.expenseCents,
    })),
    currentMonth,
  });
}

/**
 * The main category an entry's category adds up into (D2): its parent, or
 * itself when it is a main one. Joined as `root_category`, never as a
 * correlated subquery.
 */
export const rootCategory = alias(categories, "root_category");
export const categoryRootId = sql`coalesce(${categories.parentId}, ${categories.id})`;

/** Paid amounts of `kind` as positive cents: expenses are stored negative. */
export const kindSum = (kind: CategoryKind) =>
  (kind === "expense"
    ? sql<number>`-sum(${transactions.amountCents})`
    : sql<number>`sum(${transactions.amountCents})`
  ).mapWith(Number);

export type CategoryShare = {
  categoryId: string | null;
  name: string;
  icon: string;
  color: string;
  cents: number;
  share: number;
};

/**
 * Paid expenses (or, with `kind`, income) by category in [start, end],
 * largest first. A subcategory adds up into its main category (D2: "Mercado"
 * includes "Feira"); the split per subcategory belongs to the category's own
 * detail (`categoryDetail`).
 */
export async function categoryBreakdown(
  ctx: UserContext,
  start: string,
  end: string,
  kind: CategoryKind = "expense",
): Promise<{ items: CategoryShare[]; totalCents: number }> {
  const spent = kindSum(kind);
  const rows = await db
    .select({
      categoryId: rootCategory.id,
      name: rootCategory.name,
      icon: rootCategory.icon,
      color: rootCategory.color,
      cents: spent,
    })
    .from(transactions)
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(rootCategory, eq(rootCategory.id, categoryRootId))
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.status, "paid"),
        eq(transactions.kind, kind),
        between(transactions.occurredOn, start, end),
      ),
    )
    .groupBy(
      rootCategory.id,
      rootCategory.name,
      rootCategory.icon,
      rootCategory.color,
    )
    .orderBy(desc(spent));
  const positive = rows.filter((row) => row.cents > 0);
  const totalCents = positive.reduce((sum, row) => sum + row.cents, 0);
  return {
    totalCents,
    items: positive.map((row) => ({
      categoryId: row.categoryId,
      name: row.name ?? "Sem categoria",
      icon: row.icon ?? "ellipsis",
      color: row.color ?? "neutral",
      cents: row.cents,
      share: totalCents > 0 ? row.cents / totalCents : 0,
    })),
  };
}

export type NetWorthPoint = { month: string; cents: number };

/**
 * Net worth at the end of each period (Σ balances of the accounts included in
 * the net worth, cards as liabilities), from the ledger.
 */
export async function netWorthSeries(
  ctx: UserContext,
  current: PeriodRange,
  count = 12,
): Promise<NetWorthPoint[]> {
  const periods = trailingPeriods(current, count);
  const first = periods[0];
  if (!first) return [];
  const accounts = (await allAccountsOf(ctx)).filter(
    (account) => account.includeInNetWorth,
  );
  if (accounts.length === 0)
    return periods.map((p) => ({ month: p.month, cents: 0 }));
  const ids = accounts.map((account) => account.id);

  // The starting balances come with the accounts; the two sums are apart.
  const initial = accounts.reduce(
    (sum, account) => sum + account.initialBalanceCents,
    0,
  );
  const bucket = sql<string>`to_char(date_trunc('month', ${transactions.occurredOn} - ${ctx.monthStartDay - 1}::int), 'YYYY-MM')`;
  const [[beforeRow], monthly] = await Promise.all([
    db
      .select({
        total:
          sql<number>`coalesce(sum(${transactions.amountCents}), 0)`.mapWith(
            Number,
          ),
      })
      .from(transactions)
      .where(
        and(
          inArray(transactions.accountId, ids),
          isNull(transactions.deletedAt),
          eq(transactions.status, "paid"),
          lt(transactions.occurredOn, first.start),
        ),
      ),
    db
      .select({
        month: bucket,
        total:
          sql<number>`coalesce(sum(${transactions.amountCents}), 0)`.mapWith(
            Number,
          ),
      })
      .from(transactions)
      .where(
        and(
          inArray(transactions.accountId, ids),
          isNull(transactions.deletedAt),
          eq(transactions.status, "paid"),
          between(
            transactions.occurredOn,
            first.start,
            iso(parse(current.end)),
          ),
        ),
      )
      .groupBy(sql`1`),
  ]);
  const byMonth = new Map(monthly.map((row) => [row.month, row.total]));
  let running = initial + (beforeRow?.total ?? 0);
  return periods.map((period) => {
    running += byMonth.get(period.month) ?? 0;
    return { month: period.month, cents: running };
  });
}

/**
 * Balance of one account at the end of each of the `count` periods ending
 * with `current`: the starting balance plus the paid entries up to the end of
 * the period. Periods before the account's first entry are left out (no
 * entry at all: an empty series), as a flat line before it says nothing.
 * The account is the caller's own (already looked up in their accounts).
 */
export async function accountBalanceSeries(
  ctx: UserContext,
  account: { id: string; initialBalanceCents: number },
  current: PeriodRange,
  count = 6,
): Promise<NetWorthPoint[]> {
  const periods = trailingPeriods(current, count);
  const bucket = periodMonthBucket(ctx);
  const rows = await db
    .select({
      month: bucket,
      total: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`.mapWith(
        Number,
      ),
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        eq(transactions.accountId, account.id),
        isNull(transactions.deletedAt),
        eq(transactions.status, "paid"),
      ),
    )
    .groupBy(sql`1`)
    .orderBy(sql`1`);
  const first = rows[0]?.month;
  if (!first) return [];
  const byMonth = new Map(rows.map((row) => [row.month, row.total]));
  // Everything before the window counts towards the first point.
  const firstPeriod = periods[0]?.month;
  let running =
    account.initialBalanceCents +
    rows
      .filter((row) => firstPeriod !== undefined && row.month < firstPeriod)
      .reduce((sum, row) => sum + row.total, 0);
  const points = periods.map((period) => {
    running += byMonth.get(period.month) ?? 0;
    return { month: period.month, cents: running };
  });
  return points.filter((point) => point.month >= first);
}

export type NetWorthBreakdownPoint = {
  month: string;
  /** Assets − liabilities: the same value as `netWorthSeries`. */
  netCents: number;
  /** Σ of the accounts with a positive balance at the end of the period. */
  assetsCents: number;
  /** Σ owed by the accounts with a negative balance (cards, overdraft), positive. */
  liabilitiesCents: number;
};

/**
 * Net worth at the end of each period split into assets and liabilities
 * (doc 02 §6.12, Patrimônio): each account included in the net worth
 * (archived ones too, for their history) is an asset while its balance is
 * positive and a liability while it is negative.
 */
export async function netWorthBreakdown(
  ctx: UserContext,
  current: PeriodRange,
  count = 12,
): Promise<NetWorthBreakdownPoint[]> {
  const periods = trailingPeriods(current, count);
  const first = periods[0];
  if (!first) return [];
  const accounts = (await allAccountsOf(ctx)).filter(
    (account) => account.includeInNetWorth,
  );
  if (accounts.length === 0) {
    return periods.map((period) => ({
      month: period.month,
      netCents: 0,
      assetsCents: 0,
      liabilitiesCents: 0,
    }));
  }

  const bucket = sql<string>`to_char(date_trunc('month', ${transactions.occurredOn} - ${ctx.monthStartDay - 1}::int), 'YYYY-MM')`;
  const rows = await db
    .select({
      accountId: transactions.accountId,
      month: bucket,
      total: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`.mapWith(
        Number,
      ),
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        inArray(
          transactions.accountId,
          accounts.map((account) => account.id),
        ),
        isNull(transactions.deletedAt),
        eq(transactions.status, "paid"),
        gte(transactions.occurredOn, first.start),
      ),
    )
    // By position: the bucket carries a bind parameter (see monthlySeries).
    .groupBy(sql`1`, sql`2`);

  // Each balance before the window: today's balance minus what was paid since
  // (entries dated after the last period included, so they never count).
  const balances = new Map(
    accounts.map((account) => [account.id, account.balanceCents]),
  );
  const moves = new Map<string, Map<string, number>>();
  for (const row of rows) {
    balances.set(row.accountId, (balances.get(row.accountId) ?? 0) - row.total);
    const month = moves.get(row.month) ?? new Map<string, number>();
    month.set(row.accountId, row.total);
    moves.set(row.month, month);
  }

  return periods.map((period) => {
    const month = moves.get(period.month);
    let assetsCents = 0;
    let liabilitiesCents = 0;
    for (const account of accounts) {
      const balance =
        (balances.get(account.id) ?? 0) + (month?.get(account.id) ?? 0);
      balances.set(account.id, balance);
      if (balance >= 0) assetsCents += balance;
      else liabilitiesCents -= balance;
    }
    return {
      month: period.month,
      netCents: assetsCents - liabilitiesCents,
      assetsCents,
      liabilitiesCents,
    };
  });
}

/** Where a period stands against today: done, running or still ahead. */
export type ReportPhase = "past" | "current" | "future";

export function reportPhase(ctx: UserContext, range: PeriodRange): ReportPhase {
  if (range.end < ctx.todayIso) return "past";
  if (range.start > ctx.todayIso) return "future";
  return "current";
}

export type CashFlowScheduledItem = {
  /** When it moves the balance (`YYYY-MM-DD`): its date, or today when overdue. */
  date: string;
  /** Entry description, or "Fatura <cartão>". */
  label: string;
  /** Signed cents: income > 0. */
  amountCents: number;
  kind: "entry" | "invoice";
  overdue: boolean;
};

export type CashFlowDayPoint = {
  date: string;
  realizedCents: number | null;
  projectedCents: number | null;
};

export type CashFlowReport = {
  phase: ReportPhase;
  /** The user has spendable accounts (no cards or caixinhas, in the net worth, active). */
  hasAccounts: boolean;
  /** A caixinha counts in the net worth, so the texts say it is left out. */
  excludesSavingsBoxes: boolean;
  days: CashFlowDayPoint[];
  /** Balance before the first day (projected when the month is ahead). */
  startCents: number;
  /** Balance on the last day: realized for a past month, projected otherwise. */
  endCents: number;
  lowestRealized: { date: string; cents: number } | null;
  lowestProjected: { date: string; cents: number } | null;
  /** Pending entries and invoices inside the projection, by date. */
  scheduled: CashFlowScheduledItem[];
  /** Paid entries of those accounts dated inside the month. */
  paidCount: number;
};

/** What `liquidPendingFlows` needs of a pending entry (see `pendingEntries`). */
export type PendingRow = {
  id: string;
  accountId: string;
  accountType: string;
  amountCents: number;
  occurredOn: string;
  transferId: string | null;
};

/**
 * The pending entries that move the liquid balance, as `forecastBalance`
 * inputs. Entries outside the liquid accounts are left out (card purchases
 * are inside their invoice). A transfer is judged by its other leg: between
 * two liquid accounts it nets out and is left out; into a card it pays an
 * invoice, whose outstanding amount already counts (`paysInvoice`); to or
 * from any other account it moves money like an expense or an income. Pure.
 */
export function liquidPendingFlows<T extends PendingRow>(
  pending: readonly T[],
  liquidIds: ReadonlySet<string>,
): { entry: PendingEntry; row: T }[] {
  const legs = new Map<string, T[]>();
  for (const row of pending) {
    if (!row.transferId) continue;
    legs.set(row.transferId, [...(legs.get(row.transferId) ?? []), row]);
  }
  const flows: { entry: PendingEntry; row: T }[] = [];
  for (const row of pending) {
    if (!liquidIds.has(row.accountId)) continue;
    let paysInvoice = false;
    if (row.transferId) {
      const other = legs.get(row.transferId)?.find((leg) => leg.id !== row.id);
      if (other && liquidIds.has(other.accountId)) continue;
      paysInvoice = other?.accountType === "credit_card";
    }
    flows.push({
      entry: {
        amountCents: row.amountCents,
        occurredOn: parse(row.occurredOn),
        paysInvoice,
      },
      row,
    });
  }
  return flows;
}

/**
 * Fluxo de caixa (doc 02 §6.12, doc 03 §12): the balance of the liquid
 * accounts day by day in the financial month — realized up to today, then
 * projected with the pending entries and the card invoices due, by the rules
 * of the "saldo previsto" of Início. A transfer between two liquid accounts
 * nets out; one into a card pays an invoice, whose amount already counts.
 */
export async function cashFlowReport(
  ctx: UserContext,
  range: PeriodRange,
): Promise<CashFlowReport> {
  const phase = reportPhase(ctx, range);
  // Shared with the Saldo of the Início, read once per request.
  const [accounts, liquid] = await Promise.all([
    accountsOf(ctx),
    spendableAccountsOf(ctx),
  ]);
  const excludesSavingsBoxes = accounts.some(isCountedSavingsBox);
  if (liquid.length === 0) {
    return {
      phase,
      hasAccounts: false,
      excludesSavingsBoxes,
      days: [],
      startCents: 0,
      endCents: 0,
      lowestRealized: null,
      lowestProjected: null,
      scheduled: [],
      paidCount: 0,
    };
  }
  const liquidIds = new Set(liquid.map((account) => account.id));
  const projects = phase !== "past";

  const [byAccountDay, pending, { cards, invoicesByCard }] = await Promise.all([
    // By account and day, shared with Quanto dá para gastar; summed by day here.
    paidByAccountDaySince(ctx, range.start),
    projects ? pendingUntil(ctx, range.end) : Promise.resolve([]),
    projects
      ? cardInvoicesOf(ctx)
      : Promise.resolve({ cards: [], invoicesByCard: [] }),
  ]);

  const byDay = new Map<string, { total: number; count: number }>();
  for (const row of byAccountDay) {
    const day = byDay.get(row.day) ?? { total: 0, count: 0 };
    day.total += row.totalCents;
    day.count += row.count;
    byDay.set(row.day, day);
  }
  const paidRows = [...byDay].map(([day, sums]) => ({ day, ...sums }));

  // The ledger before the month: today's balance minus everything paid since.
  const balanceCents = liquid.reduce(
    (sum, account) => sum + account.balanceCents,
    0,
  );
  const openingCents = paidRows.reduce(
    (sum, row) => sum - row.total,
    balanceCents,
  );
  const inMonth = paidRows.filter((row) => row.day <= range.end);
  const paid: CashMovement[] = inMonth.map((row) => ({
    amountCents: row.total,
    occurredOn: parse(row.day),
  }));

  const flows = liquidPendingFlows(pending, liquidIds).map(
    ({ entry, row }) => ({ entry, label: row.description }),
  );
  const invoices: { obligation: InvoiceObligation; label: string }[] =
    cards.flatMap((card, index) =>
      (invoicesByCard[index] ?? []).map((invoice) => ({
        obligation: {
          dueDate: parse(invoice.dueDate),
          totalCents: invoice.totalCents,
          paidCents: invoice.paidCents,
        },
        label: `Fatura ${card.name}`,
      })),
    );

  const flow = dailyCashFlow({
    period: { start: range.period.start, end: range.period.end },
    today: ctx.today,
    openingCents,
    paid,
    pending: flows.map((item) => item.entry),
    invoices: invoices.map((item) => item.obligation),
  });
  const lowPoint = (low: typeof flow.lowestRealized) =>
    low ? { date: iso(low.date), cents: low.balanceCents } : null;

  return {
    phase,
    hasAccounts: true,
    excludesSavingsBoxes,
    days: flow.days.map((day) => ({
      date: iso(day.date),
      realizedCents: day.realizedCents,
      projectedCents: day.projectedCents,
    })),
    startCents: flow.startCents,
    endCents: flow.endCents,
    lowestRealized: lowPoint(flow.lowestRealized),
    lowestProjected: lowPoint(flow.lowestProjected),
    scheduled: flow.scheduled.map((item) => ({
      date: iso(item.date),
      label:
        (item.source === "pending"
          ? flows[item.index]?.label
          : invoices[item.index]?.label) ?? "",
      amountCents: item.amountCents,
      kind: item.source === "pending" ? "entry" : "invoice",
      overdue: item.overdue,
    })),
    paidCount: inMonth.reduce((sum, row) => sum + row.count, 0),
  };
}

export type DaySpending = {
  /** `YYYY-MM-DD`. */
  date: string;
  /** Paid expenses of the day (magnitude); refunds reduce it, never below 0. */
  paidCents: number;
  paidCount: number;
  /** Scheduled or overdue expenses of the day (magnitude). */
  pendingCents: number;
  pendingCount: number;
};

const paidSpent =
  sql<number>`coalesce(-sum(${transactions.amountCents}) filter (where ${transactions.status} = 'paid'), 0)`.mapWith(
    Number,
  );
const paidCounted =
  sql<number>`count(*) filter (where ${transactions.status} = 'paid')`.mapWith(
    Number,
  );
const pendingSpent =
  sql<number>`coalesce(-sum(${transactions.amountCents}) filter (where ${transactions.status} = 'pending'), 0)`.mapWith(
    Number,
  );
const pendingCounted =
  sql<number>`count(*) filter (where ${transactions.status} = 'pending')`.mapWith(
    Number,
  );

/** Expenses grouped by day from `start` to `end` (inclusive), paid and pending apart. */
function expensesByDay(ctx: UserContext, start: string, end: string) {
  return db
    .select({
      day: transactions.occurredOn,
      paid: paidSpent,
      paidCount: paidCounted,
      pending: pendingSpent,
      pendingCount: pendingCounted,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.kind, "expense"),
        between(transactions.occurredOn, start, end),
      ),
    )
    .groupBy(transactions.occurredOn);
}

/**
 * Paid expenses per day from `start` to `end` (inclusive), as `dailySpending`
 * counts them (magnitude, never below 0). Days without any are left out.
 */
export async function paidExpensesByDay(
  ctx: UserContext,
  start: string,
  end: string,
): Promise<Map<string, number>> {
  const rows = await expensesByDay(ctx, start, end);
  return new Map(
    rows
      .map((row): [string, number] => [row.day, Math.max(0, row.paid)])
      .filter(([, cents]) => cents > 0),
  );
}

/**
 * Spending per day of the financial month (doc 02 §6.12, Calendário): every
 * day of the period, card purchases on their purchase date, transfers and
 * adjustments left out.
 */
export async function dailySpending(
  ctx: UserContext,
  range: PeriodRange,
): Promise<DaySpending[]> {
  const rows = await expensesByDay(ctx, range.start, range.end);
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return Array.from({ length: periodDays(range.period) }, (_, offset) => {
    const date = iso(addDays(range.period.start, offset));
    const row = byDay.get(date);
    return {
      date,
      paidCents: Math.max(0, row?.paid ?? 0),
      paidCount: row?.paidCount ?? 0,
      pendingCents: Math.max(0, row?.pending ?? 0),
      pendingCount: row?.pendingCount ?? 0,
    };
  });
}

/**
 * Paid income per day from `start` to `end` (inclusive), in cents (> 0).
 * Transfers and adjustments are other kinds and stay out. Mood patterns.
 */
export async function paidIncomeByDay(
  ctx: UserContext,
  start: string,
  end: string,
): Promise<Map<string, number>> {
  const rows = await db
    .select({
      day: transactions.occurredOn,
      cents: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`.mapWith(
        Number,
      ),
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.kind, "income"),
        eq(transactions.status, "paid"),
        between(transactions.occurredOn, start, end),
      ),
    )
    .groupBy(transactions.occurredOn);
  return new Map(
    rows
      .filter((row) => row.cents > 0)
      .map((row): [string, number] => [row.day, row.cents]),
  );
}

/** Money of one day (magnitudes, never below 0). */
export type DayMoney = {
  /** Paid expenses whose Tipo de gasto is variable. */
  variableCents: number;
  /** Paid expenses that are fixed or installments. */
  recurringCents: number;
  /** Paid income, recurring included. */
  incomeCents: number;
};

/**
 * Variable spending: a paid expense whose Tipo de gasto is variable (doc 03
 * §16) — without a correction by the person, one that is not an occurrence of
 * a recurrence (subscriptions included) nor an installment. Needs the joins of
 * expense-type.ts. Card purchases count on their purchase date; paying an
 * invoice is a transfer and stays out.
 */
const VARIABLE_EXPENSE = sql`${transactions.kind} = 'expense' and ${EXPENSE_TYPE} = 'variable'`;
const RECURRING_EXPENSE = sql`${transactions.kind} = 'expense' and ${EXPENSE_TYPE} <> 'variable'`;

/**
 * Paid money per day from `start` to `end` (inclusive): variable spending,
 * recurring spending (fixed and installments) and income, in one read.
 * Transfers and adjustments are other kinds and stay out. Days with all
 * three at 0 are left out.
 */
export async function paidMoneyByDay(
  ctx: UserContext,
  start: string,
  end: string,
): Promise<Map<string, DayMoney>> {
  const rows = await db
    .select({
      day: transactions.occurredOn,
      variable:
        sql<number>`coalesce(-sum(${transactions.amountCents}) filter (where ${VARIABLE_EXPENSE}), 0)`.mapWith(
          Number,
        ),
      recurring:
        sql<number>`coalesce(-sum(${transactions.amountCents}) filter (where ${RECURRING_EXPENSE}), 0)`.mapWith(
          Number,
        ),
      income:
        sql<number>`coalesce(sum(${transactions.amountCents}) filter (where ${transactions.kind} = 'income'), 0)`.mapWith(
          Number,
        ),
    })
    .from(transactions)
    .leftJoin(recurrences, SERIES_JOIN)
    .leftJoin(expenseTypeRules, NAME_RULE_JOIN)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.status, "paid"),
        inArray(transactions.kind, ["expense", "income"]),
        between(transactions.occurredOn, start, end),
      ),
    )
    .groupBy(transactions.occurredOn);
  const byDay = new Map<string, DayMoney>();
  for (const row of rows) {
    const money = {
      variableCents: Math.max(0, row.variable),
      recurringCents: Math.max(0, row.recurring),
      incomeCents: Math.max(0, row.income),
    };
    if (money.variableCents + money.recurringCents + money.incomeCents > 0) {
      byDay.set(row.day, money);
    }
  }
  return byDay;
}

/** One series of `paidMoneyByDay` (days at 0 left out), for the pure engines. */
export function dayMoneySeries(
  byDay: ReadonlyMap<string, DayMoney>,
  key: keyof DayMoney,
): Map<string, number> {
  const series = new Map<string, number>();
  for (const [day, money] of byDay) {
    if (money[key] > 0) series.set(day, money[key]);
  }
  return series;
}

/**
 * Paid expenses per main category (subcategories rolled into their parent)
 * and day, from `start` to `end` (inclusive), as `expensesByDay` counts them
 * (card purchases on their purchase date). Uncategorized expenses stay out.
 * With `variableOnly`, only variable spending, as `paidMoneyByDay` counts it.
 */
export async function paidExpensesByMainCategoryDay(
  ctx: UserContext,
  start: string,
  end: string,
  { variableOnly = false }: { variableOnly?: boolean } = {},
): Promise<Map<string, Map<string, number>>> {
  const rows = await db
    .select({
      categoryId: sql<string>`coalesce(${categories.parentId}, ${categories.id})`,
      day: transactions.occurredOn,
      cents:
        sql<number>`coalesce(-sum(${transactions.amountCents}), 0)`.mapWith(
          Number,
        ),
    })
    .from(transactions)
    .leftJoin(
      categories,
      and(
        eq(categories.id, transactions.categoryId),
        eq(categories.userId, ctx.userId),
      ),
    )
    .leftJoin(recurrences, SERIES_JOIN)
    .leftJoin(expenseTypeRules, NAME_RULE_JOIN)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.kind, "expense"),
        eq(transactions.status, "paid"),
        between(transactions.occurredOn, start, end),
        sql`${categories.id} is not null`,
        variableOnly ? VARIABLE_EXPENSE : undefined,
      ),
    )
    .groupBy(sql`1`, sql`2`);
  const byCategory = new Map<string, Map<string, number>>();
  for (const row of rows) {
    if (row.cents <= 0) continue;
    const days = byCategory.get(row.categoryId) ?? new Map<string, number>();
    days.set(row.day, row.cents);
    byCategory.set(row.categoryId, days);
  }
  return byCategory;
}

export type CategoryDayExpense = {
  categoryId: string | null;
  parentId: string | null;
  day: string;
  /** −Σ paid amounts (refunds may make it negative). */
  cents: number;
};

/**
 * Paid expenses per category (with its parent) and day, from `start` to
 * `end` (inclusive), as the Calendário counts them (card purchases on their
 * purchase date; transfers and adjustments are other kinds). Uncategorized
 * expenses come with a null category. The weekly review's budget.
 */
export async function paidExpensesByCategoryDay(
  ctx: UserContext,
  start: string,
  end: string,
): Promise<CategoryDayExpense[]> {
  return db
    .select({
      categoryId: transactions.categoryId,
      parentId: categories.parentId,
      day: transactions.occurredOn,
      cents:
        sql<number>`coalesce(-sum(${transactions.amountCents}), 0)`.mapWith(
          Number,
        ),
    })
    .from(transactions)
    .leftJoin(
      categories,
      and(
        eq(categories.id, transactions.categoryId),
        eq(categories.userId, ctx.userId),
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
    .groupBy(
      transactions.categoryId,
      categories.parentId,
      transactions.occurredOn,
    );
}
