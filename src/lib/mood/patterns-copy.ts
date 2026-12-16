/**
 * The sentences of the mood patterns (src/lib/finance/mood-patterns.ts) in
 * pt-BR, always cautious ("parece", "costuma") and never causal. Amounts come
 * out as parts, so the UI renders them with <Money> and the discreet mode
 * hides them. Pure.
 */
import type { MoodPattern } from "@/lib/finance/mood-patterns";
import { formatMoodAverage } from "./levels";

export type PatternPart =
  | string
  | { money: number }
  | { mood: number }
  /** A count or an average of counts ("3,2"). */
  | { count: number }
  /** A word in semibold (a weekday, a category). */
  | { strong: string };

const countFormat = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 1,
});

/** An average count with at most one decimal: 3.24 → "3,2", 3 → "3". */
export function formatCountAverage(value: number): string {
  return countFormat.format(value);
}

/** The window a sentence cites: "Nos últimos 90 dias" or one ending in the past. */
export type PatternWindow = {
  lead: string;
  within: string;
  /** After a count of days ("em 4 dias dos últimos 90"). */
  withinShort: string;
};

export const LAST_90_DAYS: PatternWindow = {
  lead: "Nos últimos 90 dias",
  within: "dos últimos 90 dias",
  withinShort: "dos últimos 90",
};

/** The 90 days up to `dayMonth` ("31 de outubro"), for a month that is over. */
export function patternWindowUntil(dayMonth: string): PatternWindow {
  return {
    lead: `Nos 90 dias até ${dayMonth}`,
    within: `dos 90 dias até ${dayMonth}`,
    withinShort: `dos 90 dias até ${dayMonth}`,
  };
}

/** One part as plain text, money formatted by `formatMoney`. */
export function partText(
  part: PatternPart,
  formatMoney: (cents: number) => string,
): string {
  if (typeof part === "string") return part;
  if ("money" in part) return formatMoney(part.money);
  if ("mood" in part) return formatMoodAverage(part.mood);
  if ("count" in part) return formatCountAverage(part.count);
  return part.strong;
}

export const PATTERNS_FOOTNOTE =
  "Padrões dos seus registros nos últimos 90 dias. Mostram o que anda junto, não o que causa o quê.";
export const PATTERNS_EMPTY_TITLE = "Ainda sem padrões claros";
export const PATTERNS_EMPTY_TEXT =
  "Com mais dias de humor registrados, os padrões aparecem aqui. Só mostramos o que se repete.";

/**
 * Above this ratio (200% more) a percentage alarms more than it informs: the
 * sentence shows the two amounts only, as when the smaller one is 0.
 */
export const PATTERN_PERCENT_MAX = 2;

const percentFormat = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 0,
});

/** A ratio as a whole percentage: 0.234 → "23%". */
export function wholePercent(ratio: number): string {
  return percentFormat.format(ratio);
}

const WEEKDAY_PLURAL = [
  "aos domingos",
  "às segundas",
  "às terças",
  "às quartas",
  "às quintas",
  "às sextas",
  "aos sábados",
];

/** "às segundas", "aos sábados". */
export function weekdayPlural(weekday: number): string {
  return WEEKDAY_PLURAL[weekday] ?? "";
}

/** "R$ 142 por dia, contra R$ 115 nos dias bons." · "…; nos dias bons, quase nada." */
function comparison(more: number, less: number, other: string): PatternPart[] {
  if (less === 0) return [{ money: more }, ` por dia; ${other}, quase nada.`];
  return [{ money: more }, " por dia, contra ", { money: less }, ` ${other}.`];
}

/** The sentence of a pattern, as text and values to format. */
export function patternParts(
  pattern: MoodPattern,
  categoryName?: string,
  window: PatternWindow = LAST_90_DAYS,
): PatternPart[] {
  switch (pattern.kind) {
    case "spending_mood": {
      const onLow = pattern.direction === "more_on_low";
      const [more, less] = onLow
        ? [pattern.lowAverageCents, pattern.highAverageCents]
        : [pattern.highAverageCents, pattern.lowAverageCents];
      const where = onLow ? "nos dias ruins" : "nos dias bons";
      const other = onLow ? "nos dias bons" : "nos dias ruins";
      const how =
        pattern.ratio === null || pattern.ratio > PATTERN_PERCENT_MAX
          ? `${window.lead}, seu gasto variável parece maior ${where}: `
          : `${window.lead}, seu gasto variável parece ${wholePercent(pattern.ratio)} maior ${where}: `;
      return [how, ...comparison(more, less, other)];
    }
    case "category_mood": {
      const onLow = pattern.direction === "more_on_low";
      const [more, less] = onLow
        ? [pattern.lowAverageCents, pattern.highAverageCents]
        : [pattern.highAverageCents, pattern.lowAverageCents];
      const where = onLow ? "nos dias ruins" : "nos dias bons";
      const other = onLow ? "nos dias bons" : "nos dias ruins";
      return [
        `Os gastos com ${categoryName ?? "uma categoria"} parecem subir ${where}: `,
        ...comparison(more, less, other),
      ];
    }
    case "income_days_mood":
      return [
        `Nos dias em que entra dinheiro e nos 2 seguintes, seu humor médio parece mais ${pattern.direction === "higher" ? "alto" : "baixo"}: `,
        { mood: pattern.withAverage },
        ", contra ",
        { mood: pattern.withoutAverage },
        " nos outros dias.",
      ];
    case "income_weeks_mood":
      return [
        "Nas semanas com receita, seu humor médio fica em ",
        { mood: pattern.withAverage },
        "; nas outras, ",
        { mood: pattern.withoutAverage },
        ".",
      ];
    case "weekday_mood":
      return [
        `Seu humor costuma ficar mais ${pattern.direction === "higher" ? "alto" : "baixo"} ${weekdayPlural(pattern.weekday)}: `,
        { mood: pattern.withAverage },
        ", contra ",
        { mood: pattern.withoutAverage },
        " nos outros dias.",
      ];
  }
}

/** The sentence as plain text, money formatted by `formatMoney` (tests, labels). */
export function patternText(
  pattern: MoodPattern,
  formatMoney: (cents: number) => string,
  categoryName?: string,
  window: PatternWindow = LAST_90_DAYS,
): string {
  return patternParts(pattern, categoryName, window)
    .map((part) => partText(part, formatMoney))
    .join("");
}
