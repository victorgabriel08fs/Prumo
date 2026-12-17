import { niceTicks, type Ticks } from "@/components/charts/scale";
import type { Daypart } from "@/lib/finance/impulse-patterns";

/** Bands of the day with their hours, as the card names them. */
export const DAYPART_LABELS: Record<Daypart, { name: string; hours: string }> =
  {
    dawn: { name: "Madrugada", hours: "0h às 5h59" },
    morning: { name: "Manhã", hours: "6h às 11h59" },
    afternoon: { name: "Tarde", hours: "12h às 17h59" },
    evening: { name: "Noite", hours: "18h às 23h59" },
  };

/** Whole-number ticks for counts (no "0,5 gasto"). */
export function countTicks(max: number): Ticks {
  const top = Math.max(1, Math.ceil(max));
  if (top <= 4) {
    return {
      min: 0,
      max: top,
      step: 1,
      values: Array.from({ length: top + 1 }, (_, value) => value),
    };
  }
  const ticks = niceTicks(0, top, 4);
  if (Number.isInteger(ticks.step)) return ticks;
  const step = Math.ceil(ticks.step);
  const last = Math.ceil(top / step) * step;
  return {
    min: 0,
    max: last,
    step,
    values: Array.from({ length: last / step + 1 }, (_, k) => k * step),
  };
}

/** "3 gastos", "1 gasto". */
export function expensesCount(count: number): string {
  return count === 1 ? "1 gasto" : `${count} gastos`;
}

/** What a column says: "Noite, 18h às 23h59: 7 gastos pequenos". */
export function daypartSpoken(daypart: Daypart, count: number): string {
  const { name, hours } = DAYPART_LABELS[daypart];
  return `${name}, ${hours}: ${count} ${count === 1 ? "gasto pequeno" : "gastos pequenos"}`;
}

/** The whole chart in one sentence, for screen readers. */
export function daypartSummary(
  dayparts: readonly { daypart: Daypart; count: number }[],
): string {
  const total = dayparts.reduce((sum, item) => sum + item.count, 0);
  if (total === 0) return "Nenhum gasto pequeno com horário confiável.";
  const top = dayparts.reduce((best, item) =>
    item.count > best.count ? item : best,
  );
  return `${total === 1 ? "1 gasto pequeno" : `${total} gastos pequenos`} com horário; faixa mais frequente: ${DAYPART_LABELS[top.daypart].name.toLowerCase()}, com ${top.count}.`;
}
