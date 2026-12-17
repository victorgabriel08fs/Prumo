"use client";

import { useState } from "react";
import { ChartViewSwitch } from "@/components/charts/chart-view-switch";
import { DataTable } from "@/components/charts/data-table";
import { axisMoneyLabel } from "@/components/charts/format";
import { GroupedColumnChart } from "@/components/charts/grouped-column-chart";
import { Masked } from "@/components/charts/masked";
import { niceTicks } from "@/components/charts/scale";
import { Money } from "@/components/money/money";
import { Card } from "@/components/ui/card";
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

/**
 * "Faturas" (doc 02 §6.8): the amount of every invoice of the tabs as
 * columns. Tapping a column only selects it, here: the tabs navigate. The
 * selection starts on the invoice on screen. Hidden when every invoice is 0.
 */
export function InvoiceHistoryCard({ tabs }: { tabs: InvoiceChartTab[] }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const groups = invoiceGroups(tabs);
  if (!hasInvoiceAmounts(groups)) return null;
  const selected =
    chosen !== null && chosen < groups.length
      ? chosen
      : initialInvoiceIndex(tabs);
  const group = groups[selected];
  const { start, end } = invoiceWindow(groups.length, selected);
  const shown = groups.slice(start, end);
  const ticks = niceTicks(
    0,
    Math.max(0, ...shown.map((item) => item.totalCents)),
    4,
  );

  return (
    <Card asChild className="flex min-w-0 flex-col gap-3">
      <section aria-labelledby="cartao-faturas">
        <h2 id="cartao-faturas" className="text-headline text-fg">
          Faturas
        </h2>
        {group ? (
          <div
            aria-live="polite"
            className="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-chip bg-surface-2/70 px-3 py-2.5 text-caption font-semibold text-fg-2"
          >
            <span className="text-callout font-bold text-fg">
              {invoiceStripTitle(group)}
            </span>
            <Money
              cents={group.totalCents}
              variant="caption"
              tone="neutral"
              sign="never"
              className="font-bold"
            />
            <span>{invoiceSituation(group)}</span>
          </div>
        ) : null}
        <ChartViewSwitch
          note={
            groups.some((item) => item.partial)
              ? "* aberta ou futura: o valor ainda pode mudar"
              : undefined
          }
          chart={
            <GroupedColumnChart
              label="Valor das faturas por mês; escolha um mês para ver o valor"
              series={[
                { key: "invoice", label: "Fatura", color: "var(--primary)" },
              ]}
              groups={shown.map((item) => ({
                key: item.key,
                label: invoiceShortLabel(item.label),
                partial: item.partial,
                values: [item.totalCents],
              }))}
              selected={selected - start}
              onSelect={(index) => setChosen(index + start)}
              ticks={ticks}
              formatTick={(value) => <Masked>{axisMoneyLabel(value)}</Masked>}
              describeGroup={(index, hideValues) => {
                const item = shown[index];
                return item ? invoiceGroupSpoken(item, { hideValues }) : "";
              }}
            />
          }
          table={
            <DataTable
              caption="Valor das faturas por mês"
              columns={[
                { key: "month", header: "Fatura", align: "start" },
                { key: "amount", header: "Valor", align: "end" },
                { key: "status", header: "Situação", align: "end" },
              ]}
              rows={groups.map((item) => ({
                key: item.key,
                header: `${item.label}${item.partial ? "*" : ""}`,
                cells: [
                  <Money
                    key="v"
                    cents={item.totalCents}
                    variant="caption"
                    tone="neutral"
                    sign="never"
                  />,
                  invoiceSituation(item),
                ],
              }))}
            />
          }
        />
      </section>
    </Card>
  );
}
