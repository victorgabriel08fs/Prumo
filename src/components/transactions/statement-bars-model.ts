import { type SpokenOptions, spokenMoney } from "@/components/charts/format";

/**
 * "Entradas de R$ 5.000 e saídas de R$ 2.000 em outubro." In privacy mode
 * both amounts read "valor oculto".
 */
export function flowBarsSummary(
  incomeCents: number,
  expenseCents: number,
  monthName: string,
  options: SpokenOptions = {},
): string {
  return `Entradas de ${spokenMoney(incomeCents, options)} e saídas de ${spokenMoney(expenseCents, options)} em ${monthName}.`;
}
