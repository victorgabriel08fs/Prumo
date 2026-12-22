import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { iso } from "./dates";
import { sumCents } from "./money";
import {
  compareToOwnAverage,
  expenseMix,
  findSavingOpportunities,
  isLimitInRange,
  type LimitPlanInput,
  limitPlan,
  monthlyCost,
  monthlyEquivalent,
  monthsCovered,
  reserveProjections,
  reserveTarget,
  savingLimitRange,
  savingTargetMonth,
  targetIsStale,
} from "./savings";

const cents = (max = 5_000_000) => fc.integer({ min: 0, max });

describe("compareToOwnAverage", () => {
  const isOpportunity = (lastCents: number, ...historyCents: number[]) =>
    compareToOwnAverage({ lastCents, historyCents }).isOpportunity;

  it("compares the last month with the average of the 3 before it", () => {
    expect(
      compareToOwnAverage({
        lastCents: 76_000,
        historyCents: [50_000, 52_000, 53_000],
      }),
    ).toEqual({
      lastCents: 76_000,
      averageCents: 51_667,
      excessCents: 24_333,
      suggestedLimitCents: 52_000,
      savingCents: 24_000,
      isOpportunity: true,
    });
  });

  it("counts the months without spending in the average", () => {
    const result = compareToOwnAverage({
      lastCents: 60_000,
      historyCents: [0, 45_000, 45_000],
    });
    expect(result.averageCents).toBe(30_000);
    expect(result.isOpportunity).toBe(true);
  });

  it("needs spending in 2 of the 3 months", () => {
    expect(isOpportunity(60_000, 0, 0, 90_000)).toBe(false);
    expect(isOpportunity(60_000, 0, 1, 89_999)).toBe(true);
  });

  it("needs an average of R$ 50,00", () => {
    expect(isOpportunity(20_000, 4_999, 4_999, 4_999)).toBe(false);
    expect(isOpportunity(20_000, 5_000, 5_000, 5_000)).toBe(true);
  });

  it("needs R$ 30,00 over it", () => {
    expect(isOpportunity(12_999, 10_000, 10_000, 10_000)).toBe(false);
    expect(isOpportunity(13_000, 10_000, 10_000, 10_000)).toBe(true);
  });

  it("needs 15% over it", () => {
    expect(isOpportunity(114_999, 100_000, 100_000, 100_000)).toBe(false);
    expect(isOpportunity(115_000, 100_000, 100_000, 100_000)).toBe(true);
  });

  it("below the average there is nothing to save", () => {
    expect(
      compareToOwnAverage({
        lastCents: 10_000,
        historyCents: [30_000, 30_000, 30_000],
      }),
    ).toMatchObject({
      excessCents: -20_000,
      savingCents: 0,
      isOpportunity: false,
    });
  });

  it("refuses another number of months and invalid amounts", () => {
    expect(() => isOpportunity(1, 1, 1)).toThrow(RangeError);
    expect(() => isOpportunity(1, 1, 1, 1, 1)).toThrow(RangeError);
    expect(() => isOpportunity(-1, 1, 1, 1)).toThrow(RangeError);
    expect(() => isOpportunity(1, 1, -1, 1)).toThrow(RangeError);
    expect(() => isOpportunity(1.5, 1, 1, 1)).toThrow(RangeError);
  });
});

describe("findSavingOpportunities", () => {
  const row = (key: string, lastCents: number, average: number) => ({
    key,
    lastCents,
    historyCents: [average, average, average],
  });

  it("orders by saving, then by key, and leaves the others out", () => {
    const { items, totalCents } = findSavingOpportunities([
      row("b", 30_000, 20_000),
      row("ok", 20_100, 20_000),
      row("a", 30_000, 20_000),
      row("big", 90_000, 20_000),
    ]);
    expect(items.map((item) => item.key)).toEqual(["big", "a", "b"]);
    expect(totalCents).toBe(90_000);
  });

  it("nothing over the average: no items and a total of 0", () => {
    expect(findSavingOpportunities([])).toEqual({ items: [], totalCents: 0 });
  });

  const rows = fc.uniqueArray(
    fc.record({
      key: fc.string({ minLength: 1, maxLength: 4 }),
      lastCents: cents(200_000),
      historyCents: fc.tuple(cents(100_000), cents(100_000), cents(100_000)),
    }),
    { selector: (item) => item.key, maxLength: 12 },
  );

  it("the total is the sum shown, each saving is positive and fits the limit's range", () => {
    fc.assert(
      fc.property(rows, (input) => {
        const { items, totalCents } = findSavingOpportunities(input);
        expect(totalCents).toBe(sumCents(items.map((i) => i.savingCents)));
        for (const item of items) {
          expect(item.savingCents).toBeGreaterThan(0);
          // What the detail opens with can be applied as it is…
          expect(
            isLimitInRange(
              item.suggestedLimitCents,
              savingLimitRange(item.lastCents),
            ),
          ).toBe(true);
          // …and applying it saves what the list says.
          expect(
            limitPlan({
              lastCents: item.lastCents,
              limitCents: item.suggestedLimitCents,
              committedCents: 0,
              monthlyPlanCents: 0,
              previous: null,
            }).savingCents,
          ).toBe(item.savingCents);
        }
      }),
    );
  });

  it("the order of the rows does not change the result", () => {
    fc.assert(
      fc.property(
        rows.chain((input) =>
          fc.tuple(
            fc.constant(input),
            fc.shuffledSubarray(input, { minLength: input.length }),
          ),
        ),
        ([input, shuffled]) => {
          expect(findSavingOpportunities(shuffled)).toEqual(
            findSavingOpportunities(input),
          );
        },
      ),
    );
  });
});

describe("savingTargetMonth", () => {
  const target = (year: number, month: number, day: number, startDay: number) =>
    iso(savingTargetMonth({ year, month, day }, startDay).start);

  it("up to the 10th day of the financial month it is the current one, then the next", () => {
    expect(target(2026, 12, 10, 1)).toBe("2026-12-01");
    expect(target(2026, 12, 11, 1)).toBe("2027-01-01");
  });

  it("counts from the person's own start day", () => {
    expect(target(2026, 12, 14, 5)).toBe("2026-12-05");
    expect(target(2026, 12, 15, 5)).toBe("2027-01-05");
    // 3/dez still belongs to the month that started on 5/nov.
    expect(target(2026, 12, 3, 5)).toBe("2026-12-05");
  });
});

describe("the limits offered", () => {
  it("go from R$ 10,00 to what was spent, in steps of R$ 10,00", () => {
    const range = savingLimitRange(76_543);
    expect(range).toEqual({
      minCents: 1_000,
      maxCents: 76_000,
      stepCents: 1_000,
    });
    expect(isLimitInRange(1_000, range)).toBe(true);
    expect(isLimitInRange(76_000, range)).toBe(true);
    expect(isLimitInRange(0, range)).toBe(false);
    expect(isLimitInRange(77_000, range)).toBe(false);
    expect(isLimitInRange(1_500, range)).toBe(false);
    expect(isLimitInRange(1_000.5, range)).toBe(false);
  });

  it("there is none under R$ 10,00", () => {
    expect(savingLimitRange(999)).toBeNull();
    expect(savingLimitRange(1_000)).not.toBeNull();
    expect(isLimitInRange(1_000, null)).toBe(false);
  });
});

describe("limitPlan", () => {
  const plan = (patch: Partial<LimitPlanInput> = {}) =>
    limitPlan({
      lastCents: 76_000,
      limitCents: 52_000,
      committedCents: 18_000,
      monthlyPlanCents: 50_000,
      previous: null,
      ...patch,
    });

  it("the budget covers what is committed and the saving goes to the reserve", () => {
    expect(plan()).toEqual({
      baselineCents: 76_000,
      savingCents: 24_000,
      budgetCents: 70_000,
      monthlyPlanCents: 74_000,
    });
  });

  it("without a reserve only the budget changes", () => {
    expect(plan({ monthlyPlanCents: null })).toEqual({
      baselineCents: 76_000,
      savingCents: 0,
      budgetCents: 70_000,
      monthlyPlanCents: null,
    });
  });

  it("another limit replaces the one before, tighter or looser", () => {
    const previous = { baselineCents: 76_000, savingCents: 24_000 };
    const again = { previous, monthlyPlanCents: 74_000 };
    expect(plan({ ...again, limitCents: 40_000 }).monthlyPlanCents).toBe(
      86_000,
    );
    expect(plan({ ...again, limitCents: 60_000 }).monthlyPlanCents).toBe(
      66_000,
    );
  });

  it("a later month below the first one keeps the saving measured from it", () => {
    const result = plan({
      lastCents: 52_000,
      monthlyPlanCents: 74_000,
      previous: { baselineCents: 76_000, savingCents: 24_000 },
    });
    expect(result).toMatchObject({
      baselineCents: 76_000,
      savingCents: 24_000,
      monthlyPlanCents: 74_000,
    });
  });

  it("a contribution lowered by hand never goes below 0", () => {
    expect(
      plan({
        limitCents: 76_000,
        monthlyPlanCents: 10_000,
        previous: { baselineCents: 76_000, savingCents: 24_000 },
      }).monthlyPlanCents,
    ).toBe(0);
  });

  it("refuses a limit of 0 and negative amounts", () => {
    expect(() => plan({ limitCents: 0 })).toThrow(RangeError);
    expect(() => plan({ committedCents: -1 })).toThrow(RangeError);
    expect(() => plan({ monthlyPlanCents: -1 })).toThrow(RangeError);
    expect(() =>
      plan({ previous: { baselineCents: -1, savingCents: 0 } }),
    ).toThrow(RangeError);
  });

  it("applying the same limit twice is applying it once; the contribution is never negative", () => {
    fc.assert(
      fc.property(
        fc.record({
          lastCents: cents(),
          limitCents: fc.integer({ min: 1, max: 5_000_000 }),
          committedCents: cents(),
          monthlyPlanCents: fc.option(cents()),
          previous: fc.option(
            fc.record({ baselineCents: cents(), savingCents: cents() }),
          ),
        }),
        (input) => {
          const once = limitPlan(input);
          const twice = limitPlan({
            ...input,
            monthlyPlanCents: once.monthlyPlanCents,
            previous: once,
          });
          expect(twice).toEqual(once);
          expect(once.monthlyPlanCents ?? 0).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });
});

describe("monthlyEquivalent", () => {
  const of = (
    freq: "daily" | "weekly" | "monthly" | "yearly",
    amountCents: number,
    interval = 1,
  ) => monthlyEquivalent({ freq, amountCents, interval });

  it("turns every frequency into a month", () => {
    expect(of("daily", 1_200)).toBe(36_500);
    expect(of("weekly", 1_200)).toBe(5_200);
    expect(of("monthly", 1_200)).toBe(1_200);
    expect(of("yearly", 1_200)).toBe(100);
  });

  it("divides by the interval and rounds to the cent", () => {
    expect(of("monthly", 1_000, 3)).toBe(333);
    expect(of("weekly", 1_000, 2)).toBe(2_167);
  });

  it("refuses an interval of 0, a negative amount and an unknown frequency", () => {
    expect(() => of("monthly", 1, 0)).toThrow(RangeError);
    expect(() => of("monthly", -1)).toThrow(RangeError);
    expect(() => of("hourly" as "daily", 1)).toThrow(RangeError);
  });
});

describe("monthlyCost", () => {
  const rent = { amountCents: 200_000, freq: "monthly", interval: 1 } as const;

  it("is today's recurrences plus the averages of the closed months", () => {
    expect(
      monthlyCost({
        recurrences: [
          rent,
          { amountCents: 12_000, freq: "yearly", interval: 1 },
        ],
        months: [
          { fixedCents: 15_000, variableCents: 90_000 },
          { fixedCents: 18_000, variableCents: 120_001 },
        ],
      }),
    ).toEqual({
      fixedCents: 217_500,
      variableCents: 105_001,
      totalCents: 322_501,
    });
  });

  it("is unknown without a closed month, or when nothing was spent", () => {
    expect(monthlyCost({ recurrences: [rent], months: [] })).toBeNull();
    expect(
      monthlyCost({
        recurrences: [],
        months: [{ fixedCents: 0, variableCents: 0 }],
      }),
    ).toBeNull();
  });

  it("refuses negative months", () => {
    expect(() =>
      monthlyCost({
        recurrences: [],
        months: [{ fixedCents: 0, variableCents: -1 }],
      }),
    ).toThrow(RangeError);
  });
});

describe("the reserve", () => {
  it("the target is the cost of N months, rounded up to R$ 100,00", () => {
    expect(reserveTarget(322_501, 3)).toBe(970_000);
    expect(reserveTarget(100_000, 6)).toBe(600_000);
    expect(() => reserveTarget(0, 3)).toThrow(RangeError);
    expect(() => reserveTarget(1, 0)).toThrow(RangeError);
  });

  it("months covered are cut to one decimal, never rounded up", () => {
    expect(monthsCovered(119_999, 100_000)).toBe(1.1);
    expect(monthsCovered(99_999, 100_000)).toBe(0.9);
    expect(monthsCovered(0, 100_000)).toBe(0);
    expect(() => monthsCovered(1, 0)).toThrow(RangeError);
  });

  it("months covered never drop with more money", () => {
    fc.assert(
      fc.property(
        cents(),
        cents(),
        fc.integer({ min: 1, max: 1_000_000 }),
        (saved, more, cost) => {
          expect(monthsCovered(saved + more, cost)).toBeGreaterThanOrEqual(
            monthsCovered(saved, cost),
          );
        },
      ),
    );
  });

  it("the target is stale from 10% away, either side", () => {
    expect(targetIsStale(100_000, 109_999)).toBe(false);
    expect(targetIsStale(100_000, 110_000)).toBe(true);
    expect(targetIsStale(100_000, 90_001)).toBe(false);
    expect(targetIsStale(100_000, 90_000)).toBe(true);
    expect(() => targetIsStale(0, 1)).toThrow(RangeError);
  });

  it("projects the reserve now and with the saving", () => {
    const goal = {
      currentCents: 100_000,
      targetCents: 700_000,
      monthlyCents: 50_000,
      monthlyRate: 0,
      today: { year: 2026, month: 12 },
    };
    expect(reserveProjections(goal, 50_000)).toMatchObject({
      current: { eta: { year: 2027, month: 12 } },
      withSavings: { eta: { year: 2027, month: 6 } },
      monthsSooner: 6,
    });
    expect(reserveProjections(goal, 0).monthsSooner).toBe(0);
    // No contribution yet: only one of them has a date.
    expect(
      reserveProjections({ ...goal, monthlyCents: 0 }, 50_000),
    ).toMatchObject({
      current: { eta: null },
      withSavings: { eta: { year: 2027, month: 12 } },
      monthsSooner: null,
    });
  });
});

describe("expenseMix", () => {
  it("gives the missing points to the largest remainders", () => {
    expect(
      expenseMix({
        fixedCents: 10_000,
        installmentCents: 10_000,
        variableCents: 10_000,
      }),
    ).toMatchObject({
      totalCents: 30_000,
      fixedPercent: 34,
      installmentPercent: 33,
      variablePercent: 33,
    });
  });

  it("is all 0 when nothing was spent, and refuses negative amounts", () => {
    const none = { fixedCents: 0, installmentCents: 0, variableCents: 0 };
    expect(expenseMix(none)).toEqual({
      ...none,
      totalCents: 0,
      fixedPercent: 0,
      installmentPercent: 0,
      variablePercent: 0,
    });
    expect(() => expenseMix({ ...none, fixedCents: -1 })).toThrow(RangeError);
  });

  it("the percentages add up to 100, or to 0 without spending", () => {
    fc.assert(
      fc.property(cents(), cents(), cents(), (a, b, c) => {
        const mix = expenseMix({
          fixedCents: a,
          installmentCents: b,
          variableCents: c,
        });
        expect(
          mix.fixedPercent + mix.installmentPercent + mix.variablePercent,
        ).toBe(a + b + c > 0 ? 100 : 0);
      }),
    );
  });
});
