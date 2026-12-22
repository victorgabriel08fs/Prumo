"use server";

// Tipo de gasto and Economizar (doc 03 §16, doc 01 §7.2).
import { refresh } from "next/cache";
import { z } from "zod";
import { EXPENSE_TYPES, RESERVE_MONTHS } from "@/server/db/schema";
import { getUserContext } from "@/server/domain/context";
import {
  restoreExpenseType,
  setExpenseType,
} from "@/server/domain/expense-type";
import { setReserveReminder } from "@/server/domain/preferences";
import { clearReserve, saveReserve } from "@/server/domain/reserve";
import { applySavingLimit, undoSavingLimit } from "@/server/domain/savings";
import { authAction, flaggedAction } from "@/server/safe-action";
import { NOTIFICATIONS_OFF } from "./notifications-flag";
import { amountCents, idSchema, yearMonth } from "./schemas";

const expenseType = z.enum(EXPENSE_TYPES).nullable();

/** "Tipo de gasto" of the entry's detail; `type: null` goes back to automatic. */
export const setExpenseTypeAction = authAction
  .inputSchema(
    z.object({
      transactionId: idSchema,
      type: expenseType,
      scope: z.enum(["entry", "name", "series"]),
    }),
  )
  .action(
    async ({ parsedInput: { transactionId, ...choice }, ctx: { user } }) => {
      const result = await setExpenseType(
        await getUserContext(user.id),
        transactionId,
        choice,
      );
      refresh();
      return result;
    },
  );

/** "Desfazer" of setExpenseTypeAction, with the `undo` it returned. */
export const restoreExpenseTypeAction = authAction
  .inputSchema(
    z.discriminatedUnion("scope", [
      z.object({
        scope: z.literal("entry"),
        transactionId: idSchema,
        entryType: expenseType,
      }),
      z.object({
        scope: z.literal("name"),
        transactionId: idSchema,
        entryType: expenseType,
        // A description has up to 120 characters; unaccent may lengthen it.
        nameKey: z.string().max(500),
        nameType: expenseType,
      }),
      z.object({
        scope: z.literal("series"),
        recurrenceId: idSchema,
        seriesType: expenseType,
      }),
    ]),
  )
  .action(async ({ parsedInput, ctx: { user } }) => {
    await restoreExpenseType(await getUserContext(user.id), parsedInput);
    refresh();
  });

// Economizar ------------------------------------------------------------------

/** An amount that may be 0. */
const cents = z
  .number({ error: "Informe um valor." })
  .int({ error: "Valor inválido." })
  .min(0, { error: "Valor inválido." })
  .max(99_999_999_999, { error: "Valor alto demais." });

/** "Aplicar em {mês}": the server recalculates everything but the limit. */
export const applySavingLimitAction = authAction
  .inputSchema(z.object({ categoryId: idSchema, limitCents: amountCents }))
  .action(async ({ parsedInput, ctx: { user } }) => {
    const result = await applySavingLimit(
      await getUserContext(user.id),
      parsedInput,
    );
    refresh();
    return result;
  });

/** "Desfazer" of applySavingLimitAction, with the `undo` it returned. */
export const undoSavingLimitAction = authAction
  .inputSchema(
    z.object({
      categoryId: idSchema,
      month: yearMonth,
      before: z.object({
        budgetCents: amountCents.nullable(),
        monthlyPlanCents: cents.nullable(),
        commitment: z
          .object({
            month: yearMonth,
            baselineCents: cents,
            limitCents: amountCents,
            budgetCents: amountCents,
            goalId: idSchema.nullable(),
            savingCents: cents,
          })
          .nullable(),
      }),
      after: z.object({
        budgetCents: amountCents,
        limitCents: amountCents,
        goalId: idSchema.nullable(),
        monthlyPlanCents: cents.nullable(),
      }),
    }),
  )
  .action(async ({ parsedInput, ctx: { user } }) => {
    await undoSavingLimit(await getUserContext(user.id), parsedInput);
    refresh();
  });

const reserveBase = z.object({
  months: z.literal(RESERVE_MONTHS, { error: "Escolha 1, 3 ou 6 meses." }),
  monthlyPlanCents: cents,
  monthlyCostCents: amountCents.optional(),
});

/** Creates the reserve, marks a goal as it or adjusts it. */
export const saveReserveAction = authAction
  .inputSchema(
    z.union([
      reserveBase.extend({ goalId: idSchema }),
      reserveBase.extend({
        goalId: z.null(),
        accountId: idSchema.nullable(),
        savedCents: cents,
      }),
    ]),
  )
  .action(async ({ parsedInput, ctx: { user } }) => {
    const result = await saveReserve(
      await getUserContext(user.id),
      parsedInput,
    );
    refresh();
    return result;
  });

/** "Deixar de usar como reserva". */
export const clearReserveAction = authAction.action(
  async ({ ctx: { user } }) => {
    await clearReserve(await getUserContext(user.id));
    refresh();
  },
);

/**
 * "Lembrar no dia do salário", beside the reserve. The notices only go out
 * with notificacoes_push, so the switch needs it too.
 */
export const setReserveReminderAction = flaggedAction(
  "notificacoes_push",
  NOTIFICATIONS_OFF,
)
  .inputSchema(z.object({ enabled: z.boolean() }))
  .action(async ({ parsedInput: { enabled }, ctx: { user } }) => {
    await setReserveReminder(user.id, enabled);
    refresh();
  });
