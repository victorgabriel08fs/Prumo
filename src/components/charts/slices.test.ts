import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  foldSlices,
  MAX_SLICES,
  OTHER_SLICE_COLOR,
  SLICE_COLORS,
} from "./slices";

const other = (n: number) => `Outras ${n}`;
const item = (key: string, value: number, color?: string) => ({
  key,
  label: key.toUpperCase(),
  value,
  color,
});

describe("foldSlices", () => {
  it("drops zero and negative values and keeps the order", () => {
    const slices = foldSlices(
      [item("a", 10), item("b", 0), item("c", -5), item("d", 30)],
      other,
    );
    expect(slices.map((s) => s.key)).toEqual(["a", "d"]);
    expect(slices[0].share).toBeCloseTo(0.25);
    expect(slices[1].share).toBeCloseTo(0.75);
  });

  it("returns nothing without a positive value", () => {
    expect(foldSlices([item("a", 0)], other)).toEqual([]);
    expect(foldSlices([], other)).toEqual([]);
  });

  it("shows up to six slices as they are, cycling the palette in order", () => {
    const items = Array.from({ length: 6 }, (_, i) => item(`k${i}`, 10));
    const slices = foldSlices(items, other);
    expect(slices).toHaveLength(6);
    expect(slices.map((s) => s.color)).toEqual([...SLICE_COLORS]);
    expect(slices.some((s) => s.other)).toBe(false);
  });

  it("folds from the sixth on into one neutral slice", () => {
    const items = Array.from({ length: 8 }, (_, i) => item(`k${i}`, 10));
    const slices = foldSlices(items, other);
    expect(slices).toHaveLength(MAX_SLICES);
    const last = slices[MAX_SLICES - 1];
    expect(last).toMatchObject({
      key: "outros",
      label: "Outras 3",
      value: 30,
      color: OTHER_SLICE_COLOR,
      other: true,
    });
    expect(last.share).toBeCloseTo(3 / 8);
  });

  it("honours an explicit color", () => {
    const [slice] = foldSlices([item("a", 5, "var(--chart-4)")], other);
    expect(slice.color).toBe("var(--chart-4)");
  });

  it("keeps shares summing to 1 and the value total", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -100, max: 100_000 }), { maxLength: 20 }),
        (values) => {
          const slices = foldSlices(
            values.map((v, i) => item(`k${i}`, v)),
            other,
          );
          const total = values.filter((v) => v > 0).reduce((a, b) => a + b, 0);
          expect(slices.length).toBeLessThanOrEqual(MAX_SLICES);
          expect(slices.reduce((s, x) => s + x.value, 0)).toBe(total);
          if (total > 0) {
            expect(slices.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1);
          }
        },
      ),
    );
  });
});
