import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  cents,
  createdAt,
  idColumn,
  localDate,
  oneOf,
  updatedAt,
  userIdColumn,
} from "./columns";
import { transactions } from "./transactions";

// Mirrors of src/lib/vehicles/rules.ts and src/lib/finance/fuel.ts (schema
// files import nothing through `@/`); a test keeps them equal.
export const VEHICLE_KINDS = ["car", "motorcycle"] as const;
export const VEHICLE_FUELS = ["flex", "gasoline", "ethanol", "diesel"] as const;
export const FILL_UP_FUELS = ["gasoline", "ethanol", "diesel"] as const;

/**
 * Vehicles of Veículos (flag `veiculos`, doc 01 §6.3): a person's cars and
 * motorcycles. The tank's capacity (ml) lets the dashboard range be checked;
 * the initial odometer is the floor of every fill-up's reading.
 */
export const vehicles = pgTable(
  "vehicles",
  {
    id: idColumn(),
    userId: userIdColumn(),
    name: text("name").notNull(),
    kind: text("kind", { enum: VEHICLE_KINDS }).notNull().default("car"),
    fuel: text("fuel", { enum: VEHICLE_FUELS }).notNull(),
    tankMl: integer("tank_ml"),
    initialOdometerKm: integer("initial_odometer_km"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("vehicles_name_check", sql`char_length(${t.name}) between 1 and 40`),
    check("vehicles_kind_check", oneOf(t.kind, VEHICLE_KINDS)),
    check("vehicles_fuel_check", oneOf(t.fuel, VEHICLE_FUELS)),
    check(
      "vehicles_tank_check",
      sql`${t.tankMl} is null or ${t.tankMl} between 1000 and 500000`,
    ),
    check(
      "vehicles_initial_odometer_check",
      sql`${t.initialOdometerKm} is null or ${t.initialOdometerKm} >= 0`,
    ),
    index("vehicles_user_idx").on(t.userId),
  ],
);

/**
 * Fill-ups of a vehicle: integer ml and cents, the odometer in km. The id
 * comes from the client (a resubmission creates nothing new). An optional
 * link to the expense in the ledger (created with the fill-up or picked from
 * it); deleting the entry for good clears the link, and one entry backs at
 * most one fill-up.
 */
export const fuelFillUps = pgTable(
  "fuel_fill_ups",
  {
    id: idColumn(),
    userId: userIdColumn(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    occurredOn: localDate("occurred_on").notNull(),
    odometerKm: integer("odometer_km").notNull(),
    litersMl: integer("liters_ml").notNull(),
    totalCents: cents("total_cents").notNull(),
    fuel: text("fuel", { enum: FILL_UP_FUELS }).notNull(),
    fullTank: boolean("full_tank").notNull().default(true),
    missedPrevious: boolean("missed_previous").notNull().default(false),
    dashboardRangeKm: integer("dashboard_range_km"),
    transactionId: uuid("transaction_id").references(() => transactions.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("fuel_fill_ups_odometer_check", sql`${t.odometerKm} >= 0`),
    check(
      "fuel_fill_ups_liters_check",
      sql`${t.litersMl} between 1 and 500000`,
    ),
    check("fuel_fill_ups_total_check", sql`${t.totalCents} > 0`),
    check("fuel_fill_ups_fuel_check", oneOf(t.fuel, FILL_UP_FUELS)),
    check(
      "fuel_fill_ups_range_check",
      sql`${t.dashboardRangeKm} is null or ${t.dashboardRangeKm} between 1 and 3000`,
    ),
    index("fuel_fill_ups_vehicle_date_idx").on(
      t.vehicleId,
      t.occurredOn,
      t.odometerKm,
    ),
    uniqueIndex("fuel_fill_ups_vehicle_odometer_key").on(
      t.vehicleId,
      t.odometerKm,
    ),
    uniqueIndex("fuel_fill_ups_transaction_key")
      .on(t.transactionId)
      .where(sql`${t.transactionId} is not null`),
    index("fuel_fill_ups_user_idx").on(t.userId),
  ],
);

/**
 * Dashboard range readings saved from "Comparar autonomia" (doc 02 §6.21):
 * the odometer and the range the dashboard showed, to compare with the next
 * one. The id comes from the client (a resubmission creates nothing new);
 * one reading per odometer of a vehicle.
 */
export const rangeReadings = pgTable(
  "range_readings",
  {
    id: idColumn(),
    userId: userIdColumn(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    odometerKm: integer("odometer_km").notNull(),
    rangeKm: integer("range_km").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("range_readings_odometer_check", sql`${t.odometerKm} >= 0`),
    check("range_readings_range_check", sql`${t.rangeKm} between 0 and 3000`),
    uniqueIndex("range_readings_vehicle_odometer_key").on(
      t.vehicleId,
      t.odometerKm,
    ),
    index("range_readings_user_idx").on(t.userId),
  ],
);
