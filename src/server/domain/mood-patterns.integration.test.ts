// Patterns of the mood with spending and income (Assistente) against a real
// (in-memory) Postgres: only the person's paid expenses and income count,
// transfers, pending and deleted rows stay out, a sub-category adds up to its
// main one, and no mood means no patterns.
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.DATABASE_URL = "pglite:memory";

type Domain = {
  accounts: typeof import("./accounts");
  categories: typeof import("./categories");
  context: typeof import("./context");
  mood: typeof import("./mood");
  patterns: typeof import("./mood-patterns");
  reports: typeof import("./reports");
  transactions: typeof import("./transactions");
};

let d: Domain;
let ana: import("./context").UserContext;
let bruno: import("./context").UserContext;
let checking: string;
let savings: string;

// 14/out/2026, 12:00 in São Paulo.
const NOW = Date.UTC(2026, 9, 14, 15, 0, 0);
const day = (n: number) => `2026-10-${String(n).padStart(2, "0")}`;

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const client = await import("../db/client");
  await migrate(client.db as never, { migrationsFolder: "drizzle" });
  const schema = await import("../db/schema");
  const { ensureOwnerDefaults } = await import("../db/seed-defaults");
  await client.db.insert(schema.user).values([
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
    patterns: await import("./mood-patterns"),
    reports: await import("./reports"),
    transactions: await import("./transactions"),
  };
  ana = await d.context.getUserContext("ana", { now: NOW });
  bruno = await d.context.getUserContext("bruno", { now: NOW });
  checking = await d.accounts.createAccount("ana", {
    name: "Conta",
    type: "checking",
    initialBalanceCents: 0,
  });
  savings = await d.accounts.createAccount("ana", {
    name: "Poupança",
    type: "savings",
    initialBalanceCents: 0,
  });
}, 120_000);

describe("moodPatternsOf", () => {
  it("is empty without any mood", async () => {
    const result = await d.patterns.moodPatternsOf(ana);
    expect(result.patterns).toEqual([]);
    expect(result.to).toBe("2026-10-14");
    expect(result.from).toBe("2026-07-17");
  });

  it("finds the spending pattern from the person's own paid expenses only", async () => {
    // Six bad days with a big expense, six good days with none.
    for (let n = 1; n <= 6; n++) {
      await d.mood.saveMoodEntry(ana, { day: day(n), level: 1 });
      await d.transactions.createTransaction(ana, {
        kind: "expense",
        amountCents: 8_000,
        accountId: checking,
        categoryId: null,
        description: "Gasto",
        occurredOn: day(n),
      });
    }
    for (let n = 7; n <= 12; n++) {
      await d.mood.saveMoodEntry(ana, { day: day(n), level: 5 });
    }
    // Noise that must not count: a transfer, a pending expense, a deleted one
    // and someone else's expense on the good days.
    await d.transactions.createTransfer(ana, {
      fromAccountId: checking,
      toAccountId: savings,
      amountCents: 90_000,
      occurredOn: day(8),
    });
    await d.transactions.createTransaction(ana, {
      kind: "expense",
      amountCents: 70_000,
      accountId: checking,
      categoryId: null,
      description: "Pendente",
      occurredOn: day(9),
      paid: false,
    });
    const removed = await d.transactions.createTransaction(ana, {
      kind: "expense",
      amountCents: 60_000,
      accountId: checking,
      categoryId: null,
      description: "Apagado",
      occurredOn: day(10),
    });
    await d.transactions.deleteTransaction(ana, removed.ids[0] ?? "");
    const brunoAccount = await d.accounts.createAccount("bruno", {
      name: "Conta",
      type: "checking",
      initialBalanceCents: 0,
    });
    await d.transactions.createTransaction(bruno, {
      kind: "expense",
      amountCents: 99_900,
      accountId: brunoAccount,
      categoryId: null,
      description: "Do Bruno",
      occurredOn: day(11),
    });

    const result = await d.patterns.moodPatternsOf(ana);
    const spending = result.patterns.find((p) => p.kind === "spending_mood");
    expect(spending).toBeDefined();
    expect(result.patterns.length).toBeGreaterThan(0);
    // Bruno has no mood: nothing for him.
    expect((await d.patterns.moodPatternsOf(bruno)).patterns).toEqual([]);
  });
});

describe("moodPatternsOf with recurring expenses", () => {
  it("does not create spending_mood from recurring expenses on bad days", async () => {
    const schema = await import("../db/schema");
    const client = await import("../db/client");
    const { ensureOwnerDefaults } = await import("../db/seed-defaults");
    await client.db
      .insert(schema.user)
      .values({ id: "carla", name: "Carla", email: "carla@exemplo.com" });
    await ensureOwnerDefaults("carla");
    const carla = await d.context.getUserContext("carla", { now: NOW });
    const account = await d.accounts.createAccount("carla", {
      name: "Conta",
      type: "checking",
      initialBalanceCents: 0,
    });
    // Six bad days with a big monthly recurring expense, six good days with
    // none: only variable spending counts, so there is nothing to find.
    for (let n = 1; n <= 6; n++) {
      await d.mood.saveMoodEntry(carla, { day: day(n), level: 1 });
      await d.transactions.createTransaction(carla, {
        kind: "expense",
        amountCents: 8_000,
        accountId: account,
        categoryId: null,
        description: "Assinatura",
        occurredOn: day(n),
        recurrence: { freq: "monthly" },
      });
    }
    for (let n = 7; n <= 12; n++) {
      await d.mood.saveMoodEntry(carla, { day: day(n), level: 5 });
    }
    const result = await d.patterns.moodPatternsOf(carla);
    expect(result.patterns.some((p) => p.kind === "spending_mood")).toBe(
      false,
    );
    expect(result.patterns.some((p) => p.kind === "category_mood")).toBe(
      false,
    );
  });
});

describe("the readings of reports", () => {
  it("adds a sub-category to its main one and leaves out what does not count", async () => {
    const list = await d.categories.listCategories("ana", "expense");
    const parent = list.find((c) => !c.parentId);
    if (!parent) throw new Error("no category");
    const child = await d.categories.createCategory("ana", {
      name: "Filha de teste",
      kind: "expense",
      icon: "utensils",
      color: "cat-2",
      parentId: parent.id,
    });
    const childId = child;
    await d.transactions.createTransaction(ana, {
      kind: "expense",
      amountCents: 1_200,
      accountId: checking,
      categoryId: childId,
      description: "Sub",
      occurredOn: day(13),
    });
    await d.transactions.createTransaction(ana, {
      kind: "expense",
      amountCents: 800,
      accountId: checking,
      categoryId: parent.id,
      description: "Principal",
      occurredOn: day(13),
    });
    const byCategory = await d.reports.paidExpensesByMainCategoryDay(
      ana,
      day(13),
      day(13),
    );
    expect(byCategory.get(parent.id)?.get(day(13))).toBe(2_000);
    expect(
      (await d.reports.paidExpensesByMainCategoryDay(bruno, day(13), day(13)))
        .size,
    ).toBe(0);
  });

  it("counts paid income, not pending, and only the person's", async () => {
    await d.transactions.createTransaction(ana, {
      kind: "income",
      amountCents: 300_000,
      accountId: checking,
      categoryId: null,
      description: "Salário",
      occurredOn: day(5),
    });
    await d.transactions.createTransaction(ana, {
      kind: "income",
      amountCents: 50_000,
      accountId: checking,
      categoryId: null,
      description: "A receber",
      occurredOn: day(6),
      paid: false,
    });
    const income = await d.reports.paidIncomeByDay(ana, day(1), day(14));
    expect(income.get(day(5))).toBe(300_000);
    expect(income.has(day(6))).toBe(false);
    expect((await d.reports.paidIncomeByDay(bruno, day(1), day(14))).size).toBe(
      0,
    );
  });
});
