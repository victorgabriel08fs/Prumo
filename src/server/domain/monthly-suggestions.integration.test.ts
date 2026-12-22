// "Isso parece mensal" after an import, against a real (in-memory) Postgres:
// what is suggested, what "Repetir todo mês" writes, and what the undo of the
// suggestion and of the import take back.
import { and, asc, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
process.env.DATABASE_URL = "pglite:memory";

type Modules = {
  db: typeof import("../db/client")["db"];
  s: typeof import("../db/schema");
  accounts: typeof import("./accounts");
  categories: typeof import("./categories");
  context: typeof import("./context");
  imports: typeof import("./imports");
  monthly: typeof import("./monthly-suggestions");
  recurrences: typeof import("./recurrences");
  subscriptions: typeof import("./subscriptions");
  transactions: typeof import("./transactions");
};
let m: Modules;
type Ctx = import("./context").UserContext;
let ctx: Ctx;
let otherCtx: Ctx;
let category = "";
let bank = "";
let card = "";

// Tuesday, 22 Dec 2026, 12:00 in São Paulo.
const NOW = Date.UTC(2026, 11, 22, 15, 0, 0);
const DAYS = ["2026-10-05", "2026-11-05", "2026-12-05"];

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
    categories: await import("./categories"),
    context: await import("./context"),
    imports: await import("./imports"),
    monthly: await import("./monthly-suggestions"),
    recurrences: await import("./recurrences"),
    subscriptions: await import("./subscriptions"),
    transactions: await import("./transactions"),
  };
  ctx = await m.context.getUserContext("ana", { now: NOW });
  otherCtx = await m.context.getUserContext("bruno", { now: NOW });
  const list = await m.categories.listCategories("ana");
  category = list.find((item) => item.name === "Assinaturas")?.id ?? "";
}, 120_000);

beforeEach(async () => {
  await m.db.delete(m.s.transactions);
  await m.db.delete(m.s.recurrences);
  await m.db.delete(m.s.recurrenceDismissals);
  bank = await m.accounts.createAccount("ana", {
    name: "Itaú",
    type: "checking",
    initialBalanceCents: 0,
  });
  card = await m.accounts.createAccount("ana", {
    name: "Roxinho",
    type: "credit_card",
    initialBalanceCents: 0,
    card: { limitCents: 500_000, closingDay: 1, dueDay: 10 },
  });
});

function bring(
  accountId: string,
  days: readonly string[] = DAYS,
  description = "NETFLIX.COM",
  cents = -5_590,
) {
  return m.imports.confirmImport(ctx, {
    accountId,
    format: "ofx",
    fileRows: days.length,
    duplicates: 0,
    rows: days.map((occurredOn) => ({
      occurredOn,
      amountCents: cents,
      description,
      externalId: `ofx:${description}:${occurredOn}`,
      categoryId: category,
    })),
  });
}
const suggest = (importId: string, who = ctx) =>
  m.monthly.monthlySuggestions(who, importId);
/** Imports and returns the id of the entry of the only suggestion. */
async function suggested(accountId = bank, days = DAYS) {
  const { importId } = await bring(accountId, days);
  const [item] = await suggest(importId);
  if (!item) throw new Error("sem sugestão");
  return { importId, id: item.transactionId };
}
const ledger = () =>
  m.db
    .select()
    .from(m.s.transactions)
    .orderBy(asc(m.s.transactions.occurredOn));
const rules = () => m.db.select().from(m.s.recurrences);

describe("monthlySuggestions", () => {
  it("suggests what the import completed, with its day and account", async () => {
    await bring(bank, DAYS.slice(0, 2));
    const { importId } = await bring(bank, DAYS.slice(2));
    const [last] = (await ledger()).slice(-1);
    expect(await suggest(importId)).toEqual([
      {
        transactionId: last?.id,
        description: "NETFLIX.COM",
        amountCents: 5_590,
        day: 5,
        accountName: "Itaú",
      },
    ]);
  });

  it("shows nothing of someone else's import", async () => {
    const { importId } = await suggested();
    expect(await suggest(importId, otherCtx)).toEqual([]);
  });
});

describe("createFromSuggestion", () => {
  it("adopts the imported entry and schedules only days after today", async () => {
    const { id } = await suggested();
    const [tag] = await m.db
      .insert(m.s.tags)
      .values({ userId: "ana", name: "casa" })
      .returning();
    await m.db
      .insert(m.s.transactionTags)
      .values({ transactionId: id, tagId: tag?.id ?? "" });
    const before = await ledger();

    const { recurrenceId } = await m.monthly.createFromSuggestion(ctx, id);
    expect(await rules()).toEqual([
      expect.objectContaining({
        id: recurrenceId,
        accountId: bank,
        categoryId: category,
        amountCents: -5_590,
        freq: "monthly",
        interval: 1,
        byMonthDay: 5,
        startOn: "2026-12-05",
        endOn: null,
        generatedUntil: "2027-02-20",
      }),
    ]);
    const after = await ledger();
    const created = after.filter((row) => !before.some((b) => b.id === row.id));
    expect(
      created.map((row) => [row.occurredOn, row.status, row.paidAt]),
    ).toEqual([
      ["2027-01-05", "pending", null],
      ["2027-02-05", "pending", null],
    ]);
    for (const row of created) {
      expect(row).toMatchObject({
        recurrenceId,
        categoryId: category,
        amountCents: -5_590,
        importId: null,
      });
    }
    // The ones already there: only the last one joined the recurrence.
    for (const row of before) {
      expect(after.find((item) => item.id === row.id)).toMatchObject({
        status: "paid",
        occurredOn: row.occurredOn,
        recurrenceId: row.id === id ? recurrenceId : null,
      });
    }
    const tags = await m.db.select().from(m.s.transactionTags);
    expect(tags).toHaveLength(3);

    const report = await m.recurrences.materializeRecurrences({ now: NOW });
    expect(report.created).toBe(0);
    const summary = await m.subscriptions.monthlySubscriptions(ctx);
    expect(JSON.stringify(summary)).toContain("NETFLIX.COM");
  });

  it("twice creates one recurrence", async () => {
    const { id } = await suggested();
    const [first, second] = await Promise.all([
      m.monthly.createFromSuggestion(ctx, id),
      m.monthly.createFromSuggestion(ctx, id),
    ]);
    expect(second).toEqual(first);
    expect(await rules()).toHaveLength(1);
    expect(await ledger()).toHaveLength(5);
  });

  it("does not create a day between the last one and today", async () => {
    const { id } = await suggested(bank, [
      "2026-09-20",
      "2026-10-20",
      "2026-11-20",
    ]);
    await m.monthly.createFromSuggestion(ctx, id);
    expect((await ledger()).map((row) => row.occurredOn)).toEqual([
      "2026-09-20",
      "2026-10-20",
      "2026-11-20",
      "2027-01-20",
      "2027-02-20",
    ]);
  });

  it("does not charge twice a bill that came before its usual day", async () => {
    // Usually on the 26th; the last one came on the 22nd.
    const { id } = await suggested(bank, [
      "2026-10-26",
      "2026-11-26",
      "2026-12-22",
    ]);
    await m.monthly.createFromSuggestion(ctx, id);
    expect(
      (await ledger())
        .filter((row) => row.status === "pending")
        .map((row) => row.occurredOn),
    ).toEqual(["2027-01-26"]);
  });

  it("skips a month the person already typed", async () => {
    const { id } = await suggested();
    await m.transactions.createTransaction(ctx, {
      kind: "expense",
      amountCents: 5_590,
      accountId: bank,
      categoryId: null,
      description: "Netflix.com",
      occurredOn: "2027-01-08",
    });
    await m.monthly.createFromSuggestion(ctx, id);
    expect(
      (await ledger())
        .filter((row) => row.status === "pending")
        .map((row) => row.occurredOn),
    ).toEqual(["2027-01-08", "2027-02-05"]);
  });

  it("puts each occurrence on the card's invoice of its date", async () => {
    const { id } = await suggested(card);
    await m.monthly.createFromSuggestion(ctx, id);
    const pending = (await ledger()).filter((row) => row.status === "pending");
    const invoices = await m.db
      .select()
      .from(m.s.cardInvoices)
      .where(eq(m.s.cardInvoices.accountId, card));
    // Closes on the 1st: a purchase on the 5th falls due the month after.
    expect(
      pending.map(
        (row) =>
          invoices.find((invoice) => invoice.id === row.invoiceId)?.dueDate,
      ),
    ).toEqual(["2027-02-10", "2027-03-10"]);
  });

  it("refuses what no longer holds and what is someone else's", async () => {
    const { id } = await suggested();
    await expect(m.monthly.createFromSuggestion(otherCtx, id)).rejects.toThrow(
      "Lançamento não encontrado(a).",
    );
    await m.db
      .update(m.s.transactions)
      .set({ amountCents: -9_000 })
      .where(eq(m.s.transactions.id, id));
    await expect(m.monthly.createFromSuggestion(ctx, id)).rejects.toThrow(
      "Esta sugestão não vale mais.",
    );
    expect(await rules()).toEqual([]);
  });
});

describe("undoFromSuggestion", () => {
  it("removes what it scheduled and frees the imported entry", async () => {
    const { importId, id } = await suggested();
    const before = await ledger();
    const { recurrenceId } = await m.monthly.createFromSuggestion(ctx, id);
    await expect(
      m.monthly.undoFromSuggestion(otherCtx, recurrenceId),
    ).rejects.toThrow("não encontrado");
    await m.monthly.undoFromSuggestion(ctx, recurrenceId);
    expect(await rules()).toEqual([]);
    expect(
      (await ledger()).map((row) => ({ ...row, updatedAt: null })),
    ).toEqual(before.map((row) => ({ ...row, updatedAt: null })));
    expect(await suggest(importId)).toHaveLength(1);
  });

  it("refuses after 10 minutes and for other recurrences", async () => {
    const { id } = await suggested();
    const { recurrenceId } = await m.monthly.createFromSuggestion(ctx, id);
    await expect(
      m.monthly.undoFromSuggestion(
        ctx,
        recurrenceId,
        Date.now() + 11 * 60 * 1000,
      ),
    ).rejects.toThrow("Não dá mais para desfazer");
    const { ids } = await m.transactions.createTransaction(ctx, {
      kind: "expense",
      amountCents: 1_000,
      accountId: bank,
      categoryId: null,
      description: "Academia",
      occurredOn: "2026-12-20",
      recurrence: { freq: "monthly" },
    });
    const [own] = await m.db
      .select()
      .from(m.s.transactions)
      .where(eq(m.s.transactions.id, ids[0] as string));
    await expect(
      m.monthly.undoFromSuggestion(ctx, own?.recurrenceId ?? ""),
    ).rejects.toThrow("Não dá mais para desfazer");
    expect(await rules()).toHaveLength(2);
  });
});

describe("setSuggestionDismissed", () => {
  it("holds for the next imports until undone", async () => {
    const { importId, id } = await suggested();
    await expect(
      m.monthly.setSuggestionDismissed(otherCtx, id, true),
    ).rejects.toThrow("não encontrado");
    await m.monthly.setSuggestionDismissed(ctx, id, true);
    await m.monthly.setSuggestionDismissed(ctx, id, true);
    expect(await suggest(importId)).toEqual([]);
    await expect(m.monthly.createFromSuggestion(ctx, id)).rejects.toThrow(
      "Esta sugestão não vale mais.",
    );
    await m.imports.undoImport(ctx, importId);
    const again = await bring(bank);
    expect(await suggest(again.importId)).toEqual([]);
    const [last] = (await ledger()).filter(
      (row) => row.importId === again.importId && row.occurredOn === DAYS[2],
    );
    await m.monthly.setSuggestionDismissed(ctx, last?.id ?? "", false);
    expect(await suggest(again.importId)).toHaveLength(1);
  });
});

describe("undoImport", () => {
  it("takes the suggested recurrence with it, and the file suggests again", async () => {
    const { importId, id } = await suggested();
    const { recurrenceId } = await m.monthly.createFromSuggestion(ctx, id);
    // One of the scheduled ones was paid since: it is the person's now.
    const [january] = await m.db
      .select()
      .from(m.s.transactions)
      .where(
        and(
          eq(m.s.transactions.recurrenceId, recurrenceId),
          eq(m.s.transactions.occurredOn, "2027-01-05"),
        ),
      );
    await m.transactions.setTransactionPaid(ctx, january?.id ?? "", true, {
      paidOn: "2026-12-21",
    });

    expect(await m.imports.undoImport(ctx, importId)).toEqual({
      undone: 3,
      reverted: 0,
    });
    expect(await rules()).toEqual([]);
    const left = (await ledger()).filter((row) => row.deletedAt === null);
    expect(left).toEqual([
      expect.objectContaining({
        id: january?.id,
        status: "paid",
        recurrenceId: null,
      }),
    ]);

    await m.db
      .delete(m.s.transactions)
      .where(eq(m.s.transactions.id, january?.id ?? ""));
    const again = await bring(bank);
    expect(again.imported).toBe(3);
    expect(await suggest(again.importId)).toHaveLength(1);
  });

  it("leaves other recurrences alone", async () => {
    await m.transactions.createTransaction(ctx, {
      kind: "expense",
      amountCents: 1_000,
      accountId: bank,
      categoryId: null,
      description: "Academia",
      occurredOn: "2026-12-20",
      recurrence: { freq: "monthly" },
    });
    const { importId } = await suggested();
    await m.imports.undoImport(ctx, importId);
    expect(await rules()).toHaveLength(1);
  });
});
