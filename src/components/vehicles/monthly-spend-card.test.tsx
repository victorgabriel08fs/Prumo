import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MonthPoint } from "./model";
import { MonthlySpendCard } from "./monthly-spend-card";

const month = (over: Partial<MonthPoint>): MonthPoint => ({
  month: "2026-11",
  abbrev: "nov",
  totalCents: 0,
  count: 0,
  litersMl: 0,
  partial: false,
  ...over,
});

describe("MonthlySpendCard", () => {
  it("selects the current month and says it in the strip", () => {
    const html = renderToStaticMarkup(
      <MonthlySpendCard
        months={[
          month({ totalCents: 30_000, count: 2, litersMl: 50_000 }),
          month({
            month: "2026-12",
            abbrev: "dez",
            totalCents: 42_000,
            count: 3,
            litersMl: 112_400,
            partial: true,
          }),
        ]}
      />,
    );
    expect(html).toContain("Gasto por mês");
    expect(html).toContain("3 abastecimentos");
    expect(html).toContain(
      "dezembro de 2026: valor oculto em 3 abastecimentos",
    );
    expect(html).toContain("* dezembro até hoje");
  });

  it("renders nothing without fill-ups", () => {
    expect(
      renderToStaticMarkup(<MonthlySpendCard months={[month({})]} />),
    ).toBe("");
  });
});
