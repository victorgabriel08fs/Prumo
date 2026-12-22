// Statement imports (doc 02 §6.13, doc 01 RF-13) and the CSV export of the
// ledger (doc 02 §6.14, "Dados"). Parsing is pure (src/lib/import); this
// module checks ownership, compares the rows with the ledger, suggests
// categories and writes the import in one transaction.
import {
  and,
  asc,
  between,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";
import {
  type CardCycle,
  calendarYearsFor,
  type HolidayCalendar,
  holidayCalendar,
  type InvoiceDates,
  invoiceFor,
  invoicePaidOn,
  isoMonth,
  parse,
  periodContaining,
} from "@/lib/finance";
import { addDaysIso } from "@/lib/import/date";
import {
  type ExistingEntry,
  matchLikelyDuplicates,
} from "@/lib/import/duplicates";
import type { ExportRow } from "@/lib/import/export";
import { MAX_IMPORT_ROWS } from "@/lib/import/files";
import {
  areOppositeSides,
  canPairAsTransfer,
  matchOwnTransfers,
  TRANSFER_WINDOW_DAYS,
} from "@/lib/import/own-transfers";
import type { ImportFormatName, StatementRow } from "@/lib/import/statement";
import type { Suggestion } from "@/lib/import/suggest";
import { MAX_DESCRIPTION_LENGTH } from "@/lib/import/text";
import { sortTags } from "@/lib/tags/name";
import { db, type Executor } from "@/server/db/client";
import {
  type CategoryKind,
  categories,
  creditCardDetails,
  type FinAccountType,
  finAccounts,
  fuelFillUps,
  type ImportConvertedEntry,
  imports,
  installmentPlans,
  sharedExpenses,
  tags,
  transactions,
  transactionTags,
} from "@/server/db/schema";
import { requireAccount } from "./accounts";
import { ensureInvoice } from "./cards";
import { requireCategory } from "./categories";
import { loadCategorySuggester } from "./category-suggest";
import type { UserContext } from "./context";
import { DomainError, notFound } from "./errors";
import { removeSuggested } from "./monthly-suggestions";

/** "Desfazer importação" stays available this long (doc 02 §6.13). */
export const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Entries dated later than this many days ahead are refused. */
const MAX_DAYS_AHEAD = 366;
/** Rows per INSERT statement (16 parameters each, far below Postgres' limit). */
const INSERT_CHUNK = 500;

export type ImportAccount = {
  id: string;
  name: string;
  type: FinAccountType;
};

/** The account chosen for an import: the user's own and active; cards too. */
export async function importAccount(
  ctx: UserContext,
  accountId: string,
): Promise<ImportAccount> {
  const account = await requireAccount(db, ctx.userId, accountId);
  return { id: account.id, name: account.name, type: account.type };
}

/** new · duplicate: same external id already in the account · maybe: looks like an entry there. */
export type ReviewStatus = "new" | "duplicate" | "maybe";

export type ReviewRow = StatementRow & {
  kind: "income" | "expense";
  status: ReviewStatus;
  /** The entry it looks like ("Talvez já exista"). */
  match: { description: string; occurredOn: string } | null;
  /** Suggested category (of the row's kind), or null. */
  categoryId: string | null;
  suggestion: Suggestion["source"] | null;
  /**
   * The entry of another of the person's accounts that looks like the other
   * side of this row; only suggested, never applied without a confirmation.
   */
  transfer: {
    id: string;
    accountId: string;
    accountName: string;
    description: string;
    occurredOn: string;
  } | null;
};

/**
 * Entries of the person's other accounts, dated in [from, to], that may turn
 * into the other side of a transfer: plain ones, paid, that nothing else
 * depends on (a recurrence, an installment plan, a goal, a shared expense or
 * a fill-up). `confirmImport` checks the same again on the locked rows.
 */
async function transferCandidates(
  ctx: UserContext,
  accountId: string,
  from: string,
  to: string,
) {
  return db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      accountName: finAccounts.name,
      accountType: finAccounts.type,
      occurredOn: transactions.occurredOn,
      amountCents: transactions.amountCents,
      description: transactions.description,
    })
    .from(transactions)
    .innerJoin(finAccounts, eq(finAccounts.id, transactions.accountId))
    .leftJoin(
      sharedExpenses,
      and(
        eq(sharedExpenses.sourceTransactionId, transactions.id),
        isNull(sharedExpenses.deletedAt),
      ),
    )
    .leftJoin(fuelFillUps, eq(fuelFillUps.transactionId, transactions.id))
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        eq(finAccounts.userId, ctx.userId),
        ne(transactions.accountId, accountId),
        isNull(finAccounts.archivedAt),
        isNull(transactions.deletedAt),
        eq(transactions.status, "paid"),
        inArray(transactions.kind, ["income", "expense"]),
        isNull(transactions.transferId),
        isNull(transactions.recurrenceId),
        isNull(transactions.installmentPlanId),
        isNull(transactions.goalId),
        isNull(sharedExpenses.id),
        isNull(fuelFillUps.id),
        between(transactions.occurredOn, from, to),
      ),
    );
}

/**
 * Compares the parsed rows with the account's ledger and suggests a category
 * for each (doc 02 §6.13, step 3). Read-only.
 */
export async function reviewImport(
  ctx: UserContext,
  accountId: string,
  rows: readonly StatementRow[],
): Promise<ReviewRow[]> {
  const account = await requireAccount(db, ctx.userId, accountId);
  if (rows.length === 0) return [];
  const externalIds = [...new Set(rows.map((row) => row.externalId))];
  const dates = rows.map((row) => row.occurredOn).sort();
  const first = dates[0] as string;
  const last = dates[dates.length - 1] as string;
  const from = addDaysIso(first, -1);
  const to = addDaysIso(last, 1);

  const [known, nearby, suggest, elsewhere] = await Promise.all([
    // Deleted rows included: the unique index (account_id, external_id) covers them.
    db
      .select({ externalId: transactions.externalId })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, ctx.userId),
          eq(transactions.accountId, account.id),
          inArray(transactions.externalId, externalIds),
        ),
      ),
    db
      .select({
        id: transactions.id,
        occurredOn: transactions.occurredOn,
        amountCents: transactions.amountCents,
        description: transactions.description,
        externalId: transactions.externalId,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, ctx.userId),
          eq(transactions.accountId, account.id),
          isNull(transactions.deletedAt),
          ne(transactions.kind, "adjustment"),
          between(transactions.occurredOn, from, to),
        ),
      ),
    loadCategorySuggester(ctx.userId),
    transferCandidates(
      ctx,
      account.id,
      addDaysIso(first, -TRANSFER_WINDOW_DAYS),
      addDaysIso(last, TRANSFER_WINDOW_DAYS),
    ),
  ]);

  const existingIds = new Set(
    known.flatMap((row) => (row.externalId === null ? [] : [row.externalId])),
  );
  const duplicate = rows.map((row) => existingIds.has(row.externalId));
  const fileIds = new Set(externalIds);
  // Entries that are this file's own rows (same external id) are exact
  // duplicates, not look-alikes; hand-typed ones and other imports are.
  const candidates: ExistingEntry[] = nearby.filter(
    (entry) => entry.externalId === null || !fileIds.has(entry.externalId),
  );
  const matches = matchLikelyDuplicates(
    rows.flatMap((row, key) =>
      duplicate[key]
        ? []
        : [{ key, occurredOn: row.occurredOn, amountCents: row.amountCents }],
    ),
    candidates,
  );
  // "Talvez já exista" comes first: that row may already be here.
  const transfers = matchOwnTransfers(
    account,
    rows.flatMap((row, key) =>
      duplicate[key] ||
      matches.has(key) ||
      row.flag === "balance" ||
      row.occurredOn > ctx.todayIso
        ? []
        : [
            {
              key,
              occurredOn: row.occurredOn,
              amountCents: row.amountCents,
              description: row.description,
              payment: row.flag === "payment",
            },
          ],
    ),
    elsewhere,
  );

  return rows.map((row, index) => {
    const kind = row.amountCents < 0 ? "expense" : "income";
    const match = matches.get(index);
    const transfer = transfers.get(index);
    const suggestion = suggest(row.description, kind, account.id);
    return {
      ...row,
      kind,
      status: duplicate[index] ? "duplicate" : match ? "maybe" : "new",
      match: match
        ? { description: match.description, occurredOn: match.occurredOn }
        : null,
      categoryId: suggestion?.categoryId ?? null,
      suggestion: suggestion?.source ?? null,
      transfer: transfer
        ? {
            id: transfer.id,
            accountId: transfer.accountId,
            accountName: transfer.accountName,
            description: transfer.description,
            occurredOn: transfer.occurredOn,
          }
        : null,
    };
  });
}

export type ConfirmImportRow = {
  occurredOn: string;
  /** Signed cents: negative is an expense, positive an income. */
  amountCents: number;
  description: string;
  externalId: string;
  categoryId: string | null;
  /**
   * "É transferência": the entry of another account that is the other side
   * (ReviewRow.transfer.id). The row's category is then ignored.
   */
  transferWith?: string | null;
};

export type ConfirmImportInput = {
  accountId: string;
  format: ImportFormatName;
  rows: ConfirmImportRow[];
  /** Rows the file had and duplicates found in the review, for the stats. */
  fileRows: number;
  duplicates: number;
};

export type ConfirmImportResult = {
  importId: string;
  imported: number;
  /** Rows that already existed when inserting (unique external id). */
  skipped: number;
  /** Of the imported ones, how many came in as a transfer. */
  transfers: number;
  /** First and last date of the imported rows. */
  start: string | null;
  end: string | null;
  /** Statement period (?mes=YYYY-MM) to look at them: the last one up to today. */
  month: string | null;
};

const kindOf = (amountCents: number): "income" | "expense" =>
  amountCents < 0 ? "expense" : "income";

/** Re-checks every row: the client is not trusted with what it sends back. */
function assertRows(ctx: UserContext, rows: readonly ConfirmImportRow[]) {
  if (rows.length === 0) {
    throw new DomainError("Escolha ao menos um lançamento.");
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new DomainError(
      `Importe até ${MAX_IMPORT_ROWS.toLocaleString("pt-BR")} lançamentos por vez.`,
    );
  }
  const latest = addDaysIso(ctx.todayIso, MAX_DAYS_AHEAD);
  const seen = new Set<string>();
  const others = new Set<string>();
  for (const row of rows) {
    try {
      parse(row.occurredOn);
    } catch {
      throw new DomainError("Há um lançamento com data inválida.");
    }
    if (row.occurredOn > latest) {
      throw new DomainError("Há um lançamento com data muito no futuro.");
    }
    if (!Number.isSafeInteger(row.amountCents) || row.amountCents === 0) {
      throw new DomainError("Há um lançamento com valor inválido.");
    }
    const length = Array.from(row.description.trim()).length;
    if (length === 0 || length > MAX_DESCRIPTION_LENGTH) {
      throw new DomainError("Há um lançamento com descrição inválida.");
    }
    if (seen.has(row.externalId)) {
      throw new DomainError("Há lançamentos repetidos no envio.");
    }
    seen.add(row.externalId);
    if (row.transferWith) {
      if (others.has(row.transferWith) || row.occurredOn > ctx.todayIso) {
        throw new DomainError("Há um lançamento inválido.");
      }
      others.add(row.transferWith);
    }
  }
}

type LedgerRow = typeof transactions.$inferSelect;
type AccountRow = Awaited<ReturnType<typeof requireAccount>>;

/** The other side of a confirmed row, locked and checked again. */
type TransferSide = { entry: LedgerRow; account: AccountRow };

/**
 * Locks the entries the person confirmed as the other side of a transfer and
 * checks each against its row all over again: the review was read some time
 * ago, and the ids come from the client. Anything that no longer holds stops
 * the whole import; a transfer never silently becomes an expense.
 */
async function lockTransferSides(
  tx: Executor,
  ctx: UserContext,
  account: AccountRow,
  rows: readonly ConfirmImportRow[],
): Promise<Map<string, TransferSide>> {
  const sides = new Map<string, TransferSide>();
  const ids = rows.flatMap((row) => row.transferWith ?? []);
  if (ids.length === 0) return sides;
  const locked = await tx
    .select()
    .from(transactions)
    .where(
      and(eq(transactions.userId, ctx.userId), inArray(transactions.id, ids)),
    )
    .orderBy(asc(transactions.id))
    .for("update");
  const shared = await tx
    .select({ id: sharedExpenses.sourceTransactionId })
    .from(sharedExpenses)
    .where(
      and(
        inArray(sharedExpenses.sourceTransactionId, ids),
        isNull(sharedExpenses.deletedAt),
      ),
    );
  const fuel = await tx
    .select({ id: fuelFillUps.transactionId })
    .from(fuelFillUps)
    .where(
      and(
        eq(fuelFillUps.userId, ctx.userId),
        inArray(fuelFillUps.transactionId, ids),
      ),
    );
  const taken = new Set([...shared, ...fuel].map((item) => item.id));
  const byId = new Map(locked.map((entry) => [entry.id, entry]));
  const accounts = new Map<string, AccountRow | null>();
  for (const row of rows) {
    if (!row.transferWith) continue;
    const entry = byId.get(row.transferWith);
    const free =
      entry !== undefined &&
      entry.deletedAt === null &&
      entry.status === "paid" &&
      (entry.kind === "income" || entry.kind === "expense") &&
      entry.transferId === null &&
      entry.recurrenceId === null &&
      entry.installmentPlanId === null &&
      entry.goalId === null &&
      entry.accountId !== account.id &&
      !taken.has(entry.id) &&
      areOppositeSides(row, entry);
    if (free && !accounts.has(entry.accountId)) {
      accounts.set(
        entry.accountId,
        await requireAccount(tx, ctx.userId, entry.accountId).catch(
          (error: unknown) => {
            // Archived since the review.
            if (error instanceof DomainError) return null;
            throw error;
          },
        ),
      );
    }
    const other = free ? accounts.get(entry.accountId) : null;
    if (
      !free ||
      !other ||
      !canPairAsTransfer({
        rowAmountCents: row.amountCents,
        rowAccountType: account.type,
        otherAccountType: other.type,
      })
    ) {
      const [where] = entry
        ? await tx
            .select({ name: finAccounts.name })
            .from(finAccounts)
            .where(
              and(
                eq(finAccounts.id, entry.accountId),
                eq(finAccounts.userId, ctx.userId),
              ),
            )
        : [];
      throw new DomainError(
        `“${entry?.description ?? row.description.trim()}”${where ? `, em ${where.name},` : ""} mudou depois da revisão. Leia o arquivo de novo.`,
      );
    }
    sides.set(row.externalId, { entry, account: other });
  }
  return sides;
}

/** Ids of the invoices with these dates, each created or read once. */
function invoiceIds(tx: Executor, ctx: UserContext) {
  const known = new Map<string, string>();
  return async (accountId: string, dates: InvoiceDates) => {
    const key = `${accountId}|${isoMonth(dates.referenceMonth)}`;
    const id =
      known.get(key) ?? (await ensureInvoice(tx, ctx.userId, accountId, dates));
    known.set(key, id);
    return id;
  };
}

/**
 * Turns the locked entries into the other leg of their transfer, keeping what
 * the person or the bank wrote on them, and returns how each one was before.
 */
async function convertToTransfers(
  tx: Executor,
  conversions: readonly {
    side: TransferSide;
    transferId: string;
    /** Set when the entry is on a card: the invoice this payment settled. */
    invoiceId: string | null;
  }[],
): Promise<ImportConvertedEntry[]> {
  if (conversions.length === 0) return [];
  const ids = conversions.map(({ side }) => side.entry.id);
  const tagRows = await tx
    .select()
    .from(transactionTags)
    .where(inArray(transactionTags.transactionId, ids));
  await tx
    .delete(transactionTags)
    .where(inArray(transactionTags.transactionId, ids));
  const before: ImportConvertedEntry[] = [];
  for (const { side, transferId, invoiceId } of conversions) {
    const { entry } = side;
    await tx
      .update(transactions)
      .set({ kind: "transfer", transferId, categoryId: null, invoiceId })
      .where(eq(transactions.id, entry.id));
    before.push({
      id: entry.id,
      transferId,
      kind: kindOf(entry.amountCents),
      categoryId: entry.categoryId,
      invoiceId: entry.invoiceId,
      occurredOn: entry.occurredOn,
      tagIds: tagRows
        .filter((tag) => tag.transactionId === entry.id)
        .map((tag) => tag.tagId),
    });
  }
  return before;
}

/**
 * "Importar N lançamentos" (doc 02 §6.13, step 4): one transaction that
 * records the import and inserts its rows as expenses (negative) or incomes
 * (positive), paid when dated today or earlier, attached to the card invoice
 * of their date on a credit card. Rows whose external id already exists in
 * the account are skipped (ON CONFLICT DO NOTHING) and counted.
 *
 * A row confirmed as a transfer (`transferWith`) comes in as one leg and the
 * entry of the other account becomes the other, each with its bank's date.
 */
export async function confirmImport(
  ctx: UserContext,
  input: ConfirmImportInput,
): Promise<ConfirmImportResult> {
  assertRows(ctx, input.rows);
  return db.transaction(async (tx) => {
    const account = await requireAccount(tx, ctx.userId, input.accountId);

    // Ownership and kind of every category received.
    const categoryKinds = new Map<string, CategoryKind>();
    for (const row of input.rows) {
      if (row.categoryId === null || categoryKinds.has(row.categoryId)) {
        continue;
      }
      const category = await requireCategory(tx, ctx.userId, row.categoryId);
      categoryKinds.set(category.id, category.kind);
    }
    for (const row of input.rows) {
      if (row.categoryId === null) continue;
      const kind = kindOf(row.amountCents);
      if (categoryKinds.get(row.categoryId) !== kind) {
        throw new DomainError(
          kind === "expense"
            ? `"${row.description}" é uma despesa: escolha uma categoria de despesa.`
            : `"${row.description}" é uma receita: escolha uma categoria de receita.`,
        );
      }
    }

    const importId = uuidv7();
    await tx.insert(imports).values({
      id: importId,
      userId: ctx.userId,
      accountId: account.id,
      format: input.format,
      status: "done",
      stats: {
        rows: input.fileRows,
        duplicates: input.duplicates,
        imported: 0,
      },
    });

    const sides = await lockTransferSides(tx, ctx, account, input.rows);
    const invoiceIdOf = invoiceIds(tx, ctx);
    const calendar: HolidayCalendar = holidayCalendar(
      sides.size === 0
        ? []
        : calendarYearsFor([
            ...input.rows.map((row) => row.occurredOn),
            ...[...sides.values()].map((side) => side.entry.occurredOn),
          ]),
    );
    /** The invoice the leg that enters a card pays; null outside cards. */
    const paidInvoice = async (
      card: AccountRow,
      amountCents: number,
      dates: [string, string],
    ) => {
      if (!card.cycle || amountCents < 0) return null;
      const paidOn = dates[0] < dates[1] ? dates[0] : dates[1];
      return invoiceIdOf(
        card.id,
        invoicePaidOn(parse(paidOn), card.cycle, calendar),
      );
    };

    const paidAt = new Date();
    const values: (typeof transactions.$inferInsert)[] = [];
    for (const row of input.rows) {
      const paid = row.occurredOn <= ctx.todayIso;
      const side = sides.get(row.externalId);
      const base = {
        id: uuidv7(),
        userId: ctx.userId,
        accountId: account.id,
        status: paid ? ("paid" as const) : ("pending" as const),
        paidAt: paid ? paidAt : null,
        amountCents: row.amountCents,
        description: row.description.trim(),
        occurredOn: row.occurredOn,
        importId,
        externalId: row.externalId,
      };
      values.push(
        side
          ? {
              ...base,
              kind: "transfer",
              transferId: uuidv7(),
              categoryId: null,
              invoiceId: await paidInvoice(account, row.amountCents, [
                row.occurredOn,
                side.entry.occurredOn,
              ]),
            }
          : {
              ...base,
              kind: kindOf(row.amountCents),
              categoryId: row.categoryId,
              invoiceId: account.cycle
                ? await invoiceIdOf(
                    account.id,
                    invoiceFor(parse(row.occurredOn), account.cycle),
                  )
                : null,
            },
      );
    }

    const inserted: {
      occurredOn: string;
      externalId: string | null;
      transferId: string | null;
    }[] = [];
    for (let start = 0; start < values.length; start += INSERT_CHUNK) {
      const chunk = values.slice(start, start + INSERT_CHUNK);
      inserted.push(
        ...(await tx
          .insert(transactions)
          .values(chunk)
          .onConflictDoNothing()
          .returning({
            occurredOn: transactions.occurredOn,
            externalId: transactions.externalId,
            transferId: transactions.transferId,
          })),
      );
    }

    // Only the rows that did come in: a skipped one converts nothing.
    const conversions: Parameters<typeof convertToTransfers>[1][number][] = [];
    for (const row of inserted) {
      const side = sides.get(row.externalId ?? "");
      if (!side || !row.transferId) continue;
      conversions.push({
        side,
        transferId: row.transferId,
        invoiceId: await paidInvoice(side.account, side.entry.amountCents, [
          row.occurredOn,
          side.entry.occurredOn,
        ]),
      });
    }
    const converted = await convertToTransfers(tx, conversions);

    const skipped = values.length - inserted.length;
    await tx
      .update(imports)
      .set({
        stats: {
          rows: Math.max(input.fileRows, values.length),
          duplicates: input.duplicates + skipped,
          imported: inserted.length,
        },
        converted: converted.length > 0 ? converted : null,
      })
      .where(eq(imports.id, importId));

    const dates = inserted.map((row) => row.occurredOn).sort();
    const end = dates[dates.length - 1] ?? null;
    return {
      importId,
      imported: inserted.length,
      skipped,
      transfers: converted.length,
      start: dates[0] ?? null,
      end,
      month: end ? statementMonth(ctx, end) : null,
    };
  });
}

/**
 * The statement period (`?mes=YYYY-MM`) that shows an entry dated `date`, or
 * today's when it is in the future.
 */
export function statementMonth(ctx: UserContext, date: string): string {
  const focus = date < ctx.todayIso ? date : ctx.todayIso;
  const { label } = periodContaining(parse(focus), ctx.monthStartDay);
  return `${label.year}-${String(label.month).padStart(2, "0")}`;
}

/** Cycles of the person's cards among `accountIds`, archived ones included. */
async function cardCycles(
  tx: Executor,
  ctx: UserContext,
  accountIds: readonly string[],
): Promise<Map<string, CardCycle>> {
  if (accountIds.length === 0) return new Map();
  const rows = await tx
    .select({
      accountId: creditCardDetails.accountId,
      closingDay: creditCardDetails.closingDay,
      dueDay: creditCardDetails.dueDay,
    })
    .from(creditCardDetails)
    .innerJoin(finAccounts, eq(finAccounts.id, creditCardDetails.accountId))
    .where(
      and(
        eq(finAccounts.userId, ctx.userId),
        inArray(creditCardDetails.accountId, [...accountIds]),
      ),
    );
  return new Map(rows.map(({ accountId, ...cycle }) => [accountId, cycle]));
}

/**
 * Entries of other accounts whose transfer is being undone go back to plain
 * income or expenses. The ones this import converted get back what it took
 * (category if still active, tags and invoice that still exist); the ones a
 * later import linked to rows of this one have nothing to get back. Edits
 * made since (amount, date, description) stay, and so does a deletion.
 */
async function revertToEntries(
  tx: Executor,
  ctx: UserContext,
  legs: readonly LedgerRow[],
  converted: readonly ImportConvertedEntry[],
): Promise<void> {
  if (legs.length === 0) return;
  const beforeOf = new Map(
    legs.flatMap((leg) => {
      const before = converted.find(
        (item) => item.id === leg.id && item.transferId === leg.transferId,
      );
      return before ? [[leg.id, before] as const] : [];
    }),
  );
  const categoryIds = [...beforeOf.values()].flatMap(
    (item) => item.categoryId ?? [],
  );
  const activeCategories = new Set(
    categoryIds.length === 0
      ? []
      : (
          await tx
            .select({ id: categories.id, kind: categories.kind })
            .from(categories)
            .where(
              and(
                eq(categories.userId, ctx.userId),
                inArray(categories.id, categoryIds),
                isNull(categories.archivedAt),
              ),
            )
        ).map((row) => `${row.kind}|${row.id}`),
  );
  const tagIds = [...beforeOf.values()].flatMap((item) => item.tagIds);
  const existingTags = new Set(
    tagIds.length === 0
      ? []
      : (
          await tx
            .select({ id: tags.id })
            .from(tags)
            .where(and(eq(tags.userId, ctx.userId), inArray(tags.id, tagIds)))
        ).map((row) => row.id),
  );
  const cycles = await cardCycles(tx, ctx, [
    ...new Set(legs.map((leg) => leg.accountId)),
  ]);
  const invoiceIdOf = invoiceIds(tx, ctx);

  for (const leg of legs) {
    const before = beforeOf.get(leg.id);
    const kind = kindOf(leg.amountCents);
    const cycle = cycles.get(leg.accountId);
    // A date changed since moves the entry to that date's invoice.
    const invoiceId = !cycle
      ? null
      : before?.invoiceId && before.occurredOn === leg.occurredOn
        ? before.invoiceId
        : await invoiceIdOf(
            leg.accountId,
            invoiceFor(parse(leg.occurredOn), cycle),
          );
    await tx
      .update(transactions)
      .set({
        kind,
        transferId: null,
        categoryId:
          before?.categoryId &&
          activeCategories.has(`${kind}|${before.categoryId}`)
            ? before.categoryId
            : null,
        invoiceId,
      })
      .where(eq(transactions.id, leg.id));
    const back = (before?.tagIds ?? []).filter((id) => existingTags.has(id));
    if (back.length > 0) {
      await tx
        .insert(transactionTags)
        .values(back.map((tagId) => ({ transactionId: leg.id, tagId })))
        .onConflictDoNothing();
    }
  }
}

/**
 * "Desfazer importação": soft-deletes every entry of the import still in the
 * ledger, for 24 hours after it. Their external ids are released, so the same
 * file can be imported again (the entries stay restorable until the purge).
 * Transfers fall apart with it: the side in another account becomes a plain
 * entry again (`reverted` counts those still in the ledger). A recurrence
 * created from one of its entries ("Isso parece mensal") goes with it.
 */
export async function undoImport(
  ctx: UserContext,
  importId: string,
  now: number = Date.now(),
): Promise<{ undone: number; reverted: number }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: imports.id,
        createdAt: imports.createdAt,
        converted: imports.converted,
      })
      .from(imports)
      .where(and(eq(imports.id, importId), eq(imports.userId, ctx.userId)))
      .limit(1)
      .for("update");
    if (!row) throw notFound("Importação");
    if (now - row.createdAt.getTime() > UNDO_WINDOW_MS) {
      throw new DomainError(
        "Só dá para desfazer uma importação nas primeiras 24 horas.",
      );
    }
    const converted = row.converted ?? [];

    // Everything this may touch, in id order like every other lock: the rows
    // of the import, both legs of their transfers and the occurrences of the
    // recurrences suggested from them, deleted ones included.
    const ownTransfers = tx
      .select({ id: transactions.transferId })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, ctx.userId),
          eq(transactions.importId, row.id),
          isNotNull(transactions.transferId),
        ),
      );
    const ownRecurrences = tx
      .select({ id: transactions.recurrenceId })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, ctx.userId),
          eq(transactions.importId, row.id),
          isNotNull(transactions.recurrenceId),
        ),
      );
    const locked = await tx
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, ctx.userId),
          or(
            eq(transactions.importId, row.id),
            inArray(transactions.transferId, ownTransfers),
            inArray(transactions.recurrenceId, ownRecurrences),
            converted.length > 0
              ? inArray(
                  transactions.id,
                  converted.map((item) => item.id),
                )
              : undefined,
          ),
        ),
      )
      .orderBy(asc(transactions.id))
      .for("update");
    const own = locked.filter((entry) => entry.importId === row.id);
    const transferIds = own.flatMap((entry) => entry.transferId ?? []);
    // Read again with the rows locked: a leg linked while this waited.
    const legs =
      transferIds.length === 0
        ? []
        : (
            await tx
              .select()
              .from(transactions)
              .where(
                and(
                  eq(transactions.userId, ctx.userId),
                  inArray(transactions.transferId, transferIds),
                ),
              )
              .orderBy(asc(transactions.id))
              .for("update")
          ).filter((entry) => entry.importId !== row.id);

    for (const recurrenceId of new Set(
      own.flatMap((entry) => entry.recurrenceId ?? []),
    )) {
      await removeSuggested(tx, ctx.userId, recurrenceId);
    }

    const undone = await tx
      .update(transactions)
      .set({ deletedAt: new Date(), externalId: null })
      .where(
        and(
          eq(transactions.userId, ctx.userId),
          eq(transactions.importId, row.id),
          isNull(transactions.deletedAt),
        ),
      )
      .returning({ id: transactions.id });
    // The deleted side is a plain entry too: a leg never stays alone.
    if (transferIds.length > 0) {
      await tx
        .update(transactions)
        .set({
          kind: sql`case when ${transactions.amountCents} < 0 then 'expense' else 'income' end::txn_kind`,
          transferId: null,
        })
        .where(
          and(
            eq(transactions.userId, ctx.userId),
            eq(transactions.importId, row.id),
            isNotNull(transactions.transferId),
          ),
        );
    }
    await revertToEntries(tx, ctx, legs, converted);
    return {
      undone: undone.length,
      reverted: legs.filter((leg) => leg.deletedAt === null).length,
    };
  });
}

export type RecentImport = {
  id: string;
  accountId: string;
  accountName: string;
  format: ImportFormatName;
  createdAt: Date;
  /** Entries created by the import. */
  imported: number;
  /** Of those, still in the ledger (0 after "Desfazer"). */
  active: number;
  start: string | null;
  end: string | null;
  /** Statement period that shows the latest of them. */
  month: string | null;
  undoable: boolean;
};

/** "Importações recentes" on /importar, newest first. */
export async function listRecentImports(
  ctx: UserContext,
  options: { limit?: number; now?: number; executor?: Executor } = {},
): Promise<RecentImport[]> {
  const now = options.now ?? Date.now();
  const active =
    sql<number>`count(${transactions.id}) filter (where ${transactions.deletedAt} is null)`.mapWith(
      Number,
    );
  const start = sql<
    string | null
  >`to_char(min(${transactions.occurredOn}), 'YYYY-MM-DD')`;
  const end = sql<
    string | null
  >`to_char(max(${transactions.occurredOn}), 'YYYY-MM-DD')`;
  const rows = await (options.executor ?? db)
    .select({
      id: imports.id,
      accountId: imports.accountId,
      accountName: finAccounts.name,
      format: imports.format,
      createdAt: imports.createdAt,
      stats: imports.stats,
      active,
      start,
      end,
    })
    .from(imports)
    .innerJoin(finAccounts, eq(finAccounts.id, imports.accountId))
    .leftJoin(transactions, eq(transactions.importId, imports.id))
    .where(eq(imports.userId, ctx.userId))
    .groupBy(imports.id, finAccounts.name)
    .orderBy(desc(imports.createdAt))
    .limit(options.limit ?? 5);
  return rows.map((row) => ({
    id: row.id,
    accountId: row.accountId,
    accountName: row.accountName,
    format: row.format,
    createdAt: row.createdAt,
    imported: row.stats?.imported ?? row.active,
    active: row.active,
    start: row.start,
    end: row.end,
    month: row.end ? statementMonth(ctx, row.end) : null,
    undoable: row.active > 0 && now - row.createdAt.getTime() <= UNDO_WINDOW_MS,
  }));
}

const parentCategory = alias(categories, "parent_category");

/**
 * Ledger rows for "Exportar lançamentos (CSV)", oldest first: every entry not
 * deleted, transfers once per leg with that leg's account. `start`/`end`
 * (inclusive, YYYY-MM-DD) narrow the period; without them, everything.
 */
export async function listExportRows(
  ctx: UserContext,
  range: { start?: string | null; end?: string | null } = {},
): Promise<ExportRow[]> {
  const period = and(
    eq(transactions.userId, ctx.userId),
    isNull(transactions.deletedAt),
    range.start ? gte(transactions.occurredOn, range.start) : undefined,
    range.end ? lte(transactions.occurredOn, range.end) : undefined,
  );
  // Tags in a second read over the same period, not a long list of ids.
  const tagRows = await db
    .select({ transactionId: transactionTags.transactionId, name: tags.name })
    .from(transactionTags)
    .innerJoin(transactions, eq(transactions.id, transactionTags.transactionId))
    .innerJoin(tags, eq(tags.id, transactionTags.tagId))
    .where(and(period, eq(tags.userId, ctx.userId)));
  const tagsById = new Map<string, { name: string }[]>();
  for (const row of tagRows) {
    const list = tagsById.get(row.transactionId) ?? [];
    list.push({ name: row.name });
    tagsById.set(row.transactionId, list);
  }
  const rows = await db
    .select({
      id: transactions.id,
      occurredOn: transactions.occurredOn,
      description: transactions.description,
      categoryName: categories.name,
      parentName: parentCategory.name,
      accountName: finAccounts.name,
      kind: transactions.kind,
      status: transactions.status,
      amountCents: transactions.amountCents,
      installmentNumber: transactions.installmentNumber,
      installmentCount: installmentPlans.count,
      notes: transactions.notes,
    })
    .from(transactions)
    .innerJoin(finAccounts, eq(finAccounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(parentCategory, eq(parentCategory.id, categories.parentId))
    .leftJoin(
      installmentPlans,
      eq(installmentPlans.id, transactions.installmentPlanId),
    )
    .where(period)
    .orderBy(
      asc(transactions.occurredOn),
      asc(transactions.createdAt),
      asc(transactions.id),
    );
  return rows.map((row) => ({
    occurredOn: row.occurredOn,
    description: row.description,
    categoryName: row.categoryName
      ? row.parentName
        ? `${row.parentName} › ${row.categoryName}`
        : row.categoryName
      : null,
    accountName: row.accountName,
    kind: row.kind,
    status: row.status,
    amountCents: row.amountCents,
    installment:
      row.installmentNumber !== null && row.installmentCount !== null
        ? { number: row.installmentNumber, count: row.installmentCount }
        : null,
    notes: row.notes,
    tags: sortTags(tagsById.get(row.id) ?? []).map((tag) => tag.name),
  }));
}
