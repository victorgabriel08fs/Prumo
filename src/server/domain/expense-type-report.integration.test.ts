// Fixas e variáveis (doc 03 §16) against a real (in-memory) Postgres.
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.DATABASE_URL = "pglite:memory";

type Ctx = import("./context").UserContext;
type Input = import("./transactions").TransactionInput;

let db: typeof import("../db/client")["db"];
let s: typeof import("../db/schema");
let reports: typeof import("./reports");
let types: typeof import("./expense-type");
let transactions: typeof import("./transactions");
let report: typeof import("./expense-type-report")["expenseTypeReport"];
let ana: Ctx;
let bruno: Ctx;
const account: Record<string, string> = {};

// 22/dez/2026, 12:00 in São Paulo.
const NOW = Date.UTC(2026, 11, 22, 15, 0, 0);

const spend = async (
  description: string,
  amountCents: number,
  occurredOn: string,
  extra: Partial<Input> = {},
  ctx: Ctx = ana,
) => {
  const { ids } = await transactions.createTransaction(ctx, {
    kind: "expense",
    amountCents,
    accountId: account[ctx.userId] ?? "",
    categoryId: null,
    description,
    occurredOn,
    ...extra,
  });
  return ids[0] ?? "";
};

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  ({ db } = await import("../db/client"));
  await migrate(db as never, { migrationsFolder: "drizzle" });
  s = await import("../db/schema");
  reports = await import("./reports");
  types = await import("./expense-type");
  transactions = await import("./transactions");
  ({ expenseTypeReport: report } = await import("./expense-type-report"));
  const { ensureOwnerDefaults } = await import("../db/seed-defaults");
  const { createAccount } = await import("./accounts");
  const { getUserContext } = await import("./context");
  for (const id of ["ana", "bruno"]) {
    await db
      .insert(s.user)
      .values({ id, name: id, email: `${id}@exemplo.com` });
    await ensureOwnerDefaults(id);
    account[id] = await createAccount(id, {
      name: "Conta",
      type: "checking",
      initialBalanceCents: 0,
    });
  }
  ana = await getUserContext("ana", { now: NOW });
  bruno = await getUserContext("bruno", { now: NOW });

  await spend("Aluguel", 210_000, "2026-10-05", {
    recurrence: { freq: "monthly" },
  });
  await spend("Notebook", 300_000, "2026-10-08", { installments: 3 });
  await spend("Energia", 18_000, "2026-10-12");
  const energy = await spend("ENERGIA", 19_000, "2026-11-12");
  await types.setExpenseType(ana, energy, { type: "fixed", scope: "name" });
  await spend("Mercado", 40_000, "2026-11-03");
  await spend("mercado ", 5_000, "2026-11-20");
  await spend("Mercado", 99_999, "2026-11-21", { paid: false });
  await db.insert(s.transactions).values({
    userId: "ana",
    accountId: account.ana ?? "",
    kind: "expense",
    amountCents: 700,
    description: "Estorno",
    occurredOn: "2026-11-22",
  });
  await spend("Mercado", 77_700, "2026-11-03", {}, bruno);
}, 120_000);

describe("expenseTypeReport", () => {
  it("opens on the last closed month, with what each type is made of", async () => {
    const result = await report(ana, null);
    expect(result).toMatchObject({
      month: "2026-11",
      start: "2026-11-01",
      end: "2026-11-30",
      mix: {
        fixedCents: 229_000,
        installmentCents: 100_000,
        variableCents: 44_300,
        totalCents: 373_300,
      },
    });
    const { fixed, installment, variable } = result.items;
    expect(fixed).toMatchObject([
      {
        description: "Aluguel",
        cents: 210_000,
        source: null,
        recurrence: { freq: "monthly", interval: 1 },
        installment: null,
        previousCents: 210_000,
      },
      {
        description: "ENERGIA",
        cents: 19_000,
        source: "name",
        recurrence: null,
        previousCents: 18_000,
      },
    ]);
    expect(installment).toMatchObject([
      {
        description: "Notebook",
        cents: 100_000,
        installment: { number: 2, count: 3 },
      },
    ]);
    expect(variable).toMatchObject([
      { description: "mercado", cents: 45_000, count: 2, previousCents: null },
      { description: "Estorno", cents: -700, count: 1 },
    ]);
  });

  it("the lists, the composition and Categorias give the same total", async () => {
    const { items, mix } = await report(ana, "2026-11");
    const listed = Object.values(items)
      .flat()
      .reduce((sum, item) => sum + item.cents, 0);
    expect(listed).toBe(mix.totalCents);
    const { totalCents } = await reports.categoryBreakdown(
      ana,
      "2026-11-01",
      "2026-11-30",
    );
    expect(totalCents).toBe(mix.totalCents);
  });

  it("has 6 months, the empty ones too, and only closed ones", async () => {
    const result = await report(ana, "2026-10");
    expect(result.months.map((item) => item.month)).toEqual([
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
    ]);
    expect(result.months[0]).toMatchObject({ totalCents: 0, fixedPercent: 0 });
    expect(result.months.at(-1)).toMatchObject({
      fixedCents: 228_000,
      installmentCents: 100_000,
    });
    // The current month is still open.
    expect((await report(ana, "2026-12")).month).toBe("2026-11");
  });

  it("the latest entry opens the sheet, and a correction moves it", async () => {
    const { items } = await report(ana, null);
    const groceries = items.variable[0];
    const [row] = await db
      .select({ on: s.transactions.occurredOn })
      .from(s.transactions)
      .where(eq(s.transactions.id, groceries?.transactionId ?? ""));
    expect(row?.on).toBe("2026-11-20");
    // "Só este": the name is now half fixed, half variable.
    const { undo } = await types.setExpenseType(
      ana,
      groceries?.transactionId ?? "",
      { type: "fixed", scope: "entry" },
    );
    const after = await report(ana, null);
    expect(after.items.fixed.at(-1)).toMatchObject({
      cents: 5_000,
      source: "entry",
    });
    expect(after.items.variable[0]).toMatchObject({
      cents: 40_000,
      source: null,
    });
    expect(after.mix.totalCents).toBe(373_300);
    await types.restoreExpenseType(ana, undo);
  });

  it("never brings another person's", async () => {
    const result = await report(bruno, null);
    expect(result.mix.totalCents).toBe(77_700);
    expect(result.items.fixed).toEqual([]);
  });
});
