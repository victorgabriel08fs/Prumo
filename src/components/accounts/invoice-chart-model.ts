import { type SpokenOptions, spokenMoney } from "@/components/charts/format";
import type { InvoiceStatus } from "@/lib/finance/invoices";
import { monthLabel } from "@/lib/format/date";
import { INVOICE_STATUS } from "./invoice-meta";

/**
 * Texts and groups of "Faturas" on the card's detail (doc 02 §6.8). Pure;
 * amounts are written only in the spoken versions (the visible ones go
 * through `Money`).
 */

/** What the chart needs of a tab of InvoiceTabs. */
export type InvoiceChartTab = {
  month: string;
  /** "out", "jan/27". */
  label: string;
  selected: boolean;
  status: InvoiceStatus;
  future: boolean;
  totalCents: number;
};

export type InvoiceGroup = {
  key: string;
  label: string;
  /** Open or future: the amount may still change (asterisk). */
  partial: boolean;
  status: InvoiceStatus;
  future: boolean;
  totalCents: number;
};

/** One column per tab, in the tabs' order. */
export function invoiceGroups(
  tabs: readonly InvoiceChartTab[],
): InvoiceGroup[] {
  return tabs.map((tab) => ({
    key: tab.month,
    label: tab.label,
    partial: tab.future || tab.status === "open",
    status: tab.status,
    future: tab.future,
    totalCents: tab.totalCents,
  }));
}

/** The chart shows only when some invoice has an amount. */
export function hasInvoiceAmounts(groups: readonly InvoiceGroup[]): boolean {
  return groups.some((group) => group.totalCents > 0);
}

/** The group on screen: the page's selected tab, else the last one. */
export function initialInvoiceIndex(tabs: readonly InvoiceChartTab[]): number {
  const index = tabs.findIndex((tab) => tab.selected);
  return index >= 0 ? index : Math.max(tabs.length - 1, 0);
}

/** "Aberta", "Futura": what the strip and the table say of the status. */
export function invoiceSituation(group: InvoiceGroup): string {
  return group.future ? "Futura" : INVOICE_STATUS[group.status].label;
}

/** "fatura de outubro de 2026: R$ 1.380,42, aberta". */
export function invoiceGroupSpoken(
  group: InvoiceGroup,
  options: SpokenOptions = {},
): string {
  return `fatura de ${monthLabel(group.key)}: ${spokenMoney(group.totalCents, options)}, ${invoiceSituation(group).toLowerCase()}`;
}

/** "Fatura de outubro de 2026" at the start of the strip (the year lives here). */
export function invoiceStripTitle(group: InvoiceGroup): string {
  return `Fatura de ${monthLabel(group.key)}`;
}

/** Most invoices drawn at once: 7 columns of 24px fit the narrowest card. */
export const INVOICE_WINDOW = 7;

/**
 * The slice of groups the chart draws: at most `size`, containing `selected`,
 * centered on it when there is room on both sides. The rest stay in the table.
 */
export function invoiceWindow(
  count: number,
  selected: number,
  size: number = INVOICE_WINDOW,
): { start: number; end: number } {
  if (count <= size) return { start: 0, end: count };
  const before = Math.floor((size - 1) / 2);
  const start = Math.min(Math.max(selected - before, 0), count - size);
  return { start, end: start + size };
}

/** Three-letter month for the column ("out", "jan/27" becomes "jan"). */
export function invoiceShortLabel(label: string): string {
  return (label.split("/")[0] ?? label).slice(0, 3);
}
