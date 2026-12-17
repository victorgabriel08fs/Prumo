import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { InvoiceChartTab } from "./invoice-chart-model";
import { InvoiceHistoryCard } from "./invoice-history-card";

const tab = (over: Partial<InvoiceChartTab>): InvoiceChartTab => ({
  month: "2026-10",
  label: "out",
  selected: false,
  status: "open",
  future: false,
  totalCents: 138_042,
  ...over,
});

describe("InvoiceHistoryCard", () => {
  it("draws a column per tab, names them with a masked pair and marks the open one", () => {
    const html = renderToStaticMarkup(
      <InvoiceHistoryCard
        tabs={[
          tab({ month: "2026-09", label: "set", status: "paid" }),
          tab({ selected: true }),
          tab({ month: "2026-11", label: "nov", future: true }),
        ]}
      />,
    );
    expect(html).toContain("Faturas");
    expect(html).toContain("Fatura de outubro");
    expect(html).toContain("fatura de outubro de 2026: R$");
    expect(html).toContain("fatura de outubro de 2026: valor oculto, aberta");
    expect(html).toContain("* aberta ou futura");
    expect((html.match(/aria-pressed/g) ?? []).length).toBe(3);
    expect(html).toContain('aria-pressed="true"');
  });

  it("renders nothing when every invoice is zero", () => {
    const html = renderToStaticMarkup(
      <InvoiceHistoryCard tabs={[tab({ totalCents: 0 })]} />,
    );
    expect(html).toBe("");
  });
});
