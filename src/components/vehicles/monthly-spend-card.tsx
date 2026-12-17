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
import { formatLiters } from "@/lib/format/fuel";
import { type MonthPoint, monthSpendLine, monthSpendSpoken } from "./model";

/**
 * "Gasto por mês" (doc 02 §6.21): the last 6 months of fuel spending as
 * columns, the selected month's line above them and the table twin. Hidden
 * while there is no fill-up in the window.
 */
export function MonthlySpendCard({ months }: { months: MonthPoint[] }) {
  const [chosen, setChosen] = useState<number | null>(null);
  if (months.every((point) => point.count === 0)) return null;
  const selected =
    chosen !== null && chosen < months.length ? chosen : months.length - 1;
  const point = months[selected];
  const partial = months.find((item) => item.partial);
  const ticks = niceTicks(
    0,
    Math.max(0, ...months.map((item) => item.totalCents)),
    4,
  );

  return (
    <Card asChild className="flex flex-col gap-3">
      <section aria-labelledby="veiculo-meses">
        <h2 id="veiculo-meses" className="text-headline text-fg">
          Gasto por mês
        </h2>
        {point ? (
          <div
            aria-live="polite"
            className="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-chip bg-surface-2/70 px-3 py-2.5 text-caption font-semibold text-fg-2"
          >
            <span>{monthSpendLine(point)}</span>
            {point.count > 0 ? (
              <Money
                cents={point.totalCents}
                variant="caption"
                tone="neutral"
                sign="never"
                className="font-bold"
              />
            ) : null}
          </div>
        ) : null}
        <ChartViewSwitch
          note={
            partial
              ? `* ${monthSpendLine(partial).split(" de ")[0]} até hoje`
              : undefined
          }
          chart={
            <GroupedColumnChart
              label="Gasto com combustível por mês; escolha um mês para ver o valor"
              series={[
                { key: "spend", label: "Gasto", color: "var(--primary)" },
              ]}
              groups={months.map((item) => ({
                key: item.month,
                label: item.abbrev,
                partial: item.partial,
                values: [item.totalCents],
              }))}
              selected={selected}
              onSelect={setChosen}
              ticks={ticks}
              formatTick={(value) => <Masked>{axisMoneyLabel(value)}</Masked>}
              describeGroup={(index, hideValues) => {
                const item = months[index];
                return item ? monthSpendSpoken(item, { hideValues }) : "";
              }}
            />
          }
          table={
            <DataTable
              caption="Gasto com combustível por mês"
              columns={[
                { key: "month", header: "Mês", align: "start" },
                { key: "count", header: "Abastecimentos", align: "end" },
                { key: "liters", header: "Litros", align: "end" },
                { key: "spend", header: "Gasto", align: "end" },
              ]}
              rows={months.map((item) => ({
                key: item.month,
                header: `${item.abbrev}/${item.month.slice(2, 4)}${item.partial ? "*" : ""}`,
                cells: [
                  item.count,
                  item.count > 0 ? formatLiters(item.litersMl) : "—",
                  <Money
                    key="s"
                    cents={item.totalCents}
                    variant="caption"
                    tone="neutral"
                    sign="never"
                  />,
                ],
                strongLast: true,
              }))}
            />
          }
        />
      </section>
    </Card>
  );
}
