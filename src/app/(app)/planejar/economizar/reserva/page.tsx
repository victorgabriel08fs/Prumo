import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { SAVINGS_HREF } from "@/components/planning/savings/model";
import { ReserveForm } from "@/components/planning/savings/reserve-form";
import { ReserveReminder } from "@/components/planning/savings/reserve-reminder";
import { ReserveView } from "@/components/planning/savings/reserve-view";
import { StackedSkeleton } from "@/components/planning/savings/skeletons";
import { isBenefitType, toYearMonth } from "@/lib/finance";
import { requireUser } from "@/server/dal";
import { getUserContext } from "@/server/domain/context";
import { listGoals } from "@/server/domain/goals";
import { accountsOf } from "@/server/domain/request-reads";
import { reserveOverview } from "@/server/domain/reserve";

export const metadata: Metadata = { title: "Reserva de emergência" };

/** The reserve, or its form (without one, or with `?ajustar=1`). */
export default function ReservaPage({
  searchParams,
}: PageProps<"/planejar/economizar/reserva">) {
  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<StackedSkeleton />}>
        <Reserve searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Reserve({
  searchParams,
}: {
  searchParams: PageProps<"/planejar/economizar/reserva">["searchParams"];
}) {
  const user = await requireUser();
  const [query, ctx] = await Promise.all([
    searchParams,
    getUserContext(user.id),
  ]);
  const [{ reserve, cost, savingCents }, accounts] = await Promise.all([
    reserveOverview(ctx),
    accountsOf(ctx),
  ]);
  // Money kept: never a card's limit nor a benefit.
  const regular = accounts.filter(
    (account) =>
      account.type !== "credit_card" &&
      !isBenefitType(account.type) &&
      !account.archived,
  );
  const adjusting = reserve !== null && query.ajustar === "1";

  if (reserve && !adjusting) {
    return (
      <>
        <PageHeader
          title="Reserva de emergência"
          back={{ href: SAVINGS_HREF, label: "Economizar" }}
        />
        <ReserveView
          reserve={reserve}
          cost={cost}
          savingCents={savingCents}
          sources={regular
            .filter((account) => account.id !== reserve.goal.accountId)
            .map((account) => ({
              id: account.id,
              name: account.name,
              icon: account.icon,
              color: account.color,
              balanceCents: account.balanceCents,
            }))}
          todayIso={ctx.todayIso}
          reminder={
            <Suspense fallback={null}>
              <ReserveReminder userId={user.id} />
            </Suspense>
          }
        />
      </>
    );
  }

  const goals = await listGoals(ctx);
  return (
    <>
      <PageHeader
        title={adjusting ? "Ajustar reserva" : "Criar reserva"}
        back={{ href: SAVINGS_HREF, label: "Economizar" }}
      />
      <ReserveForm
        key={adjusting ? "adjust" : "create"}
        cost={cost}
        savingCents={savingCents}
        goals={goals.map((goal) => ({
          id: goal.id,
          name: goal.name,
          targetCents: goal.targetCents,
          currentCents: goal.currentCents,
          monthlyPlanCents: goal.monthlyPlanCents,
          monthlyRate: goal.monthlyRate,
        }))}
        accounts={regular.map(({ id, name }) => ({ id, name }))}
        current={
          reserve && {
            goalId: reserve.goal.id,
            months: reserve.goal.reserveMonths,
          }
        }
        today={toYearMonth(ctx.today)}
      />
    </>
  );
}
