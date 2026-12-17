import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays, dayOfWeek, iso, parse } from "./dates";
import {
  classifyExpenses,
  IMPULSE_PATTERN_MAX,
  type ImpulseExpense,
  type ImpulsePatternsInput,
  impulsePatterns,
  isLateHour,
  lateNights,
  SMALL_MAX_CENTS,
  SMALL_MIN_CENTS,
  smallExpenseLimit,
  smallExpensesByDaypart,
  smallExpensesSummary,
} from "./impulse-patterns";

// 90 days; the first half ends on 2026-08-21.
const FROM = "2026-07-08";
const TO = "2026-10-05";

function day(offset: number): string {
  return iso(addDays(parse(FROM), offset));
}

let next = 0;
/** An expense entered at `time` ("23:10") on its own day; null: no time. */
function expense(
  date: string,
  time: string | null,
  cents = 3000,
  categoryId: string | null = "food",
): ImpulseExpense {
  next += 1;
  if (time === null) {
    return {
      id: `e${String(next).padStart(5, "0")}`,
      date,
      cents,
      categoryId,
      createdAtMs: null,
      localHour: null,
    };
  }
  const [hour, minute, second = "00"] = time.split(":");
  return {
    id: `e${String(next).padStart(5, "0")}`,
    date,
    cents,
    categoryId,
    createdAtMs: Date.parse(`${date}T${hour}:${minute}:${second}Z`),
    localHour: Number(hour),
  };
}

function input(
  expenses: ImpulseExpense[],
  extra: Partial<ImpulsePatternsInput> = {},
): ImpulsePatternsInput {
  return {
    from: FROM,
    to: TO,
    expenses,
    excluded: new Set(),
    moods: [],
    energy: [],
    ...extra,
  };
}

/** One expense at noon every 3rd day: 30 small ones, no pattern. */
function baseline(): ImpulseExpense[] {
  return Array.from({ length: 30 }, (_, i) =>
    expense(day(i * 3), "12:00", 3000, "market"),
  );
}

/** Late-night expenses on 8 nights spread over both halves. */
function lateSpread(): ImpulseExpense[] {
  return [2, 13, 25, 37, 50, 61, 73, 85].map((offset) =>
    expense(day(offset), "23:10"),
  );
}

describe("smallExpenseLimit", () => {
  it("is the lower median kept between R$ 15 and R$ 100", () => {
    expect(
      smallExpenseLimit([
        expense(FROM, null, 2000),
        expense(FROM, null, 4000),
        expense(FROM, null, 9000),
        expense(FROM, null, 5000),
      ]),
    ).toBe(4000);
    expect(smallExpenseLimit([expense(FROM, null, 500)])).toBe(SMALL_MIN_CENTS);
    expect(smallExpenseLimit([expense(FROM, null, 50_000)])).toBe(
      SMALL_MAX_CENTS,
    );
    expect(smallExpenseLimit([])).toBe(SMALL_MIN_CENTS);
  });
});

describe("classifyExpenses", () => {
  it("is late from 22h to 4h59", () => {
    expect([22, 23, 0, 4].every(isLateHour)).toBe(true);
    expect([5, 12, 21].some(isLateHour)).toBe(false);
    const list = [
      expense(day(1), "22:00"),
      expense(day(2), "04:59"),
      expense(day(3), "05:00"),
      expense(day(4), "21:59"),
    ];
    const flags = classifyExpenses(list, 3000);
    expect(list.map((e) => flags.get(e.id)?.late)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it("only small expenses are late", () => {
    const big = expense(day(1), "23:00", 9000);
    expect(classifyExpenses([big], 3000).get(big.id)).toEqual({
      small: false,
      timed: true,
      late: false,
      streak: false,
    });
  });

  it("takes the time away from a batch", () => {
    const list = [
      expense(day(1), "23:00:00"),
      expense(day(1), "23:00:30"),
      expense(day(1), "23:01:00"),
    ];
    const flags = classifyExpenses(list, 3000);
    for (const e of list) {
      expect(flags.get(e.id)).toMatchObject({
        timed: false,
        late: false,
        streak: false,
      });
    }
  });

  it("finds a streak of 3 within 2h, not 2h01 nor 2 expenses", () => {
    const inside = [
      expense(day(1), "12:00"),
      expense(day(1), "13:00"),
      expense(day(1), "13:59"),
    ];
    const outside = [
      expense(day(2), "12:00"),
      expense(day(2), "13:00"),
      expense(day(2), "14:01"),
    ];
    const two = [expense(day(3), "12:00"), expense(day(3), "12:30")];
    const flags = classifyExpenses([...inside, ...outside, ...two], 3000);
    expect(inside.every((e) => flags.get(e.id)?.streak)).toBe(true);
    expect(outside.some((e) => flags.get(e.id)?.streak)).toBe(false);
    expect(two.some((e) => flags.get(e.id)?.streak)).toBe(false);
  });

  it("has no time without one", () => {
    const e = expense(day(1), null);
    expect(classifyExpenses([e], 3000).get(e.id)).toEqual({
      small: true,
      timed: false,
      late: false,
      streak: false,
    });
  });

  it("refuses invalid expenses", () => {
    expect(() => classifyExpenses([expense(FROM, null, 0)], 3000)).toThrow(
      RangeError,
    );
    expect(() => classifyExpenses([expense(FROM, null, -100)], 3000)).toThrow(
      RangeError,
    );
    expect(() =>
      classifyExpenses([{ ...expense(FROM, "12:00"), localHour: 24 }], 3000),
    ).toThrow(RangeError);
    expect(() =>
      classifyExpenses([{ ...expense(FROM, "12:00"), localHour: null }], 3000),
    ).toThrow(RangeError);
    const e = expense(FROM, null);
    expect(() => classifyExpenses([e, e], 3000)).toThrow(RangeError);
  });
});

describe("impulsePatterns", () => {
  it("needs 20 small expenses before any pattern", () => {
    const few = [...baseline().slice(0, 11), ...lateSpread()];
    expect(few).toHaveLength(19);
    expect(impulsePatterns(input(few))).toMatchObject({
      enough: false,
      patterns: [],
    });
  });

  it("finds the late nights spread over the window", () => {
    const result = impulsePatterns(input([...baseline(), ...lateSpread()]));
    expect(result.enough).toBe(true);
    expect(result.limitCents).toBe(3000);
    expect(result.patterns.find((p) => p.kind === "late_night")).toMatchObject({
      nights: 8,
      count: 8,
      totalCents: 24_000,
    });
  });

  it("one atypical night or half does not make a pattern", () => {
    const party = Array.from({ length: 10 }, (_, i) =>
      expense(day(40), `23:${String(i * 5).padStart(2, "0")}`),
    );
    const firstHalf = [1, 5, 10, 15, 20, 30].map((o) =>
      expense(day(o), "23:30"),
    );
    for (const extra of [party, firstHalf]) {
      const result = impulsePatterns(input([...baseline(), ...extra]));
      expect(result.patterns.some((p) => p.kind === "late_night")).toBe(false);
    }
  });

  it("leaves out what was marked “Não foi”", () => {
    const late = lateSpread();
    const result = impulsePatterns(
      input([...baseline(), ...late], {
        excluded: new Set(late.slice(0, 4).map((e) => e.id)),
      }),
    );
    expect(result.patterns.some((p) => p.kind === "late_night")).toBe(false);
  });

  it("finds streaks on days in both halves and their category", () => {
    const streaks = [5, 20, 50, 70].flatMap((offset) => [
      expense(day(offset), "19:00", 2500, "delivery"),
      expense(day(offset), "19:40", 2500, "delivery"),
      expense(day(offset), "20:30", 2500, "delivery"),
    ]);
    const result = impulsePatterns(input([...baseline(), ...streaks]));
    expect(result.patterns.find((p) => p.kind === "streaks")).toMatchObject({
      days: 4,
    });
    expect(
      result.patterns.find((p) => p.kind === "category_timing"),
    ).toMatchObject({ categoryId: "delivery", matching: 12, small: 12 });
  });

  it("compares small expenses per day on low and good mood days, both ways", () => {
    const lowDays = [1, 10, 20, 30, 40, 50, 60].map(day);
    const highDays = [4, 14, 24, 34, 44, 54, 64].map(day);
    const spending = lowDays.flatMap((date) => [
      expense(date, "09:00"),
      expense(date, "13:00"),
      expense(date, "17:00"),
    ]);
    const moods = [
      ...lowDays.map((date) => ({ date, level: 1 })),
      ...highDays.map((date) => ({ date, level: 5 })),
    ];
    const onLow = impulsePatterns(
      input([...baseline(), ...spending], { moods }),
    ).patterns.find((p) => p.kind === "mood_small");
    expect(onLow).toMatchObject({ direction: "more_on_low" });
    const swapped = moods.map((m) => ({ ...m, level: 6 - m.level }));
    const onHigh = impulsePatterns(
      input([...baseline(), ...spending], { energy: swapped }),
    ).patterns.find((p) => p.kind === "energy_small");
    expect(onHigh).toMatchObject({ direction: "more_on_high" });
  });

  it("finds the weekday with more small expenses", () => {
    const list: ImpulseExpense[] = [];
    for (let offset = 0; offset < 89; offset += 1) {
      const date = day(offset);
      list.push(expense(date, "12:00"));
      if (dayOfWeek(parse(date)) === 5) {
        list.push(expense(date, "15:00"), expense(date, "19:00"));
      }
    }
    const weekday = impulsePatterns(input(list)).patterns.find(
      (p) => p.kind === "weekday_small",
    );
    expect(weekday).toMatchObject({ weekday: 5, average: 3, restAverage: 1 });
  });

  it("refuses repeated mood days and levels out of range", () => {
    expect(() =>
      impulsePatterns(
        input([], {
          moods: [
            { date: FROM, level: 3 },
            { date: FROM, level: 4 },
          ],
        }),
      ),
    ).toThrow(RangeError);
    expect(() =>
      impulsePatterns(input([], { energy: [{ date: FROM, level: 6 }] })),
    ).toThrow(RangeError);
  });

  it("is the same in any order, at most IMPULSE_PATTERN_MAX, unique ids", () => {
    const all = [...baseline(), ...lateSpread()];
    const expected = impulsePatterns(input(all));
    fc.assert(
      fc.property(fc.shuffledSubarray(all, { minLength: all.length }), (s) => {
        const result = impulsePatterns(input(s));
        expect(result).toEqual(expected);
        expect(result.patterns.length).toBeLessThanOrEqual(IMPULSE_PATTERN_MAX);
        expect(new Set(result.patterns.map((p) => p.id)).size).toBe(
          result.patterns.length,
        );
      }),
      { numRuns: 30 },
    );
  });
});

describe("lateNights", () => {
  it("counts distinct dates with a small expense late at night", () => {
    const list = [
      expense(day(1), "23:00"),
      expense(day(1), "23:30"),
      expense(day(2), "01:00"),
      expense(day(3), "12:00"),
      expense(day(9), "23:00"),
    ];
    const flags = classifyExpenses(list, 3000);
    expect(lateNights(list, flags, day(0), day(6))).toBe(2);
    expect(
      lateNights(list, flags, day(0), day(6), new Set([list[2]?.id ?? ""])),
    ).toBe(1);
  });
});

describe("smallExpensesSummary", () => {
  const summary = (
    expenses: ImpulseExpense[],
    from: string,
    to: string,
    excluded = new Set<string>(),
    limit = 5000,
  ) =>
    smallExpensesSummary(
      expenses,
      classifyExpenses(
        expenses.filter((e) => !excluded.has(e.id)),
        limit,
      ),
      from,
      to,
      excluded,
    );

  it("counts the small expenses of the interval only", () => {
    const list = [
      expense(day(10), "12:00", 3000),
      expense(day(11), "12:00", 9000),
      expense(day(20), "12:00", 2000),
    ];
    expect(summary(list, day(10), day(15))).toEqual({
      count: 1,
      totalCents: 3000,
      lateNights: 0,
      streakDays: 0,
    });
  });

  it("leaves the ones marked Não foi out of everything", () => {
    const late = expense(day(10), "23:30", 3000);
    const other = expense(day(11), "23:30", 2000);
    expect(
      summary([late, other], day(10), day(11), new Set([late.id])),
    ).toEqual({ count: 1, totalCents: 2000, lateNights: 1, streakDays: 0 });
  });

  it("counts distinct nights and days, and ignores an entry without a time", () => {
    const list = [
      expense(day(10), "23:00"),
      expense(day(10), "23:30"),
      expense(day(11), null),
      expense(day(12), "10:00"),
      expense(day(12), "10:20"),
      expense(day(12), "10:40"),
    ];
    const result = summary(list, day(10), day(12));
    expect(result.count).toBe(6);
    expect(result.lateNights).toBe(1);
    expect(result.streakDays).toBe(1);
  });

  it("keeps the summary within the small expenses of the interval", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            offset: fc.integer({ min: 0, max: 30 }),
            hour: fc.integer({ min: 0, max: 23 }),
            cents: fc.integer({ min: 100, max: 20_000 }),
          }),
          { maxLength: 40 },
        ),
        fc.integer({ min: 0, max: 30 }),
        fc.integer({ min: 0, max: 30 }),
        (rows, a, b) => {
          const [from, to] = [Math.min(a, b), Math.max(a, b)];
          const list = rows.map((r, i) =>
            expense(
              day(r.offset),
              `${String(r.hour).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}`,
              r.cents,
            ),
          );
          const result = summary(list, day(from), day(to));
          const small = list.filter(
            (e) => e.date >= day(from) && e.date <= day(to) && e.cents <= 5000,
          );
          expect(result.count).toBe(small.length);
          expect(result.totalCents).toBe(
            small.reduce((total, e) => total + e.cents, 0),
          );
          expect(result.lateNights).toBeLessThanOrEqual(result.count);
          expect(result.streakDays).toBeLessThanOrEqual(result.count);
        },
      ),
    );
  });
});

describe("smallExpensesByDaypart", () => {
  const counts = (
    list: ImpulseExpense[],
    limit = 5000,
    excluded: ReadonlySet<string> = new Set(),
  ) =>
    Object.fromEntries(
      smallExpensesByDaypart(list, limit, excluded).map((band) => [
        band.daypart,
        band.count,
      ]),
    );

  it("always lists the four bands in order, with zeros", () => {
    expect(smallExpensesByDaypart([], 5000)).toEqual([
      { daypart: "dawn", count: 0 },
      { daypart: "morning", count: 0 },
      { daypart: "afternoon", count: 0 },
      { daypart: "evening", count: 0 },
    ]);
  });

  it("puts the edges of each band in the right one", () => {
    const list = [
      expense(day(1), "00:00"),
      expense(day(2), "05:59"),
      expense(day(3), "06:00"),
      expense(day(4), "11:59"),
      expense(day(5), "12:00"),
      expense(day(6), "17:59"),
      expense(day(7), "18:00"),
      expense(day(8), "23:59"),
    ];
    expect(counts(list)).toEqual({
      dawn: 2,
      morning: 2,
      afternoon: 2,
      evening: 2,
    });
  });

  it("leaves out big expenses, untimed ones, batches and the marked ones", () => {
    const small = expense(day(1), "10:00");
    const big = expense(day(2), "10:00", 90_000);
    const untimed = expense(day(3), null);
    const batchA = expense(day(4), "10:00:00");
    const batchB = expense(day(4), "10:00:30");
    const marked = expense(day(5), "10:00");
    const list = [small, big, untimed, batchA, batchB, marked];
    expect(counts(list, 5000, new Set([marked.id]))).toEqual({
      dawn: 0,
      morning: 1,
      afternoon: 0,
      evening: 0,
    });
  });

  it("adds up to the small expenses with a reliable time", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            offset: fc.integer({ min: 0, max: 30 }),
            hour: fc.integer({ min: 0, max: 23 }),
            cents: fc.integer({ min: 100, max: 20_000 }),
            timed: fc.boolean(),
          }),
          { maxLength: 40 },
        ),
        (rows) => {
          const list = rows.map((r, i) =>
            expense(
              day(r.offset),
              r.timed
                ? `${String(r.hour).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}`
                : null,
              r.cents,
            ),
          );
          const flags = classifyExpenses(list, 5000);
          const expected = list.filter((e) => {
            const flag = flags.get(e.id);
            return flag?.small && flag.timed;
          }).length;
          const bands = smallExpensesByDaypart(list, 5000);
          expect(bands.reduce((sum, band) => sum + band.count, 0)).toBe(
            expected,
          );
          expect(bands).toHaveLength(4);
        },
      ),
    );
  });
});
