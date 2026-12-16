import { describe, expect, it } from "vitest";
import type {
  CategoryMoodShift,
  MoneyGroups,
  MoodAfterIncome,
  MoodMoneyStrength,
} from "@/lib/finance/mood-money";
import type { MoodSpending } from "@/lib/finance/spending-by-mood";
import {
  afterIncomeParts,
  categoryCaption,
  categoryParts,
  MOOD_MONEY_FOOTNOTE,
  MOOD_MONEY_INCOME_CAPTION,
  MOOD_MONEY_LEVELS_CAPTION,
  MOOD_MONEY_NEXT_DAY_CAPTION,
  missingDaysText,
  nextDayParts,
  spendingCaption,
  spendingParts,
  strengthCaption,
} from "./money-copy";
import { type PatternPart, partText } from "./patterns-copy";

const money = (cents: number) => `R$ ${cents / 100}`;
const text = (parts: PatternPart[]) =>
  parts.map((part) => partText(part, money)).join("");

const FORBIDDEN =
  /\bporque\b|\bcausa\b(?! o quê)|culpa|deveria|precisa|cuidado|exager|descontrol|impulsiv|gastou demais/i;

function spending(
  verdict: MoodSpending["verdict"],
  low: number,
  high: number,
  strength: MoodMoneyStrength | null = "firm",
): MoodSpending & { strength: MoodMoneyStrength | null } {
  return {
    levels: [
      { level: 1, days: 2, totalCents: low * 2, averageCents: low },
      { level: 2, days: 3, totalCents: low * 3, averageCents: low },
      { level: 3, days: 0, totalCents: 0, averageCents: null },
      { level: 4, days: 5, totalCents: high * 5, averageCents: high },
      { level: 5, days: 0, totalCents: 0, averageCents: null },
    ],
    low: { days: 5, averageCents: low },
    high: { days: 5, averageCents: high },
    verdict,
    differenceCents: verdict === "insufficient" ? null : low - high,
    ratio: null,
    missingLow: verdict === "insufficient" ? 2 : 0,
    missingHigh: verdict === "insufficient" ? 1 : 0,
    strength: verdict === "insufficient" ? null : strength,
  };
}

function groups(
  verdict: MoneyGroups["verdict"],
  low: number,
  high: number,
  strength: MoodMoneyStrength | null = "firm",
): MoneyGroups {
  return {
    verdict,
    strength: verdict === "insufficient" ? null : strength,
    lowDays: 5,
    highDays: 5,
    lowAverageCents: low,
    highAverageCents: high,
    differenceCents: verdict === "insufficient" ? null : low - high,
    missingLow: verdict === "insufficient" ? 1 : 0,
    missingHigh: verdict === "insufficient" ? 3 : 0,
  };
}

function income(over: Partial<MoodAfterIncome>): MoodAfterIncome {
  return {
    events: 2,
    withDays: 6,
    withoutDays: 20,
    withAverage: 4.2,
    withoutAverage: 3.1,
    direction: "higher",
    strength: "firm",
    missingWith: 0,
    missingWithout: 0,
    ...over,
  };
}

const shift: CategoryMoodShift = {
  categoryId: "x",
  direction: "more_on_low",
  lowAverageCents: 5200,
  highAverageCents: 1200,
  differenceCents: 4000,
};

describe("Gasto variável", () => {
  it("says each verdict without blame", () => {
    expect(text(spendingParts(spending("more_on_low", 14200, 11500)))).toBe(
      "Nos dias ruins, seu gasto variável costuma ficar em R$ 142 por dia, R$ 27 a mais que nos dias bons.",
    );
    expect(text(spendingParts(spending("more_on_low", 14200, 0)))).toBe(
      "Nos dias ruins, seu gasto variável costuma ficar em R$ 142 por dia; nos dias bons, quase nada.",
    );
    expect(text(spendingParts(spending("more_on_high", 0, 9000)))).toBe(
      "Nos dias bons, seu gasto variável costuma ficar em R$ 90 por dia; nos dias ruins, quase nada.",
    );
    expect(text(spendingParts(spending("similar", 10000, 10000)))).toBe(
      "Seu gasto variável quase não muda com o humor: cerca de R$ 100 por dia.",
    );
    expect(text(spendingParts(spending("similar", 0, 0)))).toBe(
      "Ainda não há gastos variáveis para comparar.",
    );
    expect(text(spendingParts(spending("insufficient", 0, 0)))).toBe(
      "Ainda não dá para comparar.",
    );
  });

  it("starts a preliminary reading with 'Por enquanto'", () => {
    expect(
      text(spendingParts(spending("more_on_low", 14200, 11500, "preliminary"))),
    ).toBe(
      "Por enquanto, nos dias ruins, seu gasto variável costuma ficar em R$ 142 por dia, R$ 27 a mais que nos dias bons.",
    );
  });

  it("counts the days in the caption, singular and plural", () => {
    expect(spendingCaption(spending("insufficient", 0, 0))).toBe(
      "Faltam 2 dias ruins e 1 dia bom registrados.",
    );
    expect(missingDaysText(0, 1)).toBe("Falta 1 dia bom registrado.");
    expect(missingDaysText(1, 0)).toBe("Falta 1 dia ruim registrado.");
    expect(strengthCaption(3, 4, "preliminary")).toBe(
      "Com 3 dias ruins e 4 bons. Com 5 de cada, a comparação fica mais firme.",
    );
    expect(strengthCaption(12, 1, "firm")).toBe(
      "Com 12 dias ruins e 1 bom registrados.",
    );
  });
});

describe("Por categoria", () => {
  it("names the category and the two averages", () => {
    expect(text(categoryParts(shift, "Delivery", "firm"))).toBe(
      "Nos dias ruins, Delivery sobe R$ 40 por dia.",
    );
    expect(
      text(
        categoryParts(
          { ...shift, direction: "more_on_high" },
          "Lazer",
          "preliminary",
        ),
      ),
    ).toBe("Por enquanto, nos dias bons, Lazer sobe R$ 40 por dia.");
    expect(text(categoryCaption(shift))).toBe(
      "R$ 52 nos dias ruins · R$ 12 nos bons",
    );
    expect(text(categoryCaption({ ...shift, lowAverageCents: 0 }))).toBe(
      "nada nos dias ruins · R$ 12 nos bons",
    );
    expect(text(categoryCaption({ ...shift, highAverageCents: 0 }))).toBe(
      "R$ 52 nos dias ruins · nada nos bons",
    );
  });
});

describe("Depois de receber", () => {
  it("compares the mood around income days", () => {
    expect(text(afterIncomeParts(income({})))).toBe(
      "Nos dias em que entra dinheiro e nos 2 seguintes, seu humor costuma ficar mais alto: 4,2, contra 3,1 nos outros dias.",
    );
    expect(
      text(afterIncomeParts(income({ direction: "lower", withAverage: 2 }))),
    ).toContain("mais baixo: 2,0");
    expect(
      text(
        afterIncomeParts(
          income({ direction: "similar", withAverage: 3.2, withoutAverage: 3 }),
        ),
      ),
    ).toBe(
      "Seu humor fica parecido nos dias em que entra dinheiro e nos outros: 3,2 e 3,0.",
    );
  });

  it("explains why it cannot compare yet", () => {
    expect(
      text(afterIncomeParts(income({ events: 0, direction: "insufficient" }))),
    ).toBe("Ainda não há receitas de R$ 100 ou mais nos últimos 90 dias.");
    expect(
      text(
        afterIncomeParts(
          income({
            direction: "insufficient",
            strength: null,
            missingWith: 1,
          }),
        ),
      ),
    ).toBe(
      "Ainda não dá para comparar. Falta 1 dia com humor registrado perto de uma receita.",
    );
    expect(
      text(
        afterIncomeParts(
          income({
            direction: "insufficient",
            strength: null,
            missingWith: 2,
            missingWithout: 3,
          }),
        ),
      ),
    ).toBe(
      "Ainda não dá para comparar. Faltam 2 dias com humor registrado perto de uma receita e 3 dias longe das receitas.",
    );
  });
});

describe("No dia seguinte", () => {
  it("says each verdict", () => {
    expect(text(nextDayParts(groups("more_on_low", 9000, 6000)))).toBe(
      "No dia seguinte a um dia ruim, seu gasto variável costuma ficar em R$ 90, R$ 30 a mais que depois de um dia bom.",
    );
    expect(text(nextDayParts(groups("more_on_high", 0, 6000)))).toBe(
      "No dia seguinte a um dia bom, seu gasto variável costuma ficar em R$ 60; depois de um dia ruim, quase nada.",
    );
    expect(text(nextDayParts(groups("similar", 6000, 6000)))).toBe(
      "O gasto variável do dia seguinte quase não muda com o humor da véspera: cerca de R$ 60.",
    );
    expect(text(nextDayParts(groups("similar", 0, 0)))).toBe(
      "Ainda não há gastos variáveis para comparar.",
    );
    expect(text(nextDayParts(groups("insufficient", 0, 0)))).toBe(
      "Ainda não dá para comparar. Faltam 1 dia ruim e 3 dias bons registrados.",
    );
  });
});

describe("tone", () => {
  it("never blames nor claims a cause", () => {
    const sentences = [
      ...(
        ["more_on_low", "more_on_high", "similar", "insufficient"] as const
      ).flatMap((verdict) => [
        text(spendingParts(spending(verdict, 9000, 6000, "preliminary"))),
        spendingCaption(spending(verdict, 9000, 6000)),
        text(nextDayParts(groups(verdict, 9000, 6000, "preliminary"))),
      ]),
      text(categoryParts(shift, "Delivery", "preliminary")),
      text(afterIncomeParts(income({}))),
      text(afterIncomeParts(income({ events: 0 }))),
      MOOD_MONEY_FOOTNOTE,
      MOOD_MONEY_INCOME_CAPTION,
      MOOD_MONEY_LEVELS_CAPTION,
      MOOD_MONEY_NEXT_DAY_CAPTION,
    ];
    for (const sentence of sentences) expect(sentence).not.toMatch(FORBIDDEN);
  });

  it("keeps the footnote", () => {
    expect(MOOD_MONEY_FOOTNOTE).toBe(
      "Gasto variável: despesas pagas, sem recorrentes, parcelados e pagamento de fatura; no cartão, na data da compra. Últimos 90 dias. Mostra o que anda junto, não o que causa o quê.",
    );
  });
});
