import { describe, expect, it } from "vitest";
import type { FillUpPoint } from "@/lib/finance/fuel";
import {
  buildVehicleView,
  fillUpLine,
  lastReadingLine,
  monthShortLabel,
  monthSpendLine,
  monthSpendSpoken,
  odometerHint,
  precisionSummary,
  RANGE_COMPARE_NONE,
  RANGE_COMPARE_PROMPT,
  RANGE_COMPARE_REFILLED,
  RANGE_NEEDS_AVERAGE,
  RANGE_NEEDS_TANK,
  rangeCompareView,
  rangeSentence,
  readingLine,
  readingPrecisionSeries,
  vehicleSummaryLine,
  vehiclesSettingsLine,
} from "./model";

const plain = (text: string | null) => (text ?? "").replaceAll(" ", " ");

function row(
  id: string,
  over: Partial<FillUpPoint> = {},
): FillUpPoint & { transaction: null } {
  return {
    id,
    occurredOn: "2026-12-01",
    odometerKm: 10_000,
    litersMl: 40_000,
    totalCents: 23_600,
    fuel: "gasoline",
    fullTank: true,
    missedPrevious: false,
    dashboardRangeKm: null,
    transaction: null,
    ...over,
  };
}

const TODAY = "2026-12-14";

describe("vehicleSummaryLine", () => {
  it("says what is missing, then the numbers", () => {
    expect(
      vehicleSummaryLine({
        fillUpCount: 0,
        kmPerLiter: null,
        costPerKmCents: null,
      }),
    ).toBe("Nenhum abastecimento ainda");
    expect(
      vehicleSummaryLine({
        fillUpCount: 2,
        kmPerLiter: null,
        costPerKmCents: null,
      }),
    ).toBe("Sem consumo medido ainda");
    expect(
      plain(
        vehicleSummaryLine({
          fillUpCount: 3,
          kmPerLiter: 11.8,
          costPerKmCents: 49.17,
        }),
      ),
    ).toBe("11,8 km/l · R$ 0,49/km");
  });
});

describe("small labels", () => {
  it("names the month and counts vehicles", () => {
    expect(monthShortLabel(TODAY)).toBe("em dez");
    expect(vehiclesSettingsLine(0)).toBe("Abastecimentos e consumo");
    expect(vehiclesSettingsLine(1)).toBe("1 veículo");
    expect(vehiclesSettingsLine(3)).toBe("3 veículos");
  });

  it("writes the fill-up line and the odometer hint", () => {
    expect(plain(fillUpLine(row("a", { odometerKm: 12_340 })))).toBe(
      "12.340 km · 40,00 l · Gasolina",
    );
    expect(odometerHint(null, () => "x")).toBeNull();
    expect(
      plain(
        odometerHint(
          { occurredOn: "2026-12-05", odometerKm: 12_340 },
          () => "5/dez",
        ),
      ),
    ).toBe("Último: 12.340 km em 5/dez");
  });

  it("writes the range sentence by the sign of the error", () => {
    expect(rangeSentence(0.0606)).toBe(
      "O painel promete, em média, 6,1% a mais do que o carro roda.",
    );
    expect(rangeSentence(-0.0606)).toBe(
      "O painel promete, em média, 6,1% a menos do que o carro roda.",
    );
    expect(rangeSentence(0.004)).toBe(
      "O painel acerta: erro médio abaixo de 1%.",
    );
  });
});

describe("buildVehicleView", () => {
  const reference = [
    row("a", {
      odometerKm: 10_000,
      occurredOn: "2026-12-01",
      dashboardRangeKm: 560,
    }),
    row("b", {
      odometerKm: 10_200,
      occurredOn: "2026-12-05",
      litersMl: 20_000,
      totalCents: 11_800,
      fullTank: false,
    }),
    row("c", {
      odometerKm: 10_420,
      occurredOn: "2026-12-10",
      litersMl: 15_000,
      totalCents: 8_850,
    }),
  ];

  it("measures the reference case of doc 03 §15", () => {
    const view = buildVehicleView(
      { fuel: "gasoline", tankMl: 44_000, fillUps: reference },
      TODAY,
    );
    expect(view.kmPerLiter).toBeCloseTo(12, 5);
    expect(view.costPerKmCents).toBeCloseTo(49.17, 2);
    expect(view.lastSegmentKmPerLiter).toBeCloseTo(12, 5);
    expect(view.averagePriceMillis).toBe(5900);
    expect(view.monthSpendCents).toBe(23_600 + 11_800 + 8_850);
    expect(view.perFuel).toEqual([]);
    expect(view.range.kind).toBe("readings");
    if (view.range.kind === "readings") {
      expect(view.range.sentence).toContain("6,1% a mais");
      expect(view.range.detail).toBe(
        "Precisão média de 94% em 1 abastecimento.",
      );
    }
    // Newest first; only the full tank that closes a stretch shows km/l.
    expect(view.items.map((item) => item.id)).toEqual(["c", "b", "a"]);
    expect(view.items[0]?.closesKmPerLiter).toBeCloseTo(12, 5);
    expect(view.items[1]?.closesKmPerLiter).toBeNull();
    expect(view.last).toEqual({ occurredOn: "2026-12-10", odometerKm: 10_420 });
    const december = view.monthSeries.at(-1);
    expect(december?.count).toBe(3);
    expect(plain(monthSpendLine(december as never))).toBe(
      "dezembro de 2026 · 3 abastecimentos · 75,00 l",
    );
  });

  it("shows no metrics without two full tanks, and the range states without a tank", () => {
    const view = buildVehicleView(
      { fuel: "gasoline", tankMl: null, fillUps: [reference[0] as never] },
      TODAY,
    );
    expect(view.kmPerLiter).toBeNull();
    expect(view.costPerKmCents).toBeNull();
    expect(view.range.kind).toBe("no_tank");
    const withTank = buildVehicleView(
      { fuel: "gasoline", tankMl: 44_000, fillUps: [row("a")] },
      TODAY,
    );
    expect(withTank.range.kind).toBe("no_readings");
  });

  it("splits a flex vehicle's consumption by fuel and tracks the last prices", () => {
    const view = buildVehicleView(
      {
        fuel: "flex",
        tankMl: null,
        fillUps: [
          row("a", { odometerKm: 10_000 }),
          row("b", { odometerKm: 10_480, occurredOn: "2026-12-05" }),
          row("c", {
            odometerKm: 10_880,
            occurredOn: "2026-12-10",
            fuel: "ethanol",
            totalCents: 16_000,
          }),
        ],
      },
      TODAY,
    );
    expect(view.perFuel.map((entry) => entry.fuel)).toEqual([
      "gasoline",
      "ethanol",
    ]);
    expect(view.perFuel[0]?.kmPerLiter).toBeCloseTo(12, 5);
    expect(view.perFuel[1]?.kmPerLiter).toBeCloseTo(10, 5);
    expect(view.lastPriceMillis.ethanol).toBe(4000);
    expect(view.lastPriceMillis.gasoline).toBe(5900);
  });

  it("keeps six contiguous months ending in the current one, with zeros", () => {
    const fillUps = Array.from({ length: 8 }, (_, index) =>
      row(`f${index}`, {
        occurredOn: `2026-0${index + 1}-10`,
        odometerKm: 10_000 + index * 400,
      }),
    );
    const view = buildVehicleView(
      { fuel: "gasoline", tankMl: null, fillUps },
      "2026-08-20",
    );
    expect(view.monthSeries.map((point) => point.month)).toEqual([
      "2026-03",
      "2026-04",
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
    ]);
    expect(view.monthSeries.map((point) => point.count)).toEqual([
      1, 1, 1, 1, 1, 1,
    ]);
  });

  it("fills the months without fill-ups with zeros and marks the current one", () => {
    const view = buildVehicleView(
      {
        fuel: "gasoline",
        tankMl: null,
        fillUps: [row("a", { occurredOn: "2026-07-10" })],
      },
      "2026-12-14",
    );
    expect(view.monthSeries.map((point) => point.month)).toEqual([
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(view.monthSeries.map((point) => point.totalCents)).toEqual([
      23_600, 0, 0, 0, 0, 0,
    ]);
    expect(view.monthSeries.map((point) => point.partial)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
    expect(view.monthSeries[0]?.abbrev).toBe("jul");
  });

  it("crosses the year boundary", () => {
    const view = buildVehicleView(
      { fuel: "gasoline", tankMl: null, fillUps: [row("a")] },
      "2027-02-03",
    );
    expect(view.monthSeries.map((point) => point.month)).toEqual([
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });

  it("words the strip and the spoken column, hiding amounts in privacy mode", () => {
    const view = buildVehicleView(
      {
        fuel: "gasoline",
        tankMl: null,
        fillUps: [row("a", { occurredOn: "2026-12-01" })],
      },
      TODAY,
    );
    const [november, december] = view.monthSeries.slice(-2);
    expect(monthSpendLine(november as never)).toBe(
      "novembro de 2026 · nenhum abastecimento",
    );
    expect(monthSpendSpoken(november as never)).toBe(
      "novembro de 2026: nenhum abastecimento",
    );
    expect(plain(monthSpendSpoken(december as never))).toBe(
      "dezembro de 2026: R$ 236 em 1 abastecimento",
    );
    expect(monthSpendSpoken(december as never, { hideValues: true })).toBe(
      "dezembro de 2026: valor oculto em 1 abastecimento",
    );
  });
});

describe("range readings", () => {
  const reading = {
    id: "r1",
    occurredOn: "2026-12-14",
    odometerKm: 33_640,
    rangeKm: 420,
  };

  it("describes a saved reading and the latest one", () => {
    expect(plain(readingLine(reading))).toBe(
      "33.640 km · painel 420 km · 14/dez",
    );
    expect(lastReadingLine([])).toBeNull();
    expect(
      plain(
        lastReadingLine([
          { ...reading, id: "r0", odometerKm: 33_580, rangeKm: 450 },
          reading,
        ]),
      ),
    ).toBe("Última leitura: 33.640 km, painel 420 km (14/dez).");
  });
});

describe("rangeCompareView", () => {
  // The example of the plan: full tank at 33.520 km with 560 km on the
  // dashboard, 44 l tank, 10,5 km/l.
  const full = row("f", {
    occurredOn: "2026-12-11",
    odometerKm: 33_520,
    dashboardRangeKm: 560,
  });
  const base = {
    fillUps: [full],
    readings: [],
    initialOdometerKm: 30_000,
    tankMl: 44_000,
    kmPerLiter: 10.5,
    odometerKm: null,
    rangeKm: null,
  };
  const lines = (view: { lines: string[] }) => view.lines.map(plain);

  it("asks for both fields first", () => {
    const view = rangeCompareView(base);
    expect(plain(view.hint)).toBe("Último: 33.520 km");
    expect(view.canSave).toBe(false);
    expect(view.lines).toEqual([RANGE_COMPARE_PROMPT]);
  });

  it("measures the on-board computer's precision right now", () => {
    const view = rangeCompareView({
      ...base,
      odometerKm: 33_640,
      rangeKm: 420,
    });
    expect(view.canSave).toBe(true);
    expect(view.errors).toEqual({});
    // 44 l − 120 km ÷ 10,5 km/l ≈ 32,6 l → 342 km; 420 is 22,8% more: 77%.
    expect(plain(view.headline)).toBe("Precisão do computador de bordo: 77%");
    expect(lines(view)).toEqual([
      "O painel mostra 420 km. Pelo seu consumo médio (10,5 km/l), sobram cerca de 33 l, que rendem 340 km.",
      "O painel promete 22,8% a mais do que o tanque rende.",
      "Desde 33.520 km (11/dez), você rodou 120 km e o painel baixou 140 km. Nesse trecho, a precisão foi de 83%.",
    ]);
  });

  it("says less or accurate against the fuel left", () => {
    // 100 km: 44 l − 9,52 l = 34,48 l → 362 km.
    const at = (rangeKm: number) =>
      rangeCompareView({ ...base, odometerKm: 33_620, rangeKm });
    expect(lines(at(300))[1]).toBe(
      "O painel promete 17,1% a menos do que o tanque rende.",
    );
    expect(plain(at(300).headline)).toBe(
      "Precisão do computador de bordo: 83%",
    );
    expect(lines(at(362))[1]).toBe("O painel está acertando.");
    expect(plain(at(362).headline)).toBe(
      "Precisão do computador de bordo: 100%",
    );
    expect(lines(at(570))[2]).toContain("o painel subiu 10 km.");
  });

  it("adds partial fill-ups since the full tank to the fuel left", () => {
    const view = rangeCompareView({
      ...base,
      fillUps: [
        full,
        row("p", {
          odometerKm: 33_700,
          fullTank: false,
          litersMl: 10_000,
          occurredOn: "2026-12-13",
        }),
      ],
      odometerKm: 33_730,
      rangeKm: 330,
    });
    // 44 l − 210 km ÷ 10,5 km/l + 10 l = 34 l → 357 km.
    expect(lines(view)[0]).toBe(
      "O painel mostra 330 km. Pelo seu consumo médio (10,5 km/l), sobram cerca de 34 l, que rendem 360 km.",
    );
    expect(plain(view.headline)).toBe("Precisão do computador de bordo: 92%");
    expect(view.lines).toHaveLength(2);
  });

  it("falls back to the stretch since the reference without the tank or the average", () => {
    const now = { odometerKm: 33_640, rangeKm: 420 };
    const noTank = rangeCompareView({ ...base, ...now, tankMl: null });
    expect(plain(noTank.headline)).toBe("Precisão do computador de bordo: 83%");
    expect(lines(noTank)).toEqual([
      "Desde 33.520 km (11/dez), você rodou 120 km e o painel baixou 140 km.",
      "O painel está descontando 16,7% a mais do que você roda.",
    ]);
    expect(
      rangeCompareView({ ...base, ...now, kmPerLiter: null }).lines,
    ).toHaveLength(2);
  });

  it("compares with a saved reading after the full tank", () => {
    const view = rangeCompareView({
      ...base,
      readings: [reading(33_580, 470)],
      odometerKm: 33_640,
      rangeKm: 410,
    });
    expect(plain(view.hint)).toBe("Último: 33.580 km");
    expect(lines(view)[2]).toBe(
      "Desde 33.580 km (14/dez), você rodou 60 km e o painel baixou 60 km. Nesse trecho, a precisão foi de 100%.",
    );
  });

  it("still measures without a previous reading", () => {
    const view = rangeCompareView({
      ...base,
      fillUps: [row("f", { odometerKm: 33_520 })],
      odometerKm: 33_640,
      rangeKm: 420,
    });
    expect(view.canSave).toBe(true);
    expect(plain(view.headline)).toBe("Precisão do computador de bordo: 77%");
    expect(view.lines).toHaveLength(2);
  });

  it("says what is missing when nothing can be measured", () => {
    const view = rangeCompareView({
      ...base,
      fillUps: [row("f", { odometerKm: 33_520 })],
      tankMl: null,
      odometerKm: 33_640,
      rangeKm: 420,
    });
    expect(view.headline).toBeNull();
    expect(view.lines).toEqual([RANGE_COMPARE_NONE, RANGE_NEEDS_TANK]);
    expect(
      rangeCompareView({
        ...base,
        fillUps: [row("f", { odometerKm: 33_520 })],
        kmPerLiter: null,
        odometerKm: 33_640,
        rangeKm: 420,
      }).lines,
    ).toEqual([RANGE_COMPARE_NONE, RANGE_NEEDS_AVERAGE]);
  });

  it("does not compare across a fill-up", () => {
    const view = rangeCompareView({
      ...base,
      readings: [reading(33_580, 470)],
      fillUps: [
        full,
        row("p", {
          odometerKm: 33_600,
          fullTank: false,
          occurredOn: "2026-12-13",
        }),
      ],
      odometerKm: 33_640,
      rangeKm: 410,
    });
    expect(plain(view.hint)).toBe("Último: 33.600 km");
    // The fuel left still gives the precision; the stretch is left out.
    expect(view.headline).not.toBeNull();
    expect(view.lines).toHaveLength(2);
    expect(
      rangeCompareView({
        ...base,
        tankMl: null,
        readings: [reading(33_580, 470)],
        fillUps: [
          full,
          row("p", {
            odometerKm: 33_600,
            fullTank: false,
            occurredOn: "2026-12-13",
          }),
        ],
        odometerKm: 33_640,
        rangeKm: 410,
      }).lines,
    ).toEqual([RANGE_COMPARE_REFILLED, RANGE_NEEDS_TANK]);
  });

  it("checks the fields", () => {
    expect(
      rangeCompareView({ ...base, odometerKm: 33_520, rangeKm: 420 }).errors,
    ).toEqual({
      odometer: expect.stringContaining(
        "maior que o do último abastecimento (33.520",
      ),
    });
    expect(
      rangeCompareView({
        ...base,
        readings: [reading(33_580, 470)],
        odometerKm: 33_500,
        rangeKm: 0,
      }).errors.odometer,
    ).toContain("maior que o da leitura anterior (33.580");
    expect(
      rangeCompareView({
        ...base,
        fillUps: [],
        odometerKm: 29_000,
        rangeKm: 100,
      }).errors.odometer,
    ).toContain("menor que o inicial do veículo");
    const tooFar = rangeCompareView({
      ...base,
      odometerKm: 33_640,
      rangeKm: 3001,
    });
    expect(tooFar.errors.range).toBe("Use um número entre 0 e 3.000 km.");
    expect(tooFar.canSave).toBe(false);
    expect(tooFar.lines).toEqual([]);
    expect(
      rangeCompareView({ ...base, odometerKm: 33_640, rangeKm: 0 }).canSave,
    ).toBe(true);
  });

  function reading(odometerKm: number, rangeKm: number) {
    return { id: `r${odometerKm}`, occurredOn: TODAY, odometerKm, rangeKm };
  }
});

describe("readingPrecisionSeries", () => {
  const full = row("f", {
    occurredOn: "2026-12-11",
    odometerKm: 33_520,
    dashboardRangeKm: 560,
  });
  const reading = (id: string, odometerKm: number, rangeKm: number) => ({
    id,
    occurredOn: "2026-12-14",
    odometerKm,
    rangeKm,
  });
  const common = { tankMl: 44_000, kmPerLiter: 10.5 };
  const shown = (precision: number) => `${Math.round(precision * 100)}%`;

  it("gives what the form shows for the reading, ordered by odometer", () => {
    const readings = [reading("b", 33_700, 330), reading("a", 33_640, 420)];
    const series = readingPrecisionSeries({
      ...common,
      fillUps: [full],
      readings,
    });
    expect(series.map((point) => point.id)).toEqual(["a", "b"]);
    for (const point of series) {
      const view = rangeCompareView({
        ...common,
        fillUps: [full],
        readings: readings.filter((r) => r.odometerKm < point.odometerKm),
        initialOdometerKm: null,
        odometerKm: point.odometerKm,
        rangeKm: readings.find((r) => r.id === point.id)?.rangeKm ?? null,
      });
      expect(plain(view.headline)).toBe(
        `Precisão do computador de bordo: ${shown(point.precision)}`,
      );
    }
    expect(shown(series[0]?.precision ?? 0)).toBe("77%");
  });

  it("ignores fill-ups and readings that came after", () => {
    const alone = readingPrecisionSeries({
      ...common,
      fillUps: [full],
      readings: [reading("a", 33_640, 420)],
    });
    const later = readingPrecisionSeries({
      ...common,
      fillUps: [
        full,
        row("g", { odometerKm: 34_000, fullTank: true, dashboardRangeKm: 500 }),
      ],
      readings: [reading("a", 33_640, 420), reading("z", 33_900, 100)],
    });
    expect(later[0]).toEqual(alone[0]);
  });

  it("leaves out readings that cannot be measured", () => {
    // Nothing before it, and a fill-up in between (the tank was refilled).
    const series = readingPrecisionSeries({
      ...common,
      fillUps: [full],
      readings: [reading("early", 33_000, 400), reading("a", 33_640, 420)],
    });
    expect(series.map((point) => point.id)).toEqual(["a"]);
    expect(
      readingPrecisionSeries({ ...common, fillUps: [], readings: [] }),
    ).toEqual([]);
  });

  it("summarises the series for a screen reader", () => {
    const series = readingPrecisionSeries({
      ...common,
      fillUps: [full],
      readings: [reading("a", 33_640, 420), reading("b", 33_700, 330)],
    });
    expect(precisionSummary(series)).toMatch(
      /^Precisão do computador de bordo em 2 leituras: de \d+% a \d+%, última \d+%\.$/,
    );
    expect(precisionSummary([])).toBe("");
  });
});
