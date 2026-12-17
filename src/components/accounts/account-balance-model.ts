import { type SpokenOptions, spokenMoney } from "@/components/charts/format";
import { monthLabel, shortMonthLabel } from "@/lib/format/date";
import type { NetWorthPoint } from "@/server/domain/reports";

/**
 * Texts of "Saldo nos últimos 6 meses" on the account's detail (doc 02 §6.7).
 * Pure; amounts are written only in the spoken versions (the visible ones go
 * through `Money`).
 */

/** The month name without the year: "outubro". */
const nameOf = (month: string) => monthLabel(month).split(" de ")[0] ?? month;

/** "out" or "out*" under a point; `partial` marks the month still running. */
export function balanceXLabel(month: string, partial: boolean): string {
  return `${shortMonthLabel(month).slice(0, 3)}${partial ? "*" : ""}`;
}

/** x labels: the first month and the last one. */
export function balanceXLabels(
  points: readonly NetWorthPoint[],
  currentMonth: string,
): { position: number; label: string }[] {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 2) return [];
  return [
    {
      position: 0,
      label: balanceXLabel(first.month, first.month === currentMonth),
    },
    {
      position: 1,
      label: balanceXLabel(last.month, last.month === currentMonth),
    },
  ];
}

/** "Fim de outubro" ("Outubro, até hoje" for the month still running). */
export function balancePointLabel(month: string, partial: boolean): string {
  return partial ? `${nameOf(month)}, até hoje` : `fim de ${nameOf(month)}`;
}

/** What the scrub says: "fim de outubro: R$ 1.234". */
export function balanceValueText(
  points: readonly NetWorthPoint[],
  index: number,
  currentMonth: string,
  options: SpokenOptions = {},
): string {
  const point = points[index];
  if (!point) return "";
  const when = balancePointLabel(point.month, point.month === currentMonth);
  return `${when}: ${spokenMoney(point.cents, options)}`;
}

/** "Saldo foi de R$ 800 em maio para R$ 1.234 em outubro." */
export function balanceSummary(
  points: readonly NetWorthPoint[],
  options: SpokenOptions = {},
): string {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return "";
  const money = (cents: number) => spokenMoney(cents, options);
  if (first === last)
    return `Saldo de ${money(last.cents)} em ${nameOf(last.month)}.`;
  return `Saldo de ${money(first.cents)} no fim de ${nameOf(first.month)} para ${money(last.cents)} em ${nameOf(last.month)}.`;
}
