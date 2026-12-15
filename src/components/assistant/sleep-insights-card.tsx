"use client";

import {
  BatteryMedium,
  BedDouble,
  CalendarDays,
  Minus,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import {
  SLEEP_REGULARITY_MIN_NIGHTS,
  SLEEP_STATS_MIN_NIGHTS,
  type SleepAnalysis,
  sleepRegularity,
} from "@/lib/sleep/analysis";
import {
  SLEEP_INSIGHTS_FEW,
  SLEEP_INSIGHTS_FOOTNOTE,
  SLEEP_INSIGHTS_TITLE,
  SLEEP_REGULARITY_LABELS,
  sleepComparisonPhrase,
  sleepEnergyPhrase,
  sleepQualityPhrase,
  sleepWeekdayPhrase,
} from "@/lib/sleep/analysis-copy";
import { formatSleepAverage } from "@/lib/sleep/rules";
import { PatternGlyph } from "./pattern-item";

/**
 * "Como você tem dormido": the mean, the nights of 7h or more and the
 * regularity of the last 30 days, then the sentences that the records
 * support (comparison, weekday, energy, quality). Each one shows only when
 * its own minimum of nights is met.
 */
export function SleepInsightsCard({ analysis }: { analysis: SleepAnalysis }) {
  const { month } = analysis;
  const few = month.nights < SLEEP_STATS_MIN_NIGHTS;
  const regularity =
    month.sdMinutes !== null && month.nights >= SLEEP_REGULARITY_MIN_NIGHTS
      ? {
          label: SLEEP_REGULARITY_LABELS[sleepRegularity(month.sdMinutes)],
          detail: `± ${Math.round(month.sdMinutes / 5) * 5} min`,
        }
      : null;
  const tiles = [
    {
      label: "Média",
      value:
        month.averageMinutes === null
          ? "–"
          : formatSleepAverage(month.averageMinutes),
      caption: "por noite",
    },
    {
      label: "7h ou mais",
      value: `${month.enoughNights} de ${month.nights}`,
      caption: "noites",
    },
    {
      label: "Constância",
      value: regularity?.label ?? "–",
      caption: regularity?.detail,
    },
  ];
  const sentences = [
    analysis.comparison
      ? {
          key: "comparison",
          icon:
            analysis.comparison.direction === "more"
              ? TrendingUp
              : analysis.comparison.direction === "less"
                ? TrendingDown
                : Minus,
          text: sleepComparisonPhrase(analysis.comparison),
        }
      : null,
    analysis.weekday
      ? {
          key: "weekday",
          icon: CalendarDays,
          text: sleepWeekdayPhrase(analysis.weekday),
        }
      : null,
    analysis.energy
      ? {
          key: "energy",
          icon: BatteryMedium,
          text: sleepEnergyPhrase(analysis.energy),
        }
      : null,
    analysis.quality
      ? {
          key: "quality",
          icon: BedDouble,
          text: sleepQualityPhrase(analysis.quality),
        }
      : null,
  ].filter((item) => item !== null);
  return (
    <Card
      role="region"
      aria-labelledby="sono-analises"
      className="flex flex-col gap-3"
    >
      <CardHeader className="mb-0 flex-col items-start gap-0">
        <CardTitle id="sono-analises">{SLEEP_INSIGHTS_TITLE}</CardTitle>
        <p className="text-caption text-fg-3">Últimos 30 dias</p>
      </CardHeader>
      {few ? (
        <p className="text-callout text-pretty text-fg-2">
          {SLEEP_INSIGHTS_FEW}
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-2 max-[22rem]:grid-cols-1">
            {tiles.map((tile) => (
              <div
                key={tile.label}
                className="flex min-w-0 flex-col gap-0.5 rounded-control bg-surface-2 px-3 py-2.5"
              >
                <dt
                  className="text-caption text-fg-2 [overflow-wrap:anywhere] hyphens-auto"
                  lang="pt-BR"
                >
                  {tile.label}
                </dt>
                <dd className="text-callout font-semibold text-balance text-fg tabular-nums [overflow-wrap:anywhere]">
                  {tile.value}
                  {tile.caption ? (
                    <span className="block text-caption font-medium text-fg-3">
                      {tile.caption}
                    </span>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
          {sentences.length > 0 ? (
            <ul className="flex flex-col [&>li+li]:border-t [&>li+li]:border-border">
              {sentences.map((item) => (
                <li key={item.key} className="flex items-start gap-3 py-3">
                  <PatternGlyph icon={item.icon} />
                  <p className="min-w-0 flex-1 text-body text-pretty text-fg-2">
                    {item.text}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-caption text-pretty text-fg-3">
            {SLEEP_INSIGHTS_FOOTNOTE}
          </p>
        </>
      )}
    </Card>
  );
}
