import { Smile } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { SectionHeader } from "@/components/app/section-header";
import { ImpulseSummaryCard } from "@/components/assistant/impulse-summary-card";
import { MoodHistory } from "@/components/assistant/mood-history";
import { MoodSpendingCard } from "@/components/assistant/mood-spending-card";
import { PatternsCard } from "@/components/assistant/patterns-card";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { requireAssistant } from "@/server/assistant-gate";
import { getUserContext } from "@/server/domain/context";
import { impulsePatternsOf } from "@/server/domain/impulse";
import { moodHistory, moodSpendingInsight } from "@/server/domain/mood";
import { moodPatternsOf } from "@/server/domain/mood-patterns";

export const metadata: Metadata = { title: "Humor" };

/**
 * Humor (doc 02 §6.21): spending per mood over 90 days, the patterns of the
 * mood with money, when the small expenses show up (/assistente/gatilhos)
 * and the last 30 days, each one editable. Sleep has its own tab
 * (/assistente/sono). Behind assistente_pessoal.
 */
export default function HumorPage() {
  return (
    <div className="flex flex-col gap-7">
      <Suspense fallback={<HumorSkeleton />}>
        <Humor />
      </Suspense>
    </div>
  );
}

async function Humor() {
  const user = await requireAssistant();
  const ctx = await getUserContext(user.id);
  const [days, insight, patterns, impulse] = await Promise.all([
    moodHistory(ctx),
    moodSpendingInsight(ctx),
    moodPatternsOf(ctx),
    impulsePatternsOf(ctx),
  ]);
  const recorded = insight.levels.some((row) => row.days > 0);
  return (
    <>
      <h2 className="sr-only">Humor</h2>
      {recorded ? (
        <MoodSpendingCard insight={insight} full />
      ) : (
        <EmptyState
          className="rounded-2xl bg-surface shadow-card"
          icon={<Smile />}
          title="Como você tem se sentido?"
          description="Registre o humor todo dia. Com alguns dias, mostramos se ele mexe nos seus gastos."
        />
      )}
      {recorded ? (
        <section id="padroes" className="scroll-mt-28">
          <PatternsCard patterns={patterns.patterns} full />
        </section>
      ) : null}
      <ImpulseSummaryCard patterns={impulse.patterns} />
      <section aria-labelledby="humor-dias">
        <SectionHeader id="humor-dias" title="Últimos 30 dias" />
        <MoodHistory days={days} labelledBy="humor-dias" />
      </section>
    </>
  );
}

/** The spending card and the first days (§5.17). */
function HumorSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-7">
      <Skeleton className="h-96 rounded-card" />
      <Skeleton className="h-48 rounded-card" />
      <Skeleton className="h-40 rounded-card" />
      <Skeleton className="h-32 rounded-card" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-32 rounded-badge" />
        <Skeleton className="h-90 rounded-2xl" />
      </div>
    </LoadingRegion>
  );
}
