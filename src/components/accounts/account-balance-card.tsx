"use client";

import { useState } from "react";
import { ChartViewSwitch } from "@/components/charts/chart-view-switch";
import { DataTable } from "@/components/charts/data-table";
import { axisMoneyLabel } from "@/components/charts/format";
import { Masked } from "@/components/charts/masked";
import { SeriesChart } from "@/components/charts/series-chart";
import { Money } from "@/components/money/money";
import { breakdownTicks } from "@/components/reports/net-worth-model";
import { Card } from "@/components/ui/card";
import type { NetWorthPoint } from "@/server/domain/reports";
import {
  balancePointLabel,
  balanceSummary,
  balanceValueText,
  balanceXLabels,
} from "./account-balance-model";

type AccountBalanceCardProps = {
  /** End-of-month balances, oldest first; at least two. */
  points: NetWorthPoint[];
  /** `YYYY-MM` of the month in progress: its point is "até hoje". */
  currentMonth: string;
  /** "outubro" when the last point is the month in progress. */
  currentMonthName: string;
};

const formatTick = (value: number) => <Masked>{axisMoneyLabel(value)}</Masked>;

/**
 * "Saldo nos últimos 6 meses" (doc 02 §6.7): the account's balance at the end
 * of each month as an area with a scrub, and its table twin.
 */
export function AccountBalanceCard({
  points,
  currentMonth,
  currentMonthName,
}: AccountBalanceCardProps) {
  const [chosen, setChosen] = useState<number | null>(null);
  const last = points.length - 1;
  const selected = chosen !== null && chosen <= last ? chosen : last;
  const values = points.map((point) => point.cents);
  const partial = points.at(-1)?.month === currentMonth;

  return (
    <Card asChild className="flex flex-col gap-3">
      <section aria-labelledby="conta-saldo-6-meses">
        <div className="flex flex-col">
          <h2 id="conta-saldo-6-meses" className="text-headline text-fg">
            Saldo nos últimos 6 meses
          </h2>
          <p className="text-caption text-fg-3">No fim de cada mês</p>
        </div>
        <ChartViewSwitch
          note={partial ? `* ${currentMonthName} até hoje` : undefined}
          chart={
            <SeriesChart
              segments={[{ key: "saldo", values, area: true }]}
              ticks={breakdownTicks(values)}
              formatTick={formatTick}
              xLabels={balanceXLabels(points, currentMonth)}
              summary={balanceSummary(points)}
              hiddenSummary={balanceSummary(points, { hideValues: true })}
              scrub={{
                selected,
                onSelectedChange: setChosen,
                label: "Percorrer o saldo mês a mês",
                valueText: (index) =>
                  balanceValueText(points, index, currentMonth),
                hiddenValueText: (index) =>
                  balanceValueText(points, index, currentMonth, {
                    hideValues: true,
                  }),
              }}
            />
          }
          table={
            <DataTable
              caption="Saldo no fim de cada mês"
              columns={[
                { key: "month", header: "Fim de", align: "start" },
                { key: "balance", header: "Saldo", align: "end" },
              ]}
              rows={points.map((point) => ({
                key: point.month,
                header: balancePointLabel(
                  point.month,
                  point.month === currentMonth,
                ).replace(/^./, (letter) => letter.toUpperCase()),
                cells: [
                  <Money
                    key="v"
                    cents={point.cents}
                    variant="caption"
                    tone="neutral"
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
