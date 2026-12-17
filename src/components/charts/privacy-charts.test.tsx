import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DonutBreakdown } from "./donut-breakdown";
import { niceTicks } from "./scale";
import { SeriesChart } from "./series-chart";
import { foldSlices } from "./slices";

// Privacy mode on, as after the store rehydrates on a device that hid the
// values (the server always renders it off).
vi.mock("@/stores/privacy", () => ({
  usePrivacyStore: (select: (state: { hidden: boolean }) => unknown) =>
    select({ hidden: true }),
}));

describe("SeriesChart in privacy mode", () => {
  it("speaks the scrub's position without amounts", () => {
    const html = renderToStaticMarkup(
      <SeriesChart
        segments={[{ key: "a", values: [100, 200, 300] }]}
        ticks={niceTicks(0, 300, 3)}
        formatTick={(value) => String(value)}
        xLabels={[]}
        summary="Saldo de R$ 3 hoje"
        hiddenSummary="Saldo de valor oculto hoje"
        scrub={{
          selected: 1,
          onSelectedChange: () => {},
          label: "Percorrer o saldo",
          valueText: (index) => `dia ${index + 1}: saldo R$ 2`,
          hiddenValueText: (index) => `dia ${index + 1}: saldo valor oculto`,
        }}
      />,
    );
    // An attribute CSS cannot swap: chosen by the privacy store.
    expect(html).toContain('aria-valuetext="dia 2: saldo valor oculto"');
    expect(html).not.toContain("saldo R$ 2");
    // The summary is a CSS pair either way.
    expect(html).toContain(
      '<span data-privacy-mask="">Saldo de valor oculto hoje</span>',
    );
  });
});

describe("DonutBreakdown in privacy mode", () => {
  it("masks the amounts in the legend and keeps the shares", () => {
    const slices = foldSlices(
      [
        { key: "a", label: "Moradia", value: 120_000 },
        { key: "b", label: "Mercado", value: 80_000 },
      ],
      (n) => `Outras ${n}`,
    );
    const html = renderToStaticMarkup(
      <DonutBreakdown
        slices={slices}
        totalCents={200_000}
        centerLabel="Despesas"
        summary="Despesas: R$ 2.000 no total."
        hiddenSummary="Despesas: valor oculto no total."
        tableCaption="Despesas por categoria"
        nameHeader="Categoria"
      />,
    );
    // Every amount sits in a <Money> pair (value + mask): 2 slices + center.
    expect(html.match(/data-privacy-mask=""/g)?.length).toBeGreaterThanOrEqual(
      4,
    );
    expect(html).toContain("60,0%");
    expect(html).toContain("40,0%");
    expect(html).toContain("Despesas: valor oculto no total.");
  });
});
