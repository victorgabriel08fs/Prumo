"use client";

import { ArrowLeftRight, Gauge } from "lucide-react";
import { useState } from "react";
import { ChartViewSwitch } from "@/components/charts/chart-view-switch";
import { DataTable } from "@/components/charts/data-table";
import { niceTicks } from "@/components/charts/scale";
import { SeriesChart } from "@/components/charts/series-chart";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { shortDateLabel } from "@/lib/format/date";
import { formatKm } from "@/lib/format/fuel";
import {
  formatPrecision,
  precisionSummary,
  precisionValueText,
  type RangeView,
  type ReadingPrecisionPoint,
} from "./model";

// Percent, 0 to 100 (precision never goes above it): 0, 25, 50, 75, 100.
const PRECISION_TICKS = niceTicks(0, 100, 4);

/**
 * "Precisão da autonomia" (doc 02 §6.21): how far the dashboard's range was
 * from what a full tank gave. Neutral text: being off is information, not a
 * fault of the person.
 */
export function RangeAccuracyCard({
  range,
  lastReadingLine,
  precision = [],
  onEditVehicle,
  onCompare,
}: {
  range: RangeView;
  /** "Última leitura: …", once one was saved in "Comparar autonomia". */
  lastReadingLine: string | null;
  /** Precision of each saved reading, by odometer; the chart needs two. */
  precision?: readonly ReadingPrecisionPoint[];
  onEditVehicle: () => void;
  onCompare: () => void;
}) {
  const [chosen, setChosen] = useState<number | null>(null);
  const last = precision.length - 1;
  const selected = chosen !== null && chosen <= last ? chosen : last;
  const chosenPoint = precision[selected];
  const summary = precisionSummary(precision);

  return (
    <Card className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-headline text-fg">
        <Gauge aria-hidden="true" className="size-5 text-fg-2" />
        Precisão da autonomia
      </h2>
      {range.kind === "readings" ? (
        <>
          <p className="text-body text-fg">{range.sentence}</p>
          <p className="text-caption text-fg-3">{range.detail}</p>
        </>
      ) : range.kind === "no_tank" ? (
        <>
          <p className="text-body text-fg-2">
            Informe a capacidade do tanque para comparar com a autonomia do
            painel.
          </p>
          <div>
            <Button variant="tonal" size="sm" onClick={onEditVehicle}>
              Editar veículo
            </Button>
          </div>
        </>
      ) : (
        <p className="text-body text-fg-2">
          Ao encher o tanque, anote a autonomia que o painel mostra. A gente
          compara com o que o carro rodou.
        </p>
      )}
      {precision.length >= 2 ? (
        <section
          aria-labelledby="veiculo-precisao"
          className="mt-1 flex flex-col gap-2"
        >
          <h3
            id="veiculo-precisao"
            className="text-caption font-semibold text-fg-2"
          >
            Precisão a cada leitura
          </h3>
          {chosenPoint ? (
            <p
              aria-live="polite"
              className="rounded-chip bg-surface-2/70 px-3 py-2.5 text-caption font-semibold text-fg-2 tabular-nums"
            >
              {precisionValueText(chosenPoint)}
            </p>
          ) : null}
          <ChartViewSwitch
            chart={
              <SeriesChart
                segments={[
                  {
                    key: "precisao",
                    values: precision.map((point) => point.precision * 100),
                  },
                ]}
                ticks={PRECISION_TICKS}
                formatTick={(value) => `${value}%`}
                xLabels={precisionXLabels(precision)}
                summary={summary}
                hiddenSummary={summary}
                scrub={{
                  selected,
                  onSelectedChange: setChosen,
                  label: "Percorrer a precisão leitura a leitura",
                  valueText: (index) => {
                    const point = precision[index];
                    return point ? precisionValueText(point) : "";
                  },
                  hiddenValueText: (index) => {
                    const point = precision[index];
                    return point ? precisionValueText(point) : "";
                  },
                }}
              />
            }
            table={
              <DataTable
                caption="Precisão do computador de bordo a cada leitura"
                columns={[
                  { key: "reading", header: "Leitura", align: "start" },
                  { key: "odometer", header: "Odômetro", align: "end" },
                  { key: "precision", header: "Precisão", align: "end" },
                ]}
                rows={precision.map((point) => ({
                  key: point.id,
                  header: shortDateLabel(point.occurredOn),
                  cells: [
                    formatKm(point.odometerKm),
                    formatPrecision(point.precision),
                  ],
                  strongLast: true,
                }))}
              />
            }
          />
        </section>
      ) : null}
      {lastReadingLine ? (
        <p className="text-caption text-fg-3 tabular-nums">{lastReadingLine}</p>
      ) : null}
      <div>
        <Button variant="secondary" size="sm" onClick={onCompare}>
          <ArrowLeftRight aria-hidden="true" />
          Comparar agora
        </Button>
      </div>
    </Card>
  );
}

/**
 * At most three labels on the x axis (first, middle and last reading) so they
 * never overlap at 360 px; by odometer when those readings share a day.
 */
function precisionXLabels(
  precision: readonly ReadingPrecisionPoint[],
): { position: number; label: string }[] {
  const last = precision.length - 1;
  const indexes =
    precision.length <= 4
      ? precision.map((_, index) => index)
      : [0, Math.round(last / 2), last];
  const dates = indexes.map((index) =>
    shortDateLabel(precision[index]?.occurredOn ?? ""),
  );
  const byDate = new Set(dates).size === dates.length;
  return indexes.map((index, i) => ({
    position: last === 0 ? 0 : index / last,
    label: byDate
      ? (dates[i] ?? "")
      : formatKm(precision[index]?.odometerKm ?? 0),
  }));
}
