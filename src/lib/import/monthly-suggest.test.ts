import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  detectMonthly,
  type MonthlyEntry,
  type MonthlyRule,
  monthlyKey,
} from "./monthly-suggest";

const today = "2026-12-22";

let sequence = 0;
const entry = (
  occurredOn: string,
  description = "NETFLIX.COM",
  amountCents = -5_590,
  accountId = "bank",
): MonthlyEntry => {
  sequence += 1;
  return {
    id: `t${String(sequence).padStart(4, "0")}`,
    accountId,
    occurredOn,
    amountCents,
    description,
  };
};

const rule = (patch: Partial<MonthlyRule> = {}): MonthlyRule => ({
  accountId: "bank",
  description: "Streaming",
  amountCents: -5_590,
  freq: "monthly",
  interval: 1,
  byMonthDay: 5,
  startOn: "2026-01-05",
  endOn: null,
  paused: false,
  ...patch,
});

/** Everything came in this import unless said otherwise. */
const detect = (
  entries: MonthlyEntry[],
  extra: Partial<Parameters<typeof detectMonthly>[0]> = {},
) =>
  detectMonthly({
    entries,
    importedIds: new Set(entries.map((item) => item.id)),
    recurrences: [],
    dismissed: new Set(),
    today,
    ...extra,
  });

const monthly = (
  days = ["2026-10-05", "2026-11-05", "2026-12-05"],
  description?: string,
  cents?: number,
) => days.map((day) => entry(day, description, cents));

describe("detectMonthly", () => {
  it("finds three charges a month apart, on their usual day", () => {
    const entries = monthly(["2026-10-05", "2026-11-05", "2026-12-07"]);
    expect(detect(entries)).toEqual([{ entry: entries[2], day: 5 }]);
    // No day repeats: the latest one.
    expect(detect(monthly(["2026-10-04", "2026-11-05", "2026-12-07"]))).toEqual(
      [expect.objectContaining({ day: 7 })],
    );
  });

  it("does not take two charges, a missing month or several a month", () => {
    expect(detect(monthly(["2026-11-05", "2026-12-05"]))).toEqual([]);
    expect(detect(monthly(["2026-09-05", "2026-10-05", "2026-12-05"]))).toEqual(
      [],
    );
    const uber = [
      "2026-10-05",
      "2026-10-20",
      "2026-11-05",
      "2026-11-21",
      "2026-12-05",
    ];
    expect(detect(monthly(uber, "UBER *TRIP", -2_000))).toEqual([]);
    // The same day twice.
    expect(
      detect(monthly(["2026-10-05", "2026-11-05", "2026-12-05", "2026-12-05"])),
    ).toEqual([]);
  });

  it("reads the last day of each month as the 31st", () => {
    const at = (days: string[], now: string) =>
      detect(monthly(days), { today: now })[0]?.day;
    expect(at(["2026-12-31", "2027-01-31", "2027-02-28"], "2027-03-01")).toBe(
      31,
    );
    expect(at(["2026-12-28", "2027-01-28", "2027-02-28"], "2027-03-01")).toBe(
      28,
    );
    expect(at(["2026-12-30", "2027-01-30", "2027-02-28"], "2027-03-01")).toBe(
      30,
    );
  });

  it("accepts amounts up to 10% from the last one", () => {
    const amounts = (first: number) => [
      entry("2026-10-05", "ENEL", first),
      entry("2026-11-05", "ENEL", -10_000),
      entry("2026-12-05", "ENEL", -10_000),
    ];
    expect(detect(amounts(-11_000))).toHaveLength(1);
    expect(detect(amounts(-9_000))).toHaveLength(1);
    expect(detect(amounts(-11_100))).toEqual([]);
    expect(detect(amounts(-8_900))).toEqual([]);
  });

  it("needs the last one from this import and recent", () => {
    const entries = monthly();
    const ids = (index: number) => new Set([entries[index]?.id ?? ""]);
    expect(detect(entries, { importedIds: ids(2) })).toHaveLength(1);
    expect(detect(entries, { importedIds: ids(0) })).toEqual([]);
    expect(detect(entries, { today: "2027-01-09" })).toHaveLength(1);
    expect(detect(entries, { today: "2027-01-10" })).toEqual([]);
  });

  it("keeps accounts and merchants apart and ignores empty descriptions", () => {
    const [a, b, c] = monthly();
    expect(
      detect([a, { ...b, accountId: "other" }, c] as MonthlyEntry[]),
    ).toEqual([]);
    expect(detect(monthly(undefined, "PIX ENVIADO"))).toEqual([]);
    expect(monthlyKey("PIX ENVIADO")).toBeNull();
    expect(monthlyKey("PIX ENVIADO ACADEMIA 12/10")).toBe("academia");
  });

  it("does not suggest what was dismissed", () => {
    const dismissed = new Set([monthlyKey("Netflix.com") ?? ""]);
    expect(detect(monthly(), { dismissed })).toEqual([]);
  });

  it("does not suggest what a recurrence already covers", () => {
    const covered = (patch: Partial<MonthlyRule>) =>
      detect(monthly(), { recurrences: [rule(patch)] }).length === 0;
    // The same merchant: any account and amount, ended ones too.
    const same = { description: "Netflix.com", accountId: "other" };
    expect(covered({ ...same, amountCents: -1 })).toBe(true);
    expect(covered({ ...same, endOn: "2026-06-05" })).toBe(true);
    expect(covered({ ...same, paused: true })).toBe(false);
    // Another name: same account, close in amount and day, still active.
    expect(covered({})).toBe(true);
    expect(covered({ byMonthDay: 8 })).toBe(true);
    expect(covered({ byMonthDay: 9 })).toBe(false);
    expect(covered({ byMonthDay: null, startOn: "2026-01-04" })).toBe(true);
    expect(covered({ amountCents: -6_200 })).toBe(false);
    expect(covered({ accountId: "other" })).toBe(false);
    expect(covered({ endOn: "2026-12-05" })).toBe(false);
    expect(covered({ paused: true })).toBe(false);
    expect(covered({ freq: "weekly" })).toBe(false);
    expect(covered({ interval: 2 })).toBe(false);
  });

  it("puts the largest first, three at most", () => {
    const names = ["ENEL", "VIVO", "SPOTIFY", "ALUGUEL"];
    const entries = names.flatMap((name, index) =>
      monthly(undefined, name, -(index + 1) * 1_000),
    );
    expect(detect(entries).map((item) => item.entry.description)).toEqual([
      "ALUGUEL",
      "SPOTIFY",
      "VIVO",
    ]);
  });

  it("never suggests an entry older than 35 days or of another import", () => {
    const day = fc
      .integer({ min: 0, max: 130 })
      .map((back) =>
        new Date(Date.UTC(2026, 11, 22 - back)).toISOString().slice(0, 10),
      );
    fc.assert(
      fc.property(
        fc.array(fc.record({ day, mine: fc.boolean() }), { maxLength: 12 }),
        (items) => {
          const entries = items.map((item) => entry(item.day));
          const importedIds = new Set(
            entries.flatMap((e, i) => (items[i]?.mine ? [e.id] : [])),
          );
          for (const match of detect(entries, { importedIds })) {
            expect(importedIds.has(match.entry.id)).toBe(true);
            expect(match.entry.occurredOn >= "2026-11-17").toBe(true);
            expect(match.day).toBeGreaterThanOrEqual(1);
            expect(match.day).toBeLessThanOrEqual(31);
          }
        },
      ),
    );
  });
});
