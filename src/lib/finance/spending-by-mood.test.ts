import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  MOOD_MIN_DAYS_PER_GROUP,
  type MoodDay,
  moneyVerdict,
  spendingByMood,
} from "./spending-by-mood";

/** `n` days at `level`, from day `start` of November 2026. */
function days(level: number, n: number, start: number): MoodDay[] {
  return Array.from({ length: n }, (_, k) => ({
    date: `2026-11-${String(start + k).padStart(2, "0")}`,
    level,
  }));
}

function spent(entries: [string, number][]): Map<string, number> {
  return new Map(entries);
}

describe("spendingByMood", () => {
  it("counts a recorded day without spending as zero and rounds the average", () => {
    const result = spendingByMood(
      days(2, 3, 1),
      spent([
        ["2026-11-01", 1000],
        ["2026-11-02", 1001],
      ]),
    );
    expect(result.levels[1]).toEqual({
      level: 2,
      days: 3,
      totalCents: 2001,
      averageCents: 667,
    });
    expect(result.levels[0].averageCents).toBeNull();
    expect(result.levels).toHaveLength(5);
  });

  it("is insufficient with fewer than the minimum days per group", () => {
    const result = spendingByMood(
      [...days(1, 2, 1), ...days(5, 3, 10)],
      new Map(),
    );
    expect(result.verdict).toBe("insufficient");
    expect(result.missingLow).toBe(1);
    expect(result.missingHigh).toBe(0);
    expect(result.differenceCents).toBeNull();
    expect(result.ratio).toBeNull();
  });

  it("is insufficient with nothing recorded", () => {
    const result = spendingByMood([], new Map());
    expect(result.verdict).toBe("insufficient");
    expect(result.missingLow).toBe(MOOD_MIN_DAYS_PER_GROUP);
    expect(result.missingHigh).toBe(MOOD_MIN_DAYS_PER_GROUP);
    expect(result.low.averageCents).toBeNull();
  });

  it("leaves level 3 out of the verdict", () => {
    const result = spendingByMood(
      [...days(1, 3, 1), ...days(3, 3, 5), ...days(4, 3, 10)],
      spent([["2026-11-05", 999_999]]),
    );
    expect(result.levels[2].totalCents).toBe(999_999);
    expect(result.verdict).toBe("similar");
  });

  it("says more on bad days, with difference and ratio", () => {
    const result = spendingByMood(
      [...days(2, 3, 1), ...days(4, 3, 10)],
      spent([
        ["2026-11-01", 8400],
        ["2026-11-02", 8400],
        ["2026-11-03", 8400],
        ["2026-11-10", 5300],
        ["2026-11-11", 5300],
        ["2026-11-12", 5300],
      ]),
    );
    expect(result.verdict).toBe("more_on_low");
    expect(result.differenceCents).toBe(3100);
    expect(result.ratio).toBeCloseTo(3100 / 5300);
  });

  it("says more on good days", () => {
    const result = spendingByMood(
      [...days(1, 3, 1), ...days(5, 3, 10)],
      spent([["2026-11-10", 9000]]),
    );
    expect(result.verdict).toBe("more_on_high");
    expect(result.differenceCents).toBe(-3000);
  });

  it("says more on bad days when good days spend nothing (no ratio)", () => {
    const result = spendingByMood(
      [...days(1, 3, 1), ...days(5, 3, 10)],
      spent([["2026-11-01", 300]]),
    );
    expect(result.verdict).toBe("more_on_low");
    expect(result.ratio).toBeNull();
  });

  it("is similar when both groups spend nothing", () => {
    const result = spendingByMood(
      [...days(1, 3, 1), ...days(5, 3, 10)],
      new Map(),
    );
    expect(result.verdict).toBe("similar");
    expect(result.differenceCents).toBe(0);
  });

  it("puts a ratio of exactly 0.1 outside similar, and just below inside", () => {
    const base = [...days(2, 1, 1), ...days(2, 1, 2), ...days(2, 1, 3)];
    const good = days(4, 3, 10);
    const goodSpent: [string, number][] = good.map((d) => [d.date, 10_000]);
    const at = spendingByMood(
      [...base, ...good],
      spent([
        ...goodSpent,
        ...base.map((d): [string, number] => [d.date, 11_000]),
      ]),
    );
    expect(at.ratio).toBeCloseTo(0.1);
    expect(at.verdict).toBe("more_on_low");
    const below = spendingByMood(
      [...base, ...good],
      spent([
        ...goodSpent,
        ...base.map((d): [string, number] => [d.date, 10_999]),
      ]),
    );
    expect(below.verdict).toBe("similar");
  });

  it("rejects invalid levels, repeated dates and invalid cents", () => {
    for (const level of [0, 6, 2.5]) {
      expect(() =>
        spendingByMood([{ date: "2026-11-01", level }], new Map()),
      ).toThrow(RangeError);
    }
    expect(() =>
      spendingByMood([...days(1, 1, 1), ...days(2, 1, 1)], new Map()),
    ).toThrow(RangeError);
    expect(() =>
      spendingByMood(days(1, 1, 1), spent([["2026-11-01", -1]])),
    ).toThrow(RangeError);
    expect(() =>
      spendingByMood(days(1, 1, 1), spent([["2026-11-01", 1.5]])),
    ).toThrow(RangeError);
  });

  const input = fc
    .uniqueArray(
      fc.record({
        day: fc.integer({ min: 1, max: 28 }),
        level: fc.integer({ min: 1, max: 5 }),
        cents: fc.integer({ min: 0, max: 1_000_000 }),
      }),
      { selector: (r) => r.day, maxLength: 28 },
    )
    .map((rows) => ({
      moods: rows.map((r) => ({
        date: `2026-11-${String(r.day).padStart(2, "0")}`,
        level: r.level,
      })),
      spentByDay: new Map(
        rows.map((r) => [`2026-11-${String(r.day).padStart(2, "0")}`, r.cents]),
      ),
    }));

  it("keeps day and spending totals, and averages within the group's range", () => {
    fc.assert(
      fc.property(input, ({ moods, spentByDay }) => {
        const result = spendingByMood(moods, spentByDay);
        const daysSum = result.levels.reduce((s, l) => s + l.days, 0);
        const totalSum = result.levels.reduce((s, l) => s + l.totalCents, 0);
        expect(daysSum).toBe(moods.length);
        expect(totalSum).toBe(
          moods.reduce((s, m) => s + (spentByDay.get(m.date) ?? 0), 0),
        );
        for (const row of result.levels) {
          const values = moods
            .filter((m) => m.level === row.level)
            .map((m) => spentByDay.get(m.date) ?? 0);
          if (values.length === 0) continue;
          expect(row.averageCents).toBeGreaterThanOrEqual(Math.min(...values));
          expect(row.averageCents).toBeLessThanOrEqual(Math.max(...values));
        }
      }),
    );
  });

  it("swapping levels 1↔5 and 2↔4 swaps more_on_low and more_on_high", () => {
    fc.assert(
      fc.property(input, ({ moods, spentByDay }) => {
        const result = spendingByMood(moods, spentByDay);
        const flipped = spendingByMood(
          moods.map((m) => ({ ...m, level: 6 - m.level })),
          spentByDay,
        );
        if (result.verdict === "more_on_low" && result.ratio !== null) {
          // Flipped, the old bad days are the good ones: a positive gap on
          // the low side turns into one on the high side when it is ≥ 10% there too.
          expect(["more_on_high", "similar"]).toContain(flipped.verdict);
        }
        if (result.verdict === "more_on_high") {
          expect(flipped.verdict).toBe("more_on_low");
        }
        if (result.verdict === "insufficient") {
          expect(flipped.verdict).toBe("insufficient");
        }
      }),
    );
  });
});

describe("moneyVerdict", () => {
  it("is similar when both are zero or the difference is under 10%", () => {
    expect(moneyVerdict(0, 0)).toBe("similar");
    expect(moneyVerdict(10999, 10000)).toBe("similar");
    expect(moneyVerdict(9001, 10000)).toBe("similar");
  });

  it("goes by the sign from 10% on, and to the bad days when good days are 0", () => {
    expect(moneyVerdict(11000, 10000)).toBe("more_on_low");
    expect(moneyVerdict(9000, 10000)).toBe("more_on_high");
    expect(moneyVerdict(1, 0)).toBe("more_on_low");
    expect(moneyVerdict(0, 1)).toBe("more_on_high");
  });
});
