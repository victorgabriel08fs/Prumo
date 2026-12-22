// Tipo de gasto (doc 03 §16): whether a spending is an installment, fixed or
// variable. The one rule, in SQL, for the reports, the statement, the mood
// and Economizar; there is no copy of it in TypeScript.
//
// In order: installment → the entry's own correction → the name's (entries
// without a recurrence only) → the series' → the structure (part of a
// recurrence is fixed, the rest variable).
import { and, eq, isNull, type SQL, sql } from "drizzle-orm";
import {
  type ExpenseTypeChoice,
  expenseTypeRules,
  recurrences,
  transactions,
} from "@/server/db/schema";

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
