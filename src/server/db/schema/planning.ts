import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { finAccounts } from "./accounts";
import { categories, tags } from "./categories";
import {
  cents,
  createdAt,
  idColumn,
  localDate,
  oneOf,
  timestamptz,
  updatedAt,
  userIdColumn,
} from "./columns";
import {
  COLOR_TOKENS,
  EXPENSE_TYPES,
  RECURRENCE_KINDS,
  type RecurrenceKind,
  recurrenceFreq,
  txnKind,
} from "./enums";
import type { GoalExpectedRate } from "./types";

/** A purchase split into 2–72 installments; each installment is a transaction. */
export const installmentPlans = pgTable(
  "installment_plans",
  {
    id: idColumn(),
    userId: userIdColumn(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => finAccounts.id),
    description: text("description").notNull(),
    totalCents: cents("total_cents").notNull(),
    count: smallint("count").notNull(),
    firstDate: localDate("first_date").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("installment_plans_total_cents_check", sql`${t.totalCents} > 0`),
    check("installment_plans_count_check", sql`${t.count} between 2 and 72`),
  ],
);

/** Repeating income or expense, materialised ahead by the daily job. */
export const recurrences = pgTable(
  "recurrences",
  {
    id: idColumn(),
    userId: userIdColumn(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => finAccounts.id),
    categoryId: uuid("category_id").references(() => categories.id),
    kind: txnKind("kind").$type<RecurrenceKind>().notNull(),
    amountCents: cents("amount_cents").notNull(),
    description: text("description").notNull(),
    freq: recurrenceFreq("freq").notNull(),
    interval: smallint("interval").notNull().default(1),
    /** 31 means the last day of the month. */
    byMonthDay: smallint("by_month_day"),
    startOn: localDate("start_on").notNull(),
    endOn: localDate("end_on"),
    /** Horizon already materialised as transactions. */
    generatedUntil: localDate("generated_until").notNull(),
    pausedAt: timestamptz("paused_at"),
    /** The person's correction of the Tipo de gasto, for the whole series. */
    expenseType: text("expense_type", { enum: EXPENSE_TYPES }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("recurrences_kind_check", oneOf(t.kind, RECURRENCE_KINDS)),
    check("recurrences_amount_cents_check", sql`${t.amountCents} <> 0`),
    check(
      "recurrences_expense_type_check",
      oneOf(t.expenseType, EXPENSE_TYPES),
    ),
    check("recurrences_interval_check", sql`${t.interval} between 1 and 12`),
    check(
      "recurrences_by_month_day_check",
      sql`${t.byMonthDay} between 1 and 31`,
    ),
  ],
);

/** Tags a recurrence copies to the occurrences the daily job creates. */
export const recurrenceTags = pgTable(
  "recurrence_tags",
  {
    recurrenceId: uuid("recurrence_id")
      .notNull()
      .references(() => recurrences.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({
      name: "recurrence_tags_pkey",
      columns: [t.recurrenceId, t.tagId],
    }),
  ],
);

/**
 * "Dispensar" of a monthly suggestion after an import: that merchant is not
 * suggested to the person again. `merchant_key` is merchantKey() of the
 * description, computed on the server.
 */
export const recurrenceDismissals = pgTable(
  "recurrence_dismissals",
  {
    userId: userIdColumn(),
    merchantKey: text("merchant_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({
      name: "recurrence_dismissals_pkey",
      columns: [t.userId, t.merchantKey],
    }),
    check(
      "recurrence_dismissals_merchant_key_check",
      sql`char_length(${t.merchantKey}) between 1 and 120`,
    ),
  ],
);

/** goals.reserve_months: how many months of the person's cost to cover. */
export const RESERVE_MONTHS = [1, 3, 6] as const;
export type ReserveMonths = (typeof RESERVE_MONTHS)[number];

export const goals = pgTable(
  "goals",
  {
    id: idColumn(),
    userId: userIdColumn(),
    name: text("name").notNull(),
    icon: text("icon").notNull(),
    color: text("color", { enum: COLOR_TOKENS }).notNull(),
    targetCents: cents("target_cents").notNull(),
    targetDate: localDate("target_date"),
    accountId: uuid("account_id").references(() => finAccounts.id, {
      onDelete: "set null",
    }),
    initialCents: cents("initial_cents").notNull().default(0),
    monthlyPlanCents: cents("monthly_plan_cents"),
    expectedRate: jsonb("expected_rate").$type<GoalExpectedRate>(),
    /** The emergency reserve and its target in months; null: a common goal. */
    reserveMonths: smallint("reserve_months").$type<ReserveMonths>(),
    achievedAt: timestamptz("achieved_at"),
    archivedAt: timestamptz("archived_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("goals_target_cents_check", sql`${t.targetCents} > 0`),
    check("goals_reserve_months_check", sql`${t.reserveMonths} in (1, 3, 6)`),
    // One reserve per person.
    uniqueIndex("goals_user_reserve_key")
      .on(t.userId)
      .where(sql`${t.reserveMonths} is not null and ${t.archivedAt} is null`),
    // Target of personal_goals' composite foreign key (NO ACTION): goals are
    // never deleted, only archived. If a DELETE ever comes, clear
    // personal_goals.financial_goal_id in the same transaction first.
    unique("goals_id_user_id_key").on(t.id, t.userId),
  ],
);

/** Monthly limit per category; `month` is the first day of the financial month. */
export const budgets = pgTable(
  "budgets",
  {
    id: idColumn(),
    userId: userIdColumn(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    month: localDate("month").notNull(),
    amountCents: cents("amount_cents").notNull(),
    rollover: boolean("rollover").notNull().default(false),
  },
  (t) => [
    check("budgets_month_check", sql`extract(day from ${t.month}) = 1`),
    check("budgets_amount_cents_check", sql`${t.amountCents} > 0`),
    unique("budgets_user_id_category_id_month_key").on(
      t.userId,
      t.categoryId,
      t.month,
    ),
  ],
);

/**
 * "Todos com este nome" (Tipo de gasto): the type of every entry without a
 * recurrence that carries the name, past and future, imported or typed.
 * `name_key` is always computed by the database, when writing and reading
 * (DESCRIPTION_KEY in src/server/domain/expense-type.ts).
 */
export const expenseTypeRules = pgTable(
  "expense_type_rules",
  {
    userId: userIdColumn(),
    nameKey: text("name_key").notNull(),
    expenseType: text("expense_type", { enum: EXPENSE_TYPES }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({
      name: "expense_type_rules_pkey",
      columns: [t.userId, t.nameKey],
    }),
    check(
      "expense_type_rules_expense_type_check",
      oneOf(t.expenseType, EXPENSE_TYPES),
    ),
  ],
);

/**
 * The latest limit applied to a main category in Economizar (doc 03 §16), one
 * per category: applying again replaces it, never adds up.
 */
export const savingCommitments = pgTable(
  "saving_commitments",
  {
    id: idColumn(),
    userId: userIdColumn(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    /** First day of the financial month whose budget it set. */
    month: localDate("month").notNull(),
    /** Variable spending the limit is measured from. */
    baselineCents: cents("baseline_cents").notNull(),
    limitCents: cents("limit_cents").notNull(),
    /** The budget written: the limit plus the month's fixed and installments. */
    budgetCents: cents("budget_cents").notNull(),
    /** The goal whose planned contribution holds `saving_cents`. */
    goalId: uuid("goal_id").references(() => goals.id, {
      onDelete: "set null",
    }),
    savingCents: cents("saving_cents").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("saving_commitments_user_id_category_id_key").on(
      t.userId,
      t.categoryId,
    ),
    check(
      "saving_commitments_month_check",
      sql`extract(day from ${t.month}) = 1`,
    ),
    check(
      "saving_commitments_amounts_check",
      sql`${t.baselineCents} >= 0 and ${t.limitCents} > 0 and ${t.budgetCents} > 0 and ${t.savingCents} >= 0`,
    ),
  ],
);
