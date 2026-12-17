import { describe, expect, it } from "vitest";
import {
  countTicks,
  daypartSpoken,
  daypartSummary,
} from "./impulse-dayparts-model";

describe("countTicks", () => {
  it("uses whole numbers only", () => {
    for (const max of [0, 1, 2, 3, 4, 5, 7, 12, 23, 90]) {
      const ticks = countTicks(max);
      expect(ticks.values.every(Number.isInteger)).toBe(true);
      expect(ticks.values[0]).toBe(0);
      expect(ticks.max).toBeGreaterThanOrEqual(max);
      expect(ticks.values.length).toBeLessThanOrEqual(6);
    }
  });
});

describe("daypart texts", () => {
  const bands = [
    { daypart: "dawn", count: 1 },
    { daypart: "morning", count: 0 },
    { daypart: "afternoon", count: 3 },
    { daypart: "evening", count: 7 },
  ] as const;

  it("names a column with its hours and count", () => {
    expect(daypartSpoken("evening", 7)).toBe(
      "Noite, 18h às 23h59: 7 gastos pequenos",
    );
    expect(daypartSpoken("dawn", 1)).toBe(
      "Madrugada, 0h às 5h59: 1 gasto pequeno",
    );
  });

  it("summarises the busiest band, or says there is none", () => {
    expect(daypartSummary(bands)).toBe(
      "11 gastos pequenos com horário; faixa mais frequente: noite, com 7.",
    );
    expect(daypartSummary(bands.map((band) => ({ ...band, count: 0 })))).toBe(
      "Nenhum gasto pequeno com horário confiável.",
    );
  });
});
