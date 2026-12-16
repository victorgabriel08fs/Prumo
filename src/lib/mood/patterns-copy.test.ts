import { describe, expect, it } from "vitest";
import type { MoodPattern } from "@/lib/finance/mood-patterns";
import {
  formatCountAverage,
  LAST_90_DAYS,
  partText,
  patternText,
  patternWindowUntil,
  weekdayPlural,
  wholePercent,
} from "./patterns-copy";

const money = (cents: number) => `R$ ${cents / 100}`;

const spending = (
  direction: "more_on_low" | "more_on_high",
  ratio: number | null,
): MoodPattern => ({
  id: "spending",
  kind: "spending_mood",
  score: 1,
  direction,
  lowAverageCents: 14_200,
  highAverageCents: 11_500,
  ratio,
  lowDays: 10,
  highDays: 10,
});

describe("pattern sentences", () => {
  it("says how much more on bad or good days", () => {
    expect(patternText(spending("more_on_low", 0.234), money)).toBe(
      "Nos últimos 90 dias, seu gasto variável parece 23% maior nos dias ruins: R$ 142 por dia, contra R$ 115 nos dias bons.",
    );
    expect(patternText(spending("more_on_high", null), money)).toBe(
      "Nos últimos 90 dias, seu gasto variável parece maior nos dias bons: R$ 115 por dia, contra R$ 142 nos dias ruins.",
    );
  });

  it("leaves the percentage out above 200%", () => {
    expect(patternText(spending("more_on_low", 5.17), money)).toBe(
      "Nos últimos 90 dias, seu gasto variável parece maior nos dias ruins: R$ 142 por dia, contra R$ 115 nos dias bons.",
    );
    expect(patternText(spending("more_on_low", 2), money)).toContain(
      "parece 200% maior",
    );
  });

  it("says 'quase nada' instead of R$ 0,00", () => {
    const pattern = {
      ...spending("more_on_low", null),
      highAverageCents: 0,
    } as MoodPattern;
    expect(patternText(pattern, money)).toBe(
      "Nos últimos 90 dias, seu gasto variável parece maior nos dias ruins: R$ 142 por dia; nos dias bons, quase nada.",
    );
  });

  it("names the category", () => {
    const pattern: MoodPattern = {
      ...spending("more_on_low", 2),
      id: "category:x",
      kind: "category_mood",
      categoryId: "x",
    } as MoodPattern;
    expect(patternText(pattern, money, "Restaurantes")).toBe(
      "Os gastos com Restaurantes parecem subir nos dias ruins: R$ 142 por dia, contra R$ 115 nos dias bons.",
    );
  });

  it("speaks of income days, weeks and weekdays", () => {
    expect(
      patternText(
        {
          id: "income:days",
          kind: "income_days_mood",
          score: 1,
          direction: "higher",
          withAverage: 4.2,
          withoutAverage: 3.5,
          withDays: 6,
          withoutDays: 20,
          events: 2,
        },
        money,
      ),
    ).toBe(
      "Nos dias em que entra dinheiro e nos 2 seguintes, seu humor médio parece mais alto: 4,2, contra 3,5 nos outros dias.",
    );
    expect(
      patternText(
        {
          id: "income:weeks",
          kind: "income_weeks_mood",
          score: 1,
          direction: "higher",
          withAverage: 4,
          withoutAverage: 3.4,
          weeksWith: 3,
          weeksWithout: 5,
        },
        money,
      ),
    ).toBe(
      "Nas semanas com receita, seu humor médio fica em 4,0; nas outras, 3,4.",
    );
    expect(
      patternText(
        {
          id: "weekday:1",
          kind: "weekday_mood",
          score: 1,
          direction: "lower",
          withAverage: 2.8,
          withoutAverage: 3.6,
          weekday: 1,
          days: 12,
        },
        money,
      ),
    ).toBe(
      "Seu humor costuma ficar mais baixo às segundas: 2,8, contra 3,6 nos outros dias.",
    );
  });

  it("uses às or aos and whole percentages", () => {
    expect(weekdayPlural(6)).toBe("aos sábados");
    expect(weekdayPlural(0)).toBe("aos domingos");
    expect(weekdayPlural(5)).toBe("às sextas");
    expect(wholePercent(0.178)).toBe("18%");
  });
});

describe("partText", () => {
  it("writes each kind of part as plain text", () => {
    expect(partText("Olá ", money)).toBe("Olá ");
    expect(partText({ money: 31_200 }, money)).toBe("R$ 312");
    expect(partText({ mood: 3.5 }, money)).toBe("3,5");
    expect(partText({ count: 3.24 }, money)).toBe("3,2");
    expect(partText({ strong: "Às sextas" }, money)).toBe("Às sextas");
  });

  it("formats an average count with at most one decimal", () => {
    expect(formatCountAverage(3.24)).toBe("3,2");
    expect(formatCountAverage(3)).toBe("3");
    expect(formatCountAverage(0.75)).toBe("0,8");
  });
});

describe("pattern windows", () => {
  it("defaults to the last 90 days, as the sentence always said", () => {
    expect(patternText(spending("more_on_low", 0.234), money)).toBe(
      patternText(
        spending("more_on_low", 0.234),
        money,
        undefined,
        LAST_90_DAYS,
      ),
    );
  });

  it("names the window of a month that is over", () => {
    expect(patternWindowUntil("31 de outubro")).toEqual({
      lead: "Nos 90 dias até 31 de outubro",
      within: "dos 90 dias até 31 de outubro",
      withinShort: "dos 90 dias até 31 de outubro",
    });
    expect(
      patternText(
        spending("more_on_high", null),
        money,
        undefined,
        patternWindowUntil("31 de outubro"),
      ),
    ).toBe(
      "Nos 90 dias até 31 de outubro, seu gasto variável parece maior nos dias bons: R$ 115 por dia, contra R$ 142 nos dias ruins.",
    );
  });
});
