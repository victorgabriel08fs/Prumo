/**
 * The sentences of the sleep analyses (src/lib/sleep/analysis.ts) in pt-BR
 * (doc 02 §10): cautious ("costuma", "em média") and never causal. Pure.
 */
import { WEEKDAY_NAMES } from "@/lib/habits/labels";
import {
  SLEEP_BALANCE_NEAR_MINUTES,
  type SleepBalance,
  type SleepComparison,
  type SleepRegularity,
  type SleepRelation,
  type WeekdayAverage,
} from "./analysis";
import {
  ENERGY_LABELS,
  formatSleepAverage,
  formatSleepDelta,
  nearestSleepLevel,
  SLEEP_QUALITY_LABELS,
} from "./rules";

export const SLEEP_INSIGHTS_TITLE = "Como você tem dormido";
export const SLEEP_INSIGHTS_FEW =
  "Registre mais algumas noites para ver médias e comparações.";
export const SLEEP_INSIGHTS_FOOTNOTE =
  "Dia da semana, energia e qualidade usam os últimos 90 dias. Mostram o que anda junto, não o que causa o quê.";

export const SLEEP_REGULARITY_LABELS: Record<SleepRegularity, string> = {
  regular: "Regular",
  varies: "Varia um pouco",
  varies_a_lot: "Varia bastante",
};

function nights(count: number): string {
  return count === 1 ? "1 noite registrada" : `${count} noites registradas`;
}

export function sleepComparisonPhrase(comparison: SleepComparison): string {
  switch (comparison.direction) {
    case "more":
      return `Nos últimos 30 dias, você dormiu em média ${formatSleepDelta(comparison.diffMinutes)} a mais por noite do que nos 30 dias anteriores.`;
    case "less":
      return `Nos últimos 30 dias, você dormiu em média ${formatSleepDelta(comparison.diffMinutes)} a menos por noite do que nos 30 dias anteriores.`;
    case "same":
      return "Nos últimos 30 dias, a média por noite ficou parecida com a dos 30 dias anteriores.";
  }
}

export function sleepBalancePhrase(balance: SleepBalance): string {
  const count = nights(balance.nights);
  const amount = formatSleepDelta(balance.balanceMinutes);
  if (balance.balanceMinutes < -SLEEP_BALANCE_NEAR_MINUTES) {
    return `Nos últimos 7 dias, faltaram ${amount} para chegar a 7h por noite (${count}).`;
  }
  if (balance.balanceMinutes > SLEEP_BALANCE_NEAR_MINUTES) {
    return `Nos últimos 7 dias, você dormiu ${amount} além de 7h por noite (${count}).`;
  }
  return `Nos últimos 7 dias, você ficou perto de 7h por noite (${count}).`;
}

/** "sábado para domingo": the night that ended on `weekday`. */
function nightOf(weekday: number): string {
  return `${WEEKDAY_NAMES[(weekday + 6) % 7]} para ${WEEKDAY_NAMES[weekday]}`;
}

export function sleepWeekdayPhrase(weekdays: {
  longest: WeekdayAverage;
  shortest: WeekdayAverage;
}): string {
  return `Você costuma dormir mais na noite de ${nightOf(weekdays.longest.weekday)} (${formatSleepAverage(weekdays.longest.averageMinutes)}) e menos na de ${nightOf(weekdays.shortest.weekday)} (${formatSleepAverage(weekdays.shortest.averageMinutes)}).`;
}

export function sleepEnergyPhrase(relation: SleepRelation): string {
  const enough = nearestSleepLevel(relation.enoughAverage);
  const short = nearestSleepLevel(relation.shortAverage);
  if (enough !== short) {
    return `Depois de noites de 7h ou mais, sua energia costuma ser ${ENERGY_LABELS[enough].toLowerCase()}; depois de noites com menos de 6h, ${ENERGY_LABELS[short].toLowerCase()}.`;
  }
  const word =
    relation.enoughAverage > relation.shortAverage ? "alta" : "baixa";
  return `Depois de noites de 7h ou mais, sua energia costuma ser um pouco mais ${word} do que depois de noites com menos de 6h.`;
}

export function sleepQualityPhrase(relation: SleepRelation): string {
  const enough = nearestSleepLevel(relation.enoughAverage);
  const short = nearestSleepLevel(relation.shortAverage);
  if (enough !== short) {
    return `Nas noites de 7h ou mais, você costuma dormir ${SLEEP_QUALITY_LABELS[enough].toLowerCase()}; nas com menos de 6h, ${SLEEP_QUALITY_LABELS[short].toLowerCase()}.`;
  }
  const word =
    relation.enoughAverage > relation.shortAverage ? "melhor" : "pior";
  return `Nas noites de 7h ou mais, você costuma dormir um pouco ${word} do que nas com menos de 6h.`;
}
