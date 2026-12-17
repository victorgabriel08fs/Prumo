// Veículos against a real (in-memory) Postgres: vehicles and fill-ups, the
// odometer order, the fuels of a vehicle, the expense launched (or linked)
// with a fill-up in one transaction, the undo, and isolation between accounts.
import { and, eq, isNull } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.DATABASE_URL = "pglite:memory";

type Domain = {
  accounts: typeof import("./accounts");
  context: typeof import("./context");
  transactions: typeof import("./transactions");
  vehicles: typeof import("./vehicles");
};
type Ctx = import("./context").UserContext;

let d: Domain;
let ana: Ctx;
let bruno: Ctx;
let db: typeof import("../db/client")["db"];
let schema: typeof import("../db/schema");

// Wednesday, 14/out/2026, 12:00 in São Paulo.
const NOW = Date.UTC(2026, 9, 14, 15, 0, 0);
const ids = {
  checking: "",
  card: "",
  brunoChecking: "",
  fuelCategory: "",
  transport: "",
};

let seq = 0;
const uuid = () => `0190b000-0000-7000-8000-${String(++seq).padStart(12, "0")}`;

const vehicleInput = (
  over: Partial<import("./vehicles").VehicleInput> = {},
): import("./vehicles").VehicleInput => ({
  name: "Onix",
  kind: "car",
  fuel: "flex",
  tankMl: 44_000,
  initialOdometerKm: 10_000,
  ...over,
});

const fillUpValues = (
  over: Partial<import("./vehicles").FillUpValues> = {},
): import("./vehicles").FillUpValues => ({
  occurredOn: "2026-10-01",
  odometerKm: 10_100,
  litersMl: 40_000,
  totalCents: 236_00,
  fuel: "gasoline",
  fullTank: true,
  missedPrevious: false,
  dashboardRangeKm: null,
  ...over,
});

async function newVehicle(
  ctx: Ctx = ana,
  over: Partial<import("./vehicles").VehicleInput> = {},
) {
  return d.vehicles.createVehicle(ctx, vehicleInput(over));
}

async function fillUp(
  ctx: Ctx,
  vehicleId: string,
  over: Partial<import("./vehicles").FillUpValues> = {},
  link: import("./vehicles").FillUpLink = { mode: "none" },
  id = uuid(),
) {
  return d.vehicles.createFillUp(ctx, {
    id,
    vehicleId,
    ...fillUpValues(over),
    link,
  });
}

const rowsOf = (vehicleId: string) =>
  db
    .select()
    .from(schema.fuelFillUps)
    .where(eq(schema.fuelFillUps.vehicleId, vehicleId));

async function expense(
  ctx: Ctx,
  accountId: string,
  over: Partial<import("./transactions").TransactionInput> = {},
) {
  const { ids: created } = await d.transactions.createTransaction(ctx, {
    kind: "expense",
    amountCents: 200_00,
    accountId,
    categoryId: null,
    description: "Posto Shell",
    occurredOn: "2026-10-01",
    ...over,
  });
  return created[0] as string;
}

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const client = await import("../db/client");
  db = client.db;
  await migrate(db as never, { migrationsFolder: "drizzle" });
  schema = await import("../db/schema");
  const { ensureOwnerDefaults } = await import("../db/seed-defaults");
  await db.insert(schema.user).values([
    { id: "ana", name: "Ana", email: "ana@exemplo.com" },
    { id: "bruno", name: "Bruno", email: "bruno@exemplo.com" },
  ]);
  await ensureOwnerDefaults("ana");
  await ensureOwnerDefaults("bruno");
  d = {
    accounts: await import("./accounts"),
    context: await import("./context"),
    transactions: await import("./transactions"),
    vehicles: await import("./vehicles"),
  };
  ana = await d.context.getUserContext("ana", { now: NOW });
  bruno = await d.context.getUserContext("bruno", { now: NOW });
  ids.checking = await d.accounts.createAccount("ana", {
    name: "Conta",
    type: "checking",
    initialBalanceCents: 1_000_000,
  });
  ids.card = await d.accounts.createAccount("ana", {
    name: "Cartão",
    type: "credit_card",
    initialBalanceCents: 0,
    card: {
      limitCents: 500_000,
      closingDay: 17,
      dueDay: 25,
      paymentAccountId: ids.checking,
    },
  });
  ids.brunoChecking = await d.accounts.createAccount("bruno", {
    name: "Conta do Bruno",
    type: "checking",
    initialBalanceCents: 100_000,
  });
  await db.insert(schema.categories).values({
    userId: "ana",
    name: "Combustível",
    kind: "expense",
    icon: "fuel",
    color: "cat-4",
  });
  const categories = await db
    .select({ id: schema.categories.id, name: schema.categories.name })
    .from(schema.categories)
    .where(
      and(
        eq(schema.categories.userId, "ana"),
        eq(schema.categories.kind, "expense"),
      ),
    );
  const fold = (name: string) =>
    name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  ids.fuelCategory =
    categories.find((c) => fold(c.name) === "combustivel")?.id ?? "";
  ids.transport =
    categories.find((c) => fold(c.name) === "transporte")?.id ?? "";
}, 120_000);

beforeEach(async () => {
  await db.delete(schema.vehicles);
});

describe("vehicles", () => {
  it("creates with a trimmed name, lists with a summary and deletes", async () => {
    const created = await newVehicle(ana, { name: "  Fiat   Uno " });
    expect(created.name).toBe("Fiat   Uno");
    await fillUp(ana, created.id, { occurredOn: "2026-10-02" });
    const list = await d.vehicles.listVehicles(ana);
    expect(list.find((v) => v.id === created.id)).toMatchObject({
      fillUpCount: 1,
      kmPerLiter: null,
      monthSpendCents: 236_00,
    });
    expect(await d.vehicles.vehicleCount("ana")).toBeGreaterThan(0);
    await d.vehicles.deleteVehicle(ana, created.id);
    expect(
      (await d.vehicles.listVehicles(ana)).some((v) => v.id === created.id),
    ).toBe(false);
  });

  it("refuses an empty or long name", async () => {
    await expect(
      d.vehicles.createVehicle(ana, vehicleInput({ name: "  " })),
    ).rejects.toThrow("Dê um nome ao veículo");
    await expect(
      d.vehicles.createVehicle(ana, vehicleInput({ name: "x".repeat(41) })),
    ).rejects.toThrow("Dê um nome ao veículo");
  });

  it("allows at most 10 vehicles per person", async () => {
    for (let i = 0; i < 10; i += 1) {
      await newVehicle(bruno, { name: `Carro ${i}` });
    }
    await expect(newVehicle(bruno, { name: "Um a mais" })).rejects.toThrow(
      "Você pode ter até 10 veículos.",
    );
    // Ana's own count is separate.
    await expect(newVehicle(ana, { name: "Da Ana" })).resolves.toBeDefined();
  });

  it("edits, and refuses an initial odometer above an existing fill-up", async () => {
    const v = await newVehicle();
    await fillUp(ana, v.id, { odometerKm: 10_500 });
    await d.vehicles.updateVehicle(
      ana,
      v.id,
      vehicleInput({
        name: "Onix LT",
        tankMl: null,
        initialOdometerKm: 10_200,
      }),
    );
    const detail = await d.vehicles.getVehicleDetail(ana, v.id);
    expect(detail).toMatchObject({
      name: "Onix LT",
      tankMl: null,
      initialOdometerKm: 10_200,
    });
    await expect(
      d.vehicles.updateVehicle(
        ana,
        v.id,
        vehicleInput({ initialOdometerKm: 11_000 }),
      ),
    ).rejects.toThrow("O odômetro inicial não pode passar do primeiro");
  });
});

describe("fill-ups: odometer, fuel and date", () => {
  it("refuses an odometer below the initial, repeated, before the previous and after the next", async () => {
    const v = await newVehicle();
    await fillUp(ana, v.id, { occurredOn: "2026-10-01", odometerKm: 10_100 });
    await fillUp(ana, v.id, { occurredOn: "2026-10-10", odometerKm: 10_900 });
    const attempt = (over: Partial<import("./vehicles").FillUpValues>) =>
      fillUp(ana, v.id, over);
    await expect(
      attempt({ occurredOn: "2026-09-01", odometerKm: 9_000 }),
    ).rejects.toThrow("O odômetro não pode ser menor que o inicial do veículo");
    await expect(
      attempt({ occurredOn: "2026-10-05", odometerKm: 10_100 }),
    ).rejects.toThrow(d.vehicles.FILL_UP_DUPLICATE);
    await expect(
      attempt({ occurredOn: "2026-10-12", odometerKm: 10_500 }),
    ).rejects.toThrow(
      "O odômetro precisa ser maior que o do abastecimento anterior",
    );
    await expect(
      attempt({ occurredOn: "2026-10-05", odometerKm: 11_000 }),
    ).rejects.toThrow(
      "O odômetro precisa ser menor que o do abastecimento seguinte",
    );
    await expect(
      attempt({ occurredOn: "2026-10-05", odometerKm: 10_500 }),
    ).resolves.toBeDefined();
    expect(await rowsOf(v.id)).toHaveLength(3);
  });

  it("refuses a fuel the vehicle does not take and a future date", async () => {
    const gas = await newVehicle(ana, { fuel: "gasoline" });
    await expect(fillUp(ana, gas.id, { fuel: "ethanol" })).rejects.toThrow(
      d.vehicles.FILL_UP_FUEL_INVALID,
    );
    await expect(fillUp(ana, gas.id, { fuel: "diesel" })).rejects.toThrow(
      d.vehicles.FILL_UP_FUEL_INVALID,
    );
    const flex = await newVehicle(ana, { fuel: "flex" });
    await expect(
      fillUp(ana, flex.id, { fuel: "ethanol", odometerKm: 10_050 }),
    ).resolves.toBeDefined();
    await expect(fillUp(ana, flex.id, { fuel: "diesel" })).rejects.toThrow(
      d.vehicles.FILL_UP_FUEL_INVALID,
    );
    await expect(
      fillUp(ana, flex.id, { occurredOn: "2026-10-15", odometerKm: 12_000 }),
    ).rejects.toThrow(d.vehicles.FILL_UP_FUTURE);
  });

  it("stores the dashboard range only with a full tank", async () => {
    const v = await newVehicle();
    const full = await fillUp(ana, v.id, {
      odometerKm: 10_100,
      dashboardRangeKm: 560,
    });
    const partial = await fillUp(ana, v.id, {
      occurredOn: "2026-10-05",
      odometerKm: 10_300,
      fullTank: false,
      dashboardRangeKm: 400,
    });
    const rows = await rowsOf(v.id);
    expect(rows.find((r) => r.id === full.id)?.dashboardRangeKm).toBe(560);
    expect(rows.find((r) => r.id === partial.id)?.dashboardRangeKm).toBeNull();
  });

  it("edits a fill-up without colliding with itself, and keeps the order rule", async () => {
    const v = await newVehicle();
    const a = await fillUp(ana, v.id, { odometerKm: 10_100 });
    await fillUp(ana, v.id, { occurredOn: "2026-10-08", odometerKm: 10_600 });
    await d.vehicles.updateFillUp(
      ana,
      a.id,
      fillUpValues({ odometerKm: 10_100, litersMl: 41_000 }),
    );
    await expect(
      d.vehicles.updateFillUp(ana, a.id, fillUpValues({ odometerKm: 10_700 })),
    ).rejects.toThrow(
      "O odômetro precisa ser menor que o do abastecimento seguinte",
    );
    const [row] = (await rowsOf(v.id)).filter((r) => r.id === a.id);
    expect(row?.litersMl).toBe(41_000);
  });
});

describe("fill-ups with the ledger", () => {
  it("launches the expense in the Extrato with the fill-up, in one transaction", async () => {
    const v = await newVehicle();
    const result = await fillUp(
      ana,
      v.id,
      { totalCents: 236_00 },
      { mode: "create", accountId: ids.checking, categoryId: ids.fuelCategory },
    );
    expect(result.transactionId).toBeTruthy();
    expect(result.createdTransactionIds).toEqual([result.transactionId]);
    const [row] = await db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.id, result.transactionId as string));
    expect(row).toMatchObject({
      kind: "expense",
      description: "Combustível · Onix",
      occurredOn: "2026-10-01",
      accountId: ids.checking,
      categoryId: ids.fuelCategory,
      userId: "ana",
    });
    expect(Math.abs(row?.amountCents ?? 0)).toBe(236_00);
  });

  it("launches on a credit card, into its invoice", async () => {
    const v = await newVehicle();
    const result = await fillUp(
      ana,
      v.id,
      { totalCents: 150_00 },
      { mode: "create", accountId: ids.card, categoryId: null },
    );
    const [row] = await db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.id, result.transactionId as string));
    expect(row?.accountId).toBe(ids.card);
    expect(row?.invoiceId).toBeTruthy();
  });

  it("undoes everything when the fill-up fails after the expense", async () => {
    const v = await newVehicle();
    await fillUp(ana, v.id, { odometerKm: 10_100 });
    const before = await db
      .select({ id: schema.transactions.id })
      .from(schema.transactions)
      .where(eq(schema.transactions.userId, "ana"));
    await expect(
      fillUp(
        ana,
        v.id,
        { odometerKm: 10_100, occurredOn: "2026-10-02" },
        { mode: "create", accountId: ids.checking, categoryId: null },
      ),
    ).rejects.toThrow();
    // Someone else's account: the expense step fails, no fill-up is left.
    await expect(
      fillUp(
        ana,
        v.id,
        { odometerKm: 10_300, occurredOn: "2026-10-03" },
        { mode: "create", accountId: ids.brunoChecking, categoryId: null },
      ),
    ).rejects.toThrow();
    const after = await db
      .select({ id: schema.transactions.id })
      .from(schema.transactions)
      .where(eq(schema.transactions.userId, "ana"));
    expect(after).toHaveLength(before.length);
    expect(await rowsOf(v.id)).toHaveLength(1);
  });

  it("links to an existing expense, once", async () => {
    const v = await newVehicle();
    const tx = await expense(ana, ids.checking);
    const first = await fillUp(
      ana,
      v.id,
      { odometerKm: 10_100 },
      { mode: "attach", transactionId: tx },
    );
    expect(first).toMatchObject({
      transactionId: tx,
      createdTransactionIds: [],
    });
    await expect(
      fillUp(
        ana,
        v.id,
        { occurredOn: "2026-10-05", odometerKm: 10_500 },
        { mode: "attach", transactionId: tx },
      ),
    ).rejects.toThrow(d.vehicles.FILL_UP_TRANSACTION_TAKEN);
  });

  it("refuses to link someone else's, a deleted or an income entry", async () => {
    const v = await newVehicle();
    const theirs = await expense(bruno, ids.brunoChecking);
    const deleted = await expense(ana, ids.checking);
    await d.transactions.deleteTransaction(ana, deleted);
    const [income] = (
      await d.transactions.createTransaction(ana, {
        kind: "income",
        amountCents: 100_00,
        accountId: ids.checking,
        categoryId: null,
        description: "Salário",
        occurredOn: "2026-10-01",
      })
    ).ids;
    for (const transactionId of [theirs, deleted, income as string]) {
      await expect(
        fillUp(ana, v.id, {}, { mode: "attach", transactionId }),
      ).rejects.toThrow("não encontrado");
    }
    expect(await rowsOf(v.id)).toHaveLength(0);
  });

  it("returns the same result for a resubmitted id, creating nothing new", async () => {
    const v = await newVehicle();
    const id = uuid();
    const link = {
      mode: "create",
      accountId: ids.checking,
      categoryId: null,
    } as const;
    const first = await fillUp(ana, v.id, {}, link, id);
    const again = await fillUp(ana, v.id, {}, link, id);
    expect(again).toEqual(first);
    expect(await rowsOf(v.id)).toHaveLength(1);
    const launched = await db
      .select({ id: schema.transactions.id })
      .from(schema.transactions)
      .where(eq(schema.transactions.id, first.transactionId as string));
    expect(launched).toHaveLength(1);
  });

  it("deleting a fill-up keeps the expense; the undo of the creation discards it", async () => {
    const v = await newVehicle();
    const kept = await fillUp(
      ana,
      v.id,
      { odometerKm: 10_100 },
      { mode: "create", accountId: ids.checking, categoryId: null },
    );
    await d.vehicles.deleteFillUp(ana, { id: kept.id });
    const [stays] = await db
      .select({ deletedAt: schema.transactions.deletedAt })
      .from(schema.transactions)
      .where(eq(schema.transactions.id, kept.transactionId as string));
    expect(stays?.deletedAt).toBeNull();

    const undone = await fillUp(
      ana,
      v.id,
      { odometerKm: 10_100 },
      { mode: "create", accountId: ids.checking, categoryId: null },
    );
    await d.vehicles.deleteFillUp(ana, {
      id: undone.id,
      discardTransaction: true,
    });
    const [gone] = await db
      .select({ deletedAt: schema.transactions.deletedAt })
      .from(schema.transactions)
      .where(eq(schema.transactions.id, undone.transactionId as string));
    expect(gone?.deletedAt).not.toBeNull();
    expect(await rowsOf(v.id)).toHaveLength(0);
  });

  it("restores a deleted fill-up with the same id, linked while its expense lives", async () => {
    const v = await newVehicle();
    const tx = await expense(ana, ids.checking);
    const made = await fillUp(
      ana,
      v.id,
      { odometerKm: 10_100 },
      { mode: "attach", transactionId: tx },
    );
    const snapshot = await d.vehicles.deleteFillUp(ana, { id: made.id });
    const back = await d.vehicles.restoreFillUp(ana, snapshot);
    expect(back).toMatchObject({ id: made.id, transactionId: tx });

    const second = await d.vehicles.deleteFillUp(ana, { id: made.id });
    await d.transactions.deleteTransaction(ana, tx);
    const unlinked = await d.vehicles.restoreFillUp(ana, second);
    expect(unlinked).toMatchObject({ id: made.id, transactionId: null });
  });

  it("deleting a vehicle removes its fill-ups and keeps the ledger", async () => {
    const v = await newVehicle();
    const made = await fillUp(
      ana,
      v.id,
      {},
      { mode: "create", accountId: ids.checking, categoryId: null },
    );
    await d.vehicles.deleteVehicle(ana, v.id);
    expect(await rowsOf(v.id)).toHaveLength(0);
    const [entry] = await db
      .select({ id: schema.transactions.id })
      .from(schema.transactions)
      .where(
        and(
          eq(schema.transactions.id, made.transactionId as string),
          isNull(schema.transactions.deletedAt),
        ),
      );
    expect(entry).toBeDefined();
  });

  it("clears the link when the expense is purged for good", async () => {
    const v = await newVehicle();
    const made = await fillUp(
      ana,
      v.id,
      {},
      { mode: "create", accountId: ids.checking, categoryId: null },
    );
    await db
      .delete(schema.transactions)
      .where(eq(schema.transactions.id, made.transactionId as string));
    const [row] = await rowsOf(v.id);
    expect(row).toBeDefined();
    expect(row?.transactionId).toBeNull();
  });
});

describe("defaults and candidates", () => {
  it("starts in 'create' with the Combustível category and repeats the last link", async () => {
    const v = await newVehicle();
    expect(await d.vehicles.fillUpDefaults(ana, v.id)).toEqual({
      mode: "create",
      accountId: null,
      categoryId: ids.fuelCategory,
    });
    await fillUp(
      ana,
      v.id,
      { odometerKm: 10_100 },
      { mode: "create", accountId: ids.card, categoryId: ids.transport },
    );
    expect(await d.vehicles.fillUpDefaults(ana, v.id)).toEqual({
      mode: "create",
      accountId: ids.card,
      categoryId: ids.transport,
    });
    const tx = await expense(ana, ids.checking, { description: "Posto" });
    await fillUp(
      ana,
      v.id,
      { occurredOn: "2026-10-05", odometerKm: 10_500 },
      { mode: "attach", transactionId: tx },
    );
    expect((await d.vehicles.fillUpDefaults(ana, v.id)).mode).toBe("attach");
    await fillUp(ana, v.id, { occurredOn: "2026-10-08", odometerKm: 10_900 });
    expect((await d.vehicles.fillUpDefaults(ana, v.id)).mode).toBe("none");
  });

  it("falls back to Transporte without a Combustível category", async () => {
    const v = await newVehicle();
    await db
      .update(schema.categories)
      .set({ archivedAt: new Date() })
      .where(eq(schema.categories.id, ids.fuelCategory));
    expect((await d.vehicles.fillUpDefaults(ana, v.id)).categoryId).toBe(
      ids.transport,
    );
    await db
      .update(schema.categories)
      .set({ archivedAt: null })
      .where(eq(schema.categories.id, ids.fuelCategory));
  });

  it("lists nearby expenses by amount, without the linked, income or others'", async () => {
    const v = await newVehicle();
    const near = await expense(ana, ids.checking, {
      amountCents: 236_00,
      occurredOn: "2026-10-06",
      description: "Perto",
    });
    const far = await expense(ana, ids.checking, {
      amountCents: 50_00,
      occurredOn: "2026-10-08",
      description: "Longe no valor",
    });
    const linked = await expense(ana, ids.checking, {
      amountCents: 236_00,
      occurredOn: "2026-10-06",
      description: "Já vinculado",
    });
    await expense(ana, ids.checking, {
      amountCents: 236_00,
      occurredOn: "2026-10-13",
      description: "Fora da janela",
    });
    await expense(bruno, ids.brunoChecking, {
      amountCents: 236_00,
      occurredOn: "2026-10-06",
      description: "Do Bruno",
    });
    await fillUp(
      ana,
      v.id,
      { occurredOn: "2026-10-06", odometerKm: 10_100 },
      { mode: "attach", transactionId: linked },
    );
    const found = await d.vehicles.fillUpCandidates(ana, {
      date: "2026-10-06",
      totalCents: 236_00,
    });
    expect(found.map((c) => c.id)).toEqual([near, far]);
    expect(found[0]).toMatchObject({
      amountCents: 236_00,
      accountName: "Conta",
    });
    // The fill-up being edited does not hide its own expense.
    const own = await d.vehicles.fillUpCandidates(ana, {
      date: "2026-10-06",
      totalCents: 236_00,
      excludeFillUpId: (await rowsOf(v.id))[0]?.id,
    });
    expect(own.map((c) => c.id)).toContain(linked);
  });
});

describe("isolation between accounts", () => {
  it("never reads, edits or deletes another account's vehicle or fill-up", async () => {
    const theirs = await newVehicle(bruno, { name: "Do Bruno" });
    const made = await fillUp(bruno, theirs.id);
    const mine = await newVehicle(ana);
    await expect(d.vehicles.getVehicleDetail(ana, theirs.id)).rejects.toThrow(
      "não encontrado",
    );
    await expect(
      d.vehicles.updateVehicle(ana, theirs.id, vehicleInput()),
    ).rejects.toThrow("não encontrado");
    await expect(d.vehicles.deleteVehicle(ana, theirs.id)).rejects.toThrow(
      "não encontrado",
    );
    await expect(
      fillUp(ana, theirs.id, { odometerKm: 10_200 }),
    ).rejects.toThrow("não encontrado");
    await expect(
      d.vehicles.updateFillUp(ana, made.id, fillUpValues()),
    ).rejects.toThrow("não encontrado");
    await expect(d.vehicles.deleteFillUp(ana, { id: made.id })).rejects.toThrow(
      "não encontrado",
    );
    expect(await rowsOf(theirs.id)).toHaveLength(1);
    // Someone else's account or category in a link.
    await expect(
      fillUp(
        ana,
        mine.id,
        {},
        { mode: "create", accountId: ids.brunoChecking, categoryId: null },
      ),
    ).rejects.toThrow();
    expect(
      (await d.vehicles.listVehicles(ana)).some((v) => v.id === theirs.id),
    ).toBe(false);
    // The same id reused by Ana is not Bruno's fill-up replayed.
    const clash = await fillUp(
      ana,
      mine.id,
      {},
      { mode: "none" },
      made.id,
    ).catch((error: unknown) => error);
    expect(clash).toBeInstanceOf(Error);
  });
});

describe("range readings", () => {
  const reading = (
    vehicleId: string,
    over: Partial<import("./vehicles").RangeReadingInput> = {},
  ) => ({
    id: uuid(),
    vehicleId,
    odometerKm: 10_300,
    rangeKm: 250,
    ...over,
  });
  const readingRows = (vehicleId: string) =>
    db
      .select()
      .from(schema.rangeReadings)
      .where(eq(schema.rangeReadings.vehicleId, vehicleId));

  it("saves, lists the latest first (highest odometer) and shows the day", async () => {
    const v = await newVehicle();
    await d.vehicles.createRangeReading(ana, reading(v.id));
    await d.vehicles.createRangeReading(
      ana,
      reading(v.id, { odometerKm: 10_500, rangeKm: 0 }),
    );
    const detail = await d.vehicles.getVehicleDetail(ana, v.id);
    expect(detail.rangeReadings.map((r) => r.odometerKm)).toEqual([
      10_500, 10_300,
    ]);
    expect(detail.rangeReadings[1]?.rangeKm).toBe(250);
    expect(detail.rangeReadings[0]?.occurredOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("limits the list to the latest ones", async () => {
    const v = await newVehicle();
    for (let i = 0; i < d.vehicles.RANGE_READINGS_LOADED + 2; i++) {
      await d.vehicles.createRangeReading(
        ana,
        reading(v.id, { odometerKm: 10_300 + i * 10 }),
      );
    }
    const detail = await d.vehicles.getVehicleDetail(ana, v.id);
    expect(detail.rangeReadings).toHaveLength(d.vehicles.RANGE_READINGS_LOADED);
  });

  it("replays by id without a duplicate", async () => {
    const v = await newVehicle();
    const input = reading(v.id);
    const first = await d.vehicles.createRangeReading(ana, input);
    const again = await d.vehicles.createRangeReading(ana, input);
    expect(again).toEqual(first);
    expect(await readingRows(v.id)).toHaveLength(1);
  });

  it("refuses an odometer below the initial one or already read", async () => {
    const v = await newVehicle(ana, { initialOdometerKm: 10_000 });
    await expect(
      d.vehicles.createRangeReading(ana, reading(v.id, { odometerKm: 9_999 })),
    ).rejects.toThrow("menor que o inicial");
    await d.vehicles.createRangeReading(ana, reading(v.id));
    await expect(
      d.vehicles.createRangeReading(ana, reading(v.id)),
    ).rejects.toThrow(d.vehicles.RANGE_READING_DUPLICATE);
    expect(await readingRows(v.id)).toHaveLength(1);
  });

  it("deletes returning a snapshot and restores it with id and day", async () => {
    const v = await newVehicle();
    const input = reading(v.id);
    await d.vehicles.createRangeReading(ana, input);
    const [before] = await readingRows(v.id);
    const snapshot = await d.vehicles.deleteRangeReading(ana, input.id);
    expect(snapshot).toMatchObject({
      id: input.id,
      vehicleId: v.id,
      odometerKm: 10_300,
      rangeKm: 250,
    });
    expect(await readingRows(v.id)).toHaveLength(0);
    await d.vehicles.createRangeReading(ana, { ...snapshot });
    const [after] = await readingRows(v.id);
    expect(after?.id).toBe(input.id);
    expect(after?.createdAt).toEqual(before?.createdAt);
    await expect(d.vehicles.deleteRangeReading(ana, uuid())).rejects.toThrow(
      "não encontrad",
    );
  });

  it("never lets a restored day be in the future", async () => {
    const v = await newVehicle();
    const future = new Date(Date.now() + 86_400_000 * 30);
    await d.vehicles.createRangeReading(
      ana,
      reading(v.id, { createdAt: future }),
    );
    const [row] = await readingRows(v.id);
    expect(row?.createdAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("goes away with the vehicle", async () => {
    const v = await newVehicle();
    await d.vehicles.createRangeReading(ana, reading(v.id));
    await d.vehicles.deleteVehicle(ana, v.id);
    expect(await readingRows(v.id)).toHaveLength(0);
  });

  it("is isolated: Ana cannot save in, read or delete Bruno's", async () => {
    const theirs = await newVehicle(bruno, { name: "Do Bruno" });
    const made = reading(theirs.id);
    await d.vehicles.createRangeReading(bruno, made);
    await expect(
      d.vehicles.createRangeReading(ana, reading(theirs.id)),
    ).rejects.toThrow("não encontrado");
    await expect(d.vehicles.deleteRangeReading(ana, made.id)).rejects.toThrow(
      "não encontrad",
    );
    expect(await readingRows(theirs.id)).toHaveLength(1);
    const mine = await newVehicle(ana);
    const clash = await d.vehicles
      .createRangeReading(ana, reading(mine.id, { id: made.id }))
      .catch((error: unknown) => error);
    expect(clash).toBeInstanceOf(Error);
    expect(
      (await d.vehicles.getVehicleDetail(ana, mine.id)).rangeReadings,
    ).toEqual([]);
  });
});
