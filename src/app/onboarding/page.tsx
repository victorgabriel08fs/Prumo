import type { Metadata } from "next";
import { Suspense } from "react";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/dal";
import { listAccounts } from "@/server/domain/accounts";
import { listCategories } from "@/server/domain/categories";
import { getUserContext } from "@/server/domain/context";

export const metadata: Metadata = { title: "Primeiros passos" };

/**
 * Onboarding in 4 steps (doc 02 §6.2): welcome, first account, categories and
 * the start day of the financial month, then a summary. Reached after the first access and
 * from the Início while there is no account; "Pular" goes to the Início.
 */
export default function OnboardingPage() {
  return (
    <Suspense fallback={<OnboardingSkeleton />}>
      <Onboarding />
    </Suspense>
  );
}

async function Onboarding() {
  const user = await requireUser();
  const [ctx, accounts, categories] = await Promise.all([
    getUserContext(user.id),
    listAccounts(user.id),
    listCategories(user.id),
  ]);
  return (
    <OnboardingFlow
      firstName={user.name.split(" ")[0] ?? user.name}
      accountCount={accounts.length}
      monthStartDay={ctx.monthStartDay}
      currentMonth={ctx.todayIso.slice(0, 7)}
      categories={categories
        .filter((category) => category.parentId === null)
        .map(({ id, name, kind, icon, color }) => ({
          id,
          name,
          kind,
          icon,
          color,
        }))}
    />
  );
}

function OnboardingSkeleton() {
  return (
    <LoadingRegion className="flex flex-1 flex-col gap-5 lg:grid lg:min-h-[min(40rem,calc(100dvh-3rem))] lg:flex-none lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:grid-rows-[auto_1fr_auto] lg:gap-x-12">
      <div className="flex h-11 items-center justify-center lg:col-start-2 lg:row-start-1">
        <Skeleton className="h-1.5 w-16 rounded-full" />
      </div>
      <Skeleton className="min-h-[clamp(12.5rem,34svh,17.5rem)] rounded-sheet max-lg:flex-1 lg:col-start-1 lg:row-span-3 lg:row-start-1 max-lg:[@media(max-height:479px)]:hidden" />
      <div className="flex flex-col gap-5 lg:col-start-2 lg:row-start-2 lg:self-center">
        <Skeleton className="h-22 w-4/5 rounded-chip" />
        <Skeleton className="h-44 rounded-card" />
      </div>
      <Skeleton className="mt-auto h-13 rounded-control lg:col-start-2 lg:row-start-3" />
    </LoadingRegion>
  );
}
