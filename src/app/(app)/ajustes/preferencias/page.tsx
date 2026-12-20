import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { HomeCustomizeRow } from "@/components/dashboard/customize-sheet";
import { EntryLayoutPreference } from "@/components/settings/entry-layout-preference";
import { TipsPreferences } from "@/components/tips/tips-preferences";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { isoMonth, toYearMonth } from "@/lib/finance";
import { requireUser } from "@/server/dal";
import { getUserContext } from "@/server/domain/context";
import { getEntryLayout, getHomeLayout } from "@/server/domain/preferences";
import { getTipsOff } from "@/server/domain/tips";
import { isFlagEnabled } from "@/server/flags";
import { PreferencesForm } from "./preferences-form";

export const metadata: Metadata = { title: "Preferências" };

export default function PreferenciasPage() {
  return (
    <div className="flex flex-col gap-7">
      <PageHeader
        title="Preferências"
        back={{ href: "/ajustes", label: "Ajustes" }}
      />
      <Suspense fallback={<PreferencesSkeleton />}>
        <Preferences />
      </Suspense>
    </div>
  );
}

async function Preferences() {
  const user = await requireUser();
  const [ctx, tipsOff, entryLayout, homeLayout] = await Promise.all([
    getUserContext(user.id),
    getTipsOff(user.id),
    getEntryLayout(user.id),
    isFlagEnabled("inicio_personalizavel", user.id).then(async (enabled) =>
      enabled
        ? getHomeLayout(user.id, {
            today: (await getUserContext(user.id)).todayIso,
          })
        : null,
    ),
  ]);
  return (
    <>
      <PreferencesForm
        monthStartDay={ctx.monthStartDay}
        currentMonth={isoMonth(toYearMonth(ctx.today))}
        afterAppearance={
          <>
            {homeLayout ? (
              <HomeCustomizeRow
                entries={homeLayout.entries}
                customized={homeLayout.customized}
              />
            ) : null}
            <EntryLayoutPreference initial={entryLayout} />
          </>
        }
      />
      <TipsPreferences initiallyOff={tipsOff} />
    </>
  );
}

function PreferencesSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-7">
      <Skeleton className="h-50 rounded-2xl" />
      <Skeleton className="h-57.5 rounded-2xl" />
      {/* Nova transação: two cards with a drawing, title and description */}
      <Skeleton className="h-64 rounded-2xl" />
      {/* Dicas de uso: 36 + two rows of 64px, 74/75px when the captions wrap */}
      <Skeleton className="h-46.25 rounded-2xl sm:h-41" />
    </LoadingRegion>
  );
}
