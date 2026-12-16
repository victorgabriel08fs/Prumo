import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  categoryShiftsByMood,
  compareMoneyGroups,
  MOOD_CATEGORY_MAX,
  moodAfterIncome,
  moodMoney,
  moodMoneyStrength,
  spendingAfterMood,
} from "./mood-money";
import { moneyVerdict } from "./spending-by-mood";

/** Day `n` of November 2026. */
const day = (n: number) => `2026-11-${String(n).padStart(2, "0")}`;
const WINDOW = { from: day(1), to: day(30) };

/** `levels[k]` on day k + 1 (null: no mood that day). */
function moods(levels: (number | null)[]) {
  return levels.flatMap((level, k) =>
    level === null ? [] : [{ date: day(k + 1), level }],
  );
}

describe("moodMoneyStrength", () => {
  it("uses the smaller side: none under 3, preliminary at 3–4, firm from 5", () => {
    expect(moodMoneyStrength(2, 20)).toBeNull();
    expect(moodMoneyStrength(3, 20)).toBe("preliminary");
    expect(moodMoneyStrength(20, 4)).toBe("preliminary");
    expect(moodMoneyStrength(5, 5)).toBe("firm");
  });
});

describe("compareMoneyGroups", () => {
  it("says what is missing while a side is short", () => {
    const result = compareMoneyGroups([100, 200], [0, 0, 0, 0]);
    expect(result).toMatchObject({
      verdict: "insufficient",
      strength: null,
      differenceCents: null,
      missingLow: 1,
      missingHigh: 0,
      lowAverageCents: 150,
    });
  });

  it("rounds the averages and uses moneyVerdict", () => {
    const result = compareMoneyGroups([1000, 1001, 1001], [500, 500, 500]);
    expect(result.lowAverageCents).toBe(1001);
    expect(result.highAverageCents).toBe(500);
    expect(result.differenceCents).toBe(501);
    expect(result.verdict).toBe(moneyVerdict(1001, 500));
    expect(result.strength).toBe("preliminary");
  });
});

describe("categoryShiftsByMood", () => {
  const recorded = moods([1, 1, 1, 5, 5, 5]);

  it("needs the days for a reading first", () => {
    const spent = new Map([
      [
        "food",
        new Map([
          [day(1), 5000],
          [day(2), 5000],
        ]),
      ],
    ]);
    expect(categoryShiftsByMood(moods([1, 1, 5, 5, 5]), spent, WINDOW)).toEqual(
      [],
    );
  });

  it("applies the total, difference and active-day limits", () => {
    const spent = new Map([
      // 3000 in total, 1000/day on bad days: kept.
      [
        "a",
        new Map([
          [day(1), 1500],
          [day(2), 1500],
        ]),
      ],
      // 2999 in total: out.
      [
        "b",
        new Map([
          [day(1), 1500],
          [day(2), 1499],
        ]),
      ],
      // One active day only: out.
      ["c", new Map([[day(1), 9000]])],
      // Difference 499 per day: out.
      [
        "d",
        new Map([
          [day(1), 1000],
          [day(2), 1000],
          [day(3), 1000],
          [day(4), 667],
          [day(5), 667],
          [day(6), 169],
        ]),
      ],
    ]);
    const result = categoryShiftsByMood(recorded, spent, WINDOW);
    expect(result.map((shift) => shift.categoryId)).toEqual(["a"]);
    expect(result[0]).toEqual({
      categoryId: "a",
      direction: "more_on_low",
      lowAverageCents: 1000,
      highAverageCents: 0,
      differenceCents: 1000,
    });
  });

  it("keeps at most 3, largest difference first, ties by id", () => {
    const spent = new Map(
      ["e", "d", "c", "b", "a"].map((id, k) => [
        id,
        new Map([
          [day(4), 2000 + (k < 2 ? 0 : 1000)],
          [day(5), 2000 + (k < 2 ? 0 : 1000)],
        ]),
      ]),
    );
    const result = categoryShiftsByMood(recorded, spent, WINDOW);
    expect(result).toHaveLength(MOOD_CATEGORY_MAX);
    expect(result.map((shift) => shift.categoryId)).toEqual(["a", "b", "c"]);
    expect(result[0].direction).toBe("more_on_high");
  });
});

describe("moodAfterIncome", () => {
  it("counts only incomes of R$ 100 or more, with the 2 days after", () => {
    const levels = moods([5, 5, 5, 1, 1, 1, 1]);
    const result = moodAfterIncome(
      levels,
      new Map([
        [day(1), 10000],
        [day(5), 9999],
      ]),
      WINDOW,
    );
    expect(result).toMatchObject({
      events: 1,
      withDays: 3,
      withoutDays: 4,
      withAverage: 5,
      withoutAverage: 1,
      direction: "higher",
      strength: "preliminary",
    });
  });

  it("is insufficient without income and firm only with 2 income days", () => {
    const levels = moods([5, 5, 5, 5, 5, 1, 1, 1, 1, 1]);
    expect(moodAfterIncome(levels, new Map(), WINDOW).direction).toBe(
      "insufficient",
    );
    expect(
      moodAfterIncome(levels, new Map([[day(1), 10000]]), WINDOW).strength,
    ).toBe("preliminary");
    expect(
      moodAfterIncome(
        levels,
        new Map([
          [day(1), 10000],
          [day(3), 10000],
        ]),
        WINDOW,
      ).strength,
    ).toBe("firm");
  });

  it("is similar under 0.4 point", () => {
    const levels = moods([3, 3, 3, 3, 3, 3]);
    expect(
      moodAfterIncome(levels, new Map([[day(1), 10000]]), WINDOW).direction,
    ).toBe("similar");
  });
});

describe("spendingAfterMood", () => {
  it("takes the next day's spending up to lastNextDay, ignoring level 3", () => {
    const levels = moods([1, 1, 1, 3, 5, 5, 5, null]);
    const spent = new Map([
      [day(2), 1000],
      [day(9), 99999],
    ]);
    const result = spendingAfterMood(levels, spent, {
      from: day(1),
      lastNextDay: day(8),
    });
    // Bad days 1, 2, 3 → spending of 2, 3, 4; good days 5, 6, 7 → 6, 7, 8.
    expect(result.lowDays).toBe(3);
    expect(result.highDays).toBe(3);
    expect(result.lowAverageCents).toBe(333);
    expect(result.highAverageCents).toBe(0);
    const shorter = spendingAfterMood(levels, spent, {
      from: day(1),
      lastNextDay: day(7),
    });
    expect(shorter.highDays).toBe(2);
  });
});

describe("moodMoney", () => {
  const base = {
    ...WINDOW,
    lastNextDay: day(29),
    spentByDay: new Map<string, number>(),
    spentByCategoryDay: new Map<string, Map<string, number>>(),
    incomeByDay: new Map<string, number>(),
  };

  it("validates levels, dates and cents", () => {
    for (const level of [0, 6, 1.5]) {
      expect(() =>
        moodMoney({ ...base, moods: [{ date: day(1), level }] }),
      ).toThrow(RangeError);
    }
    expect(() =>
      moodMoney({
        ...base,
        moods: [
          { date: day(1), level: 1 },
          { date: day(1), level: 2 },
        ],
      }),
    ).toThrow(RangeError);
    for (const cents of [-1, 1.5]) {
      expect(() =>
        moodMoney({
          ...base,
          moods: [],
          spentByDay: new Map([[day(1), cents]]),
        }),
      ).toThrow(RangeError);
    }
  });

  it("gives the strength of the same-day comparison", () => {
    const result = moodMoney({
      ...base,
      moods: moods([1, 1, 1, 1, 1, 5, 5, 5]),
      spentByDay: new Map([[day(1), 3000]]),
    });
    expect(result.spending.verdict).toBe("more_on_low");
    expect(result.spending.strength).toBe("preliminary");
  });

  const arbitraryInput = fc
    .uniqueArray(
      fc.record({
        n: fc.integer({ min: 1, max: 30 }),
        level: fc.integer({ min: 1, max: 5 }),
        spent: fc.integer({ min: 0, max: 50_000 }),
        income: fc.integer({ min: 0, max: 20_000 }),
      }),
      { selector: (item) => item.n, maxLength: 30 },
    )
    .map((items) => ({
      ...base,
      moods: items.map((item) => ({ date: day(item.n), level: item.level })),
      spentByDay: new Map(items.map((item) => [day(item.n), item.spent])),
      spentByCategoryDay: new Map([
        ["x", new Map(items.map((item) => [day(item.n), item.spent % 7000]))],
      ]),
      incomeByDay: new Map(items.map((item) => [day(item.n), item.income])),
    }));

  it("does not depend on the order of the moods", () => {
    fc.assert(
      fc.property(arbitraryInput, (input) => {
        const reversed = { ...input, moods: [...input.moods].reverse() };
        expect(moodMoney(reversed)).toEqual(moodMoney(input));
      }),
    );
  });

  it("never keeps the same side when the levels are mirrored", () => {
    // The "similar" band is relative to the good days, so a mirrored
    // verdict may turn similar, never the same side.
    fc.assert(
      fc.property(arbitraryInput, (input) => {
        const mirrored = {
          ...input,
          moods: input.moods.map((mood) => ({
            ...mood,
            level: 6 - mood.level,
          })),
        };
        const a = moodMoney(input);
        const b = moodMoney(mirrored);
        for (const [x, y] of [
          [a.spending.verdict, b.spending.verdict],
          [a.nextDay.verdict, b.nextDay.verdict],
        ]) {
          if (x === "more_on_low" || x === "more_on_high") {
            expect(y).not.toBe(x);
          }
        }
        expect(a.categories.length).toBeLessThanOrEqual(MOOD_CATEGORY_MAX);
        for (let k = 1; k < a.categories.length; k += 1) {
          expect(a.categories[k - 1].differenceCents).toBeGreaterThanOrEqual(
            a.categories[k].differenceCents,
          );
        }
      }),
    );
  });
});
