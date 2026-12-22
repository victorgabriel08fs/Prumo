import { CalendarClock, CalendarOff, ChartColumn } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { monthName } from "@/components/charts/format";
import { noRecordsCopy } from "@/components/dashboard/block-no-records";
import { firstClosingCopy } from "@/components/reports/closing-model";
import {
  ExpenseItemsCard,
  ExpenseMixCard,
  ExpenseMonthsCard,
} from "@/components/reports/expense-type-view";
import {
  ReportMonthSwitcher,
  ReportMonthSwitcherSkeleton,
} from "@/components/reports/report-month";
import { monthViewHref, parseMonthParam } from "@/components/reports/views";
import { Button } from "@/components/ui/button";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { isBeforeFirstRecord } from "@/lib/reports/coverage";
import { requireUser } from "@/server/dal";
import { getUserContext, periodMonthOf } from "@/server/domain/context";
import { expenseTypeReport } from "@/server/domain/expense-type-report";
import { closingRange } from "@/server/domain/month-closing";
import { firstRecordOn } from "@/server/domain/request-reads";

export const metadata: Metadata = { title: "Relatórios · Fixas e variáveis" };

const PATH = "/relatorios/fixas-variaveis";

export default function FixasVariaveisPage({
  searchParams,
}: PageProps<"/relatorios/fixas-variaveis">) {
  return (
    <Suspense fallback={<ExpenseTypeSkeleton />}>
      <ExpenseTypes searchParams={searchParams} />
    </Suspense>
  );
}

async function ExpenseTypes({
  searchParams,
}: {
  searchParams: PageProps<"/relatorios/fixas-variaveis">["searchParams"];
}) {
  const user = await requireUser();
  const ctx = await getUserContext(user.id);
  const month = parseMonthParam((await searchParams).mes);
  const { range, lastClosed, current } = closingRange(ctx, month);
  const [first, report] = await Promise.all([
    firstRecordOn(ctx),
    expenseTypeReport(ctx, month),
  ]);

  // No month has closed with records yet: nothing to switch between.
  if (!first || first >= current.start) {
    return (
      <EmptyState
        icon={<CalendarClock />}
        title="O primeiro mês ainda não fechou"
        description={firstClosingCopy(current.end, current.month)}
        action={
          <Button asChild variant="tonal">
            <Link href="/relatorios/fluxo">
              Ver o Fluxo de {monthName(current.month)}
            </Link>
          </Button>
        }
      />
    );
  }

  const switcher = (
    <ReportMonthSwitcher
      path={PATH}
      month={range.month}
      currentMonth={lastClosed.month}
      maxMonth={lastClosed.month}
      currentLabel="Ver o último mês fechado"
      start={range.start}
      end={range.end}
      showRange={ctx.monthStartDay !== 1}
    />
  );

  if (isBeforeFirstRecord(range.end, first)) {
    const firstMonth = periodMonthOf(ctx, first);
    const copy = noRecordsCopy(range.month, firstMonth);
    return (
      <>
        {switcher}
        <EmptyState
          icon={<CalendarOff />}
          title={copy.title}
          description={copy.description}
          action={
            <Button asChild variant="tonal">
              <Link href={monthViewHref(PATH, firstMonth, lastClosed.month)}>
                {copy.actionLabel}
              </Link>
            </Button>
          }
        />
      </>
    );
  }

  if (Object.values(report.items).every((list) => list.length === 0)) {
    return (
      <>
        {switcher}
        <EmptyState
          icon={<ChartColumn />}
          title={`Nada pago em ${monthName(report.month)}`}
          description="Quando houver despesas pagas, a divisão entre fixas, parcelas e variáveis aparece aqui."
        />
      </>
    );
  }

  return (
    <>
      {switcher}
      <ExpenseMixCard month={report.month} mix={report.mix} />
      <ExpenseMonthsCard months={report.months} />
      <ExpenseItemsCard
        // Another month starts over on the first tab.
        key={report.month}
        month={report.month}
        currentMonth={current.month}
        items={report.items}
      />
      <p className="text-caption text-fg-3">
        O que se repete conta como fixa e o resto, como variável. Se algo
        estiver no lugar errado, toque no lançamento e troque.
      </p>
    </>
  );
}

function ExpenseTypeSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-4">
      <ReportMonthSwitcherSkeleton />
      {/* Total, bar and three lines. */}
      <Skeleton className="h-52 rounded-card" />
      {/* Legend, columns, table button and the sentence. */}
      <Skeleton className="h-92 rounded-card" />
      <Skeleton className="h-96 rounded-card" />
    </LoadingRegion>
  );
}
