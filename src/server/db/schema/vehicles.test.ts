import { describe, expect, it } from "vitest";
import { FUEL_KINDS } from "@/lib/finance/fuel";
import { VEHICLE_FUEL_VALUES, VEHICLE_KIND_VALUES } from "@/lib/vehicles/rules";
import { FILL_UP_FUELS, VEHICLE_FUELS, VEHICLE_KINDS } from "./vehicles";

// The schema cannot import through `@/`, so it mirrors the constants of the
// pure libraries; this keeps the copies equal.
describe("vehicles schema constants", () => {
  it("mirror the pure libraries", () => {
    expect([...FILL_UP_FUELS]).toEqual([...FUEL_KINDS]);
    expect([...VEHICLE_FUELS]).toEqual([...VEHICLE_FUEL_VALUES]);
    expect([...VEHICLE_KINDS]).toEqual([...VEHICLE_KIND_VALUES]);
  });
});
