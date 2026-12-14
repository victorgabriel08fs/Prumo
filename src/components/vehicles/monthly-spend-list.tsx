import { InsetList, InsetListItem } from "@/components/app/inset-list";
import { SectionHeader } from "@/components/app/section-header";
import { Money } from "@/components/money/money";
import type { MonthItem } from "./model";

/** "Gasto por mês" (doc 02 §6.21): the last months with fill-ups. */
export function MonthlySpendList({ months }: { months: MonthItem[] }) {
  if (months.length === 0) return null;
  return (
    <section aria-labelledby="veiculo-meses">
      <SectionHeader id="veiculo-meses" title="Gasto por mês" />
      <InsetList aria-labelledby="veiculo-meses">
        {months.map((month) => (
          <InsetListItem
            key={month.month}
            label={month.label}
            description={month.detail}
            trailing={
              <Money
                cents={month.totalCents}
                variant="callout"
                tone="neutral"
                sign="never"
              />
            }
          />
        ))}
      </InsetList>
    </section>
  );
}
