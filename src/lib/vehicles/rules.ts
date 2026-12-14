import type { FuelKind } from "@/lib/finance/fuel";

/**
 * Rules and labels of Veículos (flag `veiculos`, doc 02 §6.21), shared by the
 * forms, the Server Actions and the domain. Volumes are integer millilitres,
 * distances integer km.
 */

export type VehicleKind = "car" | "motorcycle";
export type VehicleFuel = "flex" | FuelKind;

export const VEHICLE_KIND_VALUES: readonly VehicleKind[] = [
  "car",
  "motorcycle",
];
export const VEHICLE_FUEL_VALUES: readonly VehicleFuel[] = [
  "flex",
  "gasoline",
  "ethanol",
  "diesel",
];

export const VEHICLE_NAME_MAX = 40;
export const MAX_VEHICLES = 10;

/** 0,01 l to 500 l per fill-up. */
export const FILL_UP_MIN_ML = 10;
export const FILL_UP_MAX_ML = 500_000;
export const ODOMETER_MAX_KM = 9_999_999;
export const RANGE_MIN_KM = 1;
export const RANGE_MAX_KM = 3000;
/** A range reading may be 0 (the reserve ran out). */
export const READING_RANGE_MIN_KM = 0;
/** 1 l to 500 l. */
export const TANK_MIN_ML = 1000;
export const TANK_MAX_ML = 500_000;

export const VEHICLE_KIND_LABEL: Record<VehicleKind, string> = {
  car: "Carro",
  motorcycle: "Moto",
};

export const VEHICLE_FUEL_LABEL: Record<VehicleFuel, string> = {
  flex: "Flex",
  gasoline: "Gasolina",
  ethanol: "Etanol",
  diesel: "Diesel",
};

export const FUEL_LABEL: Record<FuelKind, string> = {
  gasoline: "Gasolina",
  ethanol: "Etanol",
  diesel: "Diesel",
};

/** The fuels a vehicle takes: a flex car takes gasoline and ethanol. */
export function fuelsFor(vehicleFuel: VehicleFuel): FuelKind[] {
  return vehicleFuel === "flex" ? ["gasoline", "ethanol"] : [vehicleFuel];
}

export const VEHICLE_LIMIT_MESSAGE = `Você pode ter até ${MAX_VEHICLES} veículos.`;
