/**
 * The sentences of "Dinheiro e humor" (src/lib/finance/mood-money.ts) in
 * pt-BR: cautious ("costuma", "parece", "por enquanto"), never causal nor
 * blaming. Amounts and mood averages come out as parts, so the UI renders
 * them with <Money> and the discreet mode hides them. Pure.
 */
import type {
  CategoryMoodShift,
  MoneyGroups,
  MoodAfterIncome,
  MoodMoneyStrength,
} from "@/lib/finance/mood-money";
import type { MoodSpending } from "@/lib/finance/spending-by-mood";
import type { PatternPart } from "./patterns-copy";

export const MOOD_MONEY_TITLE = "Dinheiro e humor";
export const MOOD_MONEY_PRELIMINARY = "Primeiros sinais";
export const MOOD_MONEY_SPENDING_TITLE = "Gasto variável";
export const MOOD_MONEY_CATEGORIES_TITLE = "Por categoria";
export const MOOD_MONEY_INCOME_TITLE = "Depois de receber";
export const MOOD_MONEY_NEXT_DAY_TITLE = "No dia seguinte";

const NOTHING_TO_COMPARE = "Ainda não há gastos variáveis para comparar.";

export const MOOD_MONEY_FOOTNOTE =
  "Gasto variável: despesas pagas, sem recorrentes, parcelados e pagamento de fatura; no cartão, na data da compra. Últimos 90 dias. Mostra o que anda junto, não o que causa o quê.";
export const MOOD_MONEY_LEVELS_CAPTION =
  "Dias ruins são os de Mal ou Muito mal; dias bons, os de Bem ou Muito bem.";
export const MOOD_MONEY_INCOME_CAPTION =
  "Receitas de R$ 100 ou mais: o dia em que entram e os 2 seguintes. Humor médio de 1 (Muito mal) a 5 (Muito bem).";
export const MOOD_MONEY_NEXT_DAY_CAPTION =
  "Compara o gasto variável do dia depois de cada dia ruim e de cada dia bom.";

const INSUFFICIENT = "Ainda não dá para comparar.";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "Por enquanto, " before a preliminary sentence, its first letter lowered. */
function tentative(
  parts: PatternPart[],
  strength: MoodMoneyStrength | null,
): PatternPart[] {
  if (strength !== "preliminary") return parts;
  const [first, ...rest] = parts;
  if (typeof first !== "string") return ["Por enquanto, ", ...parts];
  return [
    `Por enquanto, ${first.charAt(0).toLowerCase()}${first.slice(1)}`,
    ...rest,
  ];
}

/** "Faltam 2 dias ruins e 1 dia bom registrados." · "Falta 1 dia bom registrado." */
export function missingDaysText(missingLow: number, missingHigh: number) {
  const items = [
    missingLow > 0 ? plural(missingLow, "dia ruim", "dias ruins") : null,
    missingHigh > 0 ? plural(missingHigh, "dia bom", "dias bons") : null,
  ].filter((item): item is string => item !== null);
  const one = items.length === 1 && missingLow + missingHigh === 1;
  return `${one ? "Falta" : "Faltam"} ${items.join(" e ")} ${one ? "registrado" : "registrados"}.`;
}

/** "Mais ruins … a mais que …", or "…; nos dias bons, quase nada." */
function moreThan(
  lead: string,
  more: number,
  less: number,
  other: string,
  perDay: string,
): PatternPart[] {
  if (less === 0) {
    return [lead, { money: more }, `${perDay}; ${other}, quase nada.`];
  }
  return [
    lead,
    { money: more },
    `${perDay}, `,
    { money: more - less },
    ` a mais que ${other}.`,
  ];
}

/** The verdict of "Gasto variável" (the same-day comparison). */
export function spendingParts(
  spending: MoodSpending & { strength: MoodMoneyStrength | null },
): PatternPart[] {
  if (spending.verdict === "insufficient") return [INSUFFICIENT];
  const low = spending.low.averageCents ?? 0;
  const high = spending.high.averageCents ?? 0;
  let parts: PatternPart[];
  if (spending.verdict === "similar") {
    const groups = spending.levels.filter((row) => row.level !== 3);
    const total = groups.reduce((sum, row) => sum + row.totalCents, 0);
    const days = groups.reduce((sum, row) => sum + row.days, 0);
    const average = days === 0 ? 0 : Math.round(total / days);
    parts =
      average === 0
        ? [NOTHING_TO_COMPARE]
        : [
            "Seu gasto variável quase não muda com o humor: cerca de ",
            { money: average },
            " por dia.",
          ];
  } else if (spending.verdict === "more_on_low") {
    parts = moreThan(
      "Nos dias ruins, seu gasto variável costuma ficar em ",
      low,
      high,
      "nos dias bons",
      " por dia",
    );
  } else {
    parts = moreThan(
      "Nos dias bons, seu gasto variável costuma ficar em ",
      high,
      low,
      "nos dias ruins",
      " por dia",
    );
  }
  return tentative(parts, spending.strength);
}

/** The caption under the verdict: what is missing, or how many days it uses. */
export function spendingCaption(
  spending: MoodSpending & { strength: MoodMoneyStrength | null },
): string {
  if (spending.verdict === "insufficient") {
    return missingDaysText(spending.missingLow, spending.missingHigh);
  }
  return strengthCaption(
    spending.low.days,
    spending.high.days,
    spending.strength,
  );
}

/** "Com 3 dias ruins e 4 bons. Com 5 de cada, …" · "Com 12 dias ruins e 20 bons registrados." */
export function strengthCaption(
  lowDays: number,
  highDays: number,
  strength: MoodMoneyStrength | null,
): string {
  const days = `${plural(lowDays, "dia ruim", "dias ruins")} e ${plural(highDays, "bom", "bons")}`;
  return strength === "preliminary"
    ? `Com ${days}. Com 5 de cada, a comparação fica mais firme.`
    : `Com ${days} registrados.`;
}

/** "Nos dias ruins, Delivery sobe R$ 40 por dia." */
export function categoryParts(
  shift: CategoryMoodShift,
  name: string,
  strength: MoodMoneyStrength | null,
): PatternPart[] {
  const where =
    shift.direction === "more_on_low" ? "Nos dias ruins, " : "Nos dias bons, ";
  return tentative(
    [
      where,
      { strong: name },
      " sobe ",
      { money: shift.differenceCents },
      " por dia.",
    ],
    strength,
  );
}

/** "R$ 52 nos dias ruins · R$ 12 nos bons". */
export function categoryCaption(shift: CategoryMoodShift): PatternPart[] {
  return [
    ...(shift.lowAverageCents === 0
      ? ["nada"]
      : [{ money: shift.lowAverageCents }]),
    " nos dias ruins · ",
    ...(shift.highAverageCents === 0
      ? ["nada"]
      : [{ money: shift.highAverageCents }]),
    " nos bons",
  ];
}

/** The sentence of "Depois de receber". */
export function afterIncomeParts(income: MoodAfterIncome): PatternPart[] {
  if (income.events === 0) {
    return ["Ainda não há receitas de R$ 100 ou mais nos últimos 90 dias."];
  }
  if (
    income.direction === "insufficient" ||
    income.withAverage === null ||
    income.withoutAverage === null
  ) {
    const sides = [
      income.missingWith > 0
        ? { n: income.missingWith, where: "perto de uma receita" }
        : null,
      income.missingWithout > 0
        ? { n: income.missingWithout, where: "longe das receitas" }
        : null,
    ].filter((side) => side !== null);
    const text = sides
      .map(
        (side, at) =>
          `${plural(side.n, "dia", "dias")} ${at === 0 ? "com humor registrado " : ""}${side.where}`,
      )
      .join(" e ");
    const one = sides.length === 1 && sides[0].n === 1;
    return [`${INSUFFICIENT} ${one ? "Falta" : "Faltam"} ${text}.`];
  }
  if (income.direction === "similar") {
    return tentative(
      [
        "Seu humor fica parecido nos dias em que entra dinheiro e nos outros: ",
        { mood: income.withAverage },
        " e ",
        { mood: income.withoutAverage },
        ".",
      ],
      income.strength,
    );
  }
  return tentative(
    [
      `Nos dias em que entra dinheiro e nos 2 seguintes, seu humor costuma ficar mais ${income.direction === "higher" ? "alto" : "baixo"}: `,
      { mood: income.withAverage },
      ", contra ",
      { mood: income.withoutAverage },
      " nos outros dias.",
    ],
    income.strength,
  );
}

/** The sentence of "No dia seguinte". */
export function nextDayParts(next: MoneyGroups): PatternPart[] {
  if (next.verdict === "insufficient") {
    return [
      `${INSUFFICIENT} ${missingDaysText(next.missingLow, next.missingHigh)}`,
    ];
  }
  const low = next.lowAverageCents ?? 0;
  const high = next.highAverageCents ?? 0;
  let parts: PatternPart[];
  if (next.verdict === "similar") {
    const days = next.lowDays + next.highDays;
    const average =
      days === 0
        ? 0
        : Math.round((low * next.lowDays + high * next.highDays) / days);
    parts =
      average === 0
        ? [NOTHING_TO_COMPARE]
        : [
            "O gasto variável do dia seguinte quase não muda com o humor da véspera: cerca de ",
            { money: average },
            ".",
          ];
  } else if (next.verdict === "more_on_low") {
    parts = moreThan(
      "No dia seguinte a um dia ruim, seu gasto variável costuma ficar em ",
      low,
      high,
      "depois de um dia bom",
      "",
    );
  } else {
    parts = moreThan(
      "No dia seguinte a um dia bom, seu gasto variável costuma ficar em ",
      high,
      low,
      "depois de um dia ruim",
      "",
    );
  }
  return tentative(parts, next.strength);
}
