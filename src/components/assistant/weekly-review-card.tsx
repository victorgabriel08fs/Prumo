"use client";

import { ChevronRight } from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import Link from "next/link";
import { LineChart } from "@/components/charts/line-chart";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatMoodAverage } from "@/lib/mood/levels";
import { MOOD_LINE_MIN_DAYS, moodLineSummary } from "@/lib/mood/series";
import {
  currentWeekStart,
  shiftWeek,
  weeklyCardState,
} from "@/lib/weekly-review/week";
import {
  CHECK_DRAW_MS,
  EASE_ENTER,
  INSIGHT_ENTER_MS,
  INSIGHT_RISE_PX,
  REDUCED_FADE_MS,
} from "./motion";
import { FocusLabel, FocusText } from "./week-focus-current";

/** "Nesta semana: 4 de 9 hábitos · humor médio 3,8", leaving out what has no data. */
export function weekGlanceLabel(glance: {
  habitsDone: number;
  habitsTarget: number;
  moodAverage: number | null;
}): string | null {
  const parts: string[] = [];
  if (glance.habitsTarget > 0) {
    parts.push(
      `${glance.habitsDone} de ${glance.habitsTarget} ${glance.habitsTarget === 1 ? "hábito" : "hábitos"}`,
    );
  }
  if (glance.moodAverage !== null) {
    parts.push(`humor médio ${formatMoodAverage(glance.moodAverage)}`);
  }
  return parts.length > 0 ? `Nesta semana: ${parts.join(" · ")}` : null;
}

/**
 * "Sua semana" on top of the Resumo: this week's focus (a sentence the
 * person picked to be reminded of) and, by the day, the way into the weekly
 * review: on the weekend to look back and pick the next focus, on Monday to
 * look at last week, during the week to pick one.
 */
export function WeeklyReviewCard({
  today,
  focus,
  nextFocus,
  glance,
  moodSeries,
}: {
  today: string;
  focus: string | null;
  nextFocus: string | null;
  glance: {
    habitsDone: number;
    habitsTarget: number;
    moodAverage: number | null;
  };
  /** The mood of each of the last 14 days, oldest first (`moodDaySeries`). */
  moodSeries: (number | null)[];
}) {
  const reduce = useReducedMotion() === true;
  const state = weeklyCardState({
    todayIso: today,
    hasCurrentFocus: focus !== null,
    hasNextFocus: nextFocus !== null,
  });
  const line = weekGlanceLabel(glance);
  const moodDays = moodSeries.filter((level) => level !== null).length;
  const lastWeek = shiftWeek(currentWeekStart(today), -1);
  const rise = {
    initial: { opacity: 0, y: INSIGHT_RISE_PX },
    animate: { opacity: 1, y: 0 },
    transition: reduce
      ? { duration: REDUCED_FADE_MS / 1000, y: { duration: 0 } }
      : { duration: INSIGHT_ENTER_MS / 1000, ease: EASE_ENTER },
  };
  return (
    <Card
      role="region"
      aria-labelledby="sua-semana"
      className="flex flex-col gap-3 lg:col-span-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 id="sua-semana" className="text-headline text-fg">
          Sua semana
        </h2>
        <Link
          href="/assistente/semana"
          className="-mr-2 inline-flex min-h-11 items-center gap-0.5 rounded-full px-2 text-callout font-semibold text-primary"
        >
          Ver revisão
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      {focus ? (
        <div className="flex flex-col gap-2">
          <FocusLabel>Seu foco nesta semana</FocusLabel>
          <FocusText>{focus}</FocusText>
        </div>
      ) : null}
      {state === "review_weekend" ? (
        <m.div className="flex flex-col gap-3" {...rise}>
          <p className="text-body text-pretty text-fg">
            A semana está acabando. Veja como foi e escolha um foco para a
            próxima.
          </p>
          <Button asChild variant="secondary" className="self-start">
            <Link href="/assistente/semana">Revisar a semana</Link>
          </Button>
        </m.div>
      ) : state === "next_set" ? (
        <div className="flex items-center gap-2">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5 shrink-0 text-primary"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <m.path
              d="M5 12.5l4.5 4.5L19 7.5"
              initial={{ pathLength: reduce ? 1 : 0 }}
              animate={{ pathLength: 1 }}
              transition={{
                duration: (reduce ? 0 : CHECK_DRAW_MS) / 1000,
                ease: EASE_ENTER,
              }}
            />
          </svg>
          <p className="text-body text-fg">Foco da próxima semana escolhido.</p>
        </div>
      ) : state === "review_last_week" ? (
        <m.div className="flex flex-col gap-3" {...rise}>
          <p className="text-body text-pretty text-fg">
            Comece olhando como foi a semana passada.
          </p>
          <Button asChild variant="secondary" className="self-start">
            <Link href={`/assistente/semana?semana=${lastWeek}`}>
              Revisar a semana passada
            </Link>
          </Button>
        </m.div>
      ) : state === "choose_focus" ? (
        <m.div className="flex flex-col gap-3" {...rise}>
          <p className="text-body text-fg">Sem foco para esta semana.</p>
          <Button asChild variant="secondary" className="self-start">
            <Link href="/assistente/semana#foco-da-semana">Escolher foco</Link>
          </Button>
        </m.div>
      ) : null}
      {moodDays >= MOOD_LINE_MIN_DAYS ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-callout font-semibold text-fg-2">
            Humor nos últimos 14 dias
          </h3>
          <LineChart
            values={moodSeries}
            ticks={{ min: 1, max: 5, step: 2, values: [1, 3, 5] }}
            formatTick={(value) => String(value)}
            labels={[]}
            xLabels={[
              { position: 0, label: "há 14 dias" },
              { position: 1, label: "hoje" },
            ]}
            summary={moodLineSummary(moodSeries)}
            plotClassName="h-16"
          />
        </div>
      ) : null}
      {line ? <p className="text-caption text-fg-2">{line}</p> : null}
    </Card>
  );
}
