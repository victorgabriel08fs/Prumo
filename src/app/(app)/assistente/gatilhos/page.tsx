import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { SectionHeader } from "@/components/app/section-header";
import { ImpulseDaypartsCard } from "@/components/assistant/impulse-dayparts-card";
import { ImpulsePatternsCard } from "@/components/assistant/impulse-patterns-card";
import { ImpulseRecentList } from "@/components/assistant/impulse-recent-list";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import {
  IMPULSE_INTRO,
  IMPULSE_RECENT_TEXT,
  IMPULSE_RECENT_TITLE,
  IMPULSE_TITLE,
} from "@/lib/impulse/copy";
import { requireAssistant } from "@/server/assistant-gate";
import { getUserContext } from "@/server/domain/context";
import { impulseOverview } from "@/server/domain/impulse";

// Static: the title reaches the browser's history and third-party analytics.
export const metadata: Metadata = { title: IMPULSE_TITLE };

/**
 * Quando você gasta of the Assistente (behind assistente_pessoal and its
 * consent): when the small expenses of the last 90 days tend to show up and
 * the last 30 days of those late at night or in a streak, each one with an
 * optional "Foi impulso" / "Não foi".
 */
export default function GatilhosPage() {
  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<ImpulseSkeleton />}>
        <Impulse />
      </Suspense>
    </div>
  );
}

async function Impulse() {
  const user = await requireAssistant();
  const ctx = await getUserContext(user.id);
  const overview = await impulseOverview(ctx);
  return (
    <>
      <PageHeader
        title={IMPULSE_TITLE}
        back={{ href: "/assistente/humor", label: "Humor" }}
      />
      <p className="text-body text-pretty text-fg-2">{IMPULSE_INTRO}</p>
      <ImpulsePatternsCard
        patterns={overview.patterns}
        limitCents={overview.limitCents}
      />
      {overview.enough ? (
        <ImpulseDaypartsCard dayparts={overview.dayparts} />
      ) : null}
      <section aria-labelledby="gatilhos-dias" className="mt-3">
        <SectionHeader
          id="gatilhos-dias"
          title={IMPULSE_RECENT_TITLE}
          className="mb-1"
        />
        <p className="mb-3 text-callout text-pretty text-fg-2">
          {IMPULSE_RECENT_TEXT}
        </p>
        <ImpulseRecentList
          items={overview.recent}
          markedImpulse={overview.markedImpulse}
          labelledBy="gatilhos-dias"
        />
      </section>
    </>
  );
}

/** Header, the intro, the patterns and the first rows (§5.17). */
function ImpulseSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-4">
      <div className="flex flex-col pt-[env(safe-area-inset-top)]">
        <div className="flex h-13 items-center">
          <Skeleton className="h-6 w-20 rounded-chip" />
        </div>
        <Skeleton className="h-8.5 w-56 rounded-chip" />
      </div>
      <Skeleton className="h-10 rounded-chip" />
      <Skeleton className="h-56 rounded-card" />
      <Skeleton className="h-96 rounded-card" />
      <Skeleton className="h-86 rounded-2xl" />
    </LoadingRegion>
  );
}
