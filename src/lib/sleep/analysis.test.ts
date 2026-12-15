import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type SleepNight,
  sleepAnalysis,
  sleepBalance,
  sleepByWeekday,
  sleepComparison,
  sleepDurationRelation,
  sleepPeriodStats,
  sleepRegularity,
} from "./analysis";

const night = (
  date: string,
  minutes = 420,
  quality = 3,
  energy = 3,
): SleepNight => ({ date, minutes, quality, energy });

/** `count` consecutive days starting at `from` (2026-11-NN). */
function run(count: number, minutes: number, firstDay = 1): SleepNight[] {
  return Array.from({ length: count }, (_, i) =>
    night(`2026-11-${String(firstDay + i).padStart(2, "0")}`, minutes),
  );
}

describe("sleepPeriodStats", () => {
  it("is empty without nights", () => {
    expect(sleepPeriodStats([], "2026-11-01", "2026-11-30")).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      days: 30,
      nights: 0,
      averageMinutes: null,
      sdMinutes: null,
      enoughNights: 0,
      averageQuality: null,
      averageEnergy: null,
    });
  });

  it("averages, with the window inclusive and the rest ignored", () => {
    const stats = sleepPeriodStats(
      [
        night("2026-10-31", 600),
        night("2026-11-01", 360, 2, 4),
        night("2026-11-30", 480, 4, 2),
        night("2026-12-01", 600),
      ],
      "2026-11-01",
      "2026-11-30",
    );
    expect(stats.nights).toBe(2);
    expect(stats.averageMinutes).toBe(420);
    expect(stats.averageQuality).toBe(3);
    expect(stats.averageEnergy).toBe(3);
  });

  it("counts 420 as enough and 419 as not", () => {
    const stats = sleepPeriodStats(
      [night("2026-11-01", 420), night("2026-11-02", 419)],
      "2026-11-01",
      "2026-11-30",
    );
    expect(stats.enoughNights).toBe(1);
  });

  it("gives the population standard deviation from 5 nights on", () => {
    const four = run(4, 420);
    expect(
      sleepPeriodStats(four, "2026-11-01", "2026-11-30").sdMinutes,
    ).toBeNull();
    const five = [...run(2, 360), ...run(3, 480, 3)];
    // mean 432, deviations -72 (x2) and 48 (x3): sqrt((2*5184+3*2304)/5).
    const sd = sleepPeriodStats(five, "2026-11-01", "2026-11-30").sdMinutes;
    expect(sd).toBeCloseTo(Math.sqrt((2 * 5184 + 3 * 2304) / 5), 9);
  });
});

describe("sleepRegularity", () => {
  it("splits at 45 and 90 minutes", () => {
    expect(sleepRegularity(0)).toBe("regular");
    expect(sleepRegularity(45)).toBe("regular");
    expect(sleepRegularity(46)).toBe("varies");
    expect(sleepRegularity(90)).toBe("varies");
    expect(sleepRegularity(91)).toBe("varies_a_lot");
  });
});

describe("sleepComparison", () => {
  const stats = (nights: SleepNight[]) =>
    sleepPeriodStats(nights, "2026-11-01", "2026-11-30");

  it("needs 7 nights on both sides", () => {
    expect(sleepComparison(stats(run(7, 420)), stats(run(6, 420)))).toBeNull();
    expect(sleepComparison(stats(run(6, 420)), stats(run(7, 420)))).toBeNull();
  });

  it("calls under 15 minutes the same", () => {
    const current = stats([...run(7, 420)]);
    const previous = stats(run(7, 406));
    expect(sleepComparison(current, previous)).toEqual({
      diffMinutes: 14,
      direction: "same",
    });
  });

  it("says more or less from 15 minutes", () => {
    expect(
      sleepComparison(stats(run(7, 450)), stats(run(7, 420))),
    ).toMatchObject({ direction: "more", diffMinutes: 30 });
    expect(
      sleepComparison(stats(run(7, 390)), stats(run(7, 420))),
    ).toMatchObject({ direction: "less", diffMinutes: -30 });
  });
});

describe("sleepBalance", () => {
  it("adds up only the recorded nights against 7h", () => {
    const nights = [night("2026-11-01", 360), night("2026-11-02", 480)];
    expect(sleepBalance(nights, "2026-11-01", "2026-11-07")).toEqual({
      nights: 2,
      balanceMinutes: -60 + 60,
    });
    expect(
      sleepBalance([night("2026-11-01", 300)], "2026-11-01", "2026-11-07"),
    ).toEqual({ nights: 1, balanceMinutes: -120 });
  });

  it("is null without nights in the window", () => {
    expect(sleepBalance([], "2026-11-01", "2026-11-07")).toBeNull();
    expect(
      sleepBalance([night("2026-11-08")], "2026-11-01", "2026-11-07"),
    ).toBeNull();
  });
});

describe("sleepByWeekday", () => {
  // 2026-11-02 is a Monday. Three weeks of nights for each chosen weekday.
  function weekdays(minutesByWeekday: Record<number, number>): SleepNight[] {
    const out: SleepNight[] = [];
    for (const [weekday, minutes] of Object.entries(minutesByWeekday)) {
      // 2026-11-01 is a Sunday (0): offset by weekday.
      for (let week = 0; week < 3; week += 1) {
        const day = 1 + Number(weekday) + week * 7;
        out.push(night(`2026-11-${String(day).padStart(2, "0")}`, minutes));
      }
    }
    return out;
  }

  it("names the weekday the night ended on", () => {
    const result = sleepByWeekday(weekdays({ 0: 500, 1: 420, 2: 420, 6: 380 }));
    expect(result?.longest).toMatchObject({ weekday: 0, averageMinutes: 500 });
    expect(result?.shortest).toMatchObject({ weekday: 6, averageMinutes: 380 });
  });

  it("needs 4 weekdays with 3 nights each", () => {
    expect(sleepByWeekday(weekdays({ 0: 500, 1: 420, 2: 420 }))).toBeNull();
    const withTwo = [
      ...weekdays({ 0: 500, 1: 420, 2: 420 }),
      night("2026-11-05", 300),
      night("2026-11-12", 300),
    ];
    expect(sleepByWeekday(withTwo)).toBeNull();
  });

  it("needs a gap of 45 minutes", () => {
    expect(
      sleepByWeekday(weekdays({ 0: 464, 1: 420, 2: 430, 3: 440 })),
    ).toBeNull();
    expect(
      sleepByWeekday(weekdays({ 0: 465, 1: 420, 2: 430, 3: 440 })),
    ).not.toBeNull();
  });

  it("settles ties by Monday first", () => {
    const result = sleepByWeekday(weekdays({ 0: 500, 1: 500, 2: 400, 3: 400 }));
    // Monday (1) comes before Sunday in the tie order; Tuesday (2) before Wednesday.
    expect(result?.longest.weekday).toBe(1);
    expect(result?.shortest.weekday).toBe(2);
  });
});

describe("sleepDurationRelation", () => {
  const group = (minutes: number, level: number, count: number, from = 1) =>
    Array.from({ length: count }, (_, i) =>
      night(
        `2026-11-${String(from + i).padStart(2, "0")}`,
        minutes,
        level,
        level,
      ),
    );

  it("compares 7h or more with under 6h", () => {
    const nights = [...group(480, 5, 5), ...group(300, 2, 5, 10)];
    expect(sleepDurationRelation(nights, "energy")).toEqual({
      enoughAverage: 5,
      shortAverage: 2,
      enoughNights: 5,
      shortNights: 5,
    });
  });

  it("leaves 6h to 6h59 out of both groups", () => {
    const nights = [
      ...group(480, 5, 5),
      ...group(300, 2, 4, 10),
      ...group(390, 1, 10, 15),
    ];
    expect(sleepDurationRelation(nights, "quality")).toBeNull();
  });

  it("needs 5 nights per group", () => {
    expect(
      sleepDurationRelation(
        [...group(480, 5, 4), ...group(300, 2, 5, 10)],
        "energy",
      ),
    ).toBeNull();
  });

  it("needs a gap of 0.5 level", () => {
    const close = [
      ...group(480, 3, 5),
      ...Array.from({ length: 5 }, (_, i) =>
        night(`2026-11-${10 + i}`, 300, 3, i === 0 ? 3 : 3),
      ),
    ];
    expect(sleepDurationRelation(close, "energy")).toBeNull();
    // Gap of 0.4: 5 nights of 3 against four of 3 and one of 5 → mean 3.4.
    const nearly = [
      ...group(480, 3, 5),
      ...[3, 3, 3, 3, 5].map((energy, i) =>
        night(`2026-11-${10 + i}`, 300, 3, energy),
      ),
    ];
    expect(sleepDurationRelation(nearly, "energy")).toBeNull();
    const enough = [
      ...group(480, 3, 5),
      ...[3, 3, 3, 4, 5].map((energy, i) =>
        night(`2026-11-${10 + i}`, 300, 3, energy),
      ),
    ];
    expect(sleepDurationRelation(enough, "energy")).not.toBeNull();
  });
});

describe("sleepAnalysis windows", () => {
  const today = "2026-12-15";
  it("uses 30, 30 before, 7 and 90 days", () => {
    const analysis = sleepAnalysis({
      todayIso: today,
      nights: [
        night("2026-12-15"), // today: month, week
        night("2026-12-09"), // 6 days back: week
        night("2026-12-08"), // 7 days back: month only
        night("2026-11-16"), // 29 days back: month
        night("2026-11-15"), // 30 days back: previous
        night("2026-10-17"), // 59 days back: previous
        night("2026-10-16"), // 60 days back: neither
      ],
    });
    expect(analysis.month).toMatchObject({
      from: "2026-11-16",
      to: "2026-12-15",
      nights: 4,
    });
    expect(analysis.previous).toMatchObject({
      from: "2026-10-17",
      to: "2026-11-15",
      nights: 2,
    });
    expect(analysis.week?.nights).toBe(2);
  });

  it("reads the relations from the last 90 days only", () => {
    // 89 days back is 2026-09-17; 90 days back (2026-09-16) is out.
    const inside = [
      ...Array.from({ length: 5 }, (_, i) =>
        night(`2026-09-${17 + i}`, 480, 5, 5),
      ),
      ...Array.from({ length: 5 }, (_, i) =>
        night(`2026-09-${22 + i}`, 300, 1, 1),
      ),
    ];
    expect(
      sleepAnalysis({ todayIso: today, nights: inside }).energy,
    ).not.toBeNull();
    const outside = inside.map((n, i) =>
      i < 5 ? { ...n, date: `2026-09-${12 + i}` } : n,
    );
    expect(
      sleepAnalysis({ todayIso: today, nights: outside }).energy,
    ).toBeNull();
  });
});

describe("properties", () => {
  const nightsArb = fc.array(
    fc.record({
      day: fc.integer({ min: 1, max: 30 }),
      minutes: fc.integer({ min: 0, max: 32 }).map((n) => n * 30),
      quality: fc.integer({ min: 1, max: 5 }),
      energy: fc.integer({ min: 1, max: 5 }),
    }),
    { minLength: 1, maxLength: 30 },
  );
  const toNights = (
    rows: { day: number; minutes: number; quality: number; energy: number }[],
  ) =>
    rows.map((row) =>
      night(
        `2026-11-${String(row.day).padStart(2, "0")}`,
        row.minutes,
        row.quality,
        row.energy,
      ),
    );

  it("does not depend on the order, keeps the mean in range and the sd >= 0", () => {
    fc.assert(
      fc.property(nightsArb, (rows) => {
        const nights = toNights(rows);
        const stats = sleepPeriodStats(nights, "2026-11-01", "2026-11-30");
        const reversed = sleepPeriodStats(
          [...nights].reverse(),
          "2026-11-01",
          "2026-11-30",
        );
        expect(reversed.nights).toBe(stats.nights);
        expect(reversed.averageMinutes).toBeCloseTo(
          stats.averageMinutes ?? 0,
          6,
        );
        const minutes = nights.map((n) => n.minutes);
        expect(stats.averageMinutes).toBeGreaterThanOrEqual(
          Math.min(...minutes) - 1e-9,
        );
        expect(stats.averageMinutes).toBeLessThanOrEqual(
          Math.max(...minutes) + 1e-9,
        );
        if (stats.sdMinutes !== null)
          expect(stats.sdMinutes).toBeGreaterThanOrEqual(0);
        expect(stats.enoughNights).toBeLessThanOrEqual(stats.nights);
      }),
    );
  });

  it("balance is the sum of the hours minus 420 per night", () => {
    fc.assert(
      fc.property(nightsArb, (rows) => {
        const nights = toNights(rows);
        const balance = sleepBalance(nights, "2026-11-01", "2026-11-30");
        const total = nights.reduce((sum, n) => sum + n.minutes, 0);
        expect(balance).toEqual({
          nights: nights.length,
          balanceMinutes: total - 420 * nights.length,
        });
      }),
    );
  });
});
