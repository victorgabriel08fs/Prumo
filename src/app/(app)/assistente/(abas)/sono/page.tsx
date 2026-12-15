import type { Metadata } from "next";
import { Suspense } from "react";
import { SectionHeader } from "@/components/app/section-header";
import { SleepGlance } from "@/components/assistant/sleep-glance";
import { SleepHistory } from "@/components/assistant/sleep-history";
import { SleepInsightsCard } from "@/components/assistant/sleep-insights-card";
import { SleepNightsCard } from "@/components/assistant/sleep-nights-card";
import { SleepPatternsCard } from "@/components/assistant/sleep-patterns-card";
import { SleepTodayCard } from "@/components/assistant/sleep-today-card";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { sleepBalancePhrase } from "@/lib/sleep/analysis-copy";
import { requireAssistant } from "@/server/assistant-gate";
import { getUserContext } from "@/server/domain/context";
import {
  getSleepEntry,
  lastSleepMinutes,
  sleepOverviewOf,
} from "@/server/domain/sleep";
import { sleepPatternsOf } from "@/server/domain/sleep-patterns";

// Static: the title reaches the browser's history and third-party analytics.
export const metadata: Metadata = { title: "Sono" };

/**
 * Sono tab of the Assistente (behind assistente_pessoal and its consent):
 * today's night, the hours per night of the last 30 days, the analyses, the
 * last 7 days, the patterns with the mood and the spending over 90 days and
 * the 30 days listed, each one editable.
 */
export default function SonoPage() {
  return (
    <div className="flex flex-col gap-7">
      <Suspense fallback={<SleepSkeleton />}>
        <Sleep />
      </Suspense>
    </div>
  );
}

async function Sleep() {
  const user = await requireAssistant();
  const ctx = await getUserContext(user.id);
  const [today, defaultMinutes, overview, patterns] = await Promise.all([
    getSleepEntry(ctx, ctx.todayIso),
    lastSleepMinutes(ctx),
    sleepOverviewOf(ctx),
    sleepPatternsOf(ctx),
  ]);
  const { analysis, glance, history, month } = overview;
  return (
    <>
      <h2 className="sr-only">Sono</h2>
      <SleepTodayCard
        day={ctx.todayIso}
        entry={today}
        defaultMinutes={defaultMinutes}
      />
      {month.nights > 0 ? (
        <>
          <SleepNightsCard days={history} todayIso={ctx.todayIso} />
          <SleepInsightsCard analysis={analysis} />
        </>
      ) : null}
      {glance.recorded > 0 ? (
        <section aria-labelledby="sono-semana">
          <SectionHeader id="sono-semana" title="Últimos 7 dias" />
          <div className="flex flex-col gap-3">
            <SleepGlance glance={glance} />
            {analysis.week ? (
              <p className="text-callout text-pretty text-fg-2">
                {sleepBalancePhrase(analysis.week)}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}
      {patterns.nights > 0 ? (
        <SleepPatternsCard patterns={patterns.patterns} />
      ) : null}
      <section aria-labelledby="sono-dias">
        <SectionHeader id="sono-dias" title="Últimos 30 dias" />
        <SleepHistory
          days={history}
          labelledBy="sono-dias"
          defaultMinutes={defaultMinutes}
        />
      </section>
    </>
  );
}

/** The form, the chart, the analyses, the tiles and the first days (§5.17). */
function SleepSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-7">
      <Skeleton className="h-80 rounded-card" />
      <Skeleton className="h-72 rounded-card" />
      <Skeleton className="h-56 rounded-card" />
      <Skeleton className="h-24 rounded-card" />
      <Skeleton className="h-90 rounded-2xl" />
    </LoadingRegion>
  );
}
