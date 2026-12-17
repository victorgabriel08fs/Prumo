"use client";

import { useState } from "react";
import { ChartViewSwitch } from "@/components/charts/chart-view-switch";
import { DataTable } from "@/components/charts/data-table";
import { GroupedColumnChart } from "@/components/charts/grouped-column-chart";
import { Card } from "@/components/ui/card";
import type { Daypart } from "@/lib/finance/impulse-patterns";
import {
  countTicks,
  DAYPART_LABELS,
  daypartSpoken,
  daypartSummary,
  expensesCount,
} from "./impulse-dayparts-model";

/**
 * "Quando acontecem os gastos pequenos" (Quando você gasta): how many small
 * expenses fall in each band of the day, as columns and a table. Counts are
 * not amounts, so privacy mode leaves them visible. Only with enough data.
 */
export function ImpulseDaypartsCard({
  dayparts,
}: {
  dayparts: { daypart: Daypart; count: number }[];
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const picked = selected === null ? null : dayparts[selected];
  const max = Math.max(0, ...dayparts.map((item) => item.count));

  return (
    <Card asChild className="flex flex-col gap-3">
      <section aria-labelledby="gatilhos-faixas">
        <div className="flex flex-col">
          <h2 id="gatilhos-faixas" className="text-headline text-fg">
            Quando acontecem os gastos pequenos
          </h2>
          <p className="text-caption text-fg-3">
            Só os que têm horário confiável, nos últimos 90 dias
          </p>
        </div>
        <p className="sr-only">{daypartSummary(dayparts)}</p>
        {picked ? (
          <p
            aria-live="polite"
            className="rounded-chip bg-surface-2/70 px-3 py-2.5 text-caption font-semibold text-fg-2"
          >
            <span className="text-callout font-bold text-fg">
              {DAYPART_LABELS[picked.daypart].name}
            </span>{" "}
            · {DAYPART_LABELS[picked.daypart].hours} ·{" "}
            {expensesCount(picked.count)}
          </p>
        ) : null}
        <ChartViewSwitch
          chart={
            <GroupedColumnChart
              label="Gastos pequenos por faixa do dia; escolha uma faixa para ver a contagem"
              series={[
                { key: "count", label: "Gastos", color: "var(--primary)" },
              ]}
              groups={dayparts.map((item) => ({
                key: item.daypart,
                label: DAYPART_LABELS[item.daypart].name,
                values: [item.count],
              }))}
              selected={selected}
              onSelect={setSelected}
              ticks={countTicks(max)}
              formatTick={(value) => String(value)}
              describeGroup={(index) => {
                const item = dayparts[index];
                return item ? daypartSpoken(item.daypart, item.count) : "";
              }}
            />
          }
          table={
            <DataTable
              caption="Gastos pequenos por faixa do dia"
              columns={[
                { key: "band", header: "Faixa", align: "start" },
                { key: "count", header: "Gastos", align: "end" },
              ]}
              rows={dayparts.map((item) => ({
                key: item.daypart,
                header: `${DAYPART_LABELS[item.daypart].name} · ${DAYPART_LABELS[item.daypart].hours}`,
                cells: [item.count],
                strongLast: true,
              }))}
            />
          }
        />
      </section>
    </Card>
  );
}
