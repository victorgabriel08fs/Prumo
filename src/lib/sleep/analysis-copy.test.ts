import { describe, expect, it } from "vitest";
import {
  SLEEP_INSIGHTS_FEW,
  SLEEP_REGULARITY_LABELS,
  sleepBalancePhrase,
  sleepComparisonPhrase,
  sleepEnergyPhrase,
  sleepQualityPhrase,
  sleepWeekdayPhrase,
} from "./analysis-copy";

const FORBIDDEN =
  /\bporque\b|causa|faz você|deveria|precisa|recomend|insônia|privação/i;

const relation = (enoughAverage: number, shortAverage: number) => ({
  enoughAverage,
  shortAverage,
  enoughNights: 6,
  shortNights: 6,
});

describe("sleepComparisonPhrase", () => {
  it("says more, less and the same", () => {
    expect(sleepComparisonPhrase({ diffMinutes: 25, direction: "more" })).toBe(
      "Nos últimos 30 dias, você dormiu em média 25 min a mais por noite do que nos 30 dias anteriores.",
    );
    expect(sleepComparisonPhrase({ diffMinutes: -40, direction: "less" })).toBe(
      "Nos últimos 30 dias, você dormiu em média 40 min a menos por noite do que nos 30 dias anteriores.",
    );
    expect(
      sleepComparisonPhrase({ diffMinutes: 70, direction: "more" }),
    ).toContain("1h10 a mais");
    expect(sleepComparisonPhrase({ diffMinutes: 3, direction: "same" })).toBe(
      "Nos últimos 30 dias, a média por noite ficou parecida com a dos 30 dias anteriores.",
    );
  });
});

describe("sleepBalancePhrase", () => {
  it("says what is missing, what is over and near 7h", () => {
    expect(sleepBalancePhrase({ nights: 5, balanceMinutes: -210 })).toBe(
      "Nos últimos 7 dias, faltaram 3h30 para chegar a 7h por noite (5 noites registradas).",
    );
    expect(sleepBalancePhrase({ nights: 1, balanceMinutes: 60 })).toBe(
      "Nos últimos 7 dias, você dormiu 1h além de 7h por noite (1 noite registrada).",
    );
    expect(sleepBalancePhrase({ nights: 3, balanceMinutes: -30 })).toBe(
      "Nos últimos 7 dias, você ficou perto de 7h por noite (3 noites registradas).",
    );
    expect(sleepBalancePhrase({ nights: 3, balanceMinutes: 30 })).toContain(
      "perto de 7h",
    );
  });
});

describe("sleepWeekdayPhrase", () => {
  it("names the night by the two days it spans", () => {
    expect(
      sleepWeekdayPhrase({
        longest: { weekday: 0, averageMinutes: 490, nights: 5 },
        shortest: { weekday: 1, averageMinutes: 380, nights: 5 },
      }),
    ).toBe(
      "Você costuma dormir mais na noite de sábado para domingo (8h10) e menos na de domingo para segunda (6h20).",
    );
  });
});

describe("sleepEnergyPhrase and sleepQualityPhrase", () => {
  it("names the two levels when they differ", () => {
    expect(sleepEnergyPhrase(relation(4, 2))).toBe(
      "Depois de noites de 7h ou mais, sua energia costuma ser alta; depois de noites com menos de 6h, baixa.",
    );
    expect(sleepQualityPhrase(relation(4, 2))).toBe(
      "Nas noites de 7h ou mais, você costuma dormir bem; nas com menos de 6h, mal.",
    );
  });

  it("softens it when they round to the same level", () => {
    expect(sleepEnergyPhrase(relation(3.4, 2.6))).toBe(
      "Depois de noites de 7h ou mais, sua energia costuma ser um pouco mais alta do que depois de noites com menos de 6h.",
    );
    expect(sleepEnergyPhrase(relation(2.6, 3.4))).toContain(
      "um pouco mais baixa",
    );
    expect(sleepQualityPhrase(relation(3.4, 2.6))).toContain("um pouco melhor");
    expect(sleepQualityPhrase(relation(2.6, 3.4))).toContain("um pouco pior");
  });
});

describe("tone", () => {
  it("never states a cause or advises", () => {
    const phrases = [
      SLEEP_INSIGHTS_FEW,
      ...Object.values(SLEEP_REGULARITY_LABELS),
      sleepComparisonPhrase({ diffMinutes: 25, direction: "more" }),
      sleepComparisonPhrase({ diffMinutes: -25, direction: "less" }),
      sleepComparisonPhrase({ diffMinutes: 0, direction: "same" }),
      sleepBalancePhrase({ nights: 5, balanceMinutes: -210 }),
      sleepBalancePhrase({ nights: 5, balanceMinutes: 210 }),
      sleepBalancePhrase({ nights: 5, balanceMinutes: 0 }),
      sleepWeekdayPhrase({
        longest: { weekday: 6, averageMinutes: 490, nights: 5 },
        shortest: { weekday: 3, averageMinutes: 380, nights: 5 },
      }),
      sleepEnergyPhrase(relation(4, 2)),
      sleepEnergyPhrase(relation(3.4, 2.6)),
      sleepQualityPhrase(relation(5, 1)),
      sleepQualityPhrase(relation(3.4, 2.6)),
    ];
    for (const phrase of phrases) expect(phrase).not.toMatch(FORBIDDEN);
  });
});
