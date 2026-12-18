import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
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
