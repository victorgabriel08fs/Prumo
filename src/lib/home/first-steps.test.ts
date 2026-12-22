import { describe, expect, it } from "vitest";
import { iso, localDateIn } from "@/lib/finance";
import { buildFirstSteps, firstStepsVisible } from "./first-steps";

const facts = {
  hasTransaction: false,
  hasBudget: false,
  hasGoal: false,
  importing: true,
  hasShare: false,
};

describe("firstStepsVisible", () => {
  it("shows up to day 30 and not on day 31", () => {
    const startedOn = "2026-12-01";
    expect(firstStepsVisible({ startedOn, today: "2026-12-01" })).toBe(true);
    expect(firstStepsVisible({ startedOn, today: "2026-12-31" })).toBe(true);
    expect(firstStepsVisible({ startedOn, today: "2027-01-01" })).toBe(false);
  });

  it("counts from the day in the person's time zone", () => {
    // 2/dez 02:00 UTC is still the 1st in São Paulo.
    const instant = new Date("2026-12-02T02:00:00Z");
    const today = "2027-01-01";
    const visibleFrom = (zone: string) =>
      firstStepsVisible({
        startedOn: iso(localDateIn(instant, zone)),
        today,
      });
    expect(visibleFrom("America/Sao_Paulo")).toBe(false);
    expect(visibleFrom("UTC")).toBe(true);
  });
});

describe("buildFirstSteps", () => {
  it("starts with the account done, out of five with groups", () => {
    const result = buildFirstSteps(facts);
    expect(result).toMatchObject({ done: 1, total: 5 });
    expect(result?.steps.map((step) => step.id)).toEqual([
      "account",
      "transaction",
      "budget",
      "goal",
      "share",
    ]);
  });

  it("has four steps without the groups flag", () => {
    expect(buildFirstSteps({ ...facts, hasShare: null })).toMatchObject({
      total: 4,
    });
  });

  it("points the first transaction at Importar only with the flag", () => {
    const hrefOf = (importing: boolean) =>
      buildFirstSteps({ ...facts, importing })?.steps[1]?.href;
    expect(hrefOf(true)).toBe("/importar");
    expect(hrefOf(false)).toBe("/extrato");
  });

  it("is null once everything is done, with or without groups", () => {
    const all = {
      ...facts,
      hasTransaction: true,
      hasBudget: true,
      hasGoal: true,
    };
    expect(buildFirstSteps({ ...all, hasShare: true })).toBeNull();
    expect(buildFirstSteps({ ...all, hasShare: null })).toBeNull();
    expect(buildFirstSteps(all)).toMatchObject({ done: 4, total: 5 });
  });
});
