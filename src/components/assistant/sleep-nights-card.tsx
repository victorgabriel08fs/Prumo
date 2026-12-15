import { ChartViewSwitch } from "@/components/charts/chart-view-switch";
import { DataTable } from "@/components/charts/data-table";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { weekdayDateLabel } from "@/lib/format/date";
import {
  ENERGY_LABELS,
  formatSleepDuration,
  SLEEP_QUALITY_LABELS,
} from "@/lib/sleep/rules";
import type { SleepHistoryDay } from "@/server/domain/sleep";
import { SleepNightsChart } from "./sleep-nights-chart";

/** "Hoje", "Ontem", otherwise "dom 13/12": one short line in the table. */
function tableDayLabel(day: string, today: string, yesterday: string) {
  if (day === today) return "Hoje";
  if (day === yesterday) return "Ontem";
  const [, month = "", date = ""] = day.split("-");
  return `${weekdayDateLabel(day).split(",")[0]} ${Number(date)}/${month}`;
}

/** "Horas por noite": the last 30 days as columns, with its table twin. */
export function SleepNightsCard({
  days,
  todayIso,
}: {
  /** Today first (sleepHistory). */
  days: SleepHistoryDay[];
  todayIso: string;
}) {
  const yesterday = days[1]?.day ?? "";
  return (
    <Card
      role="region"
      aria-labelledby="sono-grafico"
      className="flex flex-col"
    >
      <CardHeader className="mb-1 flex-col items-start gap-0">
        <CardTitle id="sono-grafico">Horas por noite</CardTitle>
        <p className="text-caption text-fg-3">Últimos 30 dias</p>
      </CardHeader>
      <ChartViewSwitch
        note="Tracejado: 7h por noite."
        chart={<SleepNightsChart days={days} todayIso={todayIso} />}
        table={
          <DataTable
            caption="Horas de sono por noite nos últimos 30 dias"
            regionLabel="Tabela das noites"
            maxHeightClassName="max-h-80"
            compact
            columns={[
              { key: "day", header: "Dia" },
              { key: "sleep", header: "Sono", align: "end" },
              { key: "quality", header: "Qualidade", align: "end" },
              { key: "energy", header: "Energia", align: "end" },
            ]}
            rows={days.map((item) => ({
              key: item.day,
              header: tableDayLabel(item.day, todayIso, yesterday),
              cells: item.entry
                ? [
                    formatSleepDuration(item.entry.minutes),
                    SLEEP_QUALITY_LABELS[item.entry.quality],
                    ENERGY_LABELS[item.entry.energy],
                  ]
                : [
                    <>
                      <span aria-hidden="true">–</span>
                      <span className="sr-only">Sem registro</span>
                    </>,
                    "–",
                    "–",
                  ],
            }))}
          />
        }
      />
    </Card>
  );
}
