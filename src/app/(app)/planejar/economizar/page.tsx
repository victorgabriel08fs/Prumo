import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { InstallmentsEndingBlock } from "@/components/dashboard/installments-ending-block";
import { SubscriptionsBlock } from "@/components/dashboard/subscriptions-block";
import { SavingsView } from "@/components/planning/savings/savings-view";
import { SavingsSkeleton } from "@/components/planning/savings/skeletons";
import {
  MAX_QUERY_LENGTH,
  statementHref,
} from "@/components/transactions/statement-params";
import { requireUser } from "@/server/dal";
import {
  getUserContext,
  periodMonthOf,
  resolvePeriod,
} from "@/server/domain/context";
import { installmentsEnding } from "@/server/domain/dashboard";
import { reserveOverview } from "@/server/domain/reserve";
import { savingsOverview } from "@/server/domain/savings";
import { monthlySubscriptions } from "@/server/domain/subscriptions";

export const metadata: Metadata = { title: "Economizar" };

/** Planejar › Economizar (doc 02 §6.22). */
export default function EconomizarPage() {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Economizar"
        back={{ href: "/planejar/orcamentos", label: "Planejar" }}
      />
      <Suspense fallback={<SavingsSkeleton />}>
        <Savings />
      </Suspense>
    </div>
  );
}

async function Savings() {
  const user = await requireUser();
  const ctx = await getUserContext(user.id);
  const [overview, { reserve }, subscriptions, installments] =
    await Promise.all([
      savingsOverview(ctx),
      reserveOverview(ctx),
      monthlySubscriptions(ctx),
      installmentsEnding(ctx),
    ]);
  const currentMonth = resolvePeriod(ctx, null).month;
  const pendingOf = (on: string, accountId: string, description: string) =>
    statementHref(
      {
        month: periodMonthOf(ctx, on),
        day: null,
        accountId,
        categoryId: null,
        tagId: null,
        kind: "expense",
        status: "pending",
        q: description.slice(0, MAX_QUERY_LENGTH),
      },
      currentMonth,
    );

  return (
    <SavingsView
      overview={overview}
      reserve={reserve}
      subscriptions={
        subscriptions.items.length > 0 ? (
          <SubscriptionsBlock
            title="O que se repete todo mês"
            summary={subscriptions}
            today={ctx.todayIso}
            hrefFor={(item) =>
              pendingOf(item.nextOn, item.accountId, item.description)
            }
          />
        ) : null
      }
      installments={
        installments.items.length > 0 ? (
          <InstallmentsEndingBlock
            summary={installments}
            hrefFor={(item) =>
              pendingOf(item.nextOn, item.accountId, item.description)
            }
          />
        ) : null
      }
    />
  );
}
