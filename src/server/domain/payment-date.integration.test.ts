// "Marcar como pago" with the day of the payment (doc 01, markAsPaid), against
// a real (in-memory) Postgres, on 18/dez/2026.
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
process.env.DATABASE_URL = "pglite:memory";

type Domain = {
  accounts: typeof import("./accounts");
  goals: typeof import("./goals");
  transactions: typeof import("./transactions");
};

let d: Domain;
let db: typeof import("../db/client").db;
let schema: typeof import("../db/schema");
let ctx: import("./context").UserContext;
let intruder: import("./context").UserContext;
const ids = {} as Record<"checking" | "savings" | "card", string>;

// 18/dez/2026, 12:00 in São Paulo.
const NOW = Date.UTC(2026, 11, 18, 15, 0, 0);
const TODAY = "2026-12-18";

async function pending(
  occurredOn: string,
  patch: Partial<import("./transactions").TransactionInput> = {},
) {
  const { ids: created } = await d.transactions.createTransaction(ctx, {
    kind: "expense",
    accountId: ids.checking,
    categoryId: null,
    amountCents: 10_000,
    occurredOn,
    description: "Conta",
    paid: false,
    ...patch,
  });
  const id = created[0] as string;
  return id;
}

async function row(id: string) {
  const [found] = await db
    .select()
    .from(schema.transactions)
    .where(eq(schema.transactions.id, id));
  if (!found) throw new Error(`lançamento ${id}`);
  return found;
}

async function recurrence() {
  const [created] = await db
    .insert(schema.recurrences)
    .values({
      userId: "owner",
      accountId: ids.checking,
      kind: "expense",
      amountCents: 10_000,
      description: "Internet",
      freq: "monthly",
      startOn: "2026-10-10",
      generatedUntil: "2026-12-31",
    })
    .returning({ id: schema.recurrences.id });
  return (created as { id: string }).id;
}

async function recurring(occurredOn: string, recurrenceId: string) {
  const id = await pending(occurredOn);
  await db
    .update(schema.transactions)
    .set({ recurrenceId })
    .where(eq(schema.transactions.id, id));
  return id;
}

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  ({ db } = await import("../db/client"));
  await migrate(db as never, { migrationsFolder: "drizzle" });
  schema = await import("../db/schema");
  const { ensureOwnerDefaults } = await import("../db/seed-defaults");
  await db.insert(schema.user).values([
    { id: "owner", name: "Ana", email: "ana@exemplo.com" },
    { id: "intruder", name: "Outra pessoa", email: "outra@exemplo.com" },
  ]);
  await ensureOwnerDefaults("owner");
  await ensureOwnerDefaults("intruder");
  d = {
    accounts: await import("./accounts"),
    goals: await import("./goals"),
    transactions: await import("./transactions"),
  };
  const context = await import("./context");
  ctx = await context.getUserContext("owner", { now: NOW });
  intruder = await context.getUserContext("intruder", { now: NOW });
  ids.checking = await d.accounts.createAccount("owner", {
    name: "Conta",
    type: "checking",
    initialBalanceCents: 500_000,
  });
  ids.savings = await d.accounts.createAccount("owner", {
    name: "Poupança",
    type: "savings",
    initialBalanceCents: 0,
  });
  ids.card = await d.accounts.createAccount("owner", {
    name: "Cartão",
    type: "credit_card",
    initialBalanceCents: 0,
    card: { limitCents: 550_000, closingDay: 17, dueDay: 25 },
  });
});

describe("setTransactionPaid with paidOn", () => {
  it("moves a past entry to the day of the payment", async () => {
    const id = await pending("2026-12-10");
    const result = await d.transactions.setTransactionPaid(ctx, id, true, {
      paidOn: "2026-12-12",
    });
    expect(result).toEqual({ previousOccurredOn: "2026-12-10" });
    const after = await row(id);
    expect(after.occurredOn).toBe("2026-12-12");
    expect(after.status).toBe("paid");
    expect(after.paidAt).not.toBeNull();
  });

  it("without paidOn keeps the date, as before", async () => {
    const id = await pending("2026-12-10");
    const result = await d.transactions.setTransactionPaid(ctx, id, true);
    expect(result).toEqual({ previousOccurredOn: "2026-12-10" });
    const after = await row(id);
    expect(after.occurredOn).toBe("2026-12-10");
    expect(after.status).toBe("paid");
  });

  it("accepts today and rejects a day in the future", async () => {
    const id = await pending("2026-12-10");
    await expect(
      d.transactions.setTransactionPaid(ctx, id, true, {
        paidOn: "2026-12-19",
      }),
    ).rejects.toThrow("A data do pagamento não pode ser no futuro.");
    expect((await row(id)).status).toBe("pending");
    expect((await row(id)).occurredOn).toBe("2026-12-10");
    await d.transactions.setTransactionPaid(ctx, id, true, { paidOn: TODAY });
    expect((await row(id)).occurredOn).toBe(TODAY);
  });

  it("does not rewrite the date of an entry that is already paid", async () => {
    const id = await pending("2026-12-10");
    await d.transactions.setTransactionPaid(ctx, id, true, {
      paidOn: "2026-12-12",
    });
    const paidAt = (await row(id)).paidAt;
    await d.transactions.setTransactionPaid(ctx, id, true, {
      paidOn: "2026-12-15",
    });
    const after = await row(id);
    expect(after.occurredOn).toBe("2026-12-12");
    expect(after.paidAt).toEqual(paidAt);
  });

  it("undo with restoreOccurredOn puts the original date back", async () => {
    const id = await pending("2026-12-10");
    const { previousOccurredOn } = await d.transactions.setTransactionPaid(
      ctx,
      id,
      true,
      { paidOn: "2026-12-12" },
    );
    await d.transactions.setTransactionPaid(ctx, id, false, {
      restoreOccurredOn: previousOccurredOn,
    });
    const after = await row(id);
    expect(after.occurredOn).toBe("2026-12-10");
    expect(after.status).toBe("pending");
    expect(after.paidAt).toBeNull();
  });

  it("refuses a card entry and an installment", async () => {
    const card = await pending("2026-12-20", { accountId: ids.card });
    await expect(
      d.transactions.setTransactionPaid(ctx, card, true, {
        paidOn: "2026-12-12",
      }),
    ).rejects.toThrow("pago na data em que está registrado");
    expect(await row(card)).toMatchObject({
      occurredOn: "2026-12-20",
      status: "pending",
    });

    const { ids: parcels } = await d.transactions.createTransaction(ctx, {
      kind: "expense",
      accountId: ids.checking,
      categoryId: null,
      amountCents: 30_000,
      occurredOn: "2026-12-10",
      description: "Geladeira",
      installments: 3,
      paid: false,
    });
    await expect(
      d.transactions.setTransactionPaid(ctx, parcels[0] as string, true, {
        paidOn: "2026-12-12",
      }),
    ).rejects.toThrow("pago na data em que está registrado");
    expect((await row(parcels[0] as string)).occurredOn).toBe("2026-12-10");
  });

  it("refuses a goal contribution", async () => {
    const goal = await d.goals.createGoal(ctx, {
      name: "Viagem",
      icon: "piggy-bank",
      color: "cat-3",
      targetCents: 100_000,
      targetDate: null,
      accountId: null,
      savedCents: 0,
      monthlyPlanCents: 10_000,
      expectedRate: null,
    });
    const id = await pending("2026-12-10");
    await db
      .update(schema.transactions)
      .set({ goalId: goal })
      .where(eq(schema.transactions.id, id));
    await expect(
      d.transactions.setTransactionPaid(ctx, id, true, {
        paidOn: "2026-12-12",
      }),
    ).rejects.toThrow("pago na data em que está registrado");
    expect((await row(id)).occurredOn).toBe("2026-12-10");
  });

  it("moves both legs of a transfer", async () => {
    const { transferId } = await d.transactions.createTransfer(ctx, {
      fromAccountId: ids.checking,
      toAccountId: ids.savings,
      amountCents: 5_000,
      occurredOn: "2026-12-10",
      paid: false,
    });
    const legs = await db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.transferId, transferId));
    expect(legs).toHaveLength(2);
    await d.transactions.setTransactionPaid(ctx, legs[0]?.id as string, true, {
      paidOn: "2026-12-14",
    });
    const after = await db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.transferId, transferId));
    expect(after.map((leg) => leg.occurredOn)).toEqual([
      "2026-12-14",
      "2026-12-14",
    ]);
    expect(after.every((leg) => leg.status === "paid")).toBe(true);
  });

  describe("recurring", () => {
    it("moves it when the day is free", async () => {
      const recurrenceId = await recurrence();
      const id = await recurring("2026-11-10", recurrenceId);
      await d.transactions.setTransactionPaid(ctx, id, true, {
        paidOn: "2026-11-12",
      });
      expect((await row(id)).occurredOn).toBe("2026-11-12");
    });

    it("rejects a day held by another occurrence, changing nothing", async () => {
      const recurrenceId = await recurrence();
      const first = await recurring("2026-10-10", recurrenceId);
      await recurring("2026-10-11", recurrenceId);
      await expect(
        d.transactions.setTransactionPaid(ctx, first, true, {
          paidOn: "2026-10-11",
        }),
      ).rejects.toThrow(
        "Já existe um lançamento desta conta em 11/10. Escolha outra data.",
      );
      expect(await row(first)).toMatchObject({
        occurredOn: "2026-10-10",
        status: "pending",
        paidAt: null,
      });
    });

    it("counts a deleted occurrence as holding its day", async () => {
      const recurrenceId = await recurrence();
      const first = await recurring("2026-09-10", recurrenceId);
      const second = await recurring("2026-09-12", recurrenceId);
      await db
        .update(schema.transactions)
        .set({ deletedAt: new Date() })
        .where(eq(schema.transactions.id, second));
      await expect(
        d.transactions.setTransactionPaid(ctx, first, true, {
          paidOn: "2026-09-12",
        }),
      ).rejects.toThrow("Já existe um lançamento desta conta em 12/09");
      expect((await row(first)).occurredOn).toBe("2026-09-10");
    });

    it("rejects undoing onto a taken day", async () => {
      const recurrenceId = await recurrence();
      const id = await recurring("2026-08-10", recurrenceId);
      await d.transactions.setTransactionPaid(ctx, id, true, {
        paidOn: "2026-08-12",
      });
      // Another occurrence takes the original day while this one is paid.
      await db.insert(schema.transactions).values({
        userId: "owner",
        accountId: ids.checking,
        kind: "expense",
        amountCents: 10_000,
        occurredOn: "2026-08-10",
        description: "Internet",
        status: "pending",
        recurrenceId,
      });
      await expect(
        d.transactions.setTransactionPaid(ctx, id, false, {
          restoreOccurredOn: "2026-08-10",
        }),
      ).rejects.toThrow("Já existe um lançamento desta conta em 10/08");
      expect((await row(id)).status).toBe("paid");
    });
  });

  it("treats another person's id as not found", async () => {
    const id = await pending("2026-12-10");
    await expect(
      d.transactions.setTransactionPaid(intruder, id, true, {
        paidOn: "2026-12-12",
      }),
    ).rejects.toThrow("não encontrado");
    expect(await row(id)).toMatchObject({
      occurredOn: "2026-12-10",
      status: "pending",
    });
  });
});

describe("setTransactionsPaid", () => {
  const pay = (list: string[], paidOn: string | null) =>
    d.transactions.setTransactionsPaid(ctx, list, paidOn);
  const undo = (
    paid: { id: string; previousOccurredOn: string }[],
    who = ctx,
  ) =>
    d.transactions.undoTransactionsPaid(
      who,
      paid.map((item) => ({
        id: item.id,
        restoreOccurredOn: item.previousOccurredOn,
      })),
    );
  async function legsOf(transferId: string) {
    return db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.transferId, transferId));
  }

  it("moves mixed dates to one day and undoes each to its own", async () => {
    const past = await pending("2026-12-10");
    const now = await pending(TODAY);
    const future = await pending("2026-12-22");
    const { paid, skipped } = await pay([future, now, past], "2026-12-15");
    expect(skipped).toEqual([]);
    expect(paid).toEqual([
      { id: past, previousOccurredOn: "2026-12-10" },
      { id: now, previousOccurredOn: TODAY },
      { id: future, previousOccurredOn: "2026-12-22" },
    ]);
    expect(await row(past)).toMatchObject({
      status: "paid",
      occurredOn: "2026-12-15",
    });
    expect((await row(past)).paidAt).not.toBeNull();
    // The chosen day counts for the one dated today too.
    expect((await row(now)).occurredOn).toBe("2026-12-15");
    expect((await row(future)).occurredOn).toBe("2026-12-15");

    await undo(paid);
    for (const [id, occurredOn] of [
      [past, "2026-12-10"],
      [now, TODAY],
      [future, "2026-12-22"],
    ] as const) {
      expect(await row(id)).toMatchObject({
        status: "pending",
        paidAt: null,
        occurredOn,
      });
    }
  });

  it("with no day pays each one on its record's day, never in the future", async () => {
    const past = await pending("2026-12-10");
    const future = await pending("2026-12-22");
    await pay([past, future], null);
    expect((await row(past)).occurredOn).toBe("2026-12-10");
    expect(await row(future)).toMatchObject({
      status: "paid",
      occurredOn: TODAY,
    });
  });

  it("refuses a day in the future", async () => {
    const id = await pending("2026-12-10");
    await expect(pay([id], "2026-12-19")).rejects.toThrow(
      "A data do pagamento não pode ser no futuro.",
    );
    expect((await row(id)).status).toBe("pending");
  });

  it("keeps the day of card, installment, goal and invoice payment", async () => {
    const card = await pending("2026-12-10", { accountId: ids.card });
    const { ids: parcels } = await d.transactions.createTransaction(ctx, {
      kind: "expense",
      accountId: ids.checking,
      categoryId: null,
      amountCents: 30_000,
      occurredOn: "2026-12-09",
      installments: 3,
      paid: false,
    });
    const goal = await d.goals.createGoal(ctx, {
      name: "Reserva",
      icon: "piggy-bank",
      color: "cat-3",
      targetCents: 100_000,
      targetDate: null,
      accountId: null,
      savedCents: 0,
      monthlyPlanCents: 10_000,
      expectedRate: null,
    });
    const saving = await pending("2026-12-08");
    await db
      .update(schema.transactions)
      .set({ goalId: goal })
      .where(eq(schema.transactions.id, saving));
    const { transferId } = await d.transactions.createTransfer(ctx, {
      fromAccountId: ids.checking,
      toAccountId: ids.card,
      amountCents: 5_000,
      occurredOn: "2026-12-07",
      paid: false,
    });
    const out = (await legsOf(transferId)).find((leg) => leg.amountCents < 0);
    expect(out?.invoiceId).toBeNull();
    const { items } = await d.transactions.listTransactions(ctx, {
      start: "2026-12-07",
      end: "2026-12-10",
    });
    const locked = (id?: string) => items.find((i) => i.id === id)?.dateLocked;
    expect(locked(out?.id)).toBe(true);
    expect(locked(card)).toBe(true);
    expect(locked(saving)).toBe(false);

    const parcel = parcels[0] as string;
    const { paid } = await pay(
      [card, parcel, saving, out?.id as string],
      "2026-12-15",
    );
    expect(paid).toHaveLength(4);
    expect(await row(card)).toMatchObject({
      status: "paid",
      occurredOn: "2026-12-10",
    });
    expect((await row(parcel)).occurredOn).toBe("2026-12-09");
    expect((await row(saving)).occurredOn).toBe("2026-12-08");
    for (const leg of await legsOf(transferId)) {
      expect(leg).toMatchObject({ status: "paid", occurredOn: "2026-12-07" });
    }
  });

  it("refuses an adjustment (a goal contribution included)", async () => {
    const id = await pending("2026-12-10");
    const adjustment = await pending("2026-12-10");
    await db
      .update(schema.transactions)
      .set({ kind: "adjustment", status: "paid" })
      .where(eq(schema.transactions.id, adjustment));
    await expect(pay([id, adjustment], TODAY)).rejects.toThrow(
      "Ajustes de saldo não são marcados como pagos.",
    );
    expect((await row(id)).status).toBe("pending");
  });

  it("moves both legs of a transfer once, even when both are sent", async () => {
    const { transferId } = await d.transactions.createTransfer(ctx, {
      fromAccountId: ids.checking,
      toAccountId: ids.savings,
      amountCents: 5_000,
      occurredOn: "2026-12-10",
      paid: false,
    });
    const legs = await legsOf(transferId);
    const { paid } = await pay(
      legs.map((leg) => leg.id),
      "2026-12-14",
    );
    expect(paid).toHaveLength(1);
    for (const leg of await legsOf(transferId)) {
      expect(leg).toMatchObject({ status: "paid", occurredOn: "2026-12-14" });
    }
    await undo(paid);
    for (const leg of await legsOf(transferId)) {
      expect(leg).toMatchObject({
        status: "pending",
        paidAt: null,
        occurredOn: "2026-12-10",
      });
    }
  });

  it("pays the oldest occurrence and leaves the one that collides", async () => {
    const recurrenceId = await recurrence();
    const second = await recurring("2026-11-10", recurrenceId);
    const first = await recurring("2026-10-10", recurrenceId);
    const other = await pending("2026-12-10");
    const { paid, skipped } = await pay([second, other, first], TODAY);
    expect(paid.map((item) => item.id)).toEqual([first, other]);
    expect(skipped).toEqual([
      { id: second, description: "Conta", date: TODAY },
    ]);
    expect(await row(second)).toMatchObject({
      status: "pending",
      occurredOn: "2026-11-10",
    });
  });

  it("counts a deleted occurrence as holding its day", async () => {
    const recurrenceId = await recurrence();
    const id = await recurring("2026-10-10", recurrenceId);
    const gone = await recurring("2026-10-12", recurrenceId);
    await db
      .update(schema.transactions)
      .set({ deletedAt: new Date() })
      .where(eq(schema.transactions.id, gone));
    const { paid, skipped } = await pay([id], "2026-10-12");
    expect(paid).toEqual([]);
    expect(skipped).toMatchObject([{ id, date: "2026-10-12" }]);
  });

  it("leaves what was already paid out of the result", async () => {
    const done = await pending("2026-12-10");
    await d.transactions.setTransactionPaid(ctx, done, true);
    const id = await pending("2026-12-11");
    const { paid } = await pay([done, id], TODAY);
    expect(paid.map((item) => item.id)).toEqual([id]);
    await undo(paid);
    expect(await row(done)).toMatchObject({
      status: "paid",
      occurredOn: "2026-12-10",
    });
  });

  it("undoes everything or nothing", async () => {
    const recurrenceId = await recurrence();
    const bill = await recurring("2026-08-10", recurrenceId);
    const other = await pending("2026-08-09");
    const { paid } = await pay([bill, other], "2026-08-12");
    await recurring("2026-08-10", recurrenceId);
    await expect(undo(paid)).rejects.toThrow(
      "Já existe um lançamento desta conta em 10/08",
    );
    expect(await row(other)).toMatchObject({
      status: "paid",
      occurredOn: "2026-08-12",
    });
  });

  it("another person's or a deleted id refuses the whole batch", async () => {
    const mine = await pending("2026-12-10");
    const deleted = await pending("2026-12-10");
    await d.transactions.deleteTransaction(ctx, deleted);
    await expect(pay([mine, deleted], TODAY)).rejects.toThrow("não encontrado");
    expect((await row(mine)).status).toBe("pending");

    const theirs = await d.accounts.createAccount("intruder", {
      name: "Conta",
      type: "checking",
      initialBalanceCents: 0,
    });
    const { ids: foreign } = await d.transactions.createTransaction(intruder, {
      kind: "expense",
      accountId: theirs,
      categoryId: null,
      amountCents: 1_000,
      occurredOn: "2026-12-10",
      paid: false,
    });
    await expect(pay([mine, foreign[0] as string], TODAY)).rejects.toThrow(
      "não encontrado",
    );
    expect((await row(mine)).status).toBe("pending");
    expect((await row(foreign[0] as string)).status).toBe("pending");

    const { paid } = await pay([mine], TODAY);
    await expect(undo(paid, intruder)).rejects.toThrow("não encontrado");
    expect((await row(mine)).status).toBe("paid");
  });
});
