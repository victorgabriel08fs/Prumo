import Link from "next/link";
import { monthName } from "@/components/charts/format";
import { Meter, StatusLabel } from "@/components/finance/meter";
import { Money } from "@/components/money/money";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatBRL } from "@/lib/format/money";
import type { BudgetItem } from "@/server/domain/budgets";
import type { ReserveDetail } from "@/server/domain/reserve";
import type { AppliedLimit } from "@/server/domain/savings";
import { RESERVE_HREF, SAVINGS_HREF } from "./model";
import { ReserveMeter } from "./reserve-meter";

type SavingsBlockProps = {
  reserve: ReserveDetail | null;
  /** The total of the opportunities, per month. */
  totalCents: number;
  /** The applied limit of this month closest to overflowing. */
  limit: { limit: AppliedLimit; budget: BudgetItem } | null;
};

/** Economizar on the Início (doc 02 §6.3): always from today. */
export function SavingsBlock({
  reserve,
  totalCents,
  limit,
}: SavingsBlockProps) {
  const savedCents = reserve?.contributions.at(-1)?.cents ?? 0;
  return (
    <Card asChild className="flex flex-col gap-3">
      <section aria-labelledby="inicio-economizar">
        <div className="flex min-h-6 items-center justify-between gap-3">
          <h2 id="inicio-economizar" className="text-headline text-fg">
            Economizar
          </h2>
          <Link
            href={SAVINGS_HREF}
            className="-my-2.5 -mr-2 inline-flex h-11 items-center rounded-control px-2 text-callout font-semibold text-primary hover:bg-primary-soft/60"
          >
            Ver<span className="sr-only"> Economizar</span>
          </Link>
        </div>
        {reserve ? (
          <ReserveMeter
            savedCents={reserve.goal.currentCents}
            targetCents={reserve.goal.targetCents}
            months={reserve.goal.reserveMonths}
            monthsCovered={reserve.monthsCovered}
          />
        ) : (
          <>
            <p className="text-body text-fg-2">
              {totalCents > 0 ? (
                <>
                  Dá para guardar mais{" "}
                  <Money cents={totalCents} tone="neutral" /> por mês. Que tal
                  uma reserva de emergência?
                </>
              ) : (
                "Monte uma reserva de emergência para os imprevistos."
              )}
            </p>
            <Button asChild variant="tonal" size="sm" className="self-start">
              <Link href={RESERVE_HREF}>Criar reserva</Link>
            </Button>
          </>
        )}
        {limit ? <Limit {...limit} /> : null}
        {savedCents > 0 ? (
          <p className="text-caption text-fg-2">
            Você já guardou{" "}
            <Money cents={savedCents} variant="caption" tone="neutral" /> este
            mês.
          </p>
        ) : null}
      </section>
    </Card>
  );
}

function Limit({ limit, budget }: { limit: AppliedLimit; budget: BudgetItem }) {
  const { pace, spentCents, scheduledCents, budgetCents } = budget;
  return (
    <div className="flex flex-col gap-1.5 border-t border-border pt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="min-w-0 text-callout font-semibold break-words text-fg">
          {limit.name} em {monthName(limit.month)}
        </p>
        <StatusLabel status={pace.status} />
      </div>
      <p className="text-caption text-fg-2">
        <Money cents={spentCents} variant="caption" tone="neutral" /> de{" "}
        <Money cents={budgetCents} variant="caption" tone="neutral" />
      </p>
      <div data-privacy-value="">
        <Meter
          value={spentCents}
          scheduled={scheduledCents}
          max={budgetCents}
          pace={pace.elapsedRatio}
          status={pace.status}
          label={limit.name}
          valueText={`${formatBRL(spentCents)} de ${formatBRL(budgetCents)}`}
        />
      </div>
      {pace.projectedCents !== null ? (
        <p className="text-caption text-fg-3">
          No ritmo atual, você fecha perto de{" "}
          <Money cents={pace.projectedCents} variant="caption" tone="neutral" />
          .
        </p>
      ) : null}
    </div>
  );
}
