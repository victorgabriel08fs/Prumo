import { describe, expect, it } from "vitest";
import { flowBarsSummary } from "./statement-bars-model";

describe("flowBarsSummary", () => {
  it("says both amounts and the month", () => {
    expect(
      flowBarsSummary(500_000, 200_050, "outubro").replaceAll("\u00a0", " "),
    ).toBe("Entradas de R$ 5.000 e saídas de R$ 2.000,50 em outubro.");
  });

  it("hides both amounts in privacy mode", () => {
    expect(
      flowBarsSummary(500_000, 200_000, "outubro", { hideValues: true }),
    ).toBe("Entradas de valor oculto e saídas de valor oculto em outubro.");
  });
});
