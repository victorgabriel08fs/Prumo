import { DonutBreakdown } from "@/components/charts/donut-breakdown";
import { donutSummary } from "@/components/charts/donut-model";
import { foldSlices } from "@/components/charts/slices";
import { BlockLink } from "@/components/dashboard/block-link";
import { Card } from "@/components/ui/card";
import type { CategoryShare } from "@/server/domain/reports";

type ClosingCategoriesCardProps = {
  /** "outubro". */
  monthName: string;
  items: CategoryShare[];
  totalCents: number;
  /** The categories report over the closed month. */
  reportHref: string;
};

/**
 * "Para onde foi o dinheiro" on the Fechamento (doc 02 §6.12): paid expenses
 * of the month as a donut, six slices at most. Only with two categories or
 * more: one slice says nothing a number would not.
 */
export function ClosingCategoriesCard({
  monthName,
  items,
  totalCents,
  reportHref,
}: ClosingCategoriesCardProps) {
  if (items.length < 2) return null;
  const slices = foldSlices(
    items.map((item) => ({
      key: item.categoryId ?? "sem-categoria",
      label: item.name,
      value: item.cents,
    })),
    (count) => `Outras ${count} categorias`,
  );
  const subject = `Despesas de ${monthName}`;
  return (
    <Card asChild className="flex flex-col gap-3">
      <section aria-labelledby="fechamento-categorias">
        <div className="flex flex-wrap items-start justify-between gap-x-3">
          <div className="flex min-w-0 flex-[1_1_10rem] flex-col">
            <h2 id="fechamento-categorias" className="text-headline text-fg">
              Para onde foi o dinheiro
            </h2>
            <p className="text-caption text-fg-3">
              Despesas pagas em {monthName}
            </p>
          </div>
          <BlockLink href={reportHref}>Ver categorias</BlockLink>
        </div>
        <DonutBreakdown
          slices={slices}
          totalCents={totalCents}
          centerLabel="Despesas"
          summary={donutSummary(subject, slices, totalCents)}
          hiddenSummary={donutSummary(subject, slices, totalCents, {
            hideValues: true,
          })}
          tableCaption={`Despesas por categoria em ${monthName}`}
          nameHeader="Categoria"
        />
      </section>
    </Card>
  );
}
