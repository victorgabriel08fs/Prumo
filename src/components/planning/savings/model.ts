// Copy and small rules of the Economizar screens (doc 02 §10.3). Amounts are
// drawn by <Money>, so discreet mode masks them; only dates, counts and months
// are built here.
import { monthName, monthYearLabel } from "@/components/charts/format";
import { type GoalInput, projectGoal, type YearMonth } from "@/lib/finance";
import { parse } from "@/lib/finance/dates";
import { monthNameLabel } from "@/lib/format/date";
import type { BudgetItem } from "@/server/domain/budgets";
import type { AppliedLimit } from "@/server/domain/savings";

export const SAVINGS_HREF = "/planejar/economizar";
export const RESERVE_HREF = "/planejar/economizar/reserva";
export const FIXED_VARIABLE_HREF = "/relatorios/fixas-variaveis";

export const opportunityHref = (categoryId: string) =>
  `${SAVINGS_HREF}/${categoryId}`;

/** The slices of "Para onde foi", with the colors of Fixas e variáveis. */
export const EXPENSE_TYPE_SLICES = [
  { key: "fixed", label: "Fixas", color: "var(--chart-1)" },
  { key: "installment", label: "Parcelas", color: "var(--chart-4)" },
  { key: "variable", label: "Variáveis", color: "var(--chart-2)" },
] as const;

const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** "1,1". */
export const coveredNumber = (months: number) => decimal.format(months);

/** "1,1 mês", "3 meses", "0 meses". */
export function coveredLabel(months: number): string {
  return `${coveredNumber(months)} ${months >= 1 && months < 2 ? "mês" : "meses"}`;
}

export const monthsLabel = (months: number) =>
  months === 1 ? "1 mês" : `${months} meses`;

export function missingMonthsText(missing: number): string {
  return `Com mais ${monthsLabel(missing)} ${missing === 1 ? "fechado" : "fechados"}, dá para comparar você com a sua média.`;
}

/** "de setembro a novembro" for the months behind an average, oldest first. */
export function monthRangeText(months: readonly string[]): string {
  const first = months[0];
  const last = months.at(-1);
  if (!first || !last) return "";
  return first === last
    ? `de ${monthName(first)}`
    : `de ${monthName(first)} a ${monthName(last)}`;
}

/** "5 de janeiro" for "2027-01-05". */
export function dayOfMonthLabel(date: string): string {
  return `${parse(date).day} de ${monthNameLabel(date.slice(0, 7))}`;
}

export const etaLabel = (eta: YearMonth) => monthYearLabel(eta);

/** ", 7 meses antes" — empty when the savings do not bring the date closer. */
export function sooner(monthsSooner: number | null): string {
  return monthsSooner && monthsSooner > 0
    ? `, ${monthsLabel(monthsSooner)} antes`
    : "";
}

export function contributionsSummary(months: readonly { cents: number }[]) {
  const saved = months.filter((month) => month.cents > 0).length;
  return `Você guardou em ${saved} dos últimos ${months.length} meses.`;
}

/** When a new goal or contribution would be ready; null without a date. */
export function reserveEta(goal: GoalInput): YearMonth | null {
  if (goal.targetCents <= 0) return null;
  return projectGoal(goal).eta;
}

/** The applied limit of the month closest to (or furthest past) its budget. */
export function closestToLimit(
  applied: readonly AppliedLimit[],
  budgets: readonly BudgetItem[],
  month: string,
): { limit: AppliedLimit; budget: BudgetItem } | null {
  const used = (budget: BudgetItem) =>
    (budget.pace.projectedCents ?? budget.spentCents + budget.scheduledCents) /
    budget.budgetCents;
  return (
    applied
      .filter((limit) => limit.month === month)
      .flatMap((limit) => {
        const budget = budgets.find(
          (item) => item.categoryId === limit.categoryId,
        );
        return budget && budget.budgetCents > 0 ? [{ limit, budget }] : [];
      })
      .sort((a, b) => used(b.budget) - used(a.budget))[0] ?? null
  );
}
