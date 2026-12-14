import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  averageKmPerLiter,
  averagePricePerLiterMillis,
  checkOdometer,
  consumptionSegments,
  costPerKmCents,
  ethanolOrGasoline,
  type FillUpPoint,
  litersFromTotal,
  monthlySpend,
  pricePerLiterMillis,
  rangeAccuracy,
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
