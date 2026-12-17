// Veículos (flag `veiculos`, doc 01 §6.2, doc 02 §6.21): a person's vehicles
// and their fill-ups. Every query is scoped by the session user's id and every
// id received is checked against it; the metrics come from src/lib/finance/fuel.
import { and, asc, desc, eq, gte, isNull, lte, ne, or, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import {
  addDays,
  averageKmPerLiter,
  checkOdometer,
  consumptionSegments,
  costPerKmCents,
  type FillUpPoint,
  type FuelKind,
  iso,
  localDateIn,
  parse,
  type SavedRangeReading,
} from "@/lib/finance";
import { shortDateLabel } from "@/lib/format/date";
import { formatKm } from "@/lib/format/fuel";
import { foldText } from "@/lib/format/search";
import {
  fuelsFor,
  MAX_VEHICLES,
  VEHICLE_LIMIT_MESSAGE,
  type VehicleFuel,
  type VehicleKind,
} from "@/lib/vehicles/rules";
import { db, type Executor } from "@/server/db/client";
import {
  categories,
  finAccounts,
  fuelFillUps,
  rangeReadings,
  transactions,
  vehicles,
} from "@/server/db/schema";
import { ACCOUNT_TYPE_LABELS } from "./accounts";
import type { UserContext } from "./context";
import { DomainError, notFound } from "./errors";
import { lockPerson } from "./person-lock";
import { getQuickAddData } from "./quick-add";
import { discardCreatedIn, insertTransaction } from "./transactions";

export const VEHICLE_NOT_FOUND = "Veículo";
export const FILL_UP_NOT_FOUND = "Abastecimento";
export const FILL_UP_FUEL_INVALID = "Escolha um combustível deste veículo.";
export const FILL_UP_FUTURE = "A data não pode ser depois de hoje.";
export const FILL_UP_DUPLICATE = "Já há um abastecimento com esse odômetro.";
export const RANGE_READING_NOT_FOUND = "Leitura";
export const RANGE_READING_DUPLICATE = "Já há uma leitura com esse odômetro.";
/** How many saved readings the vehicle's screen loads (the precision chart). */
export const RANGE_READINGS_LOADED = 24;
export const FILL_UP_TRANSACTION_TAKEN =
  "Este lançamento já está ligado a outro abastecimento.";
/** Prefix of the description of an expense launched with a fill-up. */
export const FILL_UP_DESCRIPTION_PREFIX = "Combustível · ";

export type VehicleInput = {
  name: string;
  kind: VehicleKind;
  fuel: VehicleFuel;
  tankMl: number | null;
  initialOdometerKm: number | null;
};

export type Vehicle = VehicleInput & { id: string };

export type VehicleSummary = Vehicle & {
  fillUpCount: number;
  kmPerLiter: number | null;
  costPerKmCents: number | null;
  /** Spent in the current calendar month. */
  monthSpendCents: number;
};

export type FillUpRow = FillUpPoint & {
  /** The live expense it is linked to, with the account's name. */
  transaction: { id: string; accountName: string } | null;
};

/** A saved range reading; `occurredOn` is the day it was saved. */
export type RangeReadingRow = SavedRangeReading;

export type VehicleDetail = Vehicle & {
  fillUps: FillUpRow[];
  /** The latest saved range readings, highest odometer first. */
  rangeReadings: RangeReadingRow[];
};

const vehicleColumns = {
  id: vehicles.id,
  name: vehicles.name,
  kind: vehicles.kind,
  fuel: vehicles.fuel,
  tankMl: vehicles.tankMl,
  initialOdometerKm: vehicles.initialOdometerKm,
};

const pointColumns = {
  id: fuelFillUps.id,
  vehicleId: fuelFillUps.vehicleId,
  occurredOn: fuelFillUps.occurredOn,
  odometerKm: fuelFillUps.odometerKm,
  litersMl: fuelFillUps.litersMl,
  totalCents: fuelFillUps.totalCents,
  fuel: fuelFillUps.fuel,
  fullTank: fuelFillUps.fullTank,
  missedPrevious: fuelFillUps.missedPrevious,
  dashboardRangeKm: fuelFillUps.dashboardRangeKm,
};

const ownedVehicle = (ctx: UserContext, id: string) =>
  and(eq(vehicles.id, id), eq(vehicles.userId, ctx.userId));

const ownedFillUp = (ctx: UserContext, id: string) =>
  and(eq(fuelFillUps.id, id), eq(fuelFillUps.userId, ctx.userId));

function toPoint(row: {
  id: string;
  occurredOn: string;
  odometerKm: number;
  litersMl: number;
  totalCents: number;
  fuel: FuelKind;
  fullTank: boolean;
  missedPrevious: boolean;
  dashboardRangeKm: number | null;
}): FillUpPoint {
  return {
    id: row.id,
    occurredOn: row.occurredOn,
    odometerKm: row.odometerKm,
    litersMl: row.litersMl,
    totalCents: row.totalCents,
    fuel: row.fuel,
    fullTank: row.fullTank,
    missedPrevious: row.missedPrevious,
    dashboardRangeKm: row.dashboardRangeKm,
  };
}

// ---------------------------------------------------------------- reading

/** The person's vehicles with a summary each, in name order. */
export async function listVehicles(
  ctx: UserContext,
): Promise<VehicleSummary[]> {
  const [rows, points] = await Promise.all([
    db
      .select(vehicleColumns)
      .from(vehicles)
      .where(eq(vehicles.userId, ctx.userId))
      .orderBy(asc(vehicles.name), asc(vehicles.id)),
    db
      .select(pointColumns)
      .from(fuelFillUps)
      .where(eq(fuelFillUps.userId, ctx.userId)),
  ]);
  const byVehicle = new Map<string, FillUpPoint[]>();
  for (const row of points) {
    const list = byVehicle.get(row.vehicleId) ?? [];
    list.push(toPoint(row));
    byVehicle.set(row.vehicleId, list);
  }
  const month = ctx.todayIso.slice(0, 7);
  return rows.map((vehicle) => {
    const list = byVehicle.get(vehicle.id) ?? [];
    const segments = consumptionSegments(list);
    return {
      ...vehicle,
      fillUpCount: list.length,
      kmPerLiter: averageKmPerLiter(segments),
      costPerKmCents: costPerKmCents(segments),
      monthSpendCents: list
        .filter((point) => point.occurredOn.startsWith(month))
        .reduce((sum, point) => sum + point.totalCents, 0),
    };
  });
}

/** How many vehicles the person has (Ajustes › Organização). */
export async function vehicleCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(vehicles)
    .where(eq(vehicles.userId, userId));
  return row?.count ?? 0;
}

/** A vehicle, all its fill-ups (oldest first) and its latest readings. */
export async function getVehicleDetail(
  ctx: UserContext,
  id: string,
): Promise<VehicleDetail> {
  const [vehicle] = await db
    .select(vehicleColumns)
    .from(vehicles)
    .where(ownedVehicle(ctx, id))
    .limit(1);
  if (!vehicle) throw notFound(VEHICLE_NOT_FOUND);
  const rows = await db
    .select({
      ...pointColumns,
      transactionId: transactions.id,
      accountName: finAccounts.name,
    })
    .from(fuelFillUps)
    .leftJoin(
      transactions,
      and(
        eq(transactions.id, fuelFillUps.transactionId),
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
      ),
    )
    .leftJoin(finAccounts, eq(finAccounts.id, transactions.accountId))
    .where(
      and(eq(fuelFillUps.vehicleId, id), eq(fuelFillUps.userId, ctx.userId)),
    )
    .orderBy(asc(fuelFillUps.occurredOn), asc(fuelFillUps.odometerKm));
  const readings = await db
    .select({
      id: rangeReadings.id,
      odometerKm: rangeReadings.odometerKm,
      rangeKm: rangeReadings.rangeKm,
      createdAt: rangeReadings.createdAt,
    })
    .from(rangeReadings)
    .where(
      and(
        eq(rangeReadings.vehicleId, id),
        eq(rangeReadings.userId, ctx.userId),
      ),
    )
    .orderBy(desc(rangeReadings.odometerKm))
    .limit(RANGE_READINGS_LOADED);
  return {
    ...vehicle,
    rangeReadings: readings.map((row) => ({
      id: row.id,
      odometerKm: row.odometerKm,
      rangeKm: row.rangeKm,
      occurredOn: iso(localDateIn(row.createdAt, ctx.timeZone)),
    })),
    fillUps: rows.map((row) => ({
      ...toPoint(row),
      transaction:
        row.transactionId !== null
          ? { id: row.transactionId, accountName: row.accountName ?? "" }
          : null,
    })),
  };
}

export type FillUpLinkMode = "create" | "attach" | "none";

export type FillUpDefaults = {
  mode: FillUpLinkMode;
  accountId: string | null;
  categoryId: string | null;
};

/**
 * What the "No extrato" part of a new fill-up starts with: the account and
 * category of the vehicle's last fill-up linked to a live expense (when both
 * are still active); otherwise the active expense category "Combustível",
 * or "Transporte". The mode repeats the last fill-up's ("Lançar agora" for
 * the first one).
 */
export async function fillUpDefaults(
  ctx: UserContext,
  vehicleId: string,
): Promise<FillUpDefaults> {
  const [last] = await db
    .select({
      transactionId: fuelFillUps.transactionId,
      description: transactions.description,
      accountId: finAccounts.id,
      accountArchivedAt: finAccounts.archivedAt,
      categoryId: categories.id,
      categoryArchivedAt: categories.archivedAt,
    })
    .from(fuelFillUps)
    .leftJoin(
      transactions,
      and(
        eq(transactions.id, fuelFillUps.transactionId),
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
      ),
    )
    .leftJoin(finAccounts, eq(finAccounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .where(
      and(
        eq(fuelFillUps.vehicleId, vehicleId),
        eq(fuelFillUps.userId, ctx.userId),
      ),
    )
    .orderBy(desc(fuelFillUps.occurredOn), desc(fuelFillUps.odometerKm))
    .limit(1);
  const linked = last?.description != null;
  const mode: FillUpLinkMode = !last
    ? "create"
    : !linked
      ? "none"
      : last.description?.startsWith(FILL_UP_DESCRIPTION_PREFIX)
        ? "create"
        : "attach";
  const accountId =
    linked && last.accountId && !last.accountArchivedAt ? last.accountId : null;
  let categoryId =
    linked && last.categoryId && !last.categoryArchivedAt
      ? last.categoryId
      : null;
  if (!categoryId) {
    const active = await db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(
        and(
          eq(categories.userId, ctx.userId),
          eq(categories.kind, "expense"),
          isNull(categories.archivedAt),
        ),
      );
    const named = (name: string) =>
      active.find((category) => foldText(category.name) === name)?.id;
    categoryId = named("combustivel") ?? named("transporte") ?? null;
  }
  return { mode, accountId, categoryId };
}

export type FillUpCandidate = {
  id: string;
  description: string;
  occurredOn: string;
  /** Magnitude in cents. */
  amountCents: number;
  accountName: string;
};

/**
 * Expenses that may be this fill-up, for "Já está no extrato": the person's
 * live expenses within 3 days of `date` not linked to another fill-up, the
 * closest in amount (then in date) first, at most 10.
 */
export async function fillUpCandidates(
  ctx: UserContext,
  input: { date: string; totalCents: number; excludeFillUpId?: string },
): Promise<FillUpCandidate[]> {
  const day = parse(input.date);
  const from = iso(addDays(day, -3));
  const to = iso(addDays(day, 3));
  const rows = await db
    .select({
      id: transactions.id,
      description: transactions.description,
      occurredOn: transactions.occurredOn,
      amountCents: transactions.amountCents,
      accountName: finAccounts.name,
    })
    .from(transactions)
    .innerJoin(finAccounts, eq(finAccounts.id, transactions.accountId))
    .leftJoin(
      fuelFillUps,
      and(
        eq(fuelFillUps.transactionId, transactions.id),
        input.excludeFillUpId
          ? ne(fuelFillUps.id, input.excludeFillUpId)
          : undefined,
      ),
    )
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        eq(transactions.kind, "expense"),
        isNull(transactions.deletedAt),
        gte(transactions.occurredOn, from),
        lte(transactions.occurredOn, to),
        isNull(fuelFillUps.id),
      ),
    )
    .orderBy(
      sql`abs(abs(${transactions.amountCents}) - ${input.totalCents})`,
      sql`abs(${transactions.occurredOn} - ${input.date}::date)`,
      desc(transactions.id),
    )
    .limit(10);
  return rows.map((row) => ({
    ...row,
    amountCents: Math.abs(row.amountCents),
  }));
}

// ---------------------------------------------------------------- vehicles

function validVehicle(input: VehicleInput): VehicleInput {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 40) {
    throw new DomainError("Dê um nome ao veículo, com até 40 caracteres.");
  }
  return { ...input, name };
}

export async function createVehicle(
  ctx: UserContext,
  input: VehicleInput,
): Promise<{ id: string; name: string }> {
  const values = validVehicle(input);
  return db.transaction(async (tx) => {
    await lockPerson(ctx, tx);
    const [row] = await tx
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(vehicles)
      .where(eq(vehicles.userId, ctx.userId));
    if ((row?.count ?? 0) >= MAX_VEHICLES) {
      throw new DomainError(VEHICLE_LIMIT_MESSAGE);
    }
    const [created] = await tx
      .insert(vehicles)
      .values({ ...values, userId: ctx.userId })
      .returning({ id: vehicles.id, name: vehicles.name });
    return created;
  });
}

/**
 * Changes the vehicle. A new initial odometer above an existing fill-up is
 * refused, like the fill-up itself would be.
 */
export async function updateVehicle(
  ctx: UserContext,
  id: string,
  input: VehicleInput,
): Promise<{ id: string; name: string }> {
  const values = validVehicle(input);
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(ownedVehicle(ctx, id))
      .for("update");
    if (!current) throw notFound(VEHICLE_NOT_FOUND);
    if (values.initialOdometerKm !== null) {
      const [lowest] = await tx
        .select({ odometerKm: fuelFillUps.odometerKm })
        .from(fuelFillUps)
        .where(eq(fuelFillUps.vehicleId, id))
        .orderBy(asc(fuelFillUps.odometerKm))
        .limit(1);
      if (lowest && lowest.odometerKm < values.initialOdometerKm) {
        throw new DomainError(
          `O odômetro inicial não pode passar do primeiro abastecimento (${formatKm(lowest.odometerKm)}).`,
        );
      }
    }
    await tx.update(vehicles).set(values).where(ownedVehicle(ctx, id));
    return { id, name: values.name };
  });
}

/** Deletes the vehicle and, by cascade, its fill-ups; the ledger stays. */
export async function deleteVehicle(
  ctx: UserContext,
  id: string,
): Promise<{ name: string }> {
  const [row] = await db
    .delete(vehicles)
    .where(ownedVehicle(ctx, id))
    .returning({ name: vehicles.name });
  if (!row) throw notFound(VEHICLE_NOT_FOUND);
  return row;
}

// ---------------------------------------------------------------- fill-ups

export type FillUpValues = {
  occurredOn: string;
  odometerKm: number;
  litersMl: number;
  totalCents: number;
  fuel: FuelKind;
  fullTank: boolean;
  missedPrevious: boolean;
  dashboardRangeKm: number | null;
};

export type FillUpLink =
  | { mode: "none" }
  | { mode: "create"; accountId: string; categoryId: string | null }
  | { mode: "attach"; transactionId: string };

export type FillUpInput = FillUpValues & {
  /** Client-generated UUID: resubmitting it creates nothing new. */
  id: string;
  vehicleId: string;
  link: FillUpLink;
};

export type FillUpResult = {
  id: string;
  transactionId: string | null;
  /** Ledger rows created with it, which "Desfazer" discards. */
  createdTransactionIds: string[];
};

/** The vehicle, locked for the rest of the transaction (odometer order). */
async function lockVehicle(tx: Executor, ctx: UserContext, id: string) {
  const [vehicle] = await tx
    .select(vehicleColumns)
    .from(vehicles)
    .where(ownedVehicle(ctx, id))
    .for("update");
  if (!vehicle) throw notFound(VEHICLE_NOT_FOUND);
  return vehicle;
}

/** Fuel, date and odometer of a fill-up against its vehicle's other ones. */
async function assertFillUp(
  tx: Executor,
  ctx: UserContext,
  vehicle: Vehicle,
  values: FillUpValues,
  ownId?: string,
): Promise<void> {
  if (!fuelsFor(vehicle.fuel).includes(values.fuel)) {
    throw new DomainError(FILL_UP_FUEL_INVALID);
  }
  if (values.occurredOn > ctx.todayIso) throw new DomainError(FILL_UP_FUTURE);
  const existing = await tx
    .select({
      id: fuelFillUps.id,
      occurredOn: fuelFillUps.occurredOn,
      odometerKm: fuelFillUps.odometerKm,
    })
    .from(fuelFillUps)
    .where(eq(fuelFillUps.vehicleId, vehicle.id));
  const check = checkOdometer(
    existing,
    {
      id: ownId,
      occurredOn: values.occurredOn,
      odometerKm: values.odometerKm,
    },
    vehicle.initialOdometerKm,
  );
  if (check.ok) return;
  const neighbor = check.neighbor;
  const at = neighbor
    ? ` (${formatKm(neighbor.odometerKm)} em ${shortDateLabel(neighbor.occurredOn)})`
    : "";
  switch (check.reason) {
    case "below_initial":
      throw new DomainError(
        `O odômetro não pode ser menor que o inicial do veículo (${formatKm(vehicle.initialOdometerKm ?? 0)}).`,
      );
    case "not_after_previous":
      throw new DomainError(
        `O odômetro precisa ser maior que o do abastecimento anterior${at}.`,
      );
    case "not_before_next":
      throw new DomainError(
        `O odômetro precisa ser menor que o do abastecimento seguinte${at}.`,
      );
    default:
      throw new DomainError(FILL_UP_DUPLICATE);
  }
}

/** The values as stored: the dashboard range only goes with a full tank. */
function storedValues(values: FillUpValues): FillUpValues {
  return {
    ...values,
    dashboardRangeKm: values.fullTank ? values.dashboardRangeKm : null,
  };
}

/**
 * An expense of the person that a fill-up may point at: live, an expense and
 * not behind another fill-up.
 */
async function requireAttachableExpense(
  tx: Executor,
  ctx: UserContext,
  transactionId: string,
  ownFillUpId?: string,
): Promise<string> {
  const [row] = await tx
    .select({ id: transactions.id, linkedTo: fuelFillUps.id })
    .from(transactions)
    .leftJoin(fuelFillUps, eq(fuelFillUps.transactionId, transactions.id))
    .where(
      and(
        eq(transactions.id, transactionId),
        eq(transactions.userId, ctx.userId),
        eq(transactions.kind, "expense"),
        isNull(transactions.deletedAt),
      ),
    )
    .limit(1);
  if (!row) throw notFound("Lançamento");
  if (row.linkedTo !== null && row.linkedTo !== ownFillUpId) {
    throw new DomainError(FILL_UP_TRANSACTION_TAKEN);
  }
  return row.id;
}

async function replayFillUp(
  tx: Executor,
  ctx: UserContext,
  input: Pick<FillUpInput, "id" | "link">,
): Promise<FillUpResult | null> {
  const [existing] = await tx
    .select({ id: fuelFillUps.id, transactionId: fuelFillUps.transactionId })
    .from(fuelFillUps)
    .where(ownedFillUp(ctx, input.id))
    .limit(1);
  if (!existing) return null;
  return {
    id: existing.id,
    transactionId: existing.transactionId,
    createdTransactionIds:
      input.link.mode === "create" && existing.transactionId
        ? [existing.transactionId]
        : [],
  };
}

/**
 * A new fill-up, in one transaction with its expense: launched now (a new
 * expense "Combustível · {vehicle}"), linked to one already in the ledger or
 * none. Any failure undoes both.
 */
export async function createFillUp(
  ctx: UserContext,
  input: FillUpInput,
): Promise<FillUpResult> {
  return db.transaction(async (tx) => {
    const replay = await replayFillUp(tx, ctx, input);
    if (replay) return replay;
    const vehicle = await lockVehicle(tx, ctx, input.vehicleId);
    const values = storedValues(input);
    await assertFillUp(tx, ctx, vehicle, values);
    let transactionId: string | null = null;
    const createdTransactionIds: string[] = [];
    if (input.link.mode === "create") {
      const { ids } = await insertTransaction(tx, ctx, {
        id: uuidv7(),
        kind: "expense",
        amountCents: values.totalCents,
        accountId: input.link.accountId,
        categoryId: input.link.categoryId,
        description: `${FILL_UP_DESCRIPTION_PREFIX}${vehicle.name}`.slice(
          0,
          120,
        ),
        occurredOn: values.occurredOn,
      });
      transactionId = ids[0] ?? null;
      createdTransactionIds.push(...ids);
    } else if (input.link.mode === "attach") {
      transactionId = await requireAttachableExpense(
        tx,
        ctx,
        input.link.transactionId,
      );
    }
    await tx.insert(fuelFillUps).values({
      ...values,
      id: input.id,
      userId: ctx.userId,
      vehicleId: vehicle.id,
      transactionId,
    });
    return { id: input.id, transactionId, createdTransactionIds };
  });
}

/**
 * Changes a fill-up's own values. The link and the expense in the ledger stay
 * as they are (the sheet says so).
 */
export async function updateFillUp(
  ctx: UserContext,
  id: string,
  values: FillUpValues,
): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ vehicleId: fuelFillUps.vehicleId })
      .from(fuelFillUps)
      .where(ownedFillUp(ctx, id))
      .limit(1);
    if (!current) throw notFound(FILL_UP_NOT_FOUND);
    const vehicle = await lockVehicle(tx, ctx, current.vehicleId);
    const stored = storedValues(values);
    await assertFillUp(tx, ctx, vehicle, stored, id);
    await tx.update(fuelFillUps).set(stored).where(ownedFillUp(ctx, id));
    return { id };
  });
}

/** What "Desfazer" of a deletion needs to put the fill-up back. */
export type FillUpSnapshot = FillUpValues & {
  id: string;
  vehicleId: string;
  transactionId: string | null;
};

/**
 * Deletes a fill-up. Only the "Desfazer" right after creating it passes
 * `discardTransaction`, which also discards the expense created with it;
 * otherwise the ledger stays. Returns what the undo of the deletion needs.
 */
export async function deleteFillUp(
  ctx: UserContext,
  input: { id: string; discardTransaction?: boolean },
): Promise<FillUpSnapshot> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .delete(fuelFillUps)
      .where(ownedFillUp(ctx, input.id))
      .returning();
    if (!row) throw notFound(FILL_UP_NOT_FOUND);
    if (input.discardTransaction && row.transactionId) {
      await discardCreatedIn(tx, ctx, { ids: [row.transactionId] });
    }
    return {
      id: row.id,
      vehicleId: row.vehicleId,
      occurredOn: row.occurredOn,
      odometerKm: row.odometerKm,
      litersMl: row.litersMl,
      totalCents: row.totalCents,
      fuel: row.fuel,
      fullTank: row.fullTank,
      missedPrevious: row.missedPrevious,
      dashboardRangeKm: row.dashboardRangeKm,
      transactionId: row.transactionId,
    };
  });
}

/**
 * "Desfazer" of a deletion: the same fill-up again, linked to its expense if
 * that is still live and free, otherwise without a link.
 */
export async function restoreFillUp(
  ctx: UserContext,
  snapshot: FillUpSnapshot,
): Promise<FillUpResult> {
  let link: FillUpLink = { mode: "none" };
  if (snapshot.transactionId) {
    const [live] = await db
      .select({ id: transactions.id })
      .from(transactions)
      .leftJoin(fuelFillUps, eq(fuelFillUps.transactionId, transactions.id))
      .where(
        and(
          eq(transactions.id, snapshot.transactionId),
          eq(transactions.userId, ctx.userId),
          isNull(transactions.deletedAt),
          or(isNull(fuelFillUps.id), eq(fuelFillUps.id, snapshot.id)),
        ),
      )
      .limit(1);
    if (live) link = { mode: "attach", transactionId: live.id };
  }
  const { transactionId: _transactionId, ...values } = snapshot;
  return createFillUp(ctx, { ...values, link });
}

// ---------------------------------------------------------------- range readings

export type RangeReadingInput = {
  /** Client-generated UUID: resubmitting it creates nothing new. */
  id: string;
  vehicleId: string;
  odometerKm: number;
  rangeKm: number;
  /** Only the "Desfazer" of a deletion: the instant it was first saved. */
  createdAt?: Date;
};

/** What "Desfazer" of a deletion needs to put the reading back. */
export type RangeReadingSnapshot = {
  id: string;
  vehicleId: string;
  odometerKm: number;
  rangeKm: number;
  createdAt: Date;
};

const ownedReading = (ctx: UserContext, id: string) =>
  and(eq(rangeReadings.id, id), eq(rangeReadings.userId, ctx.userId));

/**
 * Saves the dashboard's range at an odometer ("Comparar autonomia"). The
 * odometer may not be below the vehicle's initial one nor repeat another
 * reading of it; the vehicle is locked so two saves cannot both pass.
 */
export async function createRangeReading(
  ctx: UserContext,
  input: RangeReadingInput,
): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: rangeReadings.id })
      .from(rangeReadings)
      .where(ownedReading(ctx, input.id))
      .limit(1);
    if (existing) return { id: existing.id };
    const vehicle = await lockVehicle(tx, ctx, input.vehicleId);
    if (
      vehicle.initialOdometerKm !== null &&
      input.odometerKm < vehicle.initialOdometerKm
    ) {
      throw new DomainError(
        `O odômetro não pode ser menor que o inicial do veículo (${formatKm(vehicle.initialOdometerKm)}).`,
      );
    }
    const [duplicate] = await tx
      .select({ id: rangeReadings.id })
      .from(rangeReadings)
      .where(
        and(
          eq(rangeReadings.vehicleId, vehicle.id),
          eq(rangeReadings.odometerKm, input.odometerKm),
        ),
      )
      .limit(1);
    if (duplicate) throw new DomainError(RANGE_READING_DUPLICATE);
    const now = new Date();
    const createdAt =
      input.createdAt && input.createdAt < now ? input.createdAt : now;
    await tx.insert(rangeReadings).values({
      id: input.id,
      userId: ctx.userId,
      vehicleId: vehicle.id,
      odometerKm: input.odometerKm,
      rangeKm: input.rangeKm,
      createdAt,
    });
    return { id: input.id };
  });
}

/** Deletes a saved reading; returns what its "Desfazer" needs. */
export async function deleteRangeReading(
  ctx: UserContext,
  id: string,
): Promise<RangeReadingSnapshot> {
  const [row] = await db
    .delete(rangeReadings)
    .where(ownedReading(ctx, id))
    .returning({
      id: rangeReadings.id,
      vehicleId: rangeReadings.vehicleId,
      odometerKm: rangeReadings.odometerKm,
      rangeKm: rangeReadings.rangeKm,
      createdAt: rangeReadings.createdAt,
    });
  if (!row) throw notFound(RANGE_READING_NOT_FOUND);
  return row;
}

// ---------------------------------------------------------------- forms

export type FillUpVehicle = Pick<
  Vehicle,
  "id" | "name" | "fuel" | "initialOdometerKm"
> & {
  /** The latest fill-up, for "Último: 12.340 km em 5/dez". */
  last: { occurredOn: string; odometerKm: number } | null;
  defaults: FillUpDefaults;
};

/** What the fill-up sheet needs: the vehicles, accounts and categories. */
export type FillUpFormData = {
  todayIso: string;
  vehicles: FillUpVehicle[];
  /** Active accounts and cards. */
  accounts: { id: string; name: string; typeLabel: string }[];
  /** Active expense categories, by use. */
  categories: { id: string; name: string; parentId: string | null }[];
  /** Account of the latest expense: the default without a better one. */
  lastAccountId: string | null;
};

export async function fillUpFormData(
  ctx: UserContext,
  list: readonly Pick<Vehicle, "id" | "name" | "fuel" | "initialOdometerKm">[],
): Promise<FillUpFormData> {
  const [quickAdd, lastRows, defaults] = await Promise.all([
    getQuickAddData(ctx),
    list.length === 0
      ? []
      : db
          .select({
            vehicleId: fuelFillUps.vehicleId,
            occurredOn: fuelFillUps.occurredOn,
            odometerKm: fuelFillUps.odometerKm,
          })
          .from(fuelFillUps)
          .where(eq(fuelFillUps.userId, ctx.userId))
          .orderBy(desc(fuelFillUps.occurredOn), desc(fuelFillUps.odometerKm)),
    Promise.all(list.map((vehicle) => fillUpDefaults(ctx, vehicle.id))),
  ]);
  return {
    todayIso: ctx.todayIso,
    vehicles: list.map((vehicle, index) => {
      const last = lastRows.find((row) => row.vehicleId === vehicle.id);
      return {
        id: vehicle.id,
        name: vehicle.name,
        fuel: vehicle.fuel,
        initialOdometerKm: vehicle.initialOdometerKm,
        last: last
          ? { occurredOn: last.occurredOn, odometerKm: last.odometerKm }
          : null,
        defaults: defaults[index],
      };
    }),
    accounts: quickAdd.accounts.map((account) => ({
      id: account.id,
      name: account.name,
      typeLabel: Object.hasOwn(ACCOUNT_TYPE_LABELS, account.type)
        ? ACCOUNT_TYPE_LABELS[account.type as keyof typeof ACCOUNT_TYPE_LABELS]
        : "Conta",
    })),
    categories: quickAdd.expenseCategories.map((category) => ({
      id: category.id,
      name: category.name,
      parentId: category.parentId,
    })),
    lastAccountId: quickAdd.lastAccountId,
  };
}
