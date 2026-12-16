import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  averageKmPerLiter,
  averagePricePerLiterMillis,
  checkDashboardRange,
  checkOdometer,
  compareRange,
  consumptionSegments,
  costPerKmCents,
  estimateFuelLeft,
  ethanolOrGasoline,
  type FillUpPoint,
  litersFromTotal,
  monthlySpend,
  pricePerLiterMillis,
  rangeAccuracy,
  rangePrecision,
  rangeReference,
  sortFillUps,
  totalFromPrice,
  tripCost,
} from "./fuel";

function point(partial: Partial<FillUpPoint> & { id: string }): FillUpPoint {
  return {
    occurredOn: "2026-12-01",
    odometerKm: 0,
    litersMl: 1000,
    totalCents: 590,
    fuel: "gasoline",
    fullTank: true,
    missedPrevious: false,
    dashboardRangeKm: null,
    ...partial,
  };
}

// The reference of doc 03 §15.
const A = point({
  id: "a",
  occurredOn: "2026-12-01",
  odometerKm: 10_000,
  litersMl: 40_000,
  totalCents: 23_600,
  dashboardRangeKm: 560,
});
const B = point({
  id: "b",
  occurredOn: "2026-12-05",
  odometerKm: 10_200,
  litersMl: 20_000,
  totalCents: 11_800,
  fullTank: false,
});
const C = point({
  id: "c",
  occurredOn: "2026-12-10",
  odometerKm: 10_420,
  litersMl: 15_000,
  totalCents: 8_850,
});

describe("consumptionSegments", () => {
  it("measures between two full tanks, partials included", () => {
    const segments = consumptionSegments([C, A, B]);
    expect(segments).toEqual([
      {
        fromId: "a",
        toId: "c",
        distanceKm: 420,
        litersMl: 35_000,
        totalCents: 20_650,
        fuels: ["gasoline"],
        kmPerLiter: 12,
      },
    ]);
    expect(averageKmPerLiter(segments)).toBe(12);
    expect(costPerKmCents(segments)).toBeCloseTo(49.17, 2);
  });

  it("ignores partials before the first full tank", () => {
    const early = point({
      id: "p",
      occurredOn: "2026-11-20",
      odometerKm: 9_800,
      fullTank: false,
    });
    expect(consumptionSegments([early, A, B, C])).toHaveLength(1);
    expect(consumptionSegments([early, B])).toEqual([]);
  });

  it("breaks the chain at a missed fill-up", () => {
    const missed = { ...C, missedPrevious: true };
    expect(consumptionSegments([A, B, missed])).toEqual([]);
    const after = point({
      id: "d",
      occurredOn: "2026-12-15",
      odometerKm: 10_820,
      litersMl: 40_000,
    });
    const segments = consumptionSegments([A, B, missed, after]);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ fromId: "c", toId: "d" });
    // A missed partial leaves no anchor until the next full tank.
    const missedPartial = { ...B, missedPrevious: true };
    expect(consumptionSegments([A, missedPartial, C, after])).toHaveLength(1);
  });

  it("keeps the fuels of a mixed stretch, averaged only overall", () => {
    const ethanol = { ...C, fuel: "ethanol" as const };
    const [segment] = consumptionSegments([A, B, ethanol]);
    expect(segment.fuels).toEqual(["gasoline", "ethanol"]);
    expect(averageKmPerLiter([segment], "gasoline")).toBeNull();
    expect(averageKmPerLiter([segment])).toBe(12);
  });

  it("drops stretches with no distance", () => {
    expect(consumptionSegments([A, { ...C, odometerKm: 10_000 }])).toEqual([]);
  });

  it("returns null averages without stretches", () => {
    expect(averageKmPerLiter([])).toBeNull();
    expect(costPerKmCents([])).toBeNull();
  });
});

describe("prices", () => {
  it("derives price, total and litres in millis", () => {
    expect(pricePerLiterMillis(23_600, 40_000)).toBe(5900);
    expect(totalFromPrice(40_120, 5899)).toBe(23_667);
    expect(litersFromTotal(23_600, 5900)).toBe(40_000);
    expect(averagePricePerLiterMillis([A, B, C])).toBe(5900);
    expect(averagePricePerLiterMillis([A], "ethanol")).toBeNull();
  });

  it("round-trips a total within one cent", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 500_000 }),
        fc.integer({ min: 1, max: 5_000_000 }),
        (ml, total) => {
          const price = pricePerLiterMillis(total, ml);
          expect(
            Math.abs(totalFromPrice(ml, price) - total),
          ).toBeLessThanOrEqual(1 + Math.ceil(ml / 20_000));
        },
      ),
    );
  });
});

describe("monthlySpend", () => {
  it("groups by calendar month", () => {
    const nov = point({ id: "n", occurredOn: "2026-11-30", totalCents: 100 });
    expect(monthlySpend([C, nov, A])).toEqual([
      { month: "2026-11", totalCents: 100, litersMl: 1000, count: 1 },
      { month: "2026-12", totalCents: 32_450, litersMl: 55_000, count: 2 },
    ]);
  });
});

describe("rangeAccuracy", () => {
  it("compares the dashboard with what a full tank gave", () => {
    const points = [A, B, C];
    const result = rangeAccuracy(points, consumptionSegments(points), 44_000);
    expect(result.readings).toHaveLength(1);
    expect(result.readings[0].realKm).toBeCloseTo(528, 6);
    expect(result.meanError).toBeCloseTo(0.0606, 3);
    expect(result.meanAbsError).toBeCloseTo(0.0606, 3);
  });

  it("is empty without the tank's capacity or readings", () => {
    const points = [A, B, C];
    const segments = consumptionSegments(points);
    expect(rangeAccuracy(points, segments, null).readings).toEqual([]);
    expect(rangeAccuracy([C], [], 44_000).meanError).toBeNull();
  });
});

describe("calculators", () => {
  it("prices a trip", () => {
    expect(
      tripCost({ distanceKm: 300, kmPerLiter: 12, priceMillis: 5899 }),
    ).toEqual({ litersMl: 25_000, totalCents: 14_748 });
    expect(
      tripCost({
        distanceKm: 150,
        kmPerLiter: 12,
        priceMillis: 5899,
        roundTrip: true,
      }),
    ).toEqual({ litersMl: 25_000, totalCents: 14_748 });
  });

  it("uses the 70% rule without measurements", () => {
    const result = ethanolOrGasoline({
      ethanolMillis: 4090,
      gasolineMillis: 5890,
    });
    expect(result.ratio).toBeCloseTo(0.6944, 4);
    expect(result).toMatchObject({
      threshold: 0.7,
      better: "ethanol",
      basis: "rule70",
    });
  });

  it("uses the car's consumption when both are measured", () => {
    const result = ethanolOrGasoline({
      ethanolMillis: 4090,
      gasolineMillis: 5890,
      ethanolKmL: 8.5,
      gasolineKmL: 12,
    });
    expect(result.threshold).toBeCloseTo(0.7083, 4);
    expect(result.better).toBe("ethanol");
    expect(result.basis).toBe("measured");
    expect(result.costPerKm?.ethanol).toBeCloseTo(48.12, 2);
  });

  it("picks gasoline above the threshold", () => {
    expect(
      ethanolOrGasoline({ ethanolMillis: 4500, gasolineMillis: 5890 }).better,
    ).toBe("gasoline");
  });
});

describe("checkOdometer", () => {
  const existing = [A, B, C];

  it("accepts a reading between its neighbours", () => {
    expect(
      checkOdometer(
        existing,
        { occurredOn: "2026-12-07", odometerKm: 10_300 },
        10_000,
      ),
    ).toEqual({ ok: true });
  });

  it("refuses each kind of mistake", () => {
    expect(
      checkOdometer(
        existing,
        { occurredOn: "2026-11-01", odometerKm: 9_000 },
        9_500,
      ),
    ).toEqual({ ok: false, reason: "below_initial" });
    expect(
      checkOdometer(
        existing,
        { occurredOn: "2026-12-07", odometerKm: 10_100 },
        null,
      ),
    ).toEqual({
      ok: false,
      reason: "not_after_previous",
      neighbor: { occurredOn: "2026-12-05", odometerKm: 10_200 },
    });
    expect(
      checkOdometer(
        existing,
        { occurredOn: "2026-12-07", odometerKm: 10_500 },
        null,
      ),
    ).toEqual({
      ok: false,
      reason: "not_before_next",
      neighbor: { occurredOn: "2026-12-10", odometerKm: 10_420 },
    });
    expect(
      checkOdometer(
        existing,
        { occurredOn: "2026-12-20", odometerKm: 10_420 },
        null,
      ),
    ).toMatchObject({ ok: false, reason: "duplicate" });
  });

  it("ignores the fill-up being edited", () => {
    expect(
      checkOdometer(
        existing,
        { id: "b", occurredOn: "2026-12-05", odometerKm: 10_210 },
        null,
      ),
    ).toEqual({ ok: true });
  });
});

describe("properties", () => {
  const series = fc
    .array(
      fc.record({
        gapKm: fc.integer({ min: 1, max: 900 }),
        litersMl: fc.integer({ min: 1, max: 80_000 }),
        totalCents: fc.integer({ min: 1, max: 60_000 }),
        fullTank: fc.boolean(),
      }),
      { minLength: 1, maxLength: 20 },
    )
    .map((rows) => {
      let odometer = 1_000;
      return rows.map((row, index) => {
        odometer += row.gapKm;
        return point({
          id: `p${index}`,
          occurredOn: `2026-${String(1 + Math.floor(index / 2)).padStart(2, "0")}-${String(1 + (index % 2) * 14).padStart(2, "0")}`,
          odometerKm: odometer,
          litersMl: row.litersMl,
          totalCents: row.totalCents,
          fullTank: row.fullTank,
        });
      });
    });

  it("covers the distance between the first and last full tanks", () => {
    fc.assert(
      fc.property(series, (points) => {
        const segments = consumptionSegments(points);
        const full = sortFillUps(points).filter((p) => p.fullTank);
        const distance = segments.reduce((sum, s) => sum + s.distanceKm, 0);
        const expected =
          full.length > 1
            ? full[full.length - 1].odometerKm - full[0].odometerKm
            : 0;
        expect(distance).toBe(expected);
        const liters = segments.reduce((sum, s) => sum + s.litersMl, 0);
        const all = points.reduce((sum, p) => sum + p.litersMl, 0);
        expect(liters).toBeLessThanOrEqual(all);
        for (const segment of segments) {
          expect(segment.kmPerLiter).toBeGreaterThan(0);
        }
      }),
    );
  });

  it("keeps the km/l when a partial is split in two", () => {
    const split = [
      A,
      point({ ...B, id: "b1", litersMl: 12_000, totalCents: 7_000 }),
      point({
        ...B,
        id: "b2",
        odometerKm: 10_250,
        litersMl: 8_000,
        totalCents: 4_800,
      }),
      C,
    ];
    expect(averageKmPerLiter(consumptionSegments(split))).toBe(12);
  });

  it("adds the monthly spend up to the total", () => {
    fc.assert(
      fc.property(series, (points) => {
        const months = monthlySpend(points);
        expect(months.reduce((sum, m) => sum + m.totalCents, 0)).toBe(
          points.reduce((sum, p) => sum + p.totalCents, 0),
        );
      }),
    );
  });
});

describe("rangeReference", () => {
  const reading = (
    odometerKm: number,
    rangeKm: number,
    occurredOn = "2026-12-14",
  ) => ({
    occurredOn,
    odometerKm,
    rangeKm,
  });

  it("is none without readings or full tanks with a range", () => {
    expect(rangeReference([], [])).toEqual({ kind: "none" });
    expect(
      rangeReference([B, point({ id: "x", odometerKm: 10_500 })], []),
    ).toEqual({
      kind: "none",
    });
  });

  it("takes the latest by odometer, a reading or a full tank", () => {
    expect(rangeReference([A], [])).toEqual({
      kind: "ok",
      reference: {
        odometerKm: 10_000,
        rangeKm: 560,
        occurredOn: "2026-12-01",
        source: "fill_up",
      },
    });
    expect(rangeReference([A], [reading(10_100, 450)])).toEqual({
      kind: "ok",
      reference: {
        odometerKm: 10_100,
        rangeKm: 450,
        occurredOn: "2026-12-14",
        source: "reading",
      },
    });
    const later = point({ id: "l", odometerKm: 10_300, dashboardRangeKm: 600 });
    expect(rangeReference([A, later], [reading(10_100, 450)])).toMatchObject({
      kind: "ok",
      reference: { odometerKm: 10_300, rangeKm: 600, source: "fill_up" },
    });
  });

  it("prefers the reading on a tie", () => {
    expect(rangeReference([A], [reading(10_000, 540)])).toMatchObject({
      kind: "ok",
      reference: { rangeKm: 540, source: "reading" },
    });
  });

  it("is refilled when any fill-up came after the reference", () => {
    // A partial (B) after the full tank A, and a full tank without range (C).
    expect(rangeReference([A, B], [])).toMatchObject({
      kind: "refilled",
      refilledAtKm: 10_200,
    });
    expect(rangeReference([A, C], [reading(10_100, 450)])).toMatchObject({
      kind: "refilled",
      reference: { odometerKm: 10_100 },
      refilledAtKm: 10_420,
    });
  });

  it("ignores fill-ups past the odometer typed now", () => {
    expect(rangeReference([A, B], [], 10_150)).toMatchObject({ kind: "ok" });
    expect(rangeReference([A, B], [], 10_200)).toMatchObject({
      kind: "refilled",
    });
  });
});

describe("compareRange", () => {
  it("compares the drop with the distance driven (doc 03 §15)", () => {
    const result = compareRange(
      { odometerKm: 33_520, rangeKm: 560 },
      { odometerKm: 33_640, rangeKm: 420 },
    );
    expect(result.drivenKm).toBe(120);
    expect(result.dropKm).toBe(140);
    expect(result.error).toBeCloseTo(1 / 6, 10);
    expect(result.verdict).toBe("over");
  });

  it("says under when the dashboard goes down less, accurate below 1%", () => {
    expect(
      compareRange(
        { odometerKm: 1000, rangeKm: 500 },
        { odometerKm: 1100, rangeKm: 420 },
      ).verdict,
    ).toBe("under");
    expect(
      compareRange(
        { odometerKm: 1000, rangeKm: 500 },
        { odometerKm: 1200, rangeKm: 301 },
      ).verdict,
    ).toBe("accurate");
    // Range 0 is allowed (reserve gone).
    expect(
      compareRange(
        { odometerKm: 0, rangeKm: 100 },
        { odometerKm: 100, rangeKm: 0 },
      ).verdict,
    ).toBe("accurate");
  });

  it("needs some distance driven", () => {
    expect(() =>
      compareRange(
        { odometerKm: 100, rangeKm: 300 },
        { odometerKm: 100, rangeKm: 200 },
      ),
    ).toThrow(RangeError);
  });

  it("error × driven = drop − driven, and the verdict follows the sign", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 1, max: 3000 }),
        fc.integer({ min: 0, max: 3000 }),
        fc.integer({ min: 0, max: 3000 }),
        (odometer, driven, before, after) => {
          const result = compareRange(
            { odometerKm: odometer, rangeKm: before },
            { odometerKm: odometer + driven, rangeKm: after },
          );
          expect(result.drivenKm).toBe(driven);
          expect(result.dropKm).toBe(before - after);
          expect(result.error * driven).toBeCloseTo(before - after - driven, 6);
          if (Math.abs(result.error) < 0.01) {
            expect(result.verdict).toBe("accurate");
          } else {
            expect(result.verdict).toBe(result.error > 0 ? "over" : "under");
          }
        },
      ),
    );
  });
});

describe("rangePrecision and checkDashboardRange", () => {
  it("is 1 − |error|, floored at 0", () => {
    expect(rangePrecision(0)).toBe(1);
    expect(rangePrecision(0.2)).toBeCloseTo(0.8);
    expect(rangePrecision(-0.2)).toBeCloseTo(0.8);
    expect(rangePrecision(1.5)).toBe(0);
    expect(rangePrecision(Number.NaN)).toBe(0);
  });

  it("compares the dashboard with the estimated range", () => {
    expect(checkDashboardRange(440, 400)).toEqual({
      error: 0.1,
      precision: 0.9,
      verdict: "over",
    });
    expect(checkDashboardRange(360, 400).verdict).toBe("under");
    expect(checkDashboardRange(402, 400).verdict).toBe("accurate");
    expect(() => checkDashboardRange(400, 0)).toThrow(RangeError);
  });

  it("keeps the precision between 0 and 1", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3000 }),
        fc.double({ min: 1, max: 3000, noNaN: true }),
        (shown, estimated) => {
          const { precision } = checkDashboardRange(shown, estimated);
          expect(precision).toBeGreaterThanOrEqual(0);
          expect(precision).toBeLessThanOrEqual(1);
        },
      ),
    );
  });
});

describe("estimateFuelLeft", () => {
  it("adds partial fill-ups, never above the tank", () => {
    const base = {
      tankMl: 44_000,
      kmPerLiter: 10,
      lastFullTankOdometerKm: 1000,
      nowOdometerKm: 1100,
    };
    expect(estimateFuelLeft({ ...base, addedMl: 5_000 })?.litersMl).toBe(
      39_000,
    );
    expect(estimateFuelLeft({ ...base, addedMl: 20_000 })?.litersMl).toBe(
      44_000,
    );
  });

  it("takes what was burned since the last full tank off the tank", () => {
    // 44 l tank, 10,5 km/l, 74 km since the full tank → about 37 l, 388 km.
    const left = estimateFuelLeft({
      tankMl: 44_000,
      kmPerLiter: 10.5,
      lastFullTankOdometerKm: 33_520,
      nowOdometerKm: 33_594,
    });
    expect(left?.litersMl).toBe(36_952);
    expect(left?.km).toBeCloseTo(387.996, 3);
  });

  it("is null without the data or once the estimate runs out", () => {
    const base = {
      tankMl: 44_000,
      kmPerLiter: 10,
      lastFullTankOdometerKm: 1000,
      nowOdometerKm: 1100,
    };
    expect(estimateFuelLeft(base)).toEqual({ litersMl: 34_000, km: 340 });
    expect(estimateFuelLeft({ ...base, tankMl: null })).toBeNull();
    expect(estimateFuelLeft({ ...base, kmPerLiter: null })).toBeNull();
    expect(
      estimateFuelLeft({ ...base, lastFullTankOdometerKm: null }),
    ).toBeNull();
    expect(estimateFuelLeft({ ...base, nowOdometerKm: 900 })).toBeNull();
    expect(estimateFuelLeft({ ...base, nowOdometerKm: 1440 })).toBeNull();
  });
});
