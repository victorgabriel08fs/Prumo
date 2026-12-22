import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { monthName } from "@/components/charts/format";
import { LegendSwatch } from "@/components/charts/legend";
import { SplitBar } from "@/components/charts/split-bar";
import { Money } from "@/components/money/money";
import { EXPENSE_TYPE_SERIES } from "@/components/transactions/expense-type-model";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ExpenseMix } from "@/lib/finance";
import { FIXED_VARIABLE_HREF } from "./model";

/** "Para onde foi {mês}": fixed, installments and variable of a closed month. */
export function MixCard({ mix, month }: { mix: ExpenseMix; month: string }) {
  const name = monthName(month);
  const segments = EXPENSE_TYPE_SERIES.map((slice) => ({
    ...slice,
    cents: mix[`${slice.key}Cents`],
    percent: mix[`${slice.key}Percent`],
  }));
  return (
    <section aria-labelledby="economizar-mix">
      <h2 id="economizar-mix" className="mb-3 text-title-3 text-fg">
        Para onde foi {name}
      </h2>
      <Card className="flex flex-col gap-3">
        {mix.totalCents === 0 ? (
          <p className="text-body text-fg-2">Nada pago em {name}</p>
        ) : (
          <>
            <SplitBar segments={segments} />
            <ul className="flex flex-col gap-2">
              {segments.map((segment) => (
                <li
                  key={segment.key}
                  className="flex flex-wrap items-center gap-x-2"
                >
                  <LegendSwatch color={segment.color} />
                  <span className="min-w-0 flex-1 text-body text-fg">
                    {segment.label}
                  </span>
                  <Money cents={segment.cents} tone="neutral" />
                  <span className="min-w-10 text-right text-caption text-fg-3 tabular-nums">
                    {segment.percent}%
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        <Button asChild variant="tonal" className="self-start">
          <Link href={FIXED_VARIABLE_HREF}>
            Ver fixas e variáveis
            <ChevronRight aria-hidden="true" />
          </Link>
        </Button>
      </Card>
    </section>
  );
}
