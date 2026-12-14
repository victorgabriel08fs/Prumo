// The action client of Veículos (flag `veiculos`, doc 02 §6.21). Its own
// file: a "use server" file may only export async functions.
import "server-only";
import { flaggedAction } from "@/server/safe-action";

export const VEHICLES_OFF = "Veículos não estão disponíveis.";

export const vehiclesAction = flaggedAction("veiculos", VEHICLES_OFF);
