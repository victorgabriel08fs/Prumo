import { describe, expect, it } from "vitest";
import {
  hasInvoiceAmounts,
  type InvoiceChartTab,
  initialInvoiceIndex,
  invoiceGroupSpoken,
  invoiceGroups,
  invoiceShortLabel,
  invoiceSituation,
  invoiceStripTitle,
  invoiceWindow,
} from "./invoice-chart-model";

const plain = (text: string) => text.replaceAll("\u00a0", " ");

function tab(over: Partial<InvoiceChartTab> = {}): InvoiceChartTab {
  return {
    month: "2026-10",
    label: "out",
    selected: false,
    status: "open",
    future: false,
    totalCents: 138_042,
    ...over,
  };
}

const TABS: InvoiceChartTab[] = [
  tab({ month: "2026-09", label: "set", status: "paid", totalCents: 90_000 }),
  tab({ selected: true }),
  tab({ month: "2026-11", label: "nov", future: true, totalCents: 20_000 }),
];

describe("invoiceGroups", () => {
  it("marks the open and the future invoices as partial", () => {
    expect(invoiceGroups(TABS).map((group) => group.partial)).toEqual([
      false,
      true,
      true,
    ]);
    expect(invoiceGroups([tab({ status: "closed" })])[0]?.partial).toBe(false);
  });

  it("keeps the order, labels and amounts of the tabs", () => {
    const groups = invoiceGroups(TABS);
    expect(groups.map((group) => group.key)).toEqual([
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
    expect(groups.map((group) => group.totalCents)).toEqual([
      90_000, 138_042, 20_000,
    ]);
  });
});

describe("hasInvoiceAmounts", () => {
  it("is false when every invoice is zero", () => {
    expect(hasInvoiceAmounts(invoiceGroups([tab({ totalCents: 0 })]))).toBe(
      false,
    );
    expect(hasInvoiceAmounts(invoiceGroups(TABS))).toBe(true);
  });
});

describe("initialInvoiceIndex", () => {
  it("starts on the invoice on screen, else on the last one", () => {
    expect(initialInvoiceIndex(TABS)).toBe(1);
    expect(
      initialInvoiceIndex(TABS.map((t) => ({ ...t, selected: false }))),
    ).toBe(2);
  });
});

describe("spoken texts", () => {
  const [paid, open, future] = invoiceGroups(TABS);

  it("names the situation, with Futura for later invoices", () => {
    expect(invoiceSituation(paid as never)).toBe("Paga");
    expect(invoiceSituation(open as never)).toBe("Aberta");
    expect(invoiceSituation(future as never)).toBe("Futura");
  });

  it("says amount and situation, or hides the amount", () => {
    expect(plain(invoiceGroupSpoken(open as never))).toBe(
      "fatura de outubro de 2026: R$ 1.380,42, aberta",
    );
    expect(invoiceGroupSpoken(open as never, { hideValues: true })).toBe(
      "fatura de outubro de 2026: valor oculto, aberta",
    );
  });

  it("titles the strip with the month name", () => {
    expect(invoiceStripTitle(open as never)).toBe("Fatura de outubro de 2026");
  });
});

describe("invoiceWindow", () => {
  it("shows everything when it fits", () => {
    expect(invoiceWindow(5, 2)).toEqual({ start: 0, end: 5 });
  });

  it("centers the selected invoice", () => {
    expect(invoiceWindow(17, 8)).toEqual({ start: 5, end: 12 });
  });

  it("clamps at both ends and always holds the selection", () => {
    expect(invoiceWindow(17, 0)).toEqual({ start: 0, end: 7 });
    expect(invoiceWindow(17, 16)).toEqual({ start: 10, end: 17 });
    for (let selected = 0; selected < 17; selected++) {
      const { start, end } = invoiceWindow(17, selected);
      expect(end - start).toBe(7);
      expect(selected).toBeGreaterThanOrEqual(start);
      expect(selected).toBeLessThan(end);
    }
  });
});

describe("invoiceShortLabel", () => {
  it("keeps three letters and drops the year", () => {
    expect(invoiceShortLabel("out")).toBe("out");
    expect(invoiceShortLabel("jan/27")).toBe("jan");
    expect(invoiceShortLabel("março")).toBe("mar");
  });
});
