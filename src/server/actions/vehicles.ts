"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import {
  FILL_UP_MAX_ML,
  FILL_UP_MIN_ML,
  ODOMETER_MAX_KM,
  RANGE_MAX_KM,
  RANGE_MIN_KM,
  READING_RANGE_MIN_KM,
  TANK_MAX_ML,
  TANK_MIN_ML,
  VEHICLE_FUEL_VALUES,
  VEHICLE_KIND_VALUES,
  VEHICLE_NAME_MAX,
} from "@/lib/vehicles/rules";
import { FILL_UP_FUELS } from "@/server/db/schema";
import { getUserContext } from "@/server/domain/context";
import {
  createFillUp,
  createRangeReading,
  createVehicle,
  deleteFillUp,
  deleteRangeReading,
  deleteVehicle,
  fillUpCandidates,
  fillUpFormData,
  listVehicles,
  restoreFillUp,
  updateFillUp,
  updateVehicle,
} from "@/server/domain/vehicles";
import { amountCents, idSchema, isoDate } from "./schemas";
import { vehiclesAction } from "./vehicles-action";

// Veículos (flag `veiculos`). The session gives whose; every id (vehicle,
// fill-up, account, category, expense) is checked against it by the domain.

const ODOMETER_ERROR = "Informe o odômetro.";
const LITERS_ERROR = "Informe os litros.";
const RANGE_ERROR = "Use um número entre 1 e 3.000 km.";
const READING_RANGE_ERROR = "Use um número entre 0 e 3.000 km.";
const TANK_ERROR = "Use entre 1 e 500 litros.";

const odometer = z
  .number({ error: ODOMETER_ERROR })
  .int({ error: ODOMETER_ERROR })
  .min(0, { error: ODOMETER_ERROR })
  .max(ODOMETER_MAX_KM, { error: ODOMETER_ERROR });

const vehicleFields = {
  name: z
    .string()
    .trim()
    .min(1, { error: "Dê um nome ao veículo." })
    .max(VEHICLE_NAME_MAX, {
      error: `Use até ${VEHICLE_NAME_MAX} caracteres.`,
    }),
  kind: z.enum(VEHICLE_KIND_VALUES),
  fuel: z.enum(VEHICLE_FUEL_VALUES),
  tankMl: z
    .number({ error: TANK_ERROR })
    .int({ error: TANK_ERROR })
    .min(TANK_MIN_ML, { error: TANK_ERROR })
    .max(TANK_MAX_ML, { error: TANK_ERROR })
    .nullable(),
  initialOdometerKm: odometer.nullable(),
};

const fillUpFields = {
  occurredOn: isoDate,
  odometerKm: odometer,
  litersMl: z
    .number({ error: LITERS_ERROR })
    .int({ error: LITERS_ERROR })
    .min(FILL_UP_MIN_ML, { error: LITERS_ERROR })
    .max(FILL_UP_MAX_ML, { error: "Use até 500 litros." }),
  totalCents: amountCents,
  fuel: z.enum(FILL_UP_FUELS),
  fullTank: z.boolean(),
  missedPrevious: z.boolean(),
  dashboardRangeKm: z
    .number({ error: RANGE_ERROR })
    .int({ error: RANGE_ERROR })
    .min(RANGE_MIN_KM, { error: RANGE_ERROR })
    .max(RANGE_MAX_KM, { error: RANGE_ERROR })
    .nullable(),
};

const link = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("none") }),
  z.object({
    mode: z.literal("create"),
    accountId: z.uuid({ error: "Escolha a conta ou o cartão." }),
    categoryId: idSchema.nullable(),
  }),
  z.object({ mode: z.literal("attach"), transactionId: idSchema }),
]);

export const createVehicleAction = vehiclesAction
  .inputSchema(z.object(vehicleFields))
  .action(async ({ parsedInput, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    const vehicle = await createVehicle(ctx, parsedInput);
    refresh();
    return vehicle;
  });

export const updateVehicleAction = vehiclesAction
  .inputSchema(z.object({ id: idSchema, ...vehicleFields }))
  .action(async ({ parsedInput: { id, ...input }, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    const vehicle = await updateVehicle(ctx, id, input);
    refresh();
    return vehicle;
  });

export const deleteVehicleAction = vehiclesAction
  .inputSchema(z.object({ id: idSchema }))
  .action(async ({ parsedInput: { id }, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    const vehicle = await deleteVehicle(ctx, id);
    refresh();
    return vehicle;
  });

export const createFillUpAction = vehiclesAction
  .inputSchema(
    z.object({ id: idSchema, vehicleId: idSchema, ...fillUpFields, link }),
  )
  .action(async ({ parsedInput, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    const result = await createFillUp(ctx, parsedInput);
    refresh();
    return result;
  });

export const updateFillUpAction = vehiclesAction
  .inputSchema(z.object({ id: idSchema, ...fillUpFields }))
  .action(async ({ parsedInput: { id, ...values }, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    const result = await updateFillUp(ctx, id, values);
    refresh();
    return result;
  });

/**
 * Deletes a fill-up. `discardTransaction` only from the "Desfazer" right
 * after creating it: the expense launched with it goes too.
 */
export const deleteFillUpAction = vehiclesAction
  .inputSchema(
    z.object({ id: idSchema, discardTransaction: z.boolean().optional() }),
  )
  .action(async ({ parsedInput, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    const snapshot = await deleteFillUp(ctx, parsedInput);
    refresh();
    return snapshot;
  });

/** "Desfazer" of a deletion: the fill-up comes back with the same id. */
export const restoreFillUpAction = vehiclesAction
  .inputSchema(
    z.object({
      id: idSchema,
      vehicleId: idSchema,
      ...fillUpFields,
      transactionId: idSchema.nullable(),
    }),
  )
  .action(async ({ parsedInput, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    const result = await restoreFillUp(ctx, parsedInput);
    refresh();
    return result;
  });

/**
 * Read-only: what a new fill-up needs (the vehicles, accounts, categories and
 * defaults), for "Abastecer" in the Nova transação. The session gives whose.
 */
export const fillUpFormDataAction = vehiclesAction.action(
  async ({ ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    const vehicles = await listVehicles(ctx);
    return fillUpFormData(ctx, vehicles);
  },
);

/** Read-only: the expenses that may be this fill-up ("Já está no extrato"). */
export const fillUpCandidatesAction = vehiclesAction
  .inputSchema(
    z.object({
      date: isoDate,
      totalCents: amountCents,
      excludeFillUpId: idSchema.optional(),
    }),
  )
  .action(async ({ parsedInput, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    return fillUpCandidates(ctx, parsedInput);
  });

const readingFields = {
  id: idSchema,
  vehicleId: idSchema,
  odometerKm: odometer,
  rangeKm: z
    .number({ error: READING_RANGE_ERROR })
    .int({ error: READING_RANGE_ERROR })
    .min(READING_RANGE_MIN_KM, { error: READING_RANGE_ERROR })
    .max(RANGE_MAX_KM, { error: READING_RANGE_ERROR }),
};

/** Saves a dashboard range reading ("Comparar autonomia"). */
export const createRangeReadingAction = vehiclesAction
  .inputSchema(z.object(readingFields))
  .action(async ({ parsedInput, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    const result = await createRangeReading(ctx, parsedInput);
    refresh();
    return result;
  });

export const deleteRangeReadingAction = vehiclesAction
  .inputSchema(z.object({ id: idSchema }))
  .action(async ({ parsedInput: { id }, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    const snapshot = await deleteRangeReading(ctx, id);
    refresh();
    return snapshot;
  });

/** "Desfazer" of a deletion: the reading comes back with its id and day. */
export const restoreRangeReadingAction = vehiclesAction
  .inputSchema(z.object({ ...readingFields, createdAt: z.date() }))
  .action(async ({ parsedInput, ctx: { user } }) => {
    const ctx = await getUserContext(user.id);
    const result = await createRangeReading(ctx, parsedInput);
    refresh();
    return result;
  });
