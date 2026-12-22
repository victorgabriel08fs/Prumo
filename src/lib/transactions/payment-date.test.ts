import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  batchPaidOn,
  batchPaymentDateChoices,
  canAskPaymentDate,
  paymentDateChoices,
  resolvePaymentDate,
  suggestedPaymentChoice,
} from "./payment-date";

const today = "2026-12-18";

describe("suggestedPaymentChoice", () => {
  it("suggests the record's day for a fixed bill and today for a variable one", () => {
    expect(suggestedPaymentChoice(true)).toBe("record");
    expect(suggestedPaymentChoice(false)).toBe("today");
  });
});

describe("paymentDateChoices", () => {
  it("pays right away when the entry is dated today", () => {
    expect(
      paymentDateChoices({ occurredOn: today, today, recurring: true }),
    ).toBeNull();
  });

  it("offers the three choices for a past entry and follows the rule", () => {
    expect(
      paymentDateChoices({ occurredOn: "2026-12-12", today, recurring: true }),
    ).toEqual({ options: ["record", "today", "other"], suggested: "record" });
    expect(
      paymentDateChoices({ occurredOn: "2026-12-12", today, recurring: false }),
    ).toEqual({ options: ["record", "today", "other"], suggested: "today" });
  });

  it("has no 'record' option for a future entry", () => {
    for (const recurring of [true, false]) {
      expect(
        paymentDateChoices({ occurredOn: "2026-12-25", today, recurring }),
      ).toEqual({ options: ["today", "other"], suggested: "today" });
    }
  });
});

describe("canAskPaymentDate", () => {
  it("skips cards, goal contributions and installments", () => {
    expect(canAskPaymentDate({})).toBe(true);
    expect(canAskPaymentDate({ invoiceId: "i" })).toBe(false);
    expect(canAskPaymentDate({ goalId: "g" })).toBe(false);
    expect(canAskPaymentDate({ installment: { number: 1 } })).toBe(false);
    expect(canAskPaymentDate({ accountType: "credit_card" })).toBe(false);
    expect(
      canAskPaymentDate({ accountType: "checking", installment: null }),
    ).toBe(true);
  });
});

describe("resolvePaymentDate", () => {
  it("maps each choice to its date", () => {
    const base = { occurredOn: "2026-12-12", today };
    expect(resolvePaymentDate("record", base)).toBe("2026-12-12");
    expect(resolvePaymentDate("today", base)).toBe(today);
    expect(resolvePaymentDate("other", { ...base, other: "2026-12-15" })).toBe(
      "2026-12-15",
    );
  });

  it("never returns a date after today", () => {
    const iso = fc
      .integer({ min: 0, max: 5000 })
      .map((days) =>
        new Date(Date.UTC(2020, 0, 1 + days)).toISOString().slice(0, 10),
      );
    fc.assert(
      fc.property(
        iso,
        iso,
        iso,
        fc.constantFrom("record", "today", "other"),
        (occurredOn, day, other, choice) => {
          expect(
            resolvePaymentDate(choice, { occurredOn, today: day, other }) <=
              day,
          ).toBe(true);
        },
      ),
    );
  });
});

const PAST = "2026-12-12";
const FUTURE = "2026-12-25";
const entry = (occurredOn: string, recurring = false, extra = {}) => ({
  occurredOn,
  recurring,
  ...extra,
});

describe("batchPaymentDateChoices", () => {
  const three = ["record", "today", "other"];

  it("suggests the record's day only when every one is a fixed bill", () => {
    expect(
      batchPaymentDateChoices([entry(PAST, true), entry(FUTURE, true)], today),
    ).toEqual({ options: three, suggested: "record" });
    expect(
      batchPaymentDateChoices([entry(PAST), entry("2026-12-01")], today),
    ).toEqual({ options: three, suggested: "today" });
    expect(
      batchPaymentDateChoices([entry(PAST, true), entry(PAST)], today),
    ).toEqual({ options: three, suggested: "today" });
  });

  it("has no 'record' option when all are in the future", () => {
    expect(
      batchPaymentDateChoices([entry(FUTURE, true), entry(FUTURE)], today),
    ).toEqual({ options: ["today", "other"], suggested: "today" });
  });

  it("asks nothing when there is no date to choose", () => {
    expect(batchPaymentDateChoices([], today)).toBeNull();
    expect(batchPaymentDateChoices([entry(today)], today)).toBeNull();
    expect(
      batchPaymentDateChoices(
        [
          entry(PAST, false, { accountType: "credit_card" }),
          entry(PAST, false, { dateLocked: true }),
          entry(FUTURE, false, { installment: { number: 2 } }),
        ],
        today,
      ),
    ).toBeNull();
  });

  it("ignores the locked ones when suggesting", () => {
    expect(
      batchPaymentDateChoices(
        [entry(PAST, true), entry(PAST, false, { goalId: "g" })],
        today,
      )?.suggested,
    ).toBe("record");
  });
});

describe("batchPaidOn", () => {
  it("keeps the date of what cannot be moved", () => {
    for (const paidOn of [null, "2026-12-15"]) {
      expect(
        batchPaidOn(entry(PAST, false, { dateLocked: true }), paidOn, today),
      ).toBeNull();
    }
  });

  it("uses each record's day, today at the latest, or the chosen day", () => {
    expect(batchPaidOn(entry(PAST), null, today)).toBeNull();
    expect(batchPaidOn(entry(FUTURE), null, today)).toBe(today);
    expect(batchPaidOn(entry(PAST), "2026-12-15", today)).toBe("2026-12-15");
    expect(batchPaidOn(entry(FUTURE), "2026-12-15", today)).toBe("2026-12-15");
  });

  it("moves the ones dated today only to another chosen day", () => {
    expect(batchPaidOn(entry(today), "2026-12-15", today)).toBe("2026-12-15");
    expect(batchPaidOn(entry(today), today, today)).toBeNull();
    expect(batchPaidOn(entry(today), null, today)).toBeNull();
  });

  it("never goes past today", () => {
    const iso = fc
      .integer({ min: 0, max: 5000 })
      .map((days) =>
        new Date(Date.UTC(2020, 0, 1 + days)).toISOString().slice(0, 10),
      );
    fc.assert(
      fc.property(
        iso,
        iso,
        fc.option(iso),
        fc.boolean(),
        (occurredOn, day, chosen, dateLocked) => {
          const paidOn = chosen && chosen > day ? day : chosen;
          const date = batchPaidOn({ occurredOn, dateLocked }, paidOn, day);
          expect(date === null || date <= day).toBe(true);
          if (dateLocked) expect(date).toBeNull();
          expect(date).not.toBe(occurredOn);
        },
      ),
    );
  });
});
