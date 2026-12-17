import { spokenMoney } from "./format";
import type { DonutSlice } from "./slices";

/**
 * The spoken twin of a donut: "Despesas de outubro: R$ 2.400 no total.
 * Moradia 40%, Mercado 25%." In privacy mode the total reads "valor oculto";
 * the shares stay (they say nothing about the amounts).
 */
export function donutSummary(
  subject: string,
  slices: readonly DonutSlice[],
  totalCents: number,
  { hideValues = false }: { hideValues?: boolean } = {},
): string {
  const total = `${subject}: ${spokenMoney(totalCents, { hideValues })} no total.`;
  if (slices.length === 0) return total;
  const parts = slices.map(
    (slice) => `${slice.label} ${Math.round(slice.share * 100)}%`,
  );
  return `${total} ${parts.join(", ")}.`;
}
