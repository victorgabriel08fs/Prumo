"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getUserContext } from "@/server/domain/context";
import {
  createTransaction,
  createTransfer,
  deleteTransaction,
  descriptionSuggestions,
  discardCreated,
  restoreTransactions,
  setTransactionPaid,
  setTransactionsPaid,
  undoTransactionsPaid,
  updateTransaction,
} from "@/server/domain/transactions";
import { isFlagEnabled } from "@/server/flags";
import { authAction } from "@/server/safe-action";
import { amountCents, description, idSchema, isoDate, tagIds } from "./schemas";

const entrySchema = z.object({
  kind: z.enum(["expense", "income"]),
  id: idSchema.optional(),
  amountCents,
  accountId: idSchema,
  categoryId: idSchema.nullable(),
  description: description.optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  occurredOn: isoDate,
  paid: z.boolean().optional(),
  installments: z.number().int().min(1).max(72).nullable().optional(),
  recurrence: z
    .object({
      freq: z.enum(["weekly", "monthly", "yearly"]),
      interval: z.number().int().min(1).max(12).optional(),
      endOn: isoDate.nullable().optional(),
    })
    .nullable()
    .optional(),
  tagIds: tagIds.optional(),
  /** The category "Preencher" filled in (only to learn a rule). */
  suggestedCategoryId: idSchema.nullable().optional(),
});

const transferSchema = z.object({
  kind: z.literal("transfer"),
  id: idSchema.optional(),
  amountCents,
  fromAccountId: idSchema,
  toAccountId: idSchema,
  description: description.optional(),
  occurredOn: isoDate,
  paid: z.boolean().optional(),
});

/** Nova transação: despesa, receita ou transferência (doc 02 §6.5). */
export const createEntryAction = authAction
  .inputSchema(z.discriminatedUnion("kind", [entrySchema, transferSchema]))
  .action(async ({ parsedInput: input, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    if (input.kind === "transfer") {
      const { kind: _kind, ...transfer } = input;
      const result = await createTransfer(ctx, transfer);
      refresh();
      return { ids: [] as string[], transferId: result.transferId };
    }
    // Learning rules belongs to "Lançamento por texto": ignored when it is off.
    const suggestedCategoryId =
      input.suggestedCategoryId &&
      (await isFlagEnabled("lancamento_por_texto", user.id))
        ? input.suggestedCategoryId
        : null;
    const result = await createTransaction(ctx, {
      ...input,
      suggestedCategoryId,
    });
    refresh();
    return { ids: result.ids, transferId: null };
  });

export const updateTransactionAction = authAction
  .inputSchema(
    z.object({
      id: idSchema,
      patch: z.object({
        description: description.optional(),
        amountCents: amountCents.optional(),
        categoryId: idSchema.nullable().optional(),
        accountId: idSchema.optional(),
        occurredOn: isoDate.optional(),
        notes: z.string().trim().max(500).nullable().optional(),
        paid: z.boolean().optional(),
        tagIds: tagIds.optional(),
      }),
      scope: z.enum(["this", "future", "all"]).default("this"),
    }),
  )
  .action(async ({ parsedInput: { id, patch, scope }, ctx: { user } }) => {
    await updateTransaction(await getUserContext(user.id), id, patch, scope);
    refresh();
  });

export const deleteTransactionAction = authAction
  .inputSchema(
    z.object({
      id: idSchema,
      scope: z.enum(["this", "future", "all"]).default("this"),
    }),
  )
  .action(async ({ parsedInput: { id, scope }, ctx: { user } }) => {
    const ids = await deleteTransaction(
      await getUserContext(user.id),
      id,
      scope,
    );
    refresh();
    return { ids };
  });

export const restoreTransactionsAction = authAction
  .inputSchema(z.object({ ids: z.array(idSchema).min(1).max(1000) }))
  .action(async ({ parsedInput: { ids }, ctx: { user } }) => {
    await restoreTransactions(await getUserContext(user.id), ids);
    refresh();
  });

export const setPaidAction = authAction
  .inputSchema(
    z
      .object({
        id: idSchema,
        paid: z.boolean(),
        /** Paying: the day the payment happened. */
        paidOn: isoDate.optional(),
        /** Undoing: the date the entry had before it was paid. */
        restoreOccurredOn: isoDate.optional(),
      })
      .refine((input) => input.paidOn === undefined || input.paid, {
        path: ["paidOn"],
      })
      .refine((input) => input.restoreOccurredOn === undefined || !input.paid, {
        path: ["restoreOccurredOn"],
      }),
  )
  .action(async ({ parsedInput: { id, paid, ...opts }, ctx: { user } }) => {
    const result = await setTransactionPaid(
      await getUserContext(user.id),
      id,
      paid,
      opts,
    );
    refresh();
    return result;
  });

const MAX_BATCH = 200;
const batchIds = (ids: string[]) => new Set(ids).size === ids.length;
const batchLimit = `Selecione até ${MAX_BATCH} lançamentos por vez.`;

/** Marcar pago em lote (doc 02 §6.4). `paidOn` null = each on its own day. */
export const payManyAction = authAction
  .inputSchema(
    z.object({
      ids: z
        .array(idSchema)
        .min(1)
        .max(MAX_BATCH, { error: batchLimit })
        .refine(batchIds),
      paidOn: isoDate.nullable(),
    }),
  )
  .action(async ({ parsedInput: { ids, paidOn }, ctx: { user } }) => {
    const result = await setTransactionsPaid(
      await getUserContext(user.id),
      ids,
      paidOn,
    );
    refresh();
    return result;
  });

/** "Desfazer" of payManyAction: pending again, each on the date it had. */
export const undoPayManyAction = authAction
  .inputSchema(
    z.object({
      items: z
        .array(z.object({ id: idSchema, restoreOccurredOn: isoDate }))
        .min(1)
        .max(MAX_BATCH)
        .refine((items) => batchIds(items.map((item) => item.id))),
    }),
  )
  .action(async ({ parsedInput: { items }, ctx: { user } }) => {
    await undoTransactionsPaid(await getUserContext(user.id), items);
    refresh();
  });

/** Autocomplete for the description field; read-only. */
export const suggestionsAction = authAction
  .inputSchema(
    z.object({ kind: z.enum(["expense", "income"]), q: z.string().max(60) }),
  )
  .action(async ({ parsedInput: { kind, q }, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    return descriptionSuggestions(ctx, kind, q);
  });

/** "Desfazer" after creating an entry. */
export const discardCreatedAction = authAction
  .inputSchema(
    z.object({
      ids: z.array(idSchema).max(1000).optional(),
      transferId: idSchema.nullable().optional(),
    }),
  )
  .action(async ({ parsedInput, ctx: { user } }) => {
    const ids = await discardCreated(
      await getUserContext(user.id),
      parsedInput,
    );
    refresh();
    return { ids };
  });
