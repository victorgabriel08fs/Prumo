// Economizar (doc 03 §16) against a real (in-memory) Postgres: where to save,
// what a month costs, applying and undoing a limit, and the reserve. Each test
// has a person of its own.
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
process.env.DATABASE_URL = "pglite:memory";

type Domain = {
  db: typeof import("../db/client")["db"];
  s: typeof import("../db/schema");
  accounts: typeof import("./accounts");
  budgets: typeof import("./budgets");
  categories: typeof import("./categories");
  context: typeof import("./context");
  defaults: typeof import("../db/seed-defaults");
  goals: typeof import("./goals");
  income: typeof import("./next-income");
  moves: typeof import("./category-moves");
  reports: typeof import("./reports");
  reserve: typeof import("./reserve");
  savings: typeof import("./savings");
  transactions: typeof import("./transactions");
  types: typeof import("./expense-type");
};
type Ctx = import("./context").UserContext;
type Input = import("./transactions").TransactionInput;

let d: Domain;

// 22/dez/2026, 12:00 in São Paulo: november is closed, limits are for january.
const NOW = Date.UTC(2026, 11, 22, 15, 0, 0);
const CLOSED = ["2026-08", "2026-09", "2026-10", "2026-11"];

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const { db } = await import("../db/client");
  await migrate(db as never, { migrationsFolder: "drizzle" });
  d = {
    db,
    s: await import("../db/schema"),
    accounts: await import("./accounts"),
    budgets: await import("./budgets"),
    categories: await import("./categories"),
    context: await import("./context"),
    defaults: await import("../db/seed-defaults"),
    goals: await import("./goals"),
    income: await import("./next-income"),
    moves: await import("./category-moves"),
    reports: await import("./reports"),
    reserve: await import("./reserve"),
    savings: await import("./savings"),
    transactions: await import("./transactions"),
    types: await import("./expense-type"),
  };
}, 120_000);

type Person = {
  ctx: Ctx;
  account: string;
  category: (name: string) => string;
  spend: (
    description: string,
    amountCents: number,
    occurredOn: string,
    extra?: Partial<Input> & { category?: string },
  ) => Promise<string>;
};

let people = 0;

async function person(now = NOW): Promise<Person> {
  people += 1;
  const id = `p${people}`;
  await d.db
    .insert(d.s.user)
    .values({ id, name: id, email: `${id}@exemplo.com` });
  await d.defaults.ensureOwnerDefaults(id);
  const ctx = await d.context.getUserContext(id, { now });
  const account = await d.accounts.createAccount(id, {
    name: "Conta",
    type: "checking",
    initialBalanceCents: 0,
  });
  const names = new Map(
    (await d.categories.listCategories(id, "expense")).map((item) => [
      item.name,
      item.id,
    ]),
  );
  const category = (name: string) => {
    const found = names.get(name);
    if (!found) throw new Error(`categoria ${name}`);
    return found;
  };
  return {
    ctx,
    account,
    category,
    spend: async (description, amountCents, occurredOn, extra = {}) => {
      const { category: name = "Restaurantes", ...rest } = extra;
      const { ids } = await d.transactions.createTransaction(ctx, {
        kind: "expense",
        amountCents,
        accountId: account,
        categoryId: category(name),
        description,
        occurredOn,
        ...rest,
      });
      return ids[0] ?? "";
    },
  };
}

/** Restaurantes: 500, 520 and 540 on average, 760 in november. */
async function overspender() {
  const who = await person();
  await who.spend("Almoço", 50_000, "2026-08-01");
  await who.spend("Almoço", 52_000, "2026-09-10");
  await who.spend("Almoço", 54_000, "2026-10-10");
  await who.spend("Almoço", 40_000, "2026-11-10");
  await who.spend("Pizza", 36_000, "2026-11-20");
  return who;
}

const reserveFor = (who: Person, monthlyPlanCents = 50_000) =>
  d.reserve.saveReserve(who.ctx, {
    goalId: null,
    accountId: null,
    savedCents: 100_000,
    months: 3,
    monthlyPlanCents,
  });

/** What applying and undoing touch. */
async function stateOf(who: Person) {
  const { budgets, goals, savingCommitments } = d.s;
  const id = who.ctx.userId;
  return {
    budgets: await d.db
      .select({ month: budgets.month, cents: budgets.amountCents })
      .from(budgets)
      .where(eq(budgets.userId, id)),
    plans: await d.db
      .select({ cents: goals.monthlyPlanCents })
      .from(goals)
      .where(eq(goals.userId, id)),
    limits: await d.db
      .select({
        month: savingCommitments.month,
        limitCents: savingCommitments.limitCents,
        savingCents: savingCommitments.savingCents,
        goalId: savingCommitments.goalId,
      })
      .from(savingCommitments)
      .where(eq(savingCommitments.userId, id)),
  };
}

describe("savingsOverview", () => {
  it("points out variable spending over the person's own average, and nobody else's", async () => {
    const who = await overspender();
    const other = await person();
    await other.spend("Almoço", 900_000, "2026-08-01");
    // Inside the average, and too little: not opportunities.
    for (const month of CLOSED) {
      await who.spend("Feira", 30_000, `${month}-05`, { category: "Mercado" });
      await who.spend("Remédio", 2_000, `${month}-05`, { category: "Saúde" });
    }
    const overview = await d.savings.savingsOverview(who.ctx);
    expect(overview).toMatchObject({
      hasRecords: true,
      missingMonths: 0,
      month: "2026-11",
      targetMonth: "2027-01",
      totalCents: 24_000,
      applied: [],
    });
    expect(overview.opportunities).toEqual([
      expect.objectContaining({
        categoryId: who.category("Restaurantes"),
        name: "Restaurantes",
        lastCents: 76_000,
        averageCents: 52_000,
        savingCents: 24_000,
      }),
    ]);
  });

  it("leaves out fixed spending, installments, uncategorized, pending and archived categories", async () => {
    const who = await overspender();
    for (const month of CLOSED.slice(0, 3)) {
      await who.spend("Conserto", 10_000, `${month}-05`, {
        category: "Moradia",
      });
      await who.spend("Curso", 10_000, `${month}-05`, { category: "Educação" });
      await who.spend("Solto", 10_000, `${month}-05`, { categoryId: null });
    }
    await who.spend("Aluguel", 200_000, "2026-11-05", {
      category: "Moradia",
      recurrence: { freq: "monthly" },
    });
    await who.spend("Geladeira", 300_000, "2026-11-05", {
      category: "Moradia",
      installments: 3,
    });
    await who.spend("Previsto", 90_000, "2026-11-28", {
      category: "Moradia",
      paid: false,
    });
    await who.spend("Solto", 90_000, "2026-11-05", { categoryId: null });
    await who.spend("Curso", 90_000, "2026-11-05", { category: "Educação" });
    await d.db
      .update(d.s.categories)
      .set({ archivedAt: new Date() })
      .where(eq(d.s.categories.id, who.category("Educação")));
    const overview = await d.savings.savingsOverview(who.ctx);
    expect(overview.opportunities.map((item) => item.name)).toEqual([
      "Restaurantes",
    ]);
    // …but the composition counts them all, as the reports do.
    expect(overview.mix).toMatchObject({
      fixedCents: 200_000,
      installmentCents: 100_000,
      variableCents: 256_000,
    });
    const report = await d.reports.categoryBreakdown(
      who.ctx,
      "2026-11-01",
      "2026-11-30",
    );
    expect(overview.mix.totalCents).toBe(report.totalCents);
  });

  it("needs 4 whole closed months", async () => {
    const who = await person();
    await who.spend("Almoço", 50_000, "2026-08-02");
    await who.spend("Almoço", 50_000, "2026-09-02");
    await who.spend("Almoço", 50_000, "2026-10-02");
    await who.spend("Almoço", 90_000, "2026-11-02");
    expect(await d.savings.savingsOverview(who.ctx)).toMatchObject({
      missingMonths: 1,
      opportunities: [],
      totalCents: 0,
      // The months that are whole already make the averages.
      cost: { months: CLOSED.slice(1), variableCents: 63_333 },
    });
    const empty = await person();
    await d.db
      .delete(d.s.finAccounts)
      .where(eq(d.s.finAccounts.userId, empty.ctx.userId));
    expect(await d.savings.savingsOverview(empty.ctx)).toMatchObject({
      hasRecords: false,
      missingMonths: 4,
      cost: null,
      mix: { totalCents: 0 },
    });
  });

  it("follows the person's own first day of the month", async () => {
    const who = await person();
    await d.db
      .update(d.s.userSettings)
      .set({ monthStartDay: 5 })
      .where(eq(d.s.userSettings.userId, who.ctx.userId));
    const ctx = await d.context.getUserContext(who.ctx.userId, { now: NOW });
    await who.spend("Almoço", 10_000, "2026-08-05");
    // 4/dez still belongs to november.
    await who.spend("Almoço", 70_000, "2026-12-04");
    const overview = await d.savings.savingsOverview(ctx);
    expect(overview.month).toBe("2026-11");
    expect(overview.mix.variableCents).toBe(70_000);
  });
});

describe("what a month costs", () => {
  it("today's fixed series plus averages, without counting the rent twice nor installments", async () => {
    const who = await person();
    // Typed by hand until october, a series since november (another spelling).
    for (const month of CLOSED.slice(0, 3)) {
      await who.spend("ALUGUEL ", 200_000, `${month}-01`, {
        category: "Moradia",
      });
    }
    await who.spend("Aluguel", 210_000, "2026-11-01", {
      category: "Moradia",
      recurrence: { freq: "monthly" },
    });
    // A bill that changes every month, marked as fixed by its name.
    const energy = await who.spend("Energia", 15_000, "2026-09-05");
    await who.spend("Energia", 18_000, "2026-10-05");
    await who.spend("Energia", 21_000, "2026-11-05");
    await d.types.setExpenseType(who.ctx, energy, {
      type: "fixed",
      scope: "name",
    });
    await who.spend("Mercado", 90_000, "2026-11-10", { category: "Mercado" });
    await who.spend("Tênis", 90_000, "2026-11-10", { installments: 3 });
    // A series that varies counts by its average, not by its rule.
    const cleaner = await who.spend("Diarista", 30_000, "2026-11-15", {
      recurrence: { freq: "monthly" },
    });
    await d.types.setExpenseType(who.ctx, cleaner, {
      type: "variable",
      scope: "series",
    });
    // A series that ended no longer costs anything.
    const gym = await who.spend("Academia", 10_000, "2026-10-20", {
      recurrence: { freq: "monthly" },
    });
    const [row] = await d.db
      .select({ id: d.s.transactions.recurrenceId })
      .from(d.s.transactions)
      .where(eq(d.s.transactions.id, gym));
    await d.db
      .update(d.s.recurrences)
      .set({ endOn: "2026-11-30" })
      .where(eq(d.s.recurrences.id, row?.id ?? ""));

    const { cost } = await d.savings.savingsOverview(who.ctx);
    expect(cost).toEqual({
      fixedCents: 210_000 + 18_000,
      variableCents: 40_000,
      totalCents: 268_000,
      months: CLOSED.slice(1),
    });
  });
});

describe("savingOpportunity", () => {
  it("brings the 4 months, what weighed and what the target month holds", async () => {
    const who = await overspender();
    await who.spend("pizza", 1_000, "2026-11-25");
    await who.spend("Sushi", 500, "2026-11-25");
    await who.spend("Café", 400, "2026-11-25");
    await who.spend("Clube", 18_000, "2026-11-15", {
      recurrence: { freq: "monthly" },
    });
    const detail = await d.savings.savingOpportunity(
      who.ctx,
      who.category("Restaurantes"),
    );
    expect(detail).toMatchObject({
      status: "opportunity",
      missingMonths: 0,
      targetMonth: "2027-01",
      committedCents: 18_000,
      currentBudgetCents: null,
      applied: null,
      reserve: null,
      range: { minCents: 1_000, maxCents: 77_000 },
      comparison: { lastCents: 77_900, averageCents: 52_000 },
    });
    expect(detail?.months.map((item) => item.month)).toEqual(CLOSED);
    expect(detail?.topDescriptions).toEqual([
      { description: "Almoço", cents: 40_000, count: 1 },
      { description: "pizza", cents: 37_000, count: 2 },
      { description: "Sushi", cents: 500, count: 1 },
    ]);
  });

  it("inside the average there is nothing to limit", async () => {
    const who = await overspender();
    expect(
      await d.savings.savingOpportunity(who.ctx, who.category("Mercado")),
    ).toMatchObject({ status: "within", range: null });
    await expect(
      d.savings.applySavingLimit(who.ctx, {
        categoryId: who.category("Mercado"),
        limitCents: 1_000,
      }),
    ).rejects.toThrow("Mercado está dentro da sua média.");
  });

  it("is null for a malformed id, an income category, a subcategory and someone else's", async () => {
    const who = await overspender();
    const other = await overspender();
    const [child] = await d.db
      .insert(d.s.categories)
      .values({
        userId: who.ctx.userId,
        kind: "expense",
        name: "Delivery",
        icon: "bike",
        color: "cat-2",
        parentId: who.category("Restaurantes"),
      })
      .returning({ id: d.s.categories.id });
    const [income] = await d.categories.listCategories(
      who.ctx.userId,
      "income",
    );
    for (const id of [
      "nada",
      child?.id ?? "",
      income?.id ?? "",
      other.category("Restaurantes"),
    ]) {
      expect(await d.savings.savingOpportunity(who.ctx, id)).toBeNull();
      if (id === "nada") continue;
      await expect(
        d.savings.applySavingLimit(who.ctx, {
          categoryId: id,
          limitCents: 52_000,
        }),
      ).rejects.toThrow("Categoria não encontrado(a).");
    }
  });
});

describe("applying a limit", () => {
  it("writes the budget, the contribution and the limit; undoing leaves no trace", async () => {
    const who = await overspender();
    await who.spend("Clube", 18_000, "2026-11-15", {
      recurrence: { freq: "monthly" },
    });
    const { goalId } = await reserveFor(who);
    const before = await stateOf(who);
    const result = await d.savings.applySavingLimit(who.ctx, {
      categoryId: who.category("Restaurantes"),
      limitCents: 52_000,
    });
    expect(result).toMatchObject({
      month: "2027-01",
      budgetCents: 70_000,
      savingCents: 24_000,
      monthlyPlanCents: 74_000,
    });
    expect(await stateOf(who)).toEqual({
      budgets: [{ month: "2027-01-01", cents: 70_000 }],
      plans: [{ cents: 74_000 }],
      limits: [
        {
          month: "2027-01-01",
          limitCents: 52_000,
          savingCents: 24_000,
          goalId,
        },
      ],
    });
    await d.savings.undoSavingLimit(who.ctx, result.undo);
    expect(await stateOf(who)).toEqual(before);
  });

  it("leaves the total and shows as applied", async () => {
    const who = await overspender();
    await d.savings.applySavingLimit(who.ctx, {
      categoryId: who.category("Restaurantes"),
      limitCents: 52_000,
    });
    expect(await d.savings.savingsOverview({ ...who.ctx })).toMatchObject({
      opportunities: [],
      totalCents: 0,
      applied: [{ name: "Restaurantes", month: "2027-01", limitCents: 52_000 }],
    });
  });

  it("without a reserve only the budget changes; the one before it comes back", async () => {
    const who = await overspender();
    const categoryId = who.category("Restaurantes");
    await d.budgets.upsertBudget(who.ctx, {
      categoryId,
      month: "2027-01",
      amountCents: 90_000,
    });
    const before = await stateOf(who);
    const result = await d.savings.applySavingLimit(who.ctx, {
      categoryId,
      limitCents: 60_000,
    });
    expect(result).toMatchObject({ savingCents: 0, monthlyPlanCents: null });
    expect((await stateOf(who)).budgets).toEqual([
      { month: "2027-01-01", cents: 60_000 },
    ]);
    await d.savings.undoSavingLimit(who.ctx, result.undo);
    expect(await stateOf(who)).toEqual(before);
  });

  it("applying again replaces, and undoing it goes back to the first limit", async () => {
    const who = await overspender();
    await reserveFor(who);
    const categoryId = who.category("Restaurantes");
    await d.savings.applySavingLimit(who.ctx, {
      categoryId,
      limitCents: 52_000,
    });
    const first = await stateOf(who);
    await d.savings.applySavingLimit(who.ctx, {
      categoryId,
      limitCents: 52_000,
    });
    expect(await stateOf(who)).toEqual(first);
    const tighter = await d.savings.applySavingLimit(who.ctx, {
      categoryId,
      limitCents: 40_000,
    });
    expect((await stateOf(who)).plans).toEqual([{ cents: 86_000 }]);
    await d.savings.undoSavingLimit(who.ctx, tighter.undo);
    expect(await stateOf(who)).toEqual(first);
  });

  it("two at once count once", async () => {
    const who = await overspender();
    await reserveFor(who);
    const apply = () =>
      d.savings.applySavingLimit(who.ctx, {
        categoryId: who.category("Restaurantes"),
        limitCents: 52_000,
      });
    await Promise.all([apply(), apply()]);
    const state = await stateOf(who);
    expect(state.plans).toEqual([{ cents: 74_000 }]);
    expect(state.budgets).toHaveLength(1);
    expect(state.limits).toHaveLength(1);
  });

  it("an error halfway writes nothing", async () => {
    const who = await overspender();
    await reserveFor(who);
    const before = await stateOf(who);
    await d.db.execute(
      sql.raw(
        `alter table saving_commitments add constraint broken check (user_id <> '${who.ctx.userId}')`,
      ),
    );
    try {
      await expect(
        d.savings.applySavingLimit(who.ctx, {
          categoryId: who.category("Restaurantes"),
          limitCents: 52_000,
        }),
      ).rejects.toThrow();
    } finally {
      await d.db.execute(
        sql`alter table saving_commitments drop constraint broken`,
      );
    }
    expect(await stateOf(who)).toEqual(before);
  });

  it("refuses a limit outside the range", async () => {
    const who = await overspender();
    for (const limitCents of [500, 52_500, 77_000]) {
      await expect(
        d.savings.applySavingLimit(who.ctx, {
          categoryId: who.category("Restaurantes"),
          limitCents,
        }),
      ).rejects.toThrow("Escolha um limite até o gasto do último mês.");
    }
    expect((await stateOf(who)).budgets).toEqual([]);
  });

  it("merging the category away forgets the limit, not the contribution", async () => {
    const who = await overspender();
    await reserveFor(who);
    await d.savings.applySavingLimit(who.ctx, {
      categoryId: who.category("Restaurantes"),
      limitCents: 52_000,
    });
    await d.moves.mergeCategories(
      who.ctx.userId,
      who.category("Restaurantes"),
      who.category("Mercado"),
    );
    expect(await stateOf(who)).toMatchObject({
      limits: [],
      plans: [{ cents: 74_000 }],
    });
  });
});

describe("refusing to undo", () => {
  const applied = async () => {
    const who = await overspender();
    const { goalId } = await reserveFor(who);
    const { undo } = await d.savings.applySavingLimit(who.ctx, {
      categoryId: who.category("Restaurantes"),
      limitCents: 52_000,
    });
    return { who, goalId, undo };
  };
  const CHANGED = "O orçamento ou o aporte mudou depois. Ajuste em Planejar.";

  it("when the budget changed since: nothing is undone", async () => {
    const { who, undo } = await applied();
    await d.budgets.upsertBudget(who.ctx, {
      categoryId: undo.categoryId,
      month: undo.month,
      amountCents: 1_234,
    });
    const before = await stateOf(who);
    await expect(d.savings.undoSavingLimit(who.ctx, undo)).rejects.toThrow(
      CHANGED,
    );
    expect(await stateOf(who)).toEqual(before);
  });

  it("when the contribution changed since, and when it was undone already", async () => {
    const { who, goalId, undo } = await applied();
    await d.db
      .update(d.s.goals)
      .set({ monthlyPlanCents: 10_000 })
      .where(eq(d.s.goals.id, goalId));
    const before = await stateOf(who);
    await expect(d.savings.undoSavingLimit(who.ctx, undo)).rejects.toThrow(
      CHANGED,
    );
    expect(await stateOf(who)).toEqual(before);

    const again = await applied();
    await d.savings.undoSavingLimit(again.who.ctx, again.undo);
    await expect(
      d.savings.undoSavingLimit(again.who.ctx, again.undo),
    ).rejects.toThrow(CHANGED);
  });

  it("with someone else's undo, or someone else's goal in it", async () => {
    const { who, undo } = await applied();
    const other = await applied();
    const before = await stateOf(who);
    await expect(
      d.savings.undoSavingLimit(other.who.ctx, undo),
    ).rejects.toThrow("Meta não encontrado(a).");
    await expect(
      d.savings.undoSavingLimit(other.who.ctx, {
        ...undo,
        after: { ...undo.after, goalId: null },
      }),
    ).rejects.toThrow(CHANGED);
    expect(await stateOf(who)).toEqual(before);
    // The goal a restored limit would point at has to be the person's too.
    await expect(
      d.savings.undoSavingLimit(who.ctx, {
        ...undo,
        before: {
          ...undo.before,
          commitment: {
            month: "2026-12",
            baselineCents: 1,
            limitCents: 1,
            budgetCents: 1,
            goalId: other.goalId,
            savingCents: 0,
          },
        },
      }),
    ).rejects.toThrow("Meta não encontrado(a).");
    expect(await stateOf(who)).toEqual(before);
  });
});

describe("the reserve", () => {
  const goalsOf = (who: Person) =>
    d.db
      .select({
        id: d.s.goals.id,
        name: d.s.goals.name,
        months: d.s.goals.reserveMonths,
        targetCents: d.s.goals.targetCents,
        plan: d.s.goals.monthlyPlanCents,
      })
      .from(d.s.goals)
      .where(eq(d.s.goals.userId, who.ctx.userId))
      .orderBy(d.s.goals.createdAt);
  const trip = (who: Person, accountId: string | null = null) =>
    d.goals.createGoal(who.ctx, {
      name: "Viagem",
      icon: "plane",
      color: "cat-4",
      targetCents: 500_000,
      targetDate: "2027-12-01",
      accountId,
      savedCents: 30_000,
      monthlyPlanCents: 20_000,
      expectedRate: null,
    });

  it("is made with a target the server calculates; the client's cost is ignored with history", async () => {
    const who = await overspender();
    // (520 + 540 + 760) / 3 = 606,67 a month.
    const { targetCents } = await d.reserve.saveReserve(who.ctx, {
      goalId: null,
      accountId: null,
      savedCents: 100_000,
      months: 3,
      monthlyPlanCents: 0,
      monthlyCostCents: 1,
    });
    expect(targetCents).toBe(190_000);
    expect(await goalsOf(who)).toEqual([
      expect.objectContaining({
        name: "Reserva de emergência",
        months: 3,
        targetCents: 190_000,
        plan: null,
      }),
    ]);
    expect(await d.reserve.reserveOverview(who.ctx)).toMatchObject({
      savingCents: 24_000,
      reserve: {
        costCents: 60_667,
        monthsCovered: 1.6,
        complete: false,
        newTargetCents: null,
        nextStep: null,
        projections: { current: { eta: null }, monthsSooner: null },
      },
    });
  });

  it("without history the person says what a month costs", async () => {
    const who = await person();
    const base = {
      goalId: null,
      accountId: null,
      savedCents: 0,
      months: 6,
      monthlyPlanCents: 0,
    } as const;
    await expect(d.reserve.saveReserve(who.ctx, base)).rejects.toThrow(
      "Informe quanto custa o seu mês.",
    );
    expect(await goalsOf(who)).toEqual([]);
    expect(
      await d.reserve.saveReserve(who.ctx, {
        ...base,
        monthlyCostCents: 300_000,
      }),
    ).toMatchObject({ targetCents: 1_800_000 });
    expect(await d.reserve.reserveOverview(who.ctx)).toMatchObject({
      cost: null,
      reserve: { costCents: 300_000, monthsCovered: 0, newTargetCents: null },
    });
  });

  it("a goal turned into it keeps its name, money and deadline; the one before is a common goal again", async () => {
    const who = await overspender();
    const first = await reserveFor(who);
    const goalId = await trip(who);
    await d.reserve.saveReserve(who.ctx, {
      goalId,
      months: 1,
      monthlyPlanCents: 45_000,
    });
    expect(await goalsOf(who)).toEqual([
      expect.objectContaining({ id: first.goalId, months: null }),
      {
        id: goalId,
        name: "Viagem",
        months: 1,
        targetCents: 70_000,
        plan: 45_000,
      },
    ]);
    const [kept] = await d.db
      .select()
      .from(d.s.goals)
      .where(eq(d.s.goals.id, goalId));
    expect(kept).toMatchObject({
      initialCents: 30_000,
      targetDate: "2027-12-01",
      icon: "plane",
    });
    // Adjusting it is the same call.
    await d.reserve.saveReserve(who.ctx, {
      goalId,
      months: 6,
      monthlyPlanCents: 45_000,
    });
    expect((await goalsOf(who))[1]).toMatchObject({ months: 6 });

    await d.reserve.clearReserve(who.ctx);
    expect((await goalsOf(who)).map((goal) => goal.months)).toEqual([
      null,
      null,
    ]);
    await expect(d.reserve.clearReserve(who.ctx)).rejects.toThrow(
      "Reserva não encontrado(a).",
    );
    expect(
      (await d.reserve.reserveOverview({ ...who.ctx })).reserve,
    ).toBeNull();
  });

  it("the database allows one per person, archived ones aside", async () => {
    const who = await overspender();
    await reserveFor(who);
    const goalId = await trip(who);
    const mark = () =>
      d.db
        .update(d.s.goals)
        .set({ reserveMonths: 1 })
        .where(eq(d.s.goals.id, goalId));
    await expect(mark()).rejects.toThrow();
    await d.goals.archiveGoal(who.ctx, goalId);
    await mark();
    // An archived goal is no reserve and cannot become it.
    await expect(
      d.reserve.saveReserve(who.ctx, {
        goalId,
        months: 1,
        monthlyPlanCents: 0,
      }),
    ).rejects.toThrow("Meta não encontrado(a).");
  });

  it("never sits on a card nor a benefit, and never takes someone else's ids", async () => {
    const who = await overspender();
    const other = await overspender();
    const card = await d.accounts.createAccount(who.ctx.userId, {
      name: "Cartão",
      type: "credit_card",
      initialBalanceCents: 0,
      card: { limitCents: 500_000, closingDay: 5, dueDay: 12 },
    });
    const benefit = await d.accounts.createAccount(who.ctx.userId, {
      name: "Vale",
      type: "benefit",
      initialBalanceCents: 0,
    });
    const on = (accountId: string) =>
      d.reserve.saveReserve(who.ctx, {
        goalId: null,
        accountId,
        savedCents: 0,
        months: 3,
        monthlyPlanCents: 0,
      });
    await expect(on(card)).rejects.toThrow("não num cartão");
    await expect(on(benefit)).rejects.toThrow("não num benefício");
    await expect(on(other.account)).rejects.toThrow("Conta não encontrado(a).");
    const linked = await trip(who, benefit);
    const use = (goalId: string) =>
      d.reserve.saveReserve(who.ctx, {
        goalId,
        months: 3,
        monthlyPlanCents: 0,
      });
    await expect(use(linked)).rejects.toThrow("não num benefício");
    await expect(use(await trip(other))).rejects.toThrow(
      "Meta não encontrado(a).",
    );
    expect((await goalsOf(other))[0]?.months).toBeNull();
  });

  it("without an account, counts the contributions that left another one, by month", async () => {
    const who = await overspender();
    const { goalId } = await reserveFor(who);
    for (const [cents, occurredOn] of [
      [30_000, "2026-07-10"],
      [99_000, "2026-06-30"],
      [20_000, "2026-12-05"],
      [40_000, "2026-12-10"],
    ] as const) {
      await d.goals.contributeToGoal(who.ctx, goalId, {
        amountCents: cents,
        fromAccountId: who.account,
        occurredOn,
      });
    }
    // Only added to the saved amount: no date, not here.
    await d.goals.contributeToGoal(who.ctx, goalId, { amountCents: 5_000 });
    const { reserve } = await d.reserve.reserveOverview(who.ctx);
    expect(reserve?.contributions).toEqual([
      { month: "2026-07", cents: 30_000 },
      { month: "2026-08", cents: 0 },
      { month: "2026-09", cents: 0 },
      { month: "2026-10", cents: 0 },
      { month: "2026-11", cents: 0 },
      { month: "2026-12", cents: 60_000 },
    ]);
    // 1.940 saved of a target of 1.900.
    expect(reserve).toMatchObject({ complete: true, nextStep: null });
  });

  it("with an account, follows it; the next step waits for the next income", async () => {
    const who = await overspender();
    await who.spend("Mudança", 600_000, "2026-11-10", { category: "Moradia" });
    const box = await d.accounts.createAccount(who.ctx.userId, {
      name: "Caixinha",
      type: "savings_box",
      initialBalanceCents: 0,
    });
    await d.reserve.saveReserve(who.ctx, {
      goalId: null,
      accountId: box,
      savedCents: 999_999,
      months: 3,
      monthlyPlanCents: 50_000,
    });
    await d.transactions.createTransfer(who.ctx, {
      fromAccountId: who.account,
      toAccountId: box,
      amountCents: 50_000,
      occurredOn: "2026-12-05",
      description: "Aporte",
    });
    await d.transactions.createTransaction(who.ctx, {
      kind: "income",
      amountCents: 400_000,
      accountId: who.account,
      categoryId: null,
      description: "Salário",
      occurredOn: "2027-01-05",
      paid: false,
    });
    expect((await d.reserve.reserveOverview(who.ctx)).reserve).toMatchObject({
      goal: { currentCents: 50_000, linked: true },
      nextStep: {
        amountCents: 50_000,
        savedCents: 50_000,
        done: true,
        incomeOn: "2027-01-05",
      },
    });
    // The countdown's own horizon (7 days) does not reach it.
    expect(await d.income.nextIncome(who.ctx)).toBeNull();
    expect(await d.income.nextIncome(who.ctx, 45)).toMatchObject({
      description: "Salário",
    });
  });

  it("says when the month's cost moved the target", async () => {
    const who = await overspender();
    const { goalId } = await reserveFor(who);
    await d.db
      .update(d.s.goals)
      .set({ targetCents: 100_000 })
      .where(eq(d.s.goals.id, goalId));
    expect(
      (await d.reserve.reserveOverview(who.ctx)).reserve?.newTargetCents,
    ).toBe(190_000);
  });
});
