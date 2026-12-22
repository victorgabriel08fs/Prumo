// Tipo de gasto (doc 03 §16): whether a spending is an installment, fixed or
// variable. The one rule, in SQL, for the reports, the statement, the mood
// and Economizar; there is no copy of it in TypeScript.
//
// In order: installment → the entry's own correction → the name's (entries
// without a recurrence only) → the series' → the structure (part of a
// recurrence is fixed, the rest variable).
import { and, eq, isNull, type SQL, sql } from "drizzle-orm";
import { db, type Executor } from "@/server/db/client";
import {
  type ExpenseTypeChoice,
  expenseTypeRules,
  recurrences,
  transactions,
} from "@/server/db/schema";
import type { UserContext } from "./context";
import { DomainError, notFound } from "./errors";
import { lockPerson } from "./person-lock";

export type ExpenseType = "installment" | ExpenseTypeChoice;

/**
 * What decided the type, when it was the person: this entry, every entry with
 * the name, or the whole series. Null: automatic.
 */
export type ExpenseTypeSource = "entry" | "name" | "series" | null;

/**
 * The name of an entry as the rules store it (expense_type_rules.name_key):
 * no case, accents or outer spaces. Only the database computes it.
 */
export const DESCRIPTION_KEY = sql<string>`f_unaccent(lower(btrim(${transactions.description})))`;

/**
 * LEFT JOIN conditions EXPENSE_TYPE and EXPENSE_TYPE_SOURCE need, both on the
 * transaction's own person. Each matches at most one row (primary keys), so
 * they never repeat a transaction.
 *
 *   .leftJoin(recurrences, SERIES_JOIN)
 *   .leftJoin(expenseTypeRules, NAME_RULE_JOIN)
 */
export const SERIES_JOIN = and(
  eq(recurrences.id, transactions.recurrenceId),
  eq(recurrences.userId, transactions.userId),
) as SQL;
export const NAME_RULE_JOIN = and(
  eq(expenseTypeRules.userId, transactions.userId),
  eq(expenseTypeRules.nameKey, DESCRIPTION_KEY),
  isNull(transactions.recurrenceId),
) as SQL;

/** The type of an expense; it says nothing about the other kinds. */
export const EXPENSE_TYPE = sql<ExpenseType>`case
  when ${transactions.installmentPlanId} is not null then 'installment'
  else coalesce(
    ${transactions.expenseType},
    ${expenseTypeRules.expenseType},
    ${recurrences.expenseType},
    case when ${transactions.recurrenceId} is not null then 'fixed' else 'variable' end
  )
end`;

export const EXPENSE_TYPE_SOURCE = sql<ExpenseTypeSource>`case
  when ${transactions.installmentPlanId} is not null then null
  when ${transactions.expenseType} is not null then 'entry'
  when ${expenseTypeRules.expenseType} is not null then 'name'
  when ${recurrences.expenseType} is not null then 'series'
end`;

// Correcting by hand -----------------------------------------------------------

/**
 * How far a correction reaches: "entry" ("Só este lançamento") and "name"
 * ("Todos com este nome") for an entry without a recurrence, "series"
 * ("Todos desta repetição") for one that has it.
 */
export type ExpenseTypeScope = "entry" | "name" | "series";

/** What a correction replaced, for "Desfazer" (restoreExpenseType). */
export type ExpenseTypeUndo =
  | {
      scope: "entry";
      transactionId: string;
      entryType: ExpenseTypeChoice | null;
    }
  | {
      scope: "name";
      transactionId: string;
      entryType: ExpenseTypeChoice | null;
      nameKey: string;
      nameType: ExpenseTypeChoice | null;
    }
  | {
      scope: "series";
      recurrenceId: string;
      seriesType: ExpenseTypeChoice | null;
    };

/** Writes (or, with null, deletes) the rule of a name of the person. */
async function writeNameRule(
  tx: Executor,
  userId: string,
  nameKey: string,
  type: ExpenseTypeChoice | null,
) {
  if (type === null) {
    await tx
      .delete(expenseTypeRules)
      .where(
        and(
          eq(expenseTypeRules.userId, userId),
          eq(expenseTypeRules.nameKey, nameKey),
        ),
      );
    return;
  }
  await tx
    .insert(expenseTypeRules)
    .values({ userId, nameKey, expenseType: type })
    .onConflictDoUpdate({
      target: [expenseTypeRules.userId, expenseTypeRules.nameKey],
      set: { expenseType: type, updatedAt: new Date() },
    });
}

/**
 * "Tipo de gasto" of the entry's detail. `type: null` is "Voltar ao
 * automático" for that scope. "name" also clears the entry's own correction,
 * which would otherwise win over the rule. An installment is never corrected.
 * Returns the type the entry has now and what "Desfazer" needs.
 */
export async function setExpenseType(
  ctx: UserContext,
  transactionId: string,
  { type, scope }: { type: ExpenseTypeChoice | null; scope: ExpenseTypeScope },
): Promise<{ expenseType: ExpenseType; undo: ExpenseTypeUndo }> {
  return db.transaction(async (tx) => {
    // One correction at a time, so what comes back in `undo` is what it replaced.
    await lockPerson(ctx, tx);
    const mine = and(
      eq(transactions.id, transactionId),
      eq(transactions.userId, ctx.userId),
      isNull(transactions.deletedAt),
    );
    const [row] = await tx
      .select({
        kind: transactions.kind,
        installmentPlanId: transactions.installmentPlanId,
        recurrenceId: recurrences.id,
        entryType: transactions.expenseType,
        seriesType: recurrences.expenseType,
        nameKey: DESCRIPTION_KEY,
        nameType: expenseTypeRules.expenseType,
      })
      .from(transactions)
      .leftJoin(recurrences, SERIES_JOIN)
      .leftJoin(expenseTypeRules, NAME_RULE_JOIN)
      .where(mine)
      .limit(1);
    if (!row) throw notFound("Lançamento");
    if (row.kind !== "expense") {
      throw new DomainError("Só despesas têm tipo de gasto.");
    }
    if (row.installmentPlanId !== null) {
      throw new DomainError("Uma parcela é sempre uma parcela.");
    }
    if ((row.recurrenceId !== null) !== (scope === "series")) {
      throw new DomainError(
        row.recurrenceId !== null
          ? "Este lançamento se repete: o tipo vale para toda a repetição."
          : "Este lançamento não se repete.",
      );
    }

    let undo: ExpenseTypeUndo;
    if (row.recurrenceId !== null) {
      undo = {
        scope: "series",
        recurrenceId: row.recurrenceId,
        seriesType: row.seriesType,
      };
      await tx
        .update(recurrences)
        .set({ expenseType: type })
        .where(
          and(
            eq(recurrences.id, row.recurrenceId),
            eq(recurrences.userId, ctx.userId),
          ),
        );
    } else {
      const byName = scope === "name";
      undo = byName
        ? {
            scope: "name",
            transactionId,
            entryType: row.entryType,
            nameKey: row.nameKey,
            nameType: row.nameType,
          }
        : { scope: "entry", transactionId, entryType: row.entryType };
      if (byName) await writeNameRule(tx, ctx.userId, row.nameKey, type);
      await tx
        .update(transactions)
        .set({ expenseType: byName ? null : type })
        .where(mine);
    }

    const [now] = await tx
      .select({ expenseType: EXPENSE_TYPE })
      .from(transactions)
      .leftJoin(recurrences, SERIES_JOIN)
      .leftJoin(expenseTypeRules, NAME_RULE_JOIN)
      .where(mine);
    if (!now) throw notFound("Lançamento");
    return { expenseType: now.expenseType, undo };
  });
}

/**
 * "Desfazer" of a correction: writes back what it replaced. Everything in
 * `undo` came from the client, so each id is matched with the person's own.
 */
export async function restoreExpenseType(
  ctx: UserContext,
  undo: ExpenseTypeUndo,
): Promise<void> {
  await db.transaction(async (tx) => {
    await lockPerson(ctx, tx);
    if (undo.scope === "series") {
      const restored = await tx
        .update(recurrences)
        .set({ expenseType: undo.seriesType })
        .where(
          and(
            eq(recurrences.id, undo.recurrenceId),
            eq(recurrences.userId, ctx.userId),
            eq(recurrences.kind, "expense"),
          ),
        )
        .returning({ id: recurrences.id });
      if (restored.length === 0) throw notFound("Recorrência");
      return;
    }
    const restored = await tx
      .update(transactions)
      .set({ expenseType: undo.entryType })
      .where(
        and(
          eq(transactions.id, undo.transactionId),
          eq(transactions.userId, ctx.userId),
          eq(transactions.kind, "expense"),
          isNull(transactions.installmentPlanId),
          isNull(transactions.recurrenceId),
        ),
      )
      .returning({ id: transactions.id });
    if (restored.length === 0) throw notFound("Lançamento");
    if (undo.scope === "name") {
      await writeNameRule(tx, ctx.userId, undo.nameKey, undo.nameType);
    }
  });
}
