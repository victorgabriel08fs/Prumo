// "Dinheiro e humor" against a real (in-memory) Postgres: what counts as
// variable spending, recurring spending and income per day, the overview of
// the Humor tab and the mood levels of the Extrato, each account apart.
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.DATABASE_URL = "pglite:memory";

type Domain = {
  accounts: typeof import("./accounts");
  categories: typeof import("./categories");
  context: typeof import("./context");
  mood: typeof import("./mood");
  moodMoney: typeof import("./mood-money");
  reports: typeof import("./reports");
  transactions: typeof import("./transactions");
};

let d: Domain;
let ana: import("./context").UserContext;
let bruno: import("./context").UserContext;
const ids = {} as Record<
  "checking" | "card" | "reserve" | "groceries" | "salary" | "brunoChecking",
  string
>;

// 14/out/2026, 12:00 in São Paulo.
const NOW = Date.UTC(2026, 9, 14, 15, 0, 0);

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const { db } = await import("../db/client");
  await migrate(db as never, { migrationsFolder: "drizzle" });
  const schema = await import("../db/schema");
  const { ensureOwnerDefaults } = await import("../db/seed-defaults");
  await db.insert(schema.user).values([
    { id: "ana", name: "Ana", email: "ana@exemplo.com" },
    { id: "bruno", name: "Bruno", email: "bruno@exemplo.com" },
  ]);
  await ensureOwnerDefaults("ana");
  await ensureOwnerDefaults("bruno");
  d = {
    accounts: await import("./accounts"),
    categories: await import("./categories"),
    context: await import("./context"),
    mood: await import("./mood"),
    moodMoney: await import("./mood-money"),
    reports: await import("./reports"),
    transactions: await import("./transactions"),
  };
  ana = await d.context.getUserContext("ana", { now: NOW });
  bruno = await d.context.getUserContext("bruno", { now: NOW });

  ids.checking = await d.accounts.createAccount("ana", {
    name: "Conta principal",
    type: "checking",
    initialBalanceCents: 0,
  });
  ids.reserve = await d.accounts.createAccount("ana", {
    name: "Reserva",
    type: "investment",
    initialBalanceCents: 0,
  });
  ids.card = await d.accounts.createAccount("ana", {
    name: "Cartão",
    type: "credit_card",
    initialBalanceCents: 0,
    card: { limitCents: 500_000, closingDay: 5, dueDay: 12 },
  });
  ids.brunoChecking = await d.accounts.createAccount("bruno", {
    name: "Conta do Bruno",
    type: "checking",
    initialBalanceCents: 0,
  });
  const categories = await d.categories.listCategories("ana");
  const find = (name: string) => {
    const found = categories.find((category) => category.name === name);
    if (!found) throw new Error(`categoria ${name}`);
    return found.id;
  };
  ids.groceries = find("Mercado");
  ids.salary = find("Salário");
  const brunoGroceries = (await d.categories.listCategories("bruno")).find(
    (category) => category.name === "Mercado",
  );

  const t = d.transactions;
  const expense = (
    accountId: string,
    amountCents: number,
    occurredOn: string,
    extra: Partial<import("./transactions").TransactionInput> = {},
  ) =>
    t.createTransaction(ana, {
      kind: "expense",
      amountCents,
      accountId,
      categoryId: ids.groceries,
      description: "Gasto",
      occurredOn,
      ...extra,
    });
  // 10/out: one-off 1000 + card purchase 300 (variable); an installment of
  // 2000/2 and a monthly recurrence of 500 (recurring); a transfer (out).
  await expense(ids.checking, 1000, "2026-10-10");
  await expense(ids.card, 300, "2026-10-10");
  await expense(ids.checking, 2000, "2026-10-10", { installments: 2 });
  await expense(ids.checking, 500, "2026-10-10", {
    recurrence: { freq: "monthly" },
  });
  await t.createTransfer(ana, {
    fromAccountId: ids.checking,
    toAccountId: ids.reserve,
    amountCents: 7000,
    occurredOn: "2026-10-10",
  });
  // 12/out: pending and deleted expenses stay out.
  await expense(ids.checking, 900, "2026-10-12", { paid: false });
  const deleted = await expense(ids.checking, 800, "2026-10-12");
  await t.deleteTransaction(ana, deleted.ids[0]);
  // 05/out: recurring salary counts as income.
  await t.createTransaction(ana, {
    kind: "income",
    amountCents: 500_000,
    accountId: ids.checking,
    categoryId: ids.salary,
    description: "Salário",
    occurredOn: "2026-10-05",
    recurrence: { freq: "monthly" },
  });
  // Bruno's spending on the same day never reaches Ana.
  await t.createTransaction(bruno, {
    kind: "expense",
    amountCents: 99_900,
    accountId: ids.brunoChecking,
    categoryId: brunoGroceries?.id ?? null,
    description: "Do Bruno",
    occurredOn: "2026-10-10",
  });

  await d.mood.saveMoodEntry(ana, { day: "2026-10-09", level: 1 });
  await d.mood.saveMoodEntry(ana, {
    day: "2026-10-10",
    level: 4,
    note: "nota privada",
  });
  await d.mood.saveMoodEntry(ana, { day: "2026-10-13", level: 2 });
  await d.mood.saveMoodEntry(bruno, { day: "2026-10-10", level: 5 });
}, 120_000);

describe("paidMoneyByDay", () => {
  it("splits variable, recurring and income; transfers, pending and deleted stay out", async () => {
    const money = await d.reports.paidMoneyByDay(
      ana,
      "2026-10-01",
      "2026-10-14",
    );
    expect(money.get("2026-10-10")).toEqual({
      variableCents: 1300,
      recurringCents: 1500,
      incomeCents: 0,
    });
    expect(money.get("2026-10-05")).toEqual({
      variableCents: 0,
      recurringCents: 0,
      incomeCents: 500_000,
    });
    expect(money.has("2026-10-12")).toBe(false);
    expect([...money.keys()].sort()).toEqual(["2026-10-05", "2026-10-10"]);
  });

  it("leaves recurrences and installments out of the variable categories", async () => {
    const all = await d.reports.paidExpensesByMainCategoryDay(
      ana,
      "2026-10-10",
      "2026-10-10",
    );
    const variable = await d.reports.paidExpensesByMainCategoryDay(
      ana,
      "2026-10-10",
      "2026-10-10",
      { variableOnly: true },
    );
    expect(all.get(ids.groceries)?.get("2026-10-10")).toBe(2800);
    expect(variable.get(ids.groceries)?.get("2026-10-10")).toBe(1300);
  });
});

describe("moodLevelsBetween", () => {
  it("gives only the person's own levels, never the note", async () => {
    const levels = await d.mood.moodLevelsBetween(
      ana,
      "2026-10-01",
      "2026-10-31",
    );
    expect(Object.fromEntries(levels)).toEqual({
      "2026-10-09": 1,
      "2026-10-10": 4,
      "2026-10-13": 2,
    });
    const other = await d.mood.moodLevelsBetween(
      bruno,
      "2026-10-01",
      "2026-10-31",
    );
    expect(Object.fromEntries(other)).toEqual({ "2026-10-10": 5 });
  });
});

describe("moodMoneyOf", () => {
  it("lists 30 days, today first, with the money and the Extrato of each", async () => {
    const overview = await d.moodMoney.moodMoneyOf(ana);
    expect(overview.to).toBe("2026-10-14");
    expect(overview.history).toHaveLength(30);
    expect(overview.history[0].day).toBe("2026-10-14");
    const tenth = overview.history.find((row) => row.day === "2026-10-10");
    expect(tenth?.money).toEqual({
      variableCents: 1300,
      recurringCents: 1500,
      incomeCents: 0,
    });
    expect(tenth?.entry?.level).toBe(4);
    expect(tenth?.statementHref).toBe("/extrato?dia=2026-10-10");
    expect(overview.history[0].money).toEqual({
      variableCents: 0,
      recurringCents: 0,
      incomeCents: 0,
    });
  });

  it("stops the next-day comparison at yesterday", async () => {
    const overview = await d.moodMoney.moodMoneyOf(ana);
    // 09/out (bad) → 10/out counts; 13/out (bad) → today does not.
    expect(overview.money.nextDay.lowDays).toBe(1);
    expect(overview.money.nextDay.highDays).toBe(1);
    expect(overview.money.spending.low.days).toBe(2);
    expect(overview.money.afterIncome.events).toBe(1);
  });

  it("uses variable spending only in the same-day comparison", async () => {
    const overview = await d.moodMoney.moodMoneyOf(ana);
    expect(overview.money.spending.levels[3]).toMatchObject({
      days: 1,
      totalCents: 1300,
    });
    const insight = await d.mood.moodSpendingInsight(ana);
    expect(insight.levels[3].totalCents).toBe(1300);
    expect(insight.strength).toBeNull();
  });
});
