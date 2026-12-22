import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { SAVINGS_HREF } from "@/components/planning/savings/model";
import { OpportunityView } from "@/components/planning/savings/opportunity-view";
import { OpportunitySkeleton } from "@/components/planning/savings/skeletons";
import { Button } from "@/components/ui/button";
import { toYearMonth } from "@/lib/finance";
import { requireUser } from "@/server/dal";
import { getUserContext } from "@/server/domain/context";
import { reserveOverview } from "@/server/domain/reserve";
import { savingOpportunity } from "@/server/domain/savings";

export const metadata: Metadata = { title: "Economizar" };

const BACK = { href: SAVINGS_HREF, label: "Economizar" };

export default function OpportunityPage({
  params,
}: PageProps<"/planejar/economizar/[categoryId]">) {
  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<OpportunitySkeleton />}>
        <Opportunity params={params} />
      </Suspense>
    </div>
  );
}

async function Opportunity({
  params,
}: {
  params: PageProps<"/planejar/economizar/[categoryId]">["params"];
}) {
  const user = await requireUser();
  const [{ categoryId }, ctx] = await Promise.all([
    params,
    getUserContext(user.id),
  ]);
  const detail = await savingOpportunity(ctx, categoryId);

  // Unknown, someone else's, a subcategory or an income category.
  if (!detail) {
    return (
      <>
        <PageHeader title="Economizar" back={BACK} />
        <EmptyState
          icon={<SearchX />}
          title="Categoria não encontrada"
          description="Ela pode ter sido removida, ou o link está incompleto."
          action={
            <Button asChild variant="tonal">
              <Link href={SAVINGS_HREF}>Ver Economizar</Link>
            </Button>
          }
        />
      </>
    );
  }
  const reserve = detail.reserve ? (await reserveOverview(ctx)).reserve : null;

  return (
    <>
      <PageHeader title={detail.category.name} back={BACK} />
      <OpportunityView
        // The limit on the control restarts when the category changes.
        key={detail.category.categoryId}
        detail={detail}
        reserveGoal={
          reserve && {
            currentCents: reserve.goal.currentCents,
            targetCents: reserve.goal.targetCents,
            monthlyCents: reserve.goal.monthlyPlanCents,
            monthlyRate: reserve.goal.monthlyRate,
            today: toYearMonth(ctx.today),
          }
        }
      />
    </>
  );
}
