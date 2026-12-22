// Relatórios › Fixas e variáveis (doc 02 §6.12): colors and copy. Pure.
import { monthName } from "@/components/charts/format";
import { EXPENSE_TYPE_LABEL } from "@/components/transactions/expense-type-model";
import {
  MAX_QUERY_LENGTH,
  statementHref,
} from "@/components/transactions/statement-params";
import type { ExpenseMix } from "@/lib/finance";
import { formatBRL } from "@/lib/format/money";
import type { RecurrenceFreq } from "@/server/db/schema";
import type { ExpenseType } from "@/server/domain/expense-type";
import type { ExpenseTypeItem } from "@/server/domain/expense-type-report";

/**
 * In the order of the bar, the columns and the legend. Azul, água and laranja:
 * the neighbors stay apart for colorblind eyes in both themes (amarelo beside
 * laranja does not). Água is 2,8:1 on the light card, so every value is also
 * written and there is a table (doc 02 §9).
 */
export const EXPENSE_TYPE_SERIES = [
  { key: "fixed", label: "Fixas", color: "var(--chart-1)" },
  { key: "installment", label: "Parcelas", color: "var(--chart-3)" },
  { key: "variable", label: "Variáveis", color: "var(--chart-2)" },
] as const satisfies readonly {
  key: ExpenseType;
  label: string;
  color: string;
}[];

export const mixCents = (mix: ExpenseMix, type: ExpenseType): number =>
  mix[`${type}Cents`];
export const mixPercent = (mix: ExpenseMix, type: ExpenseType): number =>
  mix[`${type}Percent`];

export function mixSegments(mix: ExpenseMix) {
  return EXPENSE_TYPE_SERIES.map((series) => ({
    ...series,
    cents: mixCents(mix, series.key),
    percent: mixPercent(mix, series.key),
  }));
}

const FREQUENCY: Record<RecurrenceFreq, [one: string, many: string]> = {
  daily: ["todo dia", "dias"],
  weekly: ["toda semana", "semanas"],
  monthly: ["todo mês", "meses"],
  yearly: ["todo ano", "anos"],
};

/** "Repete todo mês" · "Repete a cada 2 semanas". */
export function repeatsLabel(freq: RecurrenceFreq, interval: number): string {
  const [one, many] = FREQUENCY[freq];
  return interval === 1 ? `Repete ${one}` : `Repete a cada ${interval} ${many}`;
}

/** The line under a name; `changeCents` is drawn apart, as money. */
export type ItemNote = { text: string } | { changeCents: number } | null;

export function itemNote(item: ExpenseTypeItem): ItemNote {
  if (item.installment) {
    return {
      text: `Parcela ${item.installment.number} de ${item.installment.count}`,
    };
  }
  if (item.source && item.type !== "installment") {
    const label = EXPENSE_TYPE_LABEL[item.type].toLowerCase();
    return { text: `Marcada por você como ${label}` };
  }
  if (item.type === "fixed" && item.previousCents !== null) {
    const change = item.cents - item.previousCents;
    if (change !== 0) return { changeCents: change };
  }
  if (item.recurrence) {
    return {
      text: repeatsLabel(item.recurrence.freq, item.recurrence.interval),
    };
  }
  return item.count > 1 ? { text: `${item.count} lançamentos` } : null;
}

const moved = (cents: number) => (cents > 0 ? "subiram" : "caíram");

/**
 * "As variáveis subiram R$ 330,00 em novembro. As fixas, R$ 11,00." Null
 * without spending in the month before to compare with.
 */
export function changeSentence(
  month: string,
  current: ExpenseMix,
  previous: ExpenseMix | undefined,
  { hideValues = false }: { hideValues?: boolean } = {},
): string | null {
  if (!previous || previous.totalCents <= 0) return null;
  const money = (cents: number) =>
    hideValues ? "valor oculto" : formatBRL(Math.abs(cents));
  const variable = current.variableCents - previous.variableCents;
  const fixed = current.fixedCents - previous.fixedCents;
  const name = monthName(month);
  const first =
    variable === 0
      ? `As variáveis ficaram iguais em ${name}.`
      : `As variáveis ${moved(variable)} ${money(variable)} em ${name}.`;
  let second = `As fixas ${moved(fixed)} ${money(fixed)}.`;
  if (fixed === 0) second = "As fixas ficaram iguais.";
  else if (variable !== 0 && moved(fixed) === moved(variable)) {
    second = `As fixas, ${money(fixed)}.`;
  }
  return `${first} ${second}`;
}

/** Name of a month's columns. */
export function mixMonthLabel(
  item: ExpenseMix & { month: string },
  { hideValues = false }: { hideValues?: boolean } = {},
): string {
  const parts = EXPENSE_TYPE_SERIES.map(
    (series) =>
      `${series.label.toLowerCase()} ${hideValues ? "valor oculto" : formatBRL(mixCents(item, series.key))}`,
  );
  return `${monthName(item.month)}: ${parts.join(", ")}`;
}

/** The statement of the month, searching the item's name. */
export function itemStatementHref(
  description: string,
  month: string,
  currentMonth: string,
): string {
  return statementHref(
    {
      month,
      day: null,
      accountId: null,
      categoryId: null,
      tagId: null,
      kind: "expense",
      status: null,
      q: description.slice(0, MAX_QUERY_LENGTH),
    },
    currentMonth,
  );
}
