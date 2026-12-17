import { DonutBreakdown } from "@/components/charts/donut-breakdown";
import { donutSummary } from "@/components/charts/donut-model";
import { foldSlices } from "@/components/charts/slices";
import { Card } from "@/components/ui/card";
import type { TagDetail } from "@/server/domain/tag-report";

type TagCategoriesCardProps = {
  categories: TagDetail["categories"];
  /** Expenses of the tag in the window. */
  totalCents: number;
  /** "outubro" or "últimos 3 meses". */
  windowCaption: string;
};

/**
 * "Por categoria" on the tag's detail (doc 02 §6.12): its expenses as a donut
 * by main category, six slices at most. Only with two categories or more.
 */
export function TagCategoriesCard({
  categories,
  totalCents,
  windowCaption,
}: TagCategoriesCardProps) {
  if (categories.length < 2) return null;
  const slices = foldSlices(
    categories.map((item) => ({
      key: item.categoryId ?? "sem-categoria",
      label: item.name,
      value: item.cents,
    })),
    (count) => `Outras ${count} categorias`,
  );
  const subject = "Despesas da etiqueta";
  return (
    <Card asChild className="flex flex-col gap-3">
      <section aria-labelledby="etiqueta-categorias">
        <div className="flex min-w-0 flex-col">
          <h2 id="etiqueta-categorias" className="text-headline text-fg">
            Por categoria
          </h2>
          <p className="text-caption text-fg-3">
            Despesas com a etiqueta · {windowCaption}
          </p>
        </div>
        <DonutBreakdown
          slices={slices}
          totalCents={totalCents}
          centerLabel="Despesas"
          summary={donutSummary(subject, slices, totalCents)}
          hiddenSummary={donutSummary(subject, slices, totalCents, {
            hideValues: true,
          })}
          tableCaption="Despesas da etiqueta por categoria"
          nameHeader="Categoria"
        />
      </section>
    </Card>
  );
}
