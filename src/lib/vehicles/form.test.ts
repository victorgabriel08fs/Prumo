import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type FillUpFields,
  litersToMl,
  priceToMillis,
  solveFillUpFields,
} from "./form";

const empty: FillUpFields = {
  litersMl: null,
  priceMillis: null,
  totalCents: null,
};

describe("solveFillUpFields", () => {
  it("waits for two values", () => {
    expect(solveFillUpFields(empty, [])).toEqual({ ...empty, derived: null });
    const one = { ...empty, litersMl: 40_000 };
    expect(solveFillUpFields(one, ["liters"])).toEqual({
      ...one,
      derived: null,
    });
    const zero = { ...empty, litersMl: 40_000, priceMillis: 0 };
    expect(solveFillUpFields(zero, ["liters", "price"]).derived).toBeNull();
  });

  it("derives the total from litres and price", () => {
    const solved = solveFillUpFields(
      { ...empty, litersMl: 40_000, priceMillis: 5900 },
      ["liters", "price"],
    );
    expect(solved).toMatchObject({ totalCents: 23_600, derived: "total" });
  });

  it("derives the price from total and litres", () => {
    const solved = solveFillUpFields(
      { ...empty, litersMl: 40_000, totalCents: 23_600 },
      ["price", "liters", "total"].filter((f) => f !== "price") as never,
    );
    expect(solved).toMatchObject({ priceMillis: 5900, derived: "price" });
  });

  it("derives the litres from total and price", () => {
    const solved = solveFillUpFields(
      { ...empty, priceMillis: 5900, totalCents: 23_600 },
      ["price", "total"],
    );
    expect(solved).toMatchObject({ litersMl: 40_000, derived: "liters" });
  });

  it("recomputes the field typed least recently from the last two", () => {
    // All three filled; the person edits the price last, after the total.
    const solved = solveFillUpFields(
      { litersMl: 40_000, priceMillis: 6000, totalCents: 23_600 },
      ["liters", "total", "price"],
    );
    expect(solved.derived).toBe("liters");
    expect(solved.litersMl).toBe(Math.round((23_600 * 10_000) / 6000));
  });

  it("keeps the typed values untouched", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1000, max: 100_000 }),
        fc.integer({ min: 1000, max: 12_000 }),
        (litersMl, priceMillis) => {
          const solved = solveFillUpFields(
            { litersMl, priceMillis, totalCents: null },
            ["liters", "price"],
          );
          expect(solved.litersMl).toBe(litersMl);
          expect(solved.priceMillis).toBe(priceMillis);
          expect(solved.totalCents).toBeGreaterThan(0);
        },
      ),
    );
  });
});

describe("litersToMl and priceToMillis", () => {
  it("rounds to integers", () => {
    expect(litersToMl(40.12)).toBe(40_120);
    expect(litersToMl(0.0005)).toBe(1);
    expect(priceToMillis(5.899)).toBe(5899);
  });

  it("refuses zero, negative, null and non-finite", () => {
    for (const value of [null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(litersToMl(value)).toBeNull();
      expect(priceToMillis(value)).toBeNull();
    }
  });
});
