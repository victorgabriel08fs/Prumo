// "Isso parece mensal" (doc 02 §6.13): after an import, offers to schedule the
// expenses that came every month. The rule is pure (src/lib/import/
// monthly-suggest); this module reads the ledger, creates the recurrence
// around the entry already imported and takes it back.
import { and, asc, between, eq, gte, isNotNull, isNull } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import {
  addDays,
  daysBetween,
  invoiceFor,
  iso,
  maxDate,
  occurrencesBetween,
  parse,
} from "@/lib/finance";
import { addDaysIso } from "@/lib/import/date";
import {
  detectMonthly,
  MONTHLY_LOOKBACK_DAYS,
  type MonthlyMatch,
  monthlyKey,
} from "@/lib/import/monthly-suggest";
import { db, type Executor } from "@/server/db/client";
import {
  finAccounts,
  recurrenceDismissals,
  recurrences,
  transactions,
} from "@/server/db/schema";
import { requireAccount } from "./accounts";
import { ensureInvoice } from "./cards";
import type { UserContext } from "./context";
import { DomainError, notFound } from "./errors";
import { lockPerson } from "./person-lock";
import {
  replaceRecurrenceTags,
  replaceTransactionTags,
  transactionTagIds,
} from "./tags";
import { RECURRENCE_HORIZON_DAYS } from "./transactions";

/** "Desfazer" of a created suggestion: the toast's, not a way to delete it. */
const UNDO_SUGGESTION_MS = 10 * 60 * 1000;
/** An entry of the same merchant this close already is that month's bill. */
const SAME_BILL_DAYS = 3;
/**
 * The first scheduled day is at least this far from the imported entry: one
 * that came a few days off its usual day is not charged twice.
 */
const MIN_DAYS_TO_NEXT = 15;

const NO_LONGER_VALID = "Esta sugestão não vale mais.";

export type MonthlySuggestion = {
  transactionId: string;
  description: string;
  /** Positive cents. */
  amountCents: number;
  /** Day of the month; 31 is the last day of any month. */
  day: number;
  accountName: string;
};

/** Runs the rule over the recent ledger of one of the person's accounts. */
async function detect(
  executor: Executor,
  ctx: UserContext,
  accountId: string,
  importedIds: ReadonlySet<string>,
): Promise<MonthlyMatch[]> {
  const entries = await executor
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      occurredOn: transactions.occurredOn,
      amountCents: transactions.amountCents,
      description: transactions.description,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        eq(transactions.accountId, accountId),
        eq(transactions.kind, "expense"),
        eq(transactions.status, "paid"),
        isNull(transactions.deletedAt),
        isNull(transactions.recurrenceId),
        isNull(transactions.installmentPlanId),
        isNull(transactions.transferId),
        isNull(transactions.goalId),
        between(
          transactions.occurredOn,
          addDaysIso(ctx.todayIso, -MONTHLY_LOOKBACK_DAYS),
          ctx.todayIso,
        ),
      ),
    );
  const rules = await executor
    .select({
      accountId: recurrences.accountId,
      description: recurrences.description,
      amountCents: recurrences.amountCents,
      freq: recurrences.freq,
      interval: recurrences.interval,
      byMonthDay: recurrences.byMonthDay,
      startOn: recurrences.startOn,
      endOn: recurrences.endOn,
      pausedAt: recurrences.pausedAt,
    })
    .from(recurrences)
    .where(
      and(eq(recurrences.userId, ctx.userId), eq(recurrences.kind, "expense")),
    );
  const dismissed = await executor
    .select({ key: recurrenceDismissals.merchantKey })
    .from(recurrenceDismissals)
    .where(eq(recurrenceDismissals.userId, ctx.userId));
  return detectMonthly({
    entries,
    importedIds,
    recurrences: rules.map(({ pausedAt, ...rule }) => ({
      ...rule,
      paused: pausedAt !== null,
    })),
    dismissed: new Set(dismissed.map((row) => row.key)),
    today: ctx.todayIso,
  });
}

/** What this import brought that looks monthly, largest first. Read-only. */
export async function monthlySuggestions(
  ctx: UserContext,
  importId: string,
): Promise<MonthlySuggestion[]> {
  const imported = await db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      accountName: finAccounts.name,
    })
    .from(transactions)
    .innerJoin(finAccounts, eq(finAccounts.id, transactions.accountId))
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        eq(transactions.importId, importId),
        isNull(transactions.deletedAt),
      ),
    );
  // An import goes into one account.
  const [first] = imported;
  if (!first) return [];
  const matches = await detect(
    db,
    ctx,
    first.accountId,
    new Set(imported.map((row) => row.id)),
  );
  return matches.map(({ entry, day }) => ({
    transactionId: entry.id,
    description: entry.description,
    amountCents: Math.abs(entry.amountCents),
    day,
    accountName: first.accountName,
  }));
}

/**
 * "Repetir todo mês": a monthly recurrence like the imported entry, which
 * becomes its first occurrence. Only days after today are created, all
 * pending: what the bank has not shown yet up to today is not invented. The
 * daily job goes on from `generatedUntil`. A second call returns the same one.
 */
export async function createFromSuggestion(
  ctx: UserContext,
  transactionId: string,
): Promise<{ recurrenceId: string }> {
  return db.transaction(async (tx) => {
    await lockPerson(ctx, tx);
    const [last] = await tx
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.id, transactionId),
          eq(transactions.userId, ctx.userId),
          isNull(transactions.deletedAt),
        ),
      )
      .limit(1)
      .for("update");
    if (!last) throw notFound("Lançamento");
    if (last.recurrenceId) return { recurrenceId: last.recurrenceId };
    const [match] = last.importId
      ? await detect(tx, ctx, last.accountId, new Set([last.id]))
      : [];
    if (!match) throw new DomainError(NO_LONGER_VALID);

    const account = await requireAccount(tx, ctx.userId, last.accountId);
    const tagIds = [...(await transactionTagIds(tx, last.id))];
    const recurrenceId = uuidv7();
    const horizon = addDays(ctx.today, RECURRENCE_HORIZON_DAYS);
    await tx.insert(recurrences).values({
      id: recurrenceId,
      userId: ctx.userId,
      accountId: account.id,
      categoryId: last.categoryId,
      kind: "expense",
      amountCents: last.amountCents,
      description: last.description,
      freq: "monthly",
      interval: 1,
      byMonthDay: match.day,
      startOn: last.occurredOn,
      generatedUntil: iso(horizon),
    });
    await replaceRecurrenceTags(tx, recurrenceId, tagIds);
    await tx
      .update(transactions)
      .set({ recurrenceId })
      .where(eq(transactions.id, last.id));

    const start = parse(last.occurredOn);
    const from = maxDate(
      addDays(ctx.today, 1),
      addDays(start, MIN_DAYS_TO_NEXT),
    );
    const key = monthlyKey(last.description);
    const known = (
      await tx
        .select({
          occurredOn: transactions.occurredOn,
          description: transactions.description,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, ctx.userId),
            eq(transactions.accountId, account.id),
            isNull(transactions.deletedAt),
            gte(transactions.occurredOn, iso(addDays(from, -SAME_BILL_DAYS))),
          ),
        )
    ).filter((entry) => monthlyKey(entry.description) === key);
    const rows: (typeof transactions.$inferInsert)[] = [];
    for (const date of occurrencesBetween(
      { freq: "monthly", interval: 1, start, byMonthDay: match.day },
      from,
      horizon,
    )) {
      const taken = known.some(
        (entry) =>
          Math.abs(daysBetween(parse(entry.occurredOn), date)) <=
          SAME_BILL_DAYS,
      );
      if (taken) continue;
      rows.push({
        id: uuidv7(),
        userId: ctx.userId,
        accountId: account.id,
        categoryId: last.categoryId,
        kind: "expense",
        status: "pending",
        amountCents: last.amountCents,
        description: last.description,
        occurredOn: iso(date),
        recurrenceId,
        invoiceId: account.cycle
          ? await ensureInvoice(
              tx,
              ctx.userId,
              account.id,
              invoiceFor(date, account.cycle),
            )
          : null,
      });
    }
    if (rows.length > 0) {
      await tx.insert(transactions).values(rows);
      await replaceTransactionTags(
        tx,
        rows.map((row) => row.id as string),
        tagIds,
      );
    }
    return { recurrenceId };
  });
}

/**
 * Takes a suggested recurrence back for good: the occurrences created for it
 * that are still pending go with it, and the foreign key frees the imported
 * entry and whatever was paid since. Entries are locked in id order before
 * the recurrence, like everywhere else.
 */
export async function removeSuggested(
  tx: Executor,
  userId: string,
  recurrenceId: string,
): Promise<void> {
  await tx
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.recurrenceId, recurrenceId),
      ),
    )
    .orderBy(asc(transactions.id))
    .for("update");
  const mine = and(
    eq(recurrences.id, recurrenceId),
    eq(recurrences.userId, userId),
  );
  // Waits for the daily job, whose new occurrences the delete below then sees.
  await tx
    .select({ id: recurrences.id })
    .from(recurrences)
    .where(mine)
    .for("update");
  await tx
    .delete(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.recurrenceId, recurrenceId),
        eq(transactions.status, "pending"),
        isNull(transactions.importId),
      ),
    );
  await tx.delete(recurrences).where(mine);
}

/** "Desfazer" of "Agendado todo mês". */
export async function undoFromSuggestion(
  ctx: UserContext,
  recurrenceId: string,
  now: number = Date.now(),
): Promise<void> {
  await db.transaction(async (tx) => {
    const [rule] = await tx
      .select({ createdAt: recurrences.createdAt })
      .from(recurrences)
      .where(
        and(
          eq(recurrences.id, recurrenceId),
          eq(recurrences.userId, ctx.userId),
        ),
      )
      .limit(1);
    if (!rule) throw notFound("Recorrência");
    // Only a suggestion ties a recurrence to an imported entry.
    const [adopted] = await tx
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, ctx.userId),
          eq(transactions.recurrenceId, recurrenceId),
          isNotNull(transactions.importId),
        ),
      )
      .limit(1);
    if (!adopted || now - rule.createdAt.getTime() > UNDO_SUGGESTION_MS) {
      throw new DomainError(
        "Não dá mais para desfazer por aqui. Exclua os próximos no Extrato.",
      );
    }
    await removeSuggested(tx, ctx.userId, recurrenceId);
  });
}

/**
 * "Dispensar" and its "Desfazer": the merchant of this entry is not suggested
 * again, in any account or import.
 */
export async function setSuggestionDismissed(
  ctx: UserContext,
  transactionId: string,
  dismissed: boolean,
): Promise<void> {
  const [entry] = await db
    .select({ description: transactions.description })
    .from(transactions)
    .where(
      and(
        eq(transactions.id, transactionId),
        eq(transactions.userId, ctx.userId),
      ),
    )
    .limit(1);
  if (!entry) throw notFound("Lançamento");
  const key = monthlyKey(entry.description);
  if (!key) throw new DomainError(NO_LONGER_VALID);
  if (dismissed) {
    await db
      .insert(recurrenceDismissals)
      .values({ userId: ctx.userId, merchantKey: key })
      .onConflictDoNothing();
    return;
  }
  await db
    .delete(recurrenceDismissals)
    .where(
      and(
        eq(recurrenceDismissals.userId, ctx.userId),
        eq(recurrenceDismissals.merchantKey, key),
      ),
    );
}
