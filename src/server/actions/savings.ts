"use server";

// Tipo de gasto and Economizar (doc 03 §16, doc 01 §7.2).
import { refresh } from "next/cache";
import { z } from "zod";
import { EXPENSE_TYPES } from "@/server/db/schema";
import { getUserContext } from "@/server/domain/context";
import {
  restoreExpenseType,
  setExpenseType,
} from "@/server/domain/expense-type";
import { authAction } from "@/server/safe-action";
import { idSchema } from "./schemas";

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
