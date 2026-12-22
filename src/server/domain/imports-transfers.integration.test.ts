// "É transferência" in a statement import, against a real (in-memory)
// Postgres: what the review suggests, what confirming writes on both
// accounts, what is refused, and what "Desfazer importação" puts back.
import { and, asc, eq, inArray } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.DATABASE_URL = "pglite:memory";

type Modules = {
  db: typeof import("../db/client")["db"];
  s: typeof import("../db/schema");
  accounts: typeof import("./accounts");
  cards: typeof import("./cards");
  categories: typeof import("./categories");
  context: typeof import("./context");
  imports: typeof import("./imports");
  transactions: typeof import("./transactions");
};
let m: Modules;
type Ctx = import("./context").UserContext;
let ctx: Ctx;
let otherCtx: Ctx;
const category = {} as Record<string, string>;
const account = {} as Record<
  "bank" | "savings" | "card" | "card2" | "benefit" | "theirs",
  string
>;

// Tuesday, 22 Dec 2026, 12:00 in São Paulo.
const NOW = Date.UTC(2026, 11, 22, 15, 0, 0);

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const { db } = await import("../db/client");
  await migrate(db as never, { migrationsFolder: "drizzle" });
  const s = await import("../db/schema");
  const { ensureOwnerDefaults } = await import("../db/seed-defaults");
  for (const id of ["ana", "bruno"]) {
    await db
      .insert(s.user)
      .values({ id, name: id, email: `${id}@exemplo.com` });
    await ensureOwnerDefaults(id);
  }
  m = {
    db,
    s,
    accounts: await import("./accounts"),
    cards: await import("./cards"),
    categories: await import("./categories"),
    context: await import("./context"),
    imports: await import("./imports"),
    transactions: await import("./transactions"),
  };
  ctx = await m.context.getUserContext("ana", { now: NOW });
  otherCtx = await m.context.getUserContext("bruno", { now: NOW });
  for (const item of await m.categories.listCategories("ana")) {
    category[item.name] = item.id;
  }
}, 120_000);

/** Fresh accounts for each test, so nothing pairs with an earlier one. */
beforeEach(async () => {
  await m.db
    .update(m.s.finAccounts)
    .set({ archivedAt: new Date() })
    .where(eq(m.s.finAccounts.userId, "ana"));
  const create = (
    name: string,
    type: "checking" | "savings" | "benefit",
    user = "ana",
  ) => m.accounts.createAccount(user, { name, type, initialBalanceCents: 0 });
  account.bank = await create("Itaú", "checking");
  account.savings = await create("Nubank", "savings");
  account.benefit = await create("Vale", "benefit");
  account.theirs = await create("Conta do Bruno", "checking", "bruno");
  for (const key of ["card", "card2"] as const) {
    account[key] = await m.accounts.createAccount("ana", {
      name: `Roxinho ${key}`,
      type: "credit_card",
      initialBalanceCents: 0,
      card: { limitCents: 500_000, closingDay: 1, dueDay: 10 },
    });
  }
});

type Line = {
  on: string;
  cents: number;
  text: string;
  id?: string;
  flag?: "balance" | "payment" | null;
};
let sequence = 0;
const statement = (lines: Line[]) =>
  lines.map((line, index) => {
    sequence += 1;
    return {
      line: index + 1,
      occurredOn: line.on,
      amountCents: line.cents,
      description: line.text,
      externalId: line.id ?? `ofx:${sequence}`,
      flag: line.flag ?? null,
    };
  });

const review = (accountId: string, lines: ReturnType<typeof statement>) =>
  m.imports.reviewImport(ctx, accountId, lines);

/** Imports every row; those with a suggestion go as transfers when asked. */
async function importRows(
  accountId: string,
  lines: ReturnType<typeof statement>,
  transfers = true,
) {
  const rows = await review(accountId, lines);
  return confirm(
    accountId,
    rows.map((row) => ({
      ...row,
      transferWith: transfers ? (row.transfer?.id ?? null) : null,
    })),
  );
}

function confirm(
  accountId: string,
  rows: import("./imports").ConfirmImportRow[],
  who = ctx,
) {
  return m.imports.confirmImport(who, {
    accountId,
    format: "ofx",
    rows: rows.map((row) => ({
      occurredOn: row.occurredOn,
      amountCents: row.amountCents,
      description: row.description,
      externalId: row.externalId,
      categoryId: row.categoryId,
      transferWith: row.transferWith,
    })),
    fileRows: rows.length,
    duplicates: 0,
  });
}

async function spend(
  accountId: string,
  on: string,
  cents: number,
  description: string,
  extra: Partial<import("./transactions").TransactionInput> = {},
) {
  const { ids } = await m.transactions.createTransaction(ctx, {
    kind: cents < 0 ? "expense" : "income",
    amountCents: Math.abs(cents),
    accountId,
    categoryId: null,
    description,
    occurredOn: on,
    ...extra,
  });
  return ids[0] as string;
}

const read = async (id: string) => {
  const [row] = await m.db
    .select()
    .from(m.s.transactions)
    .where(eq(m.s.transactions.id, id));
  if (!row) throw new Error(id);
  return row;
};
const rowsOf = (accountId: string) =>
  m.db
    .select()
    .from(m.s.transactions)
    .where(eq(m.s.transactions.accountId, accountId))
    .orderBy(asc(m.s.transactions.occurredOn), asc(m.s.transactions.id));
const balance = async (accountId: string) =>
  (await m.accounts.listAccounts("ana")).find((item) => item.id === accountId)
    ?.balanceCents;
const tagsOf = async (id: string) =>
  (
    await m.db
      .select()
      .from(m.s.transactionTags)
      .where(eq(m.s.transactionTags.transactionId, id))
  )
    .map((row) => row.tagId)
    .sort();
const newTag = async (name: string) => {
  const [row] = await m.db
    .insert(m.s.tags)
    .values({ userId: "ana", name })
    .returning();
  return row?.id ?? "";
};
const invoiceMonth = async (id: string) => {
  const { invoiceId } = await read(id);
  if (!invoiceId) return null;
  const [row] = await m.db
    .select()
    .from(m.s.cardInvoices)
    .where(eq(m.s.cardInvoices.id, invoiceId));
  return row?.referenceMonth.slice(0, 7);
};

describe("suggestion", () => {
  it("finds the other side in both directions, within two days", async () => {
    const out = await spend(account.bank, "2026-12-10", -50_000, "PIX enviado");
    const received = await spend(
      account.bank,
      "2026-12-11",
      7_000,
      "Transf recebida",
    );
    const rows = await review(
      account.savings,
      statement([
        { on: "2026-12-12", cents: 50_000, text: "Recebido" },
        { on: "2026-12-12", cents: -7_000, text: "Resgate" },
        { on: "2026-12-13", cents: 50_000, text: "PIX" },
      ]),
    );
    expect(rows[0]?.transfer).toEqual({
      id: out,
      accountId: account.bank,
      accountName: "Itaú",
      description: "PIX enviado",
      occurredOn: "2026-12-10",
    });
    expect(rows[1]?.transfer?.id).toBe(received);
    expect(rows[2]?.transfer).toBeNull();
  });

  it("leaves out what cannot be converted", async () => {
    const on = "2026-12-10";
    const row = { on, cents: 9_000, text: "PIX" };
    const suggested = async (lines = [row as Line]) =>
      (await review(account.savings, statement(lines)))[0]?.transfer ?? null;

    await spend(account.bank, on, -9_000, "Pendente", { paid: false });
    await spend(account.bank, on, -9_000, "Aluguel", {
      recurrence: { freq: "monthly" },
    });
    await spend(account.bank, on, -18_000, "Parcelado", { installments: 2 });
    await spend(account.savings, on, -9_000, "Mesma conta");
    await spend(account.card, on, -9_000, "Compra no cartão");
    const gone = await spend(account.bank, on, -9_000, "Apagado");
    await m.transactions.deleteTransaction(ctx, gone);
    await m.transactions.createTransfer(ctx, {
      fromAccountId: account.bank,
      toAccountId: account.benefit,
      amountCents: 9_000,
      occurredOn: on,
    });
    await m.transactions.createTransaction(otherCtx, {
      kind: "expense",
      amountCents: 9_000,
      accountId: account.theirs,
      categoryId: null,
      description: "PIX do Bruno",
      occurredOn: on,
    });
    const shared = await spend(account.bank, on, -9_000, "Dividida");
    const [group] = await m.db
      .insert(m.s.shareGroups)
      .values({ name: "Casa", createdBy: "ana" })
      .returning();
    const [member] = await m.db
      .insert(m.s.shareMembers)
      .values({
        groupId: group?.id ?? "",
        userId: "ana",
        invitedEmail: "ana@exemplo.com",
        displayName: "Ana",
        role: "owner",
        status: "active",
      })
      .returning();
    await m.db.insert(m.s.sharedExpenses).values({
      id: crypto.randomUUID(),
      groupId: group?.id ?? "",
      createdByMember: member?.id ?? "",
      paidByMember: member?.id ?? "",
      description: "Dividida",
      amountCents: 9_000,
      occurredOn: on,
      splitMethod: "equal",
      sourceTransactionId: shared,
    });
    const fuel = await spend(account.bank, on, -9_000, "Abastecimento");
    const [vehicle] = await m.db
      .insert(m.s.vehicles)
      .values({
        userId: "ana",
        name: "Onix",
        kind: "car",
        fuel: "flex",
        tankMl: 44_000,
        initialOdometerKm: 1,
      })
      .returning();
    await m.db.insert(m.s.fuelFillUps).values({
      userId: "ana",
      vehicleId: vehicle?.id ?? "",
      occurredOn: on,
      odometerKm: 100,
      litersMl: 10_000,
      totalCents: 9_000,
      fuel: "gasoline",
      transactionId: fuel,
    });
    expect(await suggested()).toBeNull();
    // Nor does the server take them from a client that insists.
    for (const id of [shared, fuel, gone]) {
      await expect(
        confirm(account.savings, [
          {
            occurredOn: on,
            amountCents: 9_000,
            description: "PIX",
            externalId: "ofx:insiste",
            categoryId: null,
            transferWith: id,
          },
        ]),
      ).rejects.toThrow("mudou depois da revisão");
    }

    const good = await spend(account.bank, on, -9_000, "Certa");
    expect((await suggested())?.id).toBe(good);
    expect(await suggested([{ ...row, flag: "balance" }])).toBeNull();
    // "Talvez já exista" comes first.
    await spend(account.savings, on, 9_000, "Lançado à mão");
    expect(await suggested()).toBeNull();
  });
});

describe("confirm", () => {
  it("turns both sides into one transfer, out of the totals", async () => {
    const tag = await newTag("reserva");
    const out = await spend(
      account.bank,
      "2026-12-10",
      -50_000,
      "PIX enviado",
      {
        categoryId: category.Outros,
        notes: "guardar",
        tagIds: [tag],
      },
    );
    const before = await m.transactions.periodTotals(
      ctx,
      "2026-12-01",
      "2026-12-31",
    );
    const result = await importRows(
      account.savings,
      statement([
        { on: "2026-12-12", cents: 50_000, text: "PIX recebido" },
        { on: "2026-12-12", cents: 1_000, text: "Rendimento" },
      ]),
    );
    expect(result).toMatchObject({ imported: 2, transfers: 1, skipped: 0 });

    const converted = await read(out);
    const entered = (await rowsOf(account.savings)).find(
      (row) => row.description === "PIX recebido",
    );
    expect(converted).toMatchObject({
      kind: "transfer",
      transferId: entered?.transferId,
      categoryId: null,
      amountCents: -50_000,
      occurredOn: "2026-12-10",
      description: "PIX enviado",
      notes: "guardar",
      importId: null,
    });
    expect(entered).toMatchObject({
      kind: "transfer",
      status: "paid",
      occurredOn: "2026-12-12",
      categoryId: null,
      importId: result.importId,
    });
    expect(await tagsOf(out)).toEqual([]);
    expect(await balance(account.bank)).toBe(-50_000);
    expect(await balance(account.savings)).toBe(51_000);
    const after = await m.transactions.periodTotals(
      ctx,
      "2026-12-01",
      "2026-12-31",
    );
    expect(after.expenseCents).toBe(before.expenseCents - 50_000);
    expect(after.incomeCents).toBe(before.incomeCents + 1_000);
    const spentIn = await m.transactions.listTransactions(ctx, {
      start: "2026-12-01",
      end: "2026-12-31",
      categoryIds: [category.Outros as string],
    });
    expect(spentIn.items.map((item) => item.id)).not.toContain(out);
  });

  it("keeps each bank's date when the transfer is edited", async () => {
    const out = await spend(account.bank, "2026-12-10", -300, "PIX enviado");
    await importRows(
      account.savings,
      statement([{ on: "2026-12-12", cents: 300, text: "PIX" }]),
    );
    const [entered] = await rowsOf(account.savings);
    await m.transactions.updateTransaction(ctx, out, {
      description: "Reserva",
      amountCents: 400,
      occurredOn: "2026-12-10",
      paid: true,
    });
    expect(await read(out)).toMatchObject({
      description: "Reserva",
      occurredOn: "2026-12-10",
      amountCents: -400,
    });
    expect(await read(entered?.id ?? "")).toMatchObject({
      occurredOn: "2026-12-12",
      amountCents: 400,
      status: "paid",
      paidAt: entered?.paidAt,
    });
    // A date the person does change goes to both.
    await m.transactions.updateTransaction(ctx, out, {
      occurredOn: "2026-12-15",
    });
    expect((await read(entered?.id ?? "")).occurredOn).toBe("2026-12-15");
  });

  it("points at the invoice the payment settled, imported card first or last", async () => {
    // Closes on the 1st, due on the 10th. 10/out is a Saturday before a
    // holiday, so Tuesday the 13th still pays October's.
    const cases = [
      { out: "2026-12-10", in: "2026-12-10", month: "2026-12" },
      { out: "2026-11-11", in: "2026-11-12", month: "2026-11" },
      { out: "2026-10-13", in: "2026-10-14", month: "2026-10" },
      { out: "2026-10-14", in: "2026-10-14", month: "2026-11" },
    ];
    for (const [index, item] of cases.entries()) {
      const cents = 10_000 + index;
      // The card's statement comes in second.
      await spend(account.bank, item.out, -cents, "PAGTO FATURA");
      await importRows(
        account.card,
        statement([
          {
            on: item.in,
            cents,
            text: "PAGAMENTO RECEBIDO",
            flag: "payment",
          },
        ]),
      );
      const paid = (await rowsOf(account.card)).find(
        (row) => row.amountCents === cents,
      );
      expect(paid?.kind).toBe("transfer");
      expect(await invoiceMonth(paid?.id ?? ""), item.out).toBe(item.month);

      // The card's entry was already there (another amount, so the bank's
      // row is not a look-alike of the one above).
      const later = cents + 500;
      const there = await spend(
        account.card2,
        item.in,
        later,
        "PAGAMENTO RECEBIDO",
      );
      await importRows(
        account.bank,
        statement([{ on: item.out, cents: -later, text: "PAGTO FATURA" }]),
      );
      expect((await read(there)).kind).toBe("transfer");
      expect(await invoiceMonth(there), item.out).toBe(item.month);
    }
    const [invoice] = (await m.cards.listInvoices(ctx, account.card)).filter(
      (item) => item.referenceMonth === "2026-12",
    );
    expect(invoice).toMatchObject({ paidCents: 10_000, totalCents: 0 });
  });

  it("converts nothing for a row that was already there", async () => {
    const lines = statement([
      { on: "2026-12-12", cents: 600, text: "PIX", id: "ofx:repetida" },
    ]);
    await importRows(account.savings, lines, false);
    const out = await spend(account.bank, "2026-12-12", -600, "PIX enviado");
    const result = await confirm(account.savings, [
      {
        ...(lines[0] as (typeof lines)[number]),
        categoryId: null,
        transferWith: out,
      },
    ]);
    expect(result).toMatchObject({ imported: 0, skipped: 1, transfers: 0 });
    expect(await read(out)).toMatchObject({
      kind: "expense",
      transferId: null,
    });
  });

  it("imports nothing when the other side changed, is gone or is not hers", async () => {
    const [line] = statement([{ on: "2026-12-12", cents: 700, text: "PIX" }]);
    const row = { ...(line as NonNullable<typeof line>), categoryId: null };
    const extra = {
      ...row,
      externalId: "ofx:junto",
      amountCents: -100,
      description: "Outra linha",
    };
    // Only what is hers comes with the account it is in.
    const refused = async (id: string, where = "“PIX enviado”, em Itaú,") => {
      await expect(
        confirm(account.savings, [extra, { ...row, transferWith: id }]),
      ).rejects.toThrow(
        `${where} mudou depois da revisão. Leia o arquivo de novo.`,
      );
      expect(await rowsOf(account.savings)).toEqual([]);
    };
    const t = m.transactions;
    const out = await spend(account.bank, "2026-12-12", -700, "PIX enviado");
    await t.updateTransaction(ctx, out, { amountCents: 701 });
    await refused(out);
    await t.updateTransaction(ctx, out, {
      amountCents: 700,
      occurredOn: "2026-12-09",
    });
    await refused(out);
    await t.updateTransaction(ctx, out, {
      occurredOn: "2026-12-12",
      paid: false,
    });
    await refused(out);
    await t.updateTransaction(ctx, out, { paid: true });

    const theirs = await t.createTransaction(otherCtx, {
      kind: "expense",
      amountCents: 700,
      accountId: account.theirs,
      categoryId: null,
      description: "Segredo do Bruno",
      occurredOn: "2026-12-12",
    });
    // The message never names what is not hers.
    await refused(theirs.ids[0] as string, "“PIX”");
    await refused(crypto.randomUUID(), "“PIX”");
    const same = await spend(account.savings, "2026-12-12", -700, "Aqui");
    await m.db.delete(m.s.transactions).where(eq(m.s.transactions.id, same));
    await refused(same, "“PIX”");

    await expect(
      confirm(account.savings, [
        { ...row, transferWith: out },
        { ...row, externalId: "ofx:dobro", transferWith: out },
      ]),
    ).rejects.toThrow("Há um lançamento inválido.");
    await expect(
      confirm(account.savings, [
        { ...row, occurredOn: "2026-12-23", transferWith: out },
      ]),
    ).rejects.toThrow("Há um lançamento inválido.");

    await m.accounts.archiveAccount("ana", account.bank);
    await refused(out);
    expect(await read(out)).toMatchObject({
      kind: "expense",
      transferId: null,
    });
  });

  it("never lets a card send, nor a benefit pay it", async () => {
    const bought = await spend(account.card, "2026-12-12", -800, "PIX crédito");
    const meal = await spend(account.benefit, "2026-12-12", -900, "PIX");
    const [a, b] = statement([
      { on: "2026-12-12", cents: 800, text: "PIX" },
      { on: "2026-12-12", cents: 900, text: "PAGAMENTO RECEBIDO" },
    ]);
    await expect(
      confirm(account.savings, [
        {
          ...(a as NonNullable<typeof a>),
          categoryId: null,
          transferWith: bought,
        },
      ]),
    ).rejects.toThrow("mudou depois da revisão");
    await expect(
      confirm(account.card, [
        {
          ...(b as NonNullable<typeof b>),
          categoryId: null,
          transferWith: meal,
        },
      ]),
    ).rejects.toThrow("mudou depois da revisão");
  });

  it("a second confirmation of the same review is refused whole", async () => {
    const out = await spend(account.bank, "2026-12-12", -650, "PIX enviado");
    const rows = (
      await review(
        account.savings,
        statement([{ on: "2026-12-12", cents: 650, text: "PIX" }]),
      )
    ).map((row) => ({ ...row, transferWith: row.transfer?.id }));
    await confirm(account.savings, rows);
    await expect(confirm(account.savings, rows)).rejects.toThrow(
      "mudou depois da revisão",
    );
    expect(await rowsOf(account.savings)).toHaveLength(1);
    expect((await read(out)).kind).toBe("transfer");
  });
});

describe("undo", () => {
  it("gives the entry of the other account back as it was", async () => {
    const [kept, dropped] = [await newTag("casa"), await newTag("some")];
    const out = await spend(account.bank, "2026-12-10", -1_100, "PIX enviado", {
      categoryId: category.Outros,
      tagIds: [kept, dropped],
    });
    const lines = statement([{ on: "2026-12-11", cents: 1_100, text: "PIX" }]);
    const result = await importRows(account.savings, lines);
    // Edited meanwhile: that stays.
    await m.transactions.updateTransaction(ctx, out, {
      description: "Reserva",
      amountCents: 1_200,
    });
    await m.db.delete(m.s.tags).where(eq(m.s.tags.id, dropped));

    expect(await m.imports.undoImport(ctx, result.importId)).toEqual({
      undone: 1,
      reverted: 1,
    });
    expect(await read(out)).toMatchObject({
      kind: "expense",
      transferId: null,
      categoryId: category.Outros,
      invoiceId: null,
      amountCents: -1_200,
      description: "Reserva",
      deletedAt: null,
    });
    expect(await tagsOf(out)).toEqual([kept]);
    const [undone] = await rowsOf(account.savings);
    expect(undone).toMatchObject({ kind: "income", transferId: null });
    expect(undone?.deletedAt).not.toBeNull();
    expect(await balance(account.savings)).toBe(0);

    // The same file is new again, and pairs again.
    await m.transactions.updateTransaction(ctx, out, { amountCents: 1_100 });
    const again = await importRows(account.savings, lines);
    expect(again).toMatchObject({ imported: 1, transfers: 1 });
  });

  it("leaves out a category archived meanwhile", async () => {
    const old = await m.categories.createCategory("ana", {
      kind: "expense",
      name: `Antiga ${sequence}`,
      icon: "carrot",
      color: "cat-1",
    });
    const out = await spend(account.bank, "2026-12-10", -1_300, "PIX enviado", {
      categoryId: old,
    });
    const { importId } = await importRows(
      account.savings,
      statement([{ on: "2026-12-10", cents: 1_300, text: "PIX" }]),
    );
    await m.db
      .update(m.s.categories)
      .set({ archivedAt: new Date() })
      .where(eq(m.s.categories.id, old));
    await m.imports.undoImport(ctx, importId);
    expect(await read(out)).toMatchObject({
      kind: "expense",
      categoryId: null,
    });
  });

  it("puts a card's entry back on its invoice, or on the one of its new date", async () => {
    const there = await spend(
      account.card,
      "2026-12-10",
      1_400,
      "PAGAMENTO RECEBIDO",
    );
    expect(await invoiceMonth(there)).toBe("2027-01");
    const pay = () =>
      importRows(
        account.bank,
        statement([{ on: "2026-12-10", cents: -1_400, text: "PAGTO FATURA" }]),
      );
    const first = await pay();
    expect(await invoiceMonth(there)).toBe("2026-12");
    await m.imports.undoImport(ctx, first.importId);
    expect(await invoiceMonth(there)).toBe("2027-01");

    const second = await pay();
    await m.transactions.updateTransaction(ctx, there, {
      occurredOn: "2026-11-20",
    });
    await m.imports.undoImport(ctx, second.importId);
    expect(await read(there)).toMatchObject({
      kind: "income",
      occurredOn: "2026-11-20",
    });
    expect(await invoiceMonth(there)).toBe("2026-12");
  });

  it("works in either order when both sides were imported", async () => {
    for (const order of ["first", "second"] as const) {
      const cents = order === "first" ? 1_500 : 1_600;
      const a = await importRows(
        account.card,
        statement([{ on: "2026-12-10", cents, text: "PAGAMENTO RECEBIDO" }]),
      );
      const b = await importRows(
        account.bank,
        statement([{ on: "2026-12-10", cents: -cents, text: "PAGTO FATURA" }]),
      );
      expect(b.transfers).toBe(1);
      const [onCard] = (await rowsOf(account.card)).filter(
        (row) => row.amountCents === cents,
      );
      const [onBank] = (await rowsOf(account.bank)).filter(
        (row) => row.amountCents === -cents,
      );
      const [one, two] = order === "first" ? [a, b] : [b, a];
      expect(await m.imports.undoImport(ctx, one.importId)).toEqual({
        undone: 1,
        reverted: 1,
      });
      const left = await read((order === "first" ? onBank : onCard)?.id ?? "");
      expect(left).toMatchObject({
        kind: order === "first" ? "expense" : "income",
        transferId: null,
        categoryId: null,
        deletedAt: null,
      });
      expect(await m.imports.undoImport(ctx, two.importId)).toEqual({
        undone: 1,
        reverted: 0,
      });
      const both = await m.db
        .select()
        .from(m.s.transactions)
        .where(
          and(
            inArray(m.s.transactions.id, [onCard?.id ?? "", onBank?.id ?? ""]),
            eq(m.s.transactions.kind, "transfer"),
          ),
        );
      expect(both).toEqual([]);
    }
  });

  it("keeps a transfer the person deleted as deleted", async () => {
    const out = await spend(account.bank, "2026-12-10", -1_700, "PIX enviado", {
      categoryId: category.Outros,
    });
    const { importId } = await importRows(
      account.savings,
      statement([
        { on: "2026-12-10", cents: 1_700, text: "PIX" },
        { on: "2026-12-10", cents: 10, text: "Rendimento" },
      ]),
    );
    const deleted = await m.transactions.deleteTransaction(ctx, out);
    expect(deleted).toHaveLength(2);
    expect(await m.imports.undoImport(ctx, importId)).toEqual({
      undone: 1,
      reverted: 0,
    });
    const row = await read(out);
    expect(row).toMatchObject({
      kind: "expense",
      transferId: null,
      categoryId: category.Outros,
    });
    expect(row.deletedAt).not.toBeNull();
  });
});
