import { describe, expect, it } from "vitest";
import {
  balanceSummary,
  balanceValueText,
  balanceXLabels,
} from "./account-balance-model";

const points = [
  { month: "2026-09", cents: 60_000 },
  { month: "2026-10", cents: 65_000 },
];

describe("account balance texts", () => {
  it("marks the month in progress", () => {
    expect(balanceXLabels(points, "2026-10").map((l) => l.label)).toEqual([
      "set",
      "out*",
    ]);
    expect(balanceValueText(points, 1, "2026-10")).toMatch(
      /^outubro, até hoje: R\$/,
    );
    expect(balanceValueText(points, 0, "2026-10")).toMatch(
      /^fim de setembro: R\$/,
    );
  });

  it("hides the amounts in privacy mode", () => {
    const hidden = { hideValues: true };
    expect(balanceSummary(points, hidden)).not.toContain("R$");
    expect(balanceValueText(points, 0, "2026-10", hidden)).toBe(
      "fim de setembro: valor oculto",
    );
  });
});
