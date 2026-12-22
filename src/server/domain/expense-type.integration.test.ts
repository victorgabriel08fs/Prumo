// Tipo de gasto (doc 03 §16) against a real (in-memory) Postgres. First, with
// nobody correcting anything, "gasto variável" is exactly the rule that came
// before it (no recurrence, no installment plan), written by hand here.
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.DATABASE_URL = "pglite:memory";

type Domain = {
  db: typeof import("../db/client")["db"];
  schema: typeof import("../db/schema");
  accounts: typeof import("./accounts");
  categories: typeof import("./categories");
  context: typeof import("./context");
  reports: typeof import("./reports");
  transactions: typeof import("./transactions");
  types: typeof import("./expense-type");
};

type Ctx = import("./context").UserContext;
type Input = import("./transactions").TransactionInput;

let d: Domain;
let ana: Ctx;
let bruno: Ctx;
const account = {} as Record<"ana" | "bruno" | "anaCard", string>;
const category = {} as Record<
  "groceries" | "fair" | "housing" | "brunoGroceries",
  string
>;

// 14/out/2026, 12:00 in São Paulo.
const NOW = Date.UTC(2026, 9, 14, 15, 0, 0);
const FROM = "2026-07-01";
const TO = "2026-10-31";

const expense = (
  ctx: Ctx,
  description: string,
  amountCents: number,
  occurredOn: string,
  extra: Partial<Input> = {},
) =>
  d.transactions.createTransaction(ctx, {
    kind: "expense",
    amountCents,
    accountId: ctx === ana ? account.ana : account.bruno,
    categoryId: ctx === ana ? category.groceries : category.brunoGroceries,
    description,
    occurredOn,
    ...extra,
  });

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
    db,
    schema,
    accounts: await import("./accounts"),
    categories: await import("./categories"),
    context: await import("./context"),
    reports: await import("./reports"),
    transactions: await import("./transactions"),
    types: await import("./expense-type"),
  };
  ana = await d.context.getUserContext("ana", { now: NOW });
  bruno = await d.context.getUserContext("bruno", { now: NOW });
  account.ana = await d.accounts.createAccount("ana", {
    name: "Conta da Ana",
    type: "checking",
    initialBalanceCents: 0,
  });
  account.anaCard = await d.accounts.createAccount("ana", {
    name: "Cartão",
    type: "credit_card",
    initialBalanceCents: 0,
    card: { limitCents: 500_000, closingDay: 5, dueDay: 12 },
  });
  account.bruno = await d.accounts.createAccount("bruno", {
    name: "Conta do Bruno",
    type: "checking",
    initialBalanceCents: 0,
  });
  const idOf = async (userId: string, name: string) => {
    const found = (await d.categories.listCategories(userId)).find(
      (item) => item.name === name && item.kind === "expense",
    );
    if (!found) throw new Error(`categoria ${name}`);
    return found.id;
  };
  category.groceries = await idOf("ana", "Mercado");
  category.housing = await idOf("ana", "Moradia");
  category.brunoGroceries = await idOf("bruno", "Mercado");
  const [fair] = await db
    .insert(schema.categories)
    .values({
      userId: "ana",
      kind: "expense",
      name: "Feira",
      icon: "carrot",
      color: "cat-2",
      parentId: category.groceries,
    })
    .returning({ id: schema.categories.id });
  category.fair = fair?.id ?? "";

  // One-offs, on the account, on the card, in a subcategory and without one.
  await expense(ana, "Compra do mês", 41_037, "2026-10-10");
  await expense(ana, "Compra do mês", 10_000, "2026-09-10");
  await expense(ana, "Padaria", 1_250, "2026-10-10", {
    accountId: account.anaCard,
  });
  await expense(ana, "Banca de frutas", 3_300, "2026-10-10", {
    categoryId: category.fair,
  });
  await expense(ana, "Sem categoria", 777, "2026-10-11", { categoryId: null });
  // The same name with and without a recurrence, on the same days.
  await expense(ana, "Aluguel", 210_000, "2026-08-05", {
    categoryId: category.housing,
    recurrence: { freq: "monthly" },
  });
  await expense(ana, "Aluguel", 200_000, "2026-07-05", {
    categoryId: category.housing,
  });
  await expense(ana, "Diarista", 15_000, "2026-09-02", {
    categoryId: category.housing,
    recurrence: { freq: "weekly" },
  });
  // Installments, on the account and on the card.
  await expense(ana, "Geladeira", 100_001, "2026-08-10", {
    categoryId: category.housing,
    installments: 3,
  });
  await expense(ana, "Tênis", 36_000, "2026-09-10", {
    accountId: account.anaCard,
    installments: 2,
  });
  // Pending and deleted ones stay out.
  await expense(ana, "Agendada", 9_900, "2026-10-20", { paid: false });
  const gone = await expense(ana, "Apagada", 8_800, "2026-10-10");
  await d.transactions.deleteTransaction(ana, gone.ids[0] ?? "");
  // Refunds: one smaller than the day's spending, one alone on its day.
  await db.insert(schema.transactions).values([
    {
      userId: "ana",
      accountId: account.ana,
      categoryId: category.groceries,
      kind: "expense",
      amountCents: 1_037,
      description: "Estorno",
      occurredOn: "2026-10-10",
    },
    {
      userId: "ana",
      accountId: account.ana,
      categoryId: category.groceries,
      kind: "expense",
      amountCents: 5_000,
      description: "Estorno",
      occurredOn: "2026-10-12",
    },
  ]);
  // Income, recurring too, and Bruno's spending on the same days and names.
  await d.transactions.createTransaction(ana, {
    kind: "income",
    amountCents: 700_000,
    accountId: account.ana,
    categoryId: null,
    description: "Salário",
    occurredOn: "2026-08-05",
    recurrence: { freq: "monthly" },
  });
  await expense(bruno, "Compra do mês", 99_900, "2026-10-10");
  await expense(bruno, "Aluguel", 88_800, "2026-08-05", {
    recurrence: { freq: "monthly" },
  });
}, 120_000);

/** The rule before the correction by hand: no recurrence and no installment. */
async function oldRule(userId: string) {
  const t = d.schema.transactions;
  const parents = new Map(
    (await d.db.select().from(d.schema.categories)).map((row) => [
      row.id,
      row.parentId ?? row.id,
    ]),
  );
  const rows = (await d.db.select().from(t).where(eq(t.userId, userId))).filter(
    (row) =>
      row.deletedAt === null &&
      row.status === "paid" &&
      row.occurredOn >= FROM &&
      row.occurredOn <= TO,
  );
  const days = new Map<
    string,
    { variableCents: number; recurringCents: number; incomeCents: number }
  >();
  const byCategory = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const day = days.get(row.occurredOn) ?? {
      variableCents: 0,
      recurringCents: 0,
      incomeCents: 0,
    };
    days.set(row.occurredOn, day);
    if (row.kind === "income") day.incomeCents += row.amountCents;
    if (row.kind !== "expense") continue;
    if (row.recurrenceId !== null || row.installmentPlanId !== null) {
      day.recurringCents -= row.amountCents;
      continue;
    }
    day.variableCents -= row.amountCents;
    const root = row.categoryId && parents.get(row.categoryId);
    if (!root) continue;
    const of = byCategory.get(root) ?? new Map<string, number>();
    of.set(row.occurredOn, (of.get(row.occurredOn) ?? 0) - row.amountCents);
    byCategory.set(root, of);
  }
  const money = new Map(
    [...days]
      .map(([day, sums]): [string, typeof sums] => [
        day,
        {
          variableCents: Math.max(0, sums.variableCents),
          recurringCents: Math.max(0, sums.recurringCents),
          incomeCents: Math.max(0, sums.incomeCents),
        },
      ])
      .filter(
        ([, sums]) =>
          sums.variableCents + sums.recurringCents + sums.incomeCents > 0,
      ),
  );
  const variable = new Map(
    [...byCategory]
      .map(([id, of]): [string, Map<string, number>] => [
        id,
        new Map([...of].filter(([, cents]) => cents > 0)),
      ])
      .filter(([, of]) => of.size > 0),
  );
  return { money, variable };
}

describe("without any correction", () => {
  it("paidMoneyByDay and variableOnly give the old rule's result", async () => {
    for (const ctx of [ana, bruno]) {
      const old = await oldRule(ctx.userId);
      expect(old.money.size).toBeGreaterThan(1);
      expect(await d.reports.paidMoneyByDay(ctx, FROM, TO)).toEqual(old.money);
      expect(
        await d.reports.paidExpensesByMainCategoryDay(ctx, FROM, TO, {
          variableOnly: true,
        }),
      ).toEqual(old.variable);
    }
    // The case is not trivial: the refund lowered the day, and stayed there.
    const old = await oldRule("ana");
    expect(old.money.get("2026-10-10")?.variableCents).toBe(44_550);
    expect(old.money.get("2026-10-10")?.recurringCents).toBe(51_333);
    expect(old.money.has("2026-10-12")).toBe(false);
  });
});

/** The entry as the Extrato lists it: its type and who decided it. */
async function typeOf(ctx: Ctx, id: string) {
  const item = await d.transactions.getTransaction(ctx, id);
  if (!item) throw new Error(`lançamento ${id}`);
  return [item.expenseType, item.expenseTypeSource];
}

const created = async (...args: Parameters<typeof expense>) => {
  const { ids } = await expense(...args);
  const [first] = ids;
  if (!first) throw new Error("lançamento");
  return { first, ids };
};

describe("precedence", () => {
  it("automatic: installment, fixed in a series, variable otherwise; none for income", async () => {
    const plan = await created(ana, "Sofá", 30_000, "2026-10-01", {
      installments: 3,
    });
    const series = await created(ana, "Academia", 10_990, "2026-10-01", {
      recurrence: { freq: "monthly" },
    });
    const single = await created(ana, "Cinema", 4_000, "2026-10-01");
    const income = await d.transactions.createTransaction(ana, {
      kind: "income",
      amountCents: 100,
      accountId: account.ana,
      categoryId: null,
      description: "Cinema",
      occurredOn: "2026-10-01",
    });
    expect(await typeOf(ana, plan.first)).toEqual(["installment", null]);
    expect(await typeOf(ana, series.first)).toEqual(["fixed", null]);
    expect(await typeOf(ana, single.first)).toEqual(["variable", null]);
    expect(await typeOf(ana, income.ids[0] ?? "")).toEqual([null, null]);
  });

  it("installment > entry > name (without a series) > series > structure", async () => {
    const set = d.types.setExpenseType;
    const single = await created(ana, "Gás", 12_000, "2026-10-02");
    const series = await created(ana, "Gás", 12_000, "2026-10-03", {
      recurrence: { freq: "monthly" },
    });
    const plan = await created(ana, "Gás", 12_000, "2026-10-04", {
      installments: 2,
    });
    await set(ana, single.first, { type: "fixed", scope: "name" });
    expect(await typeOf(ana, single.first)).toEqual(["fixed", "name"]);
    // The entry's own correction wins over the name's.
    const other = await created(ana, "Gás", 9_000, "2026-10-05");
    expect(await typeOf(ana, other.first)).toEqual(["fixed", "name"]);
    await set(ana, other.first, { type: "variable", scope: "entry" });
    expect(await typeOf(ana, other.first)).toEqual(["variable", "entry"]);
    expect(await typeOf(ana, single.first)).toEqual(["fixed", "name"]);
    // The name's rule reaches neither the series nor the installments.
    await set(ana, single.first, { type: "variable", scope: "name" });
    expect(await typeOf(ana, series.first)).toEqual(["fixed", null]);
    expect(await typeOf(ana, plan.first)).toEqual(["installment", null]);
    await set(ana, series.first, { type: "variable", scope: "series" });
    for (const id of series.ids) {
      expect(await typeOf(ana, id)).toEqual(["variable", "series"]);
    }
    // Back to automatic, one scope at a time.
    expect(
      await set(ana, series.first, { type: null, scope: "series" }),
    ).toMatchObject({ expenseType: "fixed" });
    expect(
      await set(ana, other.first, { type: null, scope: "name" }),
    ).toMatchObject({ expenseType: "variable" });
    expect(await typeOf(ana, other.first)).toEqual(["variable", null]);
    expect(await typeOf(ana, single.first)).toEqual(["variable", null]);
  });

  it("the reports follow the correction, and the sums still add up", async () => {
    const day = "2026-10-06";
    const light = await created(ana, "Energia", 19_000, day);
    const gym = await created(ana, "Lanche fixo", 5_000, day, {
      recurrence: { freq: "monthly" },
    });
    const money = async () =>
      (await d.reports.paidMoneyByDay(ana, day, day)).get(day);
    const inCategory = async () =>
      (
        await d.reports.paidExpensesByMainCategoryDay(ana, day, day, {
          variableOnly: true,
        })
      )
        .get(category.groceries)
        ?.get(day);
    expect(await money()).toMatchObject({
      variableCents: 19_000,
      recurringCents: 5_000,
    });
    await d.types.setExpenseType(ana, light.first, {
      type: "fixed",
      scope: "name",
    });
    await d.types.setExpenseType(ana, gym.first, {
      type: "variable",
      scope: "series",
    });
    expect(await money()).toMatchObject({
      variableCents: 5_000,
      recurringCents: 19_000,
    });
    expect(await inCategory()).toBe(5_000);
  });
});

describe("the months ahead", () => {
  it("the name's rule catches entries created later, in another case and accent, never another person's", async () => {
    const first = await created(ana, "Água", 8_000, "2026-09-08");
    const brunos = await created(bruno, "Água", 8_000, "2026-09-08");
    await d.types.setExpenseType(ana, first.first, {
      type: "fixed",
      scope: "name",
    });
    const later = await created(ana, "AGUA", 8_300, "2026-10-08");
    const longer = await created(ana, "Água de coco", 900, "2026-10-08");
    expect(await typeOf(ana, later.first)).toEqual(["fixed", "name"]);
    expect(await typeOf(ana, longer.first)).toEqual(["variable", null]);
    expect(await typeOf(bruno, brunos.first)).toEqual(["variable", null]);
  });

  it("the series' correction goes along with Este e os próximos", async () => {
    const { ids, first } = await created(ana, "Luz", 20_000, "2026-08-07", {
      recurrence: { freq: "monthly" },
    });
    await d.types.setExpenseType(ana, first, {
      type: "variable",
      scope: "series",
    });
    const third = ids[2] ?? "";
    await d.transactions.updateTransaction(
      ana,
      third,
      { amountCents: 25_000 },
      "future",
    );
    const t = d.schema.transactions;
    const rows = await d.db
      .select({ id: t.id, recurrenceId: t.recurrenceId })
      .from(t)
      .where(eq(t.description, "Luz"));
    expect(new Set(rows.map((row) => row.recurrenceId)).size).toBe(2);
    for (const row of rows) {
      expect(await typeOf(ana, row.id)).toEqual(["variable", "series"]);
    }
  });
});

describe("Desfazer", () => {
  it("puts back the entry, the name's rule and the series", async () => {
    const single = await created(ana, "Feirinha", 3_000, "2026-10-09");
    const twin = await created(ana, "Feirinha", 3_000, "2026-10-08");
    const { setExpenseType: set, restoreExpenseType: restore } = d.types;
    const own = await set(ana, single.first, { type: "fixed", scope: "entry" });
    // "Todos com este nome" clears the entry's own; undoing brings it back.
    const byName = await set(ana, single.first, {
      type: "variable",
      scope: "name",
    });
    expect(byName.undo).toMatchObject({ entryType: "fixed", nameType: null });
    const again = await set(ana, twin.first, { type: "fixed", scope: "name" });
    expect(again.undo).toMatchObject({ nameType: "variable" });
    await restore(ana, again.undo);
    expect(await typeOf(ana, twin.first)).toEqual(["variable", "name"]);
    await restore(ana, byName.undo);
    expect(await typeOf(ana, twin.first)).toEqual(["variable", null]);
    expect(await typeOf(ana, single.first)).toEqual(["fixed", "entry"]);
    await restore(ana, own.undo);
    expect(await typeOf(ana, single.first)).toEqual(["variable", null]);

    const series = await created(ana, "Revista", 2_000, "2026-10-01", {
      recurrence: { freq: "monthly" },
    });
    const changed = await set(ana, series.first, {
      type: "variable",
      scope: "series",
    });
    await restore(ana, changed.undo);
    expect(await typeOf(ana, series.first)).toEqual(["fixed", null]);
  });
});

describe("refusals", () => {
  it("installments, other kinds, deleted entries and the wrong scope", async () => {
    const set = d.types.setExpenseType;
    const plan = await created(ana, "Mesa", 30_000, "2026-10-01", {
      installments: 3,
    });
    const series = await created(ana, "Jornal", 3_000, "2026-10-01", {
      recurrence: { freq: "monthly" },
    });
    const single = await created(ana, "Livro", 3_000, "2026-10-01");
    const income = await d.transactions.createTransaction(ana, {
      kind: "income",
      amountCents: 100,
      accountId: account.ana,
      categoryId: null,
      description: "Venda",
      occurredOn: "2026-10-01",
    });
    const type = "fixed" as const;
    await expect(
      set(ana, plan.first, { type, scope: "entry" }),
    ).rejects.toThrow("parcela");
    await expect(
      set(ana, income.ids[0] ?? "", { type, scope: "entry" }),
    ).rejects.toThrow("Só despesas");
    for (const scope of ["entry", "name"] as const) {
      await expect(set(ana, series.first, { type, scope })).rejects.toThrow(
        "se repete",
      );
    }
    await expect(
      set(ana, single.first, { type, scope: "series" }),
    ).rejects.toThrow("não se repete");
    await d.transactions.deleteTransaction(ana, single.first);
    await expect(
      set(ana, single.first, { type, scope: "entry" }),
    ).rejects.toThrow("não encontrado");
  });

  it("someone else's ids, when correcting and when undoing", async () => {
    const { setExpenseType: set, restoreExpenseType: restore } = d.types;
    const single = await created(ana, "Xerox", 500, "2026-10-01");
    const series = await created(ana, "Clube", 500, "2026-10-01", {
      recurrence: { freq: "monthly" },
    });
    await expect(
      set(bruno, single.first, { type: "fixed", scope: "entry" }),
    ).rejects.toThrow("não encontrado");
    const mine = await set(ana, single.first, { type: "fixed", scope: "name" });
    const mineToo = await set(ana, series.first, {
      type: "variable",
      scope: "series",
    });
    await expect(restore(bruno, mine.undo)).rejects.toThrow("não encontrado");
    await expect(restore(bruno, mineToo.undo)).rejects.toThrow(
      "não encontrado",
    );
    expect(await typeOf(ana, single.first)).toEqual(["fixed", "name"]);
    expect(await typeOf(ana, series.first)).toEqual(["variable", "series"]);
    const rules = d.schema.expenseTypeRules;
    expect(
      await d.db.select().from(rules).where(eq(rules.userId, "bruno")),
    ).toEqual([]);
  });
});
