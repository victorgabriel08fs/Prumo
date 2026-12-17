import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { moodDaySeries, moodLineSummary } from "./series";

describe("moodDaySeries", () => {
  it("lists the days oldest first, today last, with null for the gaps", () => {
    const series = moodDaySeries(
      [
        { day: "2026-12-17", level: 4 },
        { day: "2026-12-15", level: 2 },
        { day: "2026-12-04", level: 5 },
      ],
      "2026-12-17",
      14,
    );
    expect(series).toHaveLength(14);
    expect(series[0]).toBe(5);
    expect(series[1]).toBeNull();
    expect(series.at(-1)).toBe(4);
    expect(series.at(-2)).toBeNull();
    expect(series.at(-3)).toBe(2);
  });

  it("crosses the year boundary and ignores entries outside the window", () => {
    const series = moodDaySeries(
      [
        { day: "2026-12-30", level: 3 },
        { day: "2026-12-29", level: 1 },
        { day: "2027-01-02", level: 5 },
        { day: "2027-01-10", level: 4 },
      ],
      "2027-01-03",
      7,
    );
    // 2026-12-28 … 2027-01-03
    expect(series).toEqual([null, 1, 3, null, null, 5, null]);
  });

  it("has one slot per day and keeps only the entries inside", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            offset: fc.integer({ min: -40, max: 5 }),
            level: fc.integer({ min: 1, max: 5 }),
          }),
          { maxLength: 30 },
        ),
        (rows) => {
          const base = Date.UTC(2026, 11, 17);
          const dayOf = (offset: number) =>
            new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
          const entries = rows.map((row) => ({
            day: dayOf(row.offset),
            level: row.level,
          }));
          const series = moodDaySeries(entries, "2026-12-17", 14);
          expect(series).toHaveLength(14);
          const inside = new Set(
            entries
              .filter((e) => e.day >= dayOf(-13) && e.day <= dayOf(0))
              .map((e) => e.day),
          );
          expect(series.filter((level) => level !== null)).toHaveLength(
            inside.size,
          );
        },
      ),
    );
  });
});

describe("moodLineSummary", () => {
  it("gives the average and how many days were recorded", () => {
    const series = [
      4,
      null,
      3,
      4,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      4,
    ];
    expect(moodLineSummary(series)).toBe(
      "Humor médio de 3,8 nos últimos 14 dias; 4 dias registrados.",
    );
  });

  it("handles one day and none", () => {
    expect(moodLineSummary([null, 5])).toBe(
      "Humor médio de 5,0 nos últimos 2 dias; 1 dia registrado.",
    );
    expect(moodLineSummary([null, null])).toBe(
      "Nenhum humor registrado nos últimos 2 dias.",
    );
  });
});
