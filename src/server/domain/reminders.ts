// The data behind each notice of the daily job (doc 01 §9, step
// sendReminders): what the Início and the reports already read, for one
// person at a time. No texts here (src/lib/notifications/messages.ts) and
// no sending (src/server/reminders.ts). The job has no session: every read
// takes the person's own context, a new one per person.
import {
  and,
  between,
  count,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import {
  addDays,
  type CategoryTrend,
  compareToAverage,
  comparisonWindows,
  daysBetween,
  findUnusualSpending,
  iso,
  type Period,
  parse,
  periodContaining,
  spendablePerDay,
  UNUSUAL_SPENDING_MIN_DAYS,
} from "@/lib/finance";
import type { Flags } from "@/lib/flags/registry";
import type {
  DailySummaryInput,
  IncomeCountdownInput,
  MonthlySummaryInput,
  WeeklySummaryInput,
} from "@/lib/notifications/messages";
import {
  availableReminderEvents,
  type NotificationPreferences,
  resolveNotificationPreferences,
} from "@/lib/notifications/preferences";
import {
  closedPeriod,
  INCOME_HORIZON_DAYS,
  previousWeek,
} from "@/lib/notifications/schedule";
import { db } from "@/server/db/client";
import {
  goals,
  pushSubscriptions,
  transactions,
  user,
  userSettings,
} from "@/server/db/schema";
import { getBudgets } from "./budgets";
import { categorySpendingTrend } from "./category-trend";
import {
  type PeriodRange,
  periodMonthOf,
  resolvePeriod,
  toRange,
  type UserContext,
} from "./context";
import { getGoal } from "./goals";

export { periodMonthOf };

import {
  forecastUntil,
  getUpcoming,
  type UpcomingItem,
  withNonBusinessDue,
} from "./dashboard";
import { nextIncome } from "./next-income";
import { categoryBreakdown } from "./reports";
import { spendableAccountsOf } from "./request-reads";
import { reserveContributions } from "./reserve";
import { periodTotals } from "./transactions";

export type ReminderRecipient = {
  userId: string;
  preferences: NotificationPreferences;
  /** At least one device receives the person's notifications. */
  hasDevice: boolean;
};

/**
 * Every account except blocked ones, with their choice of notices and
 * whether a device receives their notifications. The flags (notificacoes_push,
 * central_notificacoes) are checked by the caller (loadFlagsForUsers), and
 * sendPush checks notificacoes_push again.
 */
export async function listReminderRecipients(): Promise<ReminderRecipient[]> {
  const rows = await db
    .select({
      userId: user.id,
      notificationPrefs: userSettings.notificationPrefs,
      devices: count(pushSubscriptions.id),
    })
    .from(user)
    .leftJoin(userSettings, eq(userSettings.userId, user.id))
    .leftJoin(pushSubscriptions, eq(pushSubscriptions.userId, user.id))
    .where(or(isNull(user.banned), eq(user.banned, false)))
    .groupBy(user.id, userSettings.notificationPrefs)
    .orderBy(user.id);
  return rows.map((row) => ({
    userId: row.userId,
    preferences: resolveNotificationPreferences(row.notificationPrefs),
    hasDevice: row.devices > 0,
  }));
}

/**
 * Who the daily notices go to: people with notificacoes_push and at least
 * one notice left on, that a device receives or the bell
 * (central_notificacoes) records.
 */
export function isReminderRecipient(
  recipient: ReminderRecipient,
  flags: Flags | undefined,
): boolean {
  if (!flags?.notificacoes_push) return false;
  if (!recipient.hasDevice && !flags.central_notificacoes) return false;
  return (
    availableReminderEvents(recipient.preferences, {
      nonBusinessDue: flags.alerta_dia_nao_util,
    }).length > 0
  );
}

/** Resumo do dia: Saldo em contas, what is due today, the budget's pace. */
export async function loadDailySummary(
  ctx: UserContext,
): Promise<DailySummaryInput> {
  const liquid = await spendableAccountsOf(ctx);
  const balanceCents = liquid.reduce(
    (sum, account) => sum + account.balanceCents,
    0,
  );
  if (liquid.length === 0) {
    return {
      hasLiquidAccount: false,
      balanceCents,
      dueToday: [],
      budget: null,
      yesterdayExpenseCents: 0,
    };
  }
  const yesterday = iso(addDays(ctx.today, -1));
  const [upcoming, budgets, totals] = await Promise.all([
    getUpcoming(ctx),
    getBudgets(ctx, resolvePeriod(ctx)),
    periodTotals(ctx, yesterday, yesterday),
  ]);
  return {
    hasLiquidAccount: true,
    balanceCents,
    dueToday: upcoming
      .filter((item) => item.dueOn === ctx.todayIso)
      .map((item) => ({ title: item.title, amountCents: item.amountCents })),
    budget: budgets.total && {
      status: budgets.total.pace.status,
      perDayCents: budgets.total.pace.perDayCents,
    },
    yesterdayExpenseCents: Math.max(0, totals.expenseCents),
  };
}

/**
 * Contas a vencer and Vencimento em dia não útil: the Próximas contas of the
 * Início (overdue included). With `nonBusiness` (the person's flag
 * alerta_dia_nao_util), the bills due on a non-business day carry
 * `nonBusinessDue`.
 */
export async function loadBillCandidates(
  ctx: UserContext,
  { nonBusiness = false }: { nonBusiness?: boolean } = {},
): Promise<UpcomingItem[]> {
  const items = await getUpcoming(ctx);
  return nonBusiness ? withNonBusinessDue(items, ctx.todayIso) : items;
}

/**
 * Próxima receita: the next income (`nextIncome`) and how much can be spent
 * per day until then (the forecast up to the day before it, over the days
 * from today to that day).
 */
export async function loadIncomeCountdown(
  ctx: UserContext,
  horizonDays: number = INCOME_HORIZON_DAYS,
): Promise<IncomeCountdownInput | null> {
  const next = await nextIncome(ctx, horizonDays);
  if (!next) return null;
  const date = parse(next.occurredOn);
  const [{ forecast }, budgets] = await Promise.all([
    forecastUntil(ctx, iso(addDays(date, -1))),
    getBudgets(ctx, resolvePeriod(ctx)),
  ]);
  return {
    description: next.description,
    amountCents: next.amountCents,
    date: next.occurredOn,
    forecastCents: forecast.forecastCents,
    // The same "dá para gastar" as the Resumo do dia when there is a budget.
    perDayCents: spendablePerDay(
      forecast.forecastCents,
      daysBetween(ctx.today, date),
      budgets.total?.pace.perDayCents ?? null,
    ),
    hasBudget: budgets.total !== null,
  };
}

/**
 * Lembrete da reserva: the contribution planned, when there is a reserve not
 * yet complete and this calendar month's contributions (the ones of the
 * reserve's screen) do not reach it. With `onPayday`, also only when an
 * income of at least that amount is dated today in an account of the Saldo,
 * received or still expected.
 */
export async function loadReservePayday(
  ctx: UserContext,
  { onPayday = true }: { onPayday?: boolean } = {},
): Promise<{ plannedCents: number } | null> {
  const [row] = await db
    .select({ id: goals.id })
    .from(goals)
    .where(
      and(
        eq(goals.userId, ctx.userId),
        isNotNull(goals.reserveMonths),
        isNull(goals.archivedAt),
      ),
    );
  if (!row) return null;
  const goal = await getGoal(ctx, row.id);
  if (!goal || goal.monthlyPlanCents <= 0) return null;
  if (goal.currentCents >= goal.targetCents) return null;
  const plannedCents = goal.monthlyPlanCents;
  if (onPayday) {
    const liquid = (await spendableAccountsOf(ctx)).map(
      (account) => account.id,
    );
    if (liquid.length === 0) return null;
    const [income] = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, ctx.userId),
          isNull(transactions.deletedAt),
          eq(transactions.kind, "income"),
          eq(transactions.occurredOn, ctx.todayIso),
          inArray(transactions.accountId, liquid),
          gte(transactions.amountCents, plannedCents),
        ),
      )
      .limit(1);
    if (!income) return null;
  }
  const saved = (await reserveContributions(ctx, goal)).at(-1)?.cents ?? 0;
  return saved >= plannedCents ? null : { plannedCents };
}

/** Weeks of history the weekly summary compares with. */
const HISTORY_WEEKS = 4;

/**
 * Paid expenses of each of the `weeks` weeks before `start` (oldest
 * first), counted in 7-day steps from `start`, so any weekday works.
 */
async function weeklyExpenses(
  ctx: UserContext,
  start: string,
  weeks: number,
): Promise<number[]> {
  const from = iso(addDays(parse(start), -7 * weeks));
  const to = iso(addDays(parse(start), -1));
  const week = sql<number>`(${transactions.occurredOn} - ${from}::date) / 7`;
  const rows = await db
    .select({
      week: week.mapWith(Number),
      cents: sql<number>`-sum(${transactions.amountCents})`.mapWith(Number),
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.status, "paid"),
        eq(transactions.kind, "expense"),
        between(transactions.occurredOn, from, to),
      ),
    )
    .groupBy(sql`1`);
  const totals = Array.from({ length: weeks }, () => 0);
  for (const row of rows) {
    if (row.week >= 0 && row.week < weeks) totals[row.week] = row.cents;
  }
  return totals;
}

/**
 * Resumo semanal: income and expenses of the week (Monday to Sunday before
 * today), the categories that weighed most, and the comparison with the
 * average of the 4 weeks before it.
 */
export async function loadWeeklySummary(
  ctx: UserContext,
  week: { start: string; end: string } = previousWeek(ctx.today),
): Promise<WeeklySummaryInput> {
  const [totals, breakdown, history] = await Promise.all([
    periodTotals(ctx, week.start, week.end),
    categoryBreakdown(ctx, week.start, week.end),
    weeklyExpenses(ctx, week.start, HISTORY_WEEKS),
  ]);
  const expenseCents = Math.max(0, totals.expenseCents);
  return {
    start: week.start,
    end: week.end,
    incomeCents: Math.max(0, totals.incomeCents),
    expenseCents,
    comparison: compareToAverage(expenseCents, history),
    topCategories: breakdown.items.map((item) => item.name),
  };
}

function rangeOf(ctx: UserContext, period: Period): PeriodRange {
  return toRange(period, periodContaining(ctx.today, ctx.monthStartDay));
}

/**
 * Resumo mensal: the financial month that closed (by default, the one
 * before today's), its paid income and expenses and its budgets, kept
 * (spent ≤ budget) or over.
 */
export async function loadMonthlySummary(
  ctx: UserContext,
  period: Period = closedPeriod(ctx.today, ctx.monthStartDay),
): Promise<MonthlySummaryInput> {
  const range = rangeOf(ctx, period);
  const [totals, budgets] = await Promise.all([
    periodTotals(ctx, range.start, range.end),
    getBudgets(ctx, range),
  ]);
  const over = budgets.items.filter(
    (item) => item.spentCents > item.budgetCents,
  );
  return {
    month: range.month,
    incomeCents: Math.max(0, totals.incomeCents),
    expenseCents: Math.max(0, totals.expenseCents),
    budgets:
      budgets.items.length > 0
        ? {
            met: budgets.items.length - over.length,
            over: over.map((item) => item.categoryName),
          }
        : null,
  };
}

export type UnusualSpendingItem = CategoryTrend & {
  categoryId: string;
  name: string;
};

/**
 * Gasto fora do padrão (doc 03 §12): the main categories of today's
 * financial month spending well over the average of the same days of the 3
 * months before (findUnusualSpending), the most over first. Before day
 * `UNUSUAL_SPENDING_MIN_DAYS` nothing is read.
 */
export async function loadUnusualSpending(
  ctx: UserContext,
): Promise<{ month: string; items: UnusualSpendingItem[] }> {
  const range = resolvePeriod(ctx, null);
  const elapsed = comparisonWindows(range.period, [], ctx.today);
  if (!elapsed || elapsed.elapsedDays < UNUSUAL_SPENDING_MIN_DAYS) {
    return { month: range.month, items: [] };
  }
  const trend = await categorySpendingTrend(ctx, range);
  if (!trend) return { month: range.month, items: [] };
  const names = new Map(trend.rows.map((row) => [row.categoryId, row.name]));
  return {
    month: range.month,
    items: findUnusualSpending(
      trend.rows.map((row) => ({
        key: row.categoryId,
        currentCents: row.currentCents,
        historyCents: row.historyCents,
      })),
      trend.windows.elapsedDays,
    ).map(({ key, ...change }) => ({
      ...change,
      categoryId: key,
      name: names.get(key) ?? "",
    })),
  };
}
