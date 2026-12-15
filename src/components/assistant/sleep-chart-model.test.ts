import { describe, expect, it } from "vitest";
import {
  sleepAxisTicks,
  sleepChartModel,
  sleepChartSummary,
  sleepNightValueText,
} from "./sleep-chart-model";

const TODAY = "2026-12-15";

/** 30 days, today first; `nights` maps an offset (0 = today) to hours data. */
function history(
  nights: Record<number, [minutes: number, quality: number, energy: number]>,
) {
  return Array.from({ length: 30 }, (_, offset) => {
    const date = new Date(Date.UTC(2026, 11, 15 - offset));
    const day = date.toISOString().slice(0, 10);
    const night = nights[offset];
    return {
      day,
      entry: night
        ? {
            day,
            minutes: night[0],
            quality: night[1] as 1,
            energy: night[2] as 1,
          }
        : null,
    };
  });
}

describe("sleepAxisTicks", () => {
  it("reaches 8h at least, in steps of 4h", () => {
    expect(sleepAxisTicks(0).values).toEqual([0, 240, 480]);
    expect(sleepAxisTicks(480).values).toEqual([0, 240, 480]);
  });

  it("grows to the longest night, up to 16h (4 intervals)", () => {
    expect(sleepAxisTicks(600).values).toEqual([0, 240, 480, 720]);
    expect(sleepAxisTicks(721).max).toBe(960);
    const top = sleepAxisTicks(960);
    expect(top.values).toEqual([0, 240, 480, 720, 960]);
    expect(top.values.length - 1).toBeLessThanOrEqual(4);
  });
});

describe("sleepChartModel", () => {
  const model = sleepChartModel(
    history({ 0: [420, 4, 3], 1: [540, 2, 2], 5: [270, 1, 1] }),
  );

  it("puts the oldest night first and today last", () => {
    expect(model.bars).toHaveLength(30);
    expect(model.bars[0]?.day).toBe("2026-11-16");
    expect(model.bars[29]?.day).toBe(TODAY);
  });

  it("scales the heights to the axis and leaves the empty days at zero", () => {
    expect(model.ticks.max).toBe(720);
    expect(model.bars[29]?.heightPercent).toBeCloseTo((420 / 720) * 100);
    expect(model.bars[28]?.heightPercent).toBeCloseTo(75);
    expect(model.bars[0]).toMatchObject({ minutes: null, heightPercent: 0 });
  });

  it("puts the 7h rule at its height from the top", () => {
    expect(model.targetTopPercent).toBeCloseTo(100 - (420 / 720) * 100);
  });

  it("counts, averages and finds the longest and the shortest", () => {
    expect(model.recorded).toBe(3);
    expect(model.averageMinutes).toBe(410);
    expect(model.enough).toBe(2);
    expect(model.longest).toEqual({ day: "2026-12-14", minutes: 540 });
    expect(model.shortest).toEqual({ day: "2026-12-10", minutes: 270 });
  });

  it("labels the first day, the middle one and today", () => {
    expect(model.xLabels).toEqual([
      { index: 0, label: "16/nov" },
      { index: 15, label: "1/dez" },
      { index: 29, label: "Hoje" },
    ]);
  });
});

describe("sleepChartSummary", () => {
  it("tells the count, the mean, the 7h nights and the extremes", () => {
    const model = sleepChartModel(
      history({ 0: [420, 4, 3], 1: [540, 2, 2], 5: [270, 1, 1] }),
    );
    expect(sleepChartSummary(model)).toBe(
      "Horas de sono nos últimos 30 dias: 3 noites registradas, média de 6h50, 2 com 7h ou mais. Mais longa: 9h, em 14/dez; mais curta: 4h30, em 10/dez.",
    );
  });

  it("says 1 night without extremes, or none", () => {
    expect(
      sleepChartSummary(sleepChartModel(history({ 3: [450, 3, 3] }))),
    ).toBe("Horas de sono nos últimos 30 dias: 1 noite registrada, 7h30.");
    expect(sleepChartSummary(sleepChartModel(history({})))).toBe(
      "Horas de sono nos últimos 30 dias: nenhuma noite registrada.",
    );
  });
});

describe("sleepNightValueText", () => {
  const model = sleepChartModel(history({ 6: [390, 2, 2], 0: [420, 4, 3] }));
  it("speaks the date, the hours, the quality and the energy", () => {
    expect(sleepNightValueText(model.bars[23] as never, TODAY)).toBe(
      "9 de dezembro de 2026: 6 horas e 30 minutos, dormiu mal, energia baixa",
    );
  });

  it("says a day without record, and marks today", () => {
    expect(sleepNightValueText(model.bars[0] as never, TODAY)).toBe(
      "16 de novembro de 2026: sem registro",
    );
    expect(sleepNightValueText(model.bars[29] as never, TODAY)).toBe(
      "Hoje, 15 de dezembro de 2026: 7 horas, dormiu bem, energia média",
    );
  });
});
