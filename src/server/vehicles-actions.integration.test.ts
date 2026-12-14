// Veículos' Server Actions against a real (in-memory) Postgres: the flag
// `veiculos` refused on the server (off by default), a per-person override
// lets them through, the session is required, the input is validated in pt-BR
// and every id is the signed-in person's.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({
  refresh,
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));
const signedIn = vi.hoisted(() => ({ id: "ana" as string | null }));
vi.mock("@/server/dal", () => ({
  requireUser: async () => {
    if (!signedIn.id) throw new Error("sem sessão");
    return {
      id: signedIn.id,
      name: signedIn.id,
      email: `${signedIn.id}@exemplo.com`,
      role: "user",
    };
  },
  getAdmin: async () => null,
  getSession: async () => null,
}));
process.env.DATABASE_URL = "pglite:memory";

type Modules = {
  db: typeof import("./db/client")["db"];
  schema: typeof import("./db/schema");
  actions: typeof import("./actions/vehicles");
  context: typeof import("./domain/context");
  vehicles: typeof import("./domain/vehicles");
  accounts: typeof import("./domain/accounts");
};
let m: Modules;
let anaAccount = "";
let brunoAccount = "";

const OFF = "Veículos não estão disponíveis.";
const vehicle = {
  name: "Onix",
  kind: "car",
  fuel: "flex",
  tankMl: 44_000,
  initialOdometerKm: 10_000,
} as const;
const fill = {
  occurredOn: "2026-10-01",
  odometerKm: 10_100,
  litersMl: 40_000,
  totalCents: 236_00,
  fuel: "gasoline",
  fullTank: true,
  missedPrevious: false,
  dashboardRangeKm: null,
} as const;

let seq = 0;
const uuid = () => `0190c000-0000-7000-8000-${String(++seq).padStart(12, "0")}`;

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const client = await import("./db/client");
  await migrate(client.db as never, { migrationsFolder: "drizzle" });
  const schema = await import("./db/schema");
  const { ensureOwnerDefaults } = await import("./db/seed-defaults");
  await client.db.insert(schema.user).values([
    { id: "ana", name: "Ana", email: "ana@exemplo.com" },
    { id: "bruno", name: "Bruno", email: "bruno@exemplo.com" },
  ]);
  for (const id of ["ana", "bruno"]) await ensureOwnerDefaults(id);
  const accounts = await import("./domain/accounts");
  const open = (userId: string) =>
    accounts.createAccount(userId, {
      name: "Conta",
      type: "checking",
      initialBalanceCents: 100_000,
    });
  anaAccount = await open("ana");
  brunoAccount = await open("bruno");
  m = {
    db: client.db,
    schema,
    actions: await import("./actions/vehicles"),
    context: await import("./domain/context"),
    vehicles: await import("./domain/vehicles"),
    accounts,
  };
}, 120_000);

beforeEach(async () => {
  signedIn.id = "ana";
  refresh.mockClear();
  await m.db.delete(m.schema.featureFlagOverrides);
  await m.db.delete(m.schema.vehicles);
  await m.db
    .insert(m.schema.featureFlagOverrides)
    .values({ userId: "ana", key: "veiculos", enabled: true });
});

describe("vehicle actions", () => {
  it("refuse without the flag (off by default), changing nothing", async () => {
    signedIn.id = "bruno";
    const results = [
      await m.actions.createVehicleAction(vehicle),
      await m.actions.updateVehicleAction({ id: uuid(), ...vehicle }),
      await m.actions.deleteVehicleAction({ id: uuid() }),
      await m.actions.createFillUpAction({
        id: uuid(),
        vehicleId: uuid(),
        ...fill,
        link: { mode: "none" },
      }),
      await m.actions.updateFillUpAction({ id: uuid(), ...fill }),
      await m.actions.deleteFillUpAction({ id: uuid() }),
      await m.actions.restoreFillUpAction({
        id: uuid(),
        vehicleId: uuid(),
        ...fill,
        transactionId: null,
      }),
      await m.actions.fillUpCandidatesAction({
        date: "2026-10-01",
        totalCents: 1000,
      }),
      await m.actions.fillUpFormDataAction(),
      await m.actions.createRangeReadingAction({
        id: uuid(),
        vehicleId: uuid(),
        odometerKm: 10_200,
        rangeKm: 300,
      }),
      await m.actions.deleteRangeReadingAction({ id: uuid() }),
      await m.actions.restoreRangeReadingAction({
        id: uuid(),
        vehicleId: uuid(),
        odometerKm: 10_200,
        rangeKm: 300,
        createdAt: new Date(),
      }),
    ];
    for (const result of results) expect(result?.serverError).toBe(OFF);
    const [row] = await m.db.select().from(m.schema.vehicles);
    expect(row).toBeUndefined();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refuse without a session", async () => {
    signedIn.id = null;
    const result = await m.actions
      .createVehicleAction(vehicle)
      .catch((error: unknown) => error);
    expect((result as { data?: unknown })?.data).toBeUndefined();
    expect(await m.db.select().from(m.schema.vehicles)).toEqual([]);
  });

  it("validate the input in pt-BR before touching the domain", async () => {
    const msgs = async (
      promise: Promise<
        | {
            validationErrors?: unknown;
            serverError?: string;
          }
        | undefined
      >,
    ) => JSON.stringify((await promise)?.validationErrors ?? {});
    expect(
      await msgs(m.actions.createVehicleAction({ ...vehicle, name: "  " })),
    ).toContain("Dê um nome ao veículo.");
    expect(
      await msgs(
        m.actions.createVehicleAction({ ...vehicle, name: "x".repeat(41) }),
      ),
    ).toContain("Use até 40 caracteres.");
    expect(
      await msgs(
        m.actions.createVehicleAction({ ...vehicle, tankMl: 600_000 }),
      ),
    ).toContain("Use entre 1 e 500 litros.");
    const id = (await m.actions.createVehicleAction(vehicle))?.data?.id ?? "";
    const create = (over: Record<string, unknown>) =>
      m.actions.createFillUpAction({
        id: uuid(),
        vehicleId: id,
        ...fill,
        link: { mode: "none" },
        ...over,
      } as never);
    expect(await msgs(create({ litersMl: 0 }))).toContain("Informe os litros.");
    expect(await msgs(create({ odometerKm: -1 }))).toContain(
      "Informe o odômetro.",
    );
    expect(await msgs(create({ dashboardRangeKm: 5000 }))).toContain(
      "Use um número entre 1 e 3.000 km.",
    );
    // A nested field (link.accountId) is refused too, though the flattened
    // shape does not carry its message.
    const badLink = await create({
      link: { mode: "create", accountId: "x", categoryId: null },
    });
    expect(badLink?.data).toBeUndefined();
    expect(badLink?.validationErrors).toBeDefined();
    expect(await msgs(create({ fuel: "hydrogen" }))).not.toBe("{}");
    expect(await m.db.select().from(m.schema.fuelFillUps)).toEqual([]);
  });

  it("run the whole cycle on the signed-in person's data with the flag on", async () => {
    const created = await m.actions.createVehicleAction({
      ...vehicle,
      name: " Onix ",
    });
    const id = created?.data?.id ?? "";
    expect(created?.data?.name).toBe("Onix");
    const fillId = uuid();
    const made = await m.actions.createFillUpAction({
      id: fillId,
      vehicleId: id,
      ...fill,
      link: { mode: "create", accountId: anaAccount, categoryId: null },
    });
    expect(made?.data).toMatchObject({ id: fillId });
    expect(made?.data?.transactionId).toBeTruthy();
    const found = await m.actions.fillUpCandidatesAction({
      date: "2026-10-01",
      totalCents: 236_00,
    });
    expect(found?.data).toEqual([]); // the one launched is already linked
    expect(
      (
        await m.actions.updateFillUpAction({
          id: fillId,
          ...fill,
          litersMl: 41_000,
        })
      )?.data,
    ).toEqual({ id: fillId });
    const removed = await m.actions.deleteFillUpAction({ id: fillId });
    expect(removed?.data).toMatchObject({ id: fillId, vehicleId: id });
    const snapshot = removed?.data;
    if (!snapshot) throw new Error("sem snapshot");
    const back = await m.actions.restoreFillUpAction(snapshot);
    expect(back?.data).toMatchObject({
      id: fillId,
      transactionId: made?.data?.transactionId,
    });
    expect(
      (await m.actions.updateVehicleAction({ id, ...vehicle, name: "Uno" }))
        ?.data?.name,
    ).toBe("Uno");
    expect((await m.actions.deleteVehicleAction({ id }))?.data).toEqual({
      name: "Uno",
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("never touch another person's vehicle, fill-up, account or expense", async () => {
    const bruno = await m.context.getUserContext("bruno");
    const theirs = await m.vehicles.createVehicle(bruno, vehicle);
    const theirFill = uuid();
    await m.vehicles.createFillUp(bruno, {
      id: theirFill,
      vehicleId: theirs.id,
      ...fill,
      link: { mode: "none" },
    });
    const mine = (await m.actions.createVehicleAction(vehicle))?.data?.id ?? "";
    const notFound = (what: string) => `${what} não encontrado.`;
    const errors = [
      (await m.actions.updateVehicleAction({ id: theirs.id, ...vehicle }))
        ?.serverError,
      (await m.actions.deleteVehicleAction({ id: theirs.id }))?.serverError,
      (
        await m.actions.createFillUpAction({
          id: uuid(),
          vehicleId: theirs.id,
          ...fill,
          odometerKm: 10_200,
          link: { mode: "none" },
        })
      )?.serverError,
      (await m.actions.updateFillUpAction({ id: theirFill, ...fill }))
        ?.serverError,
      (await m.actions.deleteFillUpAction({ id: theirFill }))?.serverError,
    ];
    for (const error of errors) expect(error).toMatch(/não encontrad/);
    expect(notFound("Veículo")).toMatch(/Veículo/);
    const withTheirAccount = await m.actions.createFillUpAction({
      id: uuid(),
      vehicleId: mine,
      ...fill,
      link: { mode: "create", accountId: brunoAccount, categoryId: null },
    });
    expect(withTheirAccount?.data).toBeUndefined();
    expect(withTheirAccount?.serverError).toBeTruthy();
    const rows = await m.db.select().from(m.schema.fuelFillUps);
    expect(rows.map((r) => r.id)).toEqual([theirFill]);
  });

  it("load the fill-up form (Nova transação) with only the signed-in person's data", async () => {
    const empty = await m.actions.fillUpFormDataAction();
    expect(empty?.data?.vehicles).toEqual([]);

    const bruno = await m.context.getUserContext("bruno");
    await m.vehicles.createVehicle(bruno, { ...vehicle, name: "Do Bruno" });
    const mine = (await m.actions.createVehicleAction(vehicle))?.data?.id;
    const result = await m.actions.fillUpFormDataAction();
    expect(result?.serverError).toBeUndefined();
    expect(result?.data?.vehicles.map((each) => each.id)).toEqual([mine]);
    const accountIds = result?.data?.accounts.map((each) => each.id) ?? [];
    expect(accountIds).toContain(anaAccount);
    expect(accountIds).not.toContain(brunoAccount);
  });
});
