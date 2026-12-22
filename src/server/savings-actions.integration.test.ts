// The Server Actions of Economizar and of the Tipo de gasto against a real
// (in-memory) Postgres: what each input accepts, always the signed-in person,
// and every write refreshes the router.
import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({
  refresh,
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));
const signedIn = vi.hoisted(() => ({ id: "ana" }));
vi.mock("@/server/dal", () => ({
  requireUser: async () => ({
    id: signedIn.id,
    name: signedIn.id,
    email: `${signedIn.id}@exemplo.com`,
    role: "user",
  }),
  getAdmin: async () => null,
  getSession: async () => null,
}));
process.env.DATABASE_URL = "pglite:memory";

let db: typeof import("./db/client")["db"];
let s: typeof import("./db/schema");
let actions: typeof import("./actions/savings");
let categoryId: string;
let energy: string;

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  ({ db } = await import("./db/client"));
  await migrate(db as never, { migrationsFolder: "drizzle" });
  s = await import("./db/schema");
  actions = await import("./actions/savings");
  const { ensureOwnerDefaults } = await import("./db/seed-defaults");
  const { createAccount } = await import("./domain/accounts");
  const { getUserContext, resolvePeriod, toRange } = await import(
    "./domain/context"
  );
  const { shiftPeriod } = await import("@/lib/finance");
  for (const id of ["ana", "bruno"]) {
    await db
      .insert(s.user)
      .values({ id, name: id, email: `${id}@exemplo.com` });
    await ensureOwnerDefaults(id);
  }
  const accountId = await createAccount("ana", {
    name: "Conta",
    type: "checking",
    initialBalanceCents: 0,
  });
  const [category] = await db
    .select({ id: s.categories.id })
    .from(s.categories)
    .where(
      and(eq(s.categories.userId, "ana"), eq(s.categories.name, "Moradia")),
    );
  categoryId = category?.id ?? "";
  // The actions read the real clock: 4 closed months before today.
  const current = resolvePeriod(await getUserContext("ana")).period;
  const rows = await db
    .insert(s.transactions)
    .values(
      [50_000, 50_000, 50_000, 80_000].map((cents, index) => ({
        userId: "ana",
        accountId,
        categoryId,
        kind: "expense" as const,
        amountCents: -cents,
        description: "Energia",
        occurredOn: toRange(shiftPeriod(current, index - 4), current).start,
      })),
    )
    .returning({ id: s.transactions.id });
  energy = rows[0]?.id ?? "";
}, 120_000);

beforeEach(() => {
  signedIn.id = "ana";
  refresh.mockClear();
});

describe("limits", () => {
  it("applies and undoes with what it returned", async () => {
    const applied = await actions.applySavingLimitAction({
      categoryId,
      limitCents: 50_000,
    });
    expect(applied?.data).toMatchObject({
      budgetCents: 50_000,
      savingCents: 0,
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    const undo = applied?.data?.undo;
    if (!undo) throw new Error("undo");
    const undone = await actions.undoSavingLimitAction(undo);
    expect(undone?.serverError).toBeUndefined();
    expect(undone?.validationErrors).toBeUndefined();
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(await db.select().from(s.budgets)).toEqual([]);
  });

  it("refuses malformed input and another person's category", async () => {
    const bad = await actions.applySavingLimitAction({
      categoryId,
      limitCents: 0,
    });
    expect(bad?.validationErrors).toBeDefined();
    signedIn.id = "bruno";
    const theirs = await actions.applySavingLimitAction({
      categoryId,
      limitCents: 50_000,
    });
    expect(theirs?.serverError).toBe("Categoria não encontrado(a).");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("the reserve", () => {
  it("is created, turned from a goal and cleared", async () => {
    const created = await actions.saveReserveAction({
      goalId: null,
      accountId: null,
      savedCents: 0,
      months: 3,
      monthlyPlanCents: 10_000,
    });
    // (50 + 50 + 80) × 10.000 ÷ 3 = 600 a month.
    expect(created?.data?.targetCents).toBe(180_000);
    const adjusted = await actions.saveReserveAction({
      goalId: created?.data?.goalId ?? "",
      months: 6,
      monthlyPlanCents: 0,
    });
    expect(adjusted?.data).toEqual({
      goalId: created?.data?.goalId,
      targetCents: 360_000,
    });
    expect((await actions.clearReserveAction())?.serverError).toBeUndefined();
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("covers 1, 3 or 6 months, nothing else", async () => {
    const result = await actions.saveReserveAction({
      goalId: null,
      accountId: null,
      savedCents: 0,
      months: 2 as 3,
      monthlyPlanCents: 0,
    });
    expect(result?.validationErrors).toBeDefined();
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("Tipo de gasto", () => {
  it("corrects by name and goes back", async () => {
    const set = await actions.setExpenseTypeAction({
      transactionId: energy,
      type: "fixed",
      scope: "name",
    });
    expect(set?.data?.expenseType).toBe("fixed");
    const undo = set?.data?.undo;
    if (!undo) throw new Error("undo");
    signedIn.id = "bruno";
    expect((await actions.restoreExpenseTypeAction(undo))?.serverError).toBe(
      "Lançamento não encontrado(a).",
    );
    signedIn.id = "ana";
    expect(
      (await actions.restoreExpenseTypeAction(undo))?.serverError,
    ).toBeUndefined();
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(await db.select().from(s.expenseTypeRules)).toEqual([]);
  });
});
