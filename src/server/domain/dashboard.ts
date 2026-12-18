// Início (doc 02 §6.3): "quanto tenho?", "como está o mês?", "o que vence logo?".
// The other blocks read straight from their domains: periodTotals,
// getBudgets, listGoals.
import {
  and,
  asc,
  between,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
} from "drizzle-orm";
import { cache } from "react";
import {
  addDays,
  benefitPerDay,
  categoryTrend,
  type Forecast,
  forecastBalance,
  type InvoiceToAttribute,
  invoiceFor,
  invoicePayer,
  isCountedSavingsBox,
  isInGrace,
  iso,
  isoMonth,
  type LocalDate,
  type NonBusinessDue,
  parse,
  type SpendableAccountInput,
  type SpendableDay,
  spendablePerDayByAccount,
  spendablePerDayByDay,
} from "@/lib/finance";
import {
  dailySpendChooserIds,
  dailySpendLineIds,
} from "@/lib/home/block-settings";
import {
  type InstallmentRow,
  type InstallmentsSummary,
  summarizeInstallmentPlans,
} from "@/lib/home/installments-ending";
import { db } from "@/server/db/client";
import {
  type ColorToken,
  categories,
  type FinAccountType,
  finAccounts,
  installmentPlans,
  transactions,
} from "@/server/db/schema";
import type { AccountListItem } from "./accounts";
import { categorySpendingTrend } from "./category-trend";
import { type PeriodRange, resolvePeriod, type UserContext } from "./context";
import { pendingNonBusinessDue } from "./holidays";
import { cashFlowReport, liquidPendingFlows } from "./reports";
import {
  accountsOf,
  benefitAccountsOf,
  benefitPaidByAccountDaySince,
  cardInvoicesOf,
  homeBlockSettingsOf,
  invoicePayersOf,
  paidByAccountDaySince,
  pendingUntil,
  spendableAccountsOf,
} from "./request-reads";

export type UpcomingItem = {
  id: string;
  type: "transaction" | "invoice";
  title: string;
  dueOn: string;
  amountCents: number;
  overdue: boolean;
  icon: string;
  color: string;
  accountName: string;
  /** From a recurrence (a fixed bill): "Pagar" suggests the record's day. */
  recurring: boolean;
  /** An installment or goal contribution: "Pagar" never asks the date. */
  dateLocked: boolean;
  /** Invoice: the card account, for the link. */
  accountId: string;
  /** Due on a non-business day (flag alerta_dia_nao_util; see withNonBusinessDue). */
  nonBusinessDue?: NonBusinessDue | null;
};

export type Insight = {
  key: string;
  tone: "positive" | "attention";
  categoryName: string;
  categoryId: string;
  changeRatio: number;
  text: string;
};

// One loader per block of the Início, so each block streams on its own and
// only the visible ones read anything. What several blocks share is read once
// per request (./request-reads).

export type BalanceSummary = {
  balanceCents: number;
  monthChangeCents: number;
  forecast: Forecast;
  /** Sum of the caixinhas in the net worth; null when there is none. */
  savingsBoxCents: number | null;
};

/** Saldo em contas: spendable balance, its change in the period, the forecast. */
export async function getBalanceSummary(
  ctx: UserContext,
  range: PeriodRange,
): Promise<BalanceSummary> {
  const [accounts, spendable] = await Promise.all([
    accountsOf(ctx),
    spendableAccountsOf(ctx),
  ]);
  const spendableIds = spendable.map((account) => account.id);
  const boxes = accounts.filter(isCountedSavingsBox);
  const [{ balanceCents, forecast }, monthChange] = await Promise.all([
    forecastUntil(ctx, range.end),
    monthChangeCents(ctx, range, spendableIds),
  ]);
  return {
    balanceCents,
    monthChangeCents: monthChange,
    forecast,
    savingsBoxCents:
      boxes.length === 0
        ? null
        : boxes.reduce((sum, account) => sum + account.balanceCents, 0),
  };
}

export type LiquidForecast = {
  /** Saldo em contas: paid balances of the spendable accounts. */
  balanceCents: number;
  forecast: Forecast;
};

/**
 * Saldo previsto up to a day (doc 03 §12): the end of the period for the
 * Saldo, the day before an income for "quanto dá para gastar por dia até lá"
 * (the daily notices).
 */
export async function forecastUntil(
  ctx: UserContext,
  until: string,
): Promise<LiquidForecast> {
  const liquid = await spendableAccountsOf(ctx);
  const liquidIds = new Set(liquid.map((account) => account.id));
  const balanceCents = liquid.reduce(
    (sum, account) => sum + account.balanceCents,
    0,
  );
  const [pending, { invoicesByCard }] = await Promise.all([
    pendingUntil(ctx, until),
    cardInvoicesOf(ctx),
  ]);
  const forecast = forecastBalance({
    balanceCents,
    // A pending transfer counts by its other leg: between liquid accounts it
    // nets out, into a card it pays an invoice (already counted below).
    pending: liquidPendingFlows(pending, liquidIds).map((flow) => flow.entry),
    invoices: invoicesByCard.flat().map((invoice) => ({
      dueDate: parse(invoice.dueDate),
      totalCents: invoice.totalCents,
      paidCents: invoice.paidCents,
    })),
    until: parse(until),
  });
  return { balanceCents, forecast };
}

/**
 * Próximas contas (doc 02 §6.3): pending expenses off the cards and open
 * invoices due up to 7 days from today, overdue ones included. Always counted
 * from today, whatever month the Início shows (`?mes=`): across the turn of
 * the month too, unlike the forecast, which stops at the end of the period.
 */
export async function getUpcoming(ctx: UserContext): Promise<UpcomingItem[]> {
  const horizon = iso(addDays(ctx.today, 7));
  const [pending, { cards, invoicesByCard }] = await Promise.all([
    pendingUntil(ctx, horizon),
    cardInvoicesOf(ctx),
  ]);
  return [
    ...pending
      .filter(
        (entry) =>
          entry.kind === "expense" && entry.accountType !== "credit_card",
      )
      .map((entry) => ({
        id: entry.id,
        type: "transaction" as const,
        title: entry.description,
        dueOn: entry.occurredOn,
        amountCents: -entry.amountCents,
        overdue: entry.occurredOn < ctx.todayIso,
        icon: entry.categoryIcon ?? "ellipsis",
        color: entry.categoryColor ?? "neutral",
        accountName: entry.accountName,
        accountId: entry.accountId,
        recurring: entry.recurrenceId !== null,
        dateLocked:
          entry.installmentPlanId !== null ||
          entry.goalId !== null ||
          entry.invoiceId !== null,
      })),
    ...cards.flatMap((card, index) =>
      (invoicesByCard[index] ?? [])
        .filter(
          (invoice) =>
            invoice.outstandingCents > 0 &&
            invoice.dueDate <= horizon &&
            invoice.status !== "paid",
        )
        .map((invoice) => ({
          id: invoice.id,
          type: "invoice" as const,
          title: `Fatura ${card.name}`,
          dueOn: invoice.dueDate,
          amountCents: invoice.outstandingCents,
          overdue: invoice.status === "overdue",
          icon: "credit-card",
          color: card.color,
          accountName: card.name,
          accountId: card.id,
          recurring: false,
          dateLocked: true,
        })),
    ),
  ].sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}

/**
 * Próximas contas with the non-business day note (flag alerta_dia_nao_util):
 * a bill due on a weekend or holiday gets `nonBusinessDue` while it still
 * matters, and is not overdue in the grace days up to the next business day
 * (it neither goes to the top nor turns red). The caller checks the flag.
 */
export async function withNonBusinessDue(
  items: UpcomingItem[],
  today: string,
): Promise<UpcomingItem[]> {
  const found = await pendingNonBusinessDue(
    items.map((item) => item.dueOn),
    today,
  );
  if (found.size === 0) return items;
  return items.map((item) => {
    const nb = found.get(item.dueOn);
    if (!nb) return item;
    return {
      ...item,
      nonBusinessDue: nb,
      overdue: item.overdue && !isInGrace(item.dueOn, nb, today),
    };
  });
}

export type SpendablePerDay = {
  /** The person has accounts to spend from (no cards, caixinhas or benefícios). */
  hasAccounts: boolean;
  /** Today and the days after it: up to 14, never past `until`. */
  rows: {
    date: string;
    daysLeft: number;
    perDayCents: number;
    /**
     * The day in each account with a line (`accounts` shown), in their
     * order: benefícios last, never part of `perDayCents`.
     */
    byAccount: { accountId: string; perDayCents: number }[];
  }[];
  /**
   * The accounts of "Contas no bloco" (`shown`: it has a line under each
   * day): every account to spend from when there are two or more, then every
   * benefício (`type` "benefit"), which never counts in the total.
   */
  accounts: {
    id: string;
    name: string;
    color: ColorToken;
    icon: string;
    type: FinAccountType;
    shown: boolean;
  }[];
  /** Cards with an invoice (or part of one) due by `until` that no account to spend from pays. */
  unassignedCards: { id: string; name: string }[];
  /** How far under zero the forecast goes up to `until`; 0 when it does not. */
  shortfallCents: number;
  /** The forecast balance at the end of today; null without accounts. */
  balanceTodayCents: number | null;
  /** End of the financial month the days are counted to, `YYYY-MM-DD`. */
  until: string;
};

/**
 * Quanto dá para gastar por dia (doc 03 §12): for each of the next days, the
 * lowest forecast balance of the spendable accounts from that day to the end
 * of the financial month, spread over the days left. Always from today in the month that
 * contains it, whatever month the Início shows (`?mes=`). Memoised per
 * request.
 */
export const getSpendablePerDay = cache(async function getSpendablePerDay(
  ctx: UserContext,
): Promise<SpendablePerDay> {
  const current = resolvePeriod(ctx, null);
  const [report, spendable, benefits] = await Promise.all([
    cashFlowReport(ctx, current),
    spendableAccountsOf(ctx),
    benefitAccountsOf(ctx),
  ]);
  const base = { until: current.end };
  if (!report.hasAccounts) {
    return {
      ...base,
      hasAccounts: false,
      rows: [],
      accounts: [],
      unassignedCards: [],
      shortfallCents: 0,
      balanceTodayCents: null,
    };
  }
  const until = parse(current.end);
  const { rows, shortfallCents } = spendablePerDayByDay({
    days: report.days.map((day) => ({
      date: parse(day.date),
      projectedCents: day.projectedCents,
    })),
    today: ctx.today,
    until,
  });

  // One account and no benefício: the total says it all, and nothing more
  // is read.
  const spendableIds = spendable.map((account) => account.id);
  const benefitIds = benefits.map((account) => account.id);
  const chooserIds = dailySpendChooserIds(spendableIds, benefitIds);
  let accounts: SpendablePerDay["accounts"] = [];
  let unassignedCards: SpendablePerDay["unassignedCards"] = [];
  let shownIds: string[] = [];
  const byDate = new Map<string, Map<string, number>>();
  const keepRows = (series: { id: string; rows: SpendableDay[] }[]) => {
    for (const account of series) {
      for (const row of account.rows) {
        const date = iso(row.date);
        const day = byDate.get(date) ?? new Map<string, number>();
        day.set(account.id, row.perDayCents);
        byDate.set(date, day);
      }
    }
  };
  if (chooserIds.length > 0) {
    const [settings, spendableSeries] = await Promise.all([
      homeBlockSettingsOf(ctx),
      spendable.length >= 2 ? spendableSeriesOf(ctx, current, until) : null,
    ]);
    shownIds = dailySpendLineIds(settings, spendableIds, benefitIds);
    // The benefícios' entries are read only when one of them is shown.
    const benefitSeries = benefits.some((account) =>
      shownIds.includes(account.id),
    )
      ? benefitPerDay({
          accounts: await benefitAccountInputs(ctx, current),
          today: ctx.today,
          until,
        })
      : [];
    if (spendableSeries) {
      keepRows(spendableSeries.accounts);
      unassignedCards = spendableSeries.unassignedCards;
    }
    keepRows(benefitSeries);
    const byId = new Map(
      [...spendable, ...benefits].map((account) => [account.id, account]),
    );
    accounts = chooserIds.flatMap((id) => {
      const account = byId.get(id);
      if (!account) return [];
      return [
        {
          id: account.id,
          name: account.name,
          color: account.color,
          icon: account.icon,
          type: account.type,
          shown: shownIds.includes(account.id),
        },
      ];
    });
  }

  return {
    ...base,
    hasAccounts: true,
    rows: rows.map((row) => {
      const date = iso(row.date);
      return {
        date,
        daysLeft: row.daysLeft,
        perDayCents: row.perDayCents,
        byAccount: shownIds.map((accountId) => ({
          accountId,
          perDayCents: byDate.get(date)?.get(accountId) ?? 0,
        })),
      };
    }),
    accounts,
    unassignedCards,
    shortfallCents,
    balanceTodayCents:
      report.days.find((day) => day.date === iso(ctx.today))?.projectedCents ??
      null,
  };
});

/** Each spendable account's days and the cards no account pays (2+ accounts). */
async function spendableSeriesOf(
  ctx: UserContext,
  current: PeriodRange,
  until: LocalDate,
): Promise<{
  accounts: { id: string; rows: SpendableDay[] }[];
  unassignedCards: SpendablePerDay["unassignedCards"];
}> {
  const [inputs, all] = await Promise.all([
    spendableAccountInputs(ctx, current),
    accountsOf(ctx),
  ]);
  const byAccount = spendablePerDayByAccount({
    ...inputs,
    today: ctx.today,
    until,
  });
  const names = new Map(all.map((account) => [account.id, account.name]));
  return {
    accounts: byAccount.accounts,
    unassignedCards: byAccount.unassignedCardIds.map((id) => ({
      id,
      name: names.get(id) ?? "",
    })),
  };
}

/**
 * What each benefício's line takes from the ledger (doc 03 §12): its balance,
 * its paid entries from today on and its own pending entries (a transfer to
 * any other account moves money like an expense or an income). No invoice:
 * a benefício never pays one.
 */
async function benefitAccountInputs(
  ctx: UserContext,
  current: PeriodRange,
): Promise<SpendableAccountInput[]> {
  const [benefits, pending, paid] = await Promise.all([
    benefitAccountsOf(ctx),
    pendingUntil(ctx, current.end),
    benefitPaidByAccountDaySince(ctx, current.start),
  ]);
  return benefits.map((account) => ({
    id: account.id,
    balanceCents: account.balanceCents,
    paidFromToday: paid
      .filter((row) => row.accountId === account.id && row.day >= ctx.todayIso)
      .map((row) => ({
        amountCents: row.totalCents,
        occurredOn: parse(row.day),
      })),
    pending: liquidPendingFlows(pending, new Set([account.id])).map(
      (flow) => flow.entry,
    ),
  }));
}

/**
 * What the per-account Quanto dá para gastar takes from the ledger (doc 03
 * §12), by the rules of the total (`cashFlowReport`): each spendable
 * account's balance, its paid entries from today on and its own pending
 * entries (a transfer to another spendable account leaves one and enters the
 * other); each invoice with its scheduled payments (the card leg points at
 * the invoice, the other leg says where the money leaves from); and who pays
 * each card's invoice otherwise (`invoicePayer`). Reads only what the
 * request already shares.
 */
export async function spendableAccountInputs(
  ctx: UserContext,
  current: PeriodRange,
): Promise<{
  accounts: SpendableAccountInput[];
  invoices: InvoiceToAttribute[];
  payerByCard: Map<string, string | null>;
}> {
  const [spendable, pending, { cards, invoicesByCard }, paid, lastPayers] =
    await Promise.all([
      spendableAccountsOf(ctx),
      pendingUntil(ctx, current.end),
      cardInvoicesOf(ctx),
      paidByAccountDaySince(ctx, current.start),
      invoicePayersOf(ctx),
    ]);
  const spendableIds = new Set(spendable.map((account) => account.id));

  const accounts = spendable.map((account) => ({
    id: account.id,
    balanceCents: account.balanceCents,
    paidFromToday: paid
      .filter((row) => row.accountId === account.id && row.day >= ctx.todayIso)
      .map((row) => ({
        amountCents: row.totalCents,
        occurredOn: parse(row.day),
      })),
    pending: liquidPendingFlows(pending, new Set([account.id])).map(
      (flow) => flow.entry,
    ),
  }));

  // Scheduled invoice payments by invoice: the card leg names the invoice,
  // the other leg the account the money leaves from.
  const cardIds = new Set(cards.map((card) => card.id));
  const scheduled = new Map<
    string,
    { fromAccountId: string; amountCents: number; occurredOn: string }[]
  >();
  for (const leg of pending) {
    if (!cardIds.has(leg.accountId) || !leg.invoiceId || !leg.transferId) {
      continue;
    }
    const source = pending.find(
      (other) => other.transferId === leg.transferId && other.id !== leg.id,
    );
    if (!source) continue;
    scheduled.set(leg.invoiceId, [
      ...(scheduled.get(leg.invoiceId) ?? []),
      {
        fromAccountId: source.accountId,
        amountCents: Math.max(0, leg.amountCents),
        occurredOn: leg.occurredOn,
      },
    ]);
  }

  const invoices = cards.flatMap((card, index) =>
    (invoicesByCard[index] ?? []).map((invoice) => ({
      cardId: card.id,
      dueDate: parse(invoice.dueDate),
      totalCents: invoice.totalCents,
      paidCents: invoice.paidCents,
      scheduled: (scheduled.get(invoice.id) ?? [])
        .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn))
        .map(({ fromAccountId, amountCents }) => ({
          fromAccountId,
          amountCents,
        })),
    })),
  );

  const payerByCard = new Map(
    cards.map((card) => [
      card.id,
      invoicePayer({
        configuredId: card.card?.paymentAccountId,
        lastPaidFromId: lastPayers.get(card.id),
        spendableIds,
      }),
    ]),
  );
  return { accounts, invoices, payerByCard };
}

export type AccountsStrip = {
  accounts: AccountListItem[];
  /** Per card id: total of the invoice a purchase made today goes to. */
  currentInvoiceCents: Record<string, number>;
};

/** Contas: every account and, for each card, the invoice open today. */
export async function getAccountsStrip(
  ctx: UserContext,
): Promise<AccountsStrip> {
  const [accounts, { cards, invoicesByCard }] = await Promise.all([
    accountsOf(ctx),
    cardInvoicesOf(ctx),
  ]);
  const currentInvoiceCents: Record<string, number> = {};
  cards.forEach((card, index) => {
    if (!card.card) return;
    const month = isoMonth(invoiceFor(ctx.today, card.card).referenceMonth);
    const invoice = invoicesByCard[index]?.find(
      (item) => item.referenceMonth === month,
    );
    currentInvoiceCents[card.id] = invoice?.totalCents ?? 0;
  });
  return { accounts, currentInvoiceCents };
}

/** Net change of the spendable accounts (no cards or caixinhas) since the period started, up to today. */
async function monthChangeCents(
  ctx: UserContext,
  range: PeriodRange,
  accountIds: string[],
): Promise<number> {
  if (accountIds.length === 0) return 0;
  const until = ctx.todayIso < range.end ? ctx.todayIso : range.end;
  if (until < range.start) return 0;
  const [row] = await db
    .select({
      total: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`.mapWith(
        Number,
      ),
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.status, "paid"),
        inArray(transactions.accountId, accountIds),
        between(transactions.occurredOn, range.start, until),
      ),
    );
  return row?.total ?? 0;
}

/**
 * One observation for the Início (doc 03 §12): spending of a category so far
 * in the period vs. the average of the 3 previous periods up to the same day,
 * each clamped to its period's end (`categorySpendingTrend`).
 */
export async function categoryInsight(
  ctx: UserContext,
  range: PeriodRange,
): Promise<Insight | null> {
  if (!range.isCurrent) return null;
  const trend = await categorySpendingTrend(ctx, range);
  // From the 4th day: three full days behind today.
  if (!trend || trend.windows.elapsedDays < 4) return null;

  let best: Insight | null = null;
  let bestDiff = 0;
  for (const row of trend.rows) {
    const change = categoryTrend(row.currentCents, row.historyCents);
    if (!change) continue;
    const { diffCents: diff, ratio } = change;
    const positive = ratio <= -0.2 && -diff >= 5_000;
    const attention = ratio >= 0.25 && diff >= 8_000;
    if (!positive && !attention) continue;
    if (Math.abs(diff) <= bestDiff) continue;
    bestDiff = Math.abs(diff);
    const pct = Math.round(Math.abs(ratio) * 100);
    best = {
      key: `category:${row.categoryId}:${range.month}`,
      tone: positive ? "positive" : "attention",
      categoryId: row.categoryId,
      categoryName: row.name,
      changeRatio: ratio,
      text: positive
        ? `Até hoje, você gastou ${pct}% menos com ${row.name} do que a média dos últimos 3 meses.`
        : `${row.name} está ${pct}% acima do seu normal para esta altura do mês.`,
    };
  }
  return best;
}

/** Maiores gastos da semana: how many the block shows. */
export const TOP_EXPENSES_LIMIT = 3;

/** The last 7 days up to and including today, `YYYY-MM-DD`. */
export function topExpensesWindow(
  todayIso: string,
  days = 7,
): { start: string; end: string } {
  return { start: iso(addDays(parse(todayIso), -(days - 1))), end: todayIso };
}

export type TopExpense = {
  id: string;
  description: string;
  /** Negative: an outflow. */
  amountCents: number;
  occurredOn: string;
  accountId: string;
  accountName: string;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  installment: { number: number; count: number } | null;
  recurring: boolean;
};

/**
 * Maior gasto da semana (doc 02 §6.3): the biggest paid expenses of the last
 * 7 days, today included, whatever month the Início shows (`?mes=`). Card
 * purchases and installments (the installment's value) and recurrences count;
 * transfers (the invoice payment included), adjustments, income, pending and
 * deleted rows do not. A group's expense counts for what it cost the person,
 * in full: nothing of the shared tables is read. `window` replaces the last 7
 * days (the Retrospectiva asks for a whole closed month).
 */
export async function biggestExpenses(
  ctx: UserContext,
  limit = TOP_EXPENSES_LIMIT,
  window: { start: string; end: string } = topExpensesWindow(ctx.todayIso),
): Promise<TopExpense[]> {
  const { start, end } = window;
  const rows = await db
    .select({
      id: transactions.id,
      description: transactions.description,
      amountCents: transactions.amountCents,
      occurredOn: transactions.occurredOn,
      accountId: transactions.accountId,
      accountName: finAccounts.name,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      installmentNumber: transactions.installmentNumber,
      installmentCount: installmentPlans.count,
      recurrenceId: transactions.recurrenceId,
    })
    .from(transactions)
    .innerJoin(finAccounts, eq(finAccounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(
      installmentPlans,
      eq(installmentPlans.id, transactions.installmentPlanId),
    )
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.kind, "expense"),
        eq(transactions.status, "paid"),
        lt(transactions.amountCents, 0),
        between(transactions.occurredOn, start, end),
      ),
    )
    .orderBy(
      asc(transactions.amountCents),
      desc(transactions.occurredOn),
      desc(transactions.createdAt),
      desc(transactions.id),
    )
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    description: row.description,
    amountCents: row.amountCents,
    occurredOn: row.occurredOn,
    accountId: row.accountId,
    accountName: row.accountName,
    categoryName: row.categoryName,
    categoryIcon: row.categoryIcon,
    categoryColor: row.categoryColor,
    installment:
      row.installmentNumber !== null && row.installmentCount !== null
        ? { number: row.installmentNumber, count: row.installmentCount }
        : null,
    recurring: row.recurrenceId !== null,
  }));
}

/** Parcelas a terminar: how many purchases the block lists. */
export const INSTALLMENTS_ENDING_LIMIT = 3;

export type InstallmentsEnding = InstallmentsSummary;

/**
 * Parcelas a terminar (doc 02 §6.3): the purchases in installments that still
 * have a pending installment, from the pending rows themselves (the plan does
 * not follow paid, edited or deleted installments). Whatever month the Início
 * shows (`?mes=`); overdue pending ones count. Installments of a group's
 * expense are the person's own rows: nothing of the shared tables is read.
 */
export async function installmentsEnding(
  ctx: UserContext,
  limit = INSTALLMENTS_ENDING_LIMIT,
): Promise<InstallmentsEnding> {
  const rows = await db
    .select({
      planId: transactions.installmentPlanId,
      description: transactions.description,
      count: installmentPlans.count,
      accountId: transactions.accountId,
      accountName: finAccounts.name,
      number: transactions.installmentNumber,
      amountCents: transactions.amountCents,
      occurredOn: transactions.occurredOn,
    })
    .from(transactions)
    .innerJoin(
      installmentPlans,
      and(
        eq(installmentPlans.id, transactions.installmentPlanId),
        eq(installmentPlans.userId, ctx.userId),
      ),
    )
    .innerJoin(finAccounts, eq(finAccounts.id, transactions.accountId))
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.kind, "expense"),
        eq(transactions.status, "pending"),
        isNotNull(transactions.installmentPlanId),
        isNotNull(transactions.installmentNumber),
        lt(transactions.amountCents, 0),
      ),
    );
  const installments: InstallmentRow[] = [];
  for (const row of rows) {
    if (row.planId === null || row.number === null) continue;
    installments.push({ ...row, planId: row.planId, number: row.number });
  }
  return summarizeInstallmentPlans(installments, limit);
}
