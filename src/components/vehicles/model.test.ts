import { describe, expect, it } from "vitest";
import type { FillUpPoint } from "@/lib/finance/fuel";
import {
  buildVehicleView,
  fillUpLine,
  lastReadingLine,
  monthShortLabel,
  odometerHint,
  RANGE_COMPARE_NONE,
  RANGE_COMPARE_PROMPT,
  RANGE_COMPARE_REFILLED,
  rangeCompareView,
  rangeSentence,
  readingLine,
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
      expect(view.range.detail).toBe("Erro médio de 6,1% em 1 abastecimento.");
    }
    // Newest first; only the full tank that closes a stretch shows km/l.
    expect(view.items.map((item) => item.id)).toEqual(["c", "b", "a"]);
    expect(view.items[0]?.closesKmPerLiter).toBeCloseTo(12, 5);
    expect(view.items[1]?.closesKmPerLiter).toBeNull();
    expect(view.last).toEqual({ occurredOn: "2026-12-10", odometerKm: 10_420 });
    expect(view.months).toHaveLength(1);
    expect(plain(view.months[0]?.detail ?? "")).toBe(
      "3 abastecimentos · 75,00 l",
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

  it("keeps only the last six months", () => {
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
    expect(view.months).toHaveLength(6);
    expect(view.months[0]?.month).toBe("2026-08");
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

  it("compares with the full tank's range", () => {
    const view = rangeCompareView({
      ...base,
      odometerKm: 33_640,
      rangeKm: 420,
    });
    expect(view.canSave).toBe(true);
    expect(view.errors).toEqual({});
    expect(lines(view)).toEqual([
      "Desde 33.520 km (11/dez), você rodou 120 km e o painel baixou 140 km.",
      "O painel está descontando 16,7% a mais do que você roda.",
      // 44 l − 120 km ÷ 10,5 km/l ≈ 32,6 l → 33 l, 342 km → 340 km.
      "Pelo seu consumo médio (10,5 km/l), sobram cerca de 33 l para 340 km.",
    ]);
  });

  it("says less, accurate or that the dashboard went up", () => {
    const at = (rangeKm: number) =>
      lines(rangeCompareView({ ...base, odometerKm: 33_620, rangeKm }));
    expect(at(480)[1]).toBe(
      "O painel está descontando 20,0% a menos do que você roda.",
    );
    expect(at(460)[1]).toBe("O painel está acertando.");
    expect(at(570)[0]).toContain("o painel subiu 10 km.");
  });

  it("leaves the estimate out without the tank, the average or a full tank last", () => {
    const now = { odometerKm: 33_640, rangeKm: 420 };
    expect(
      rangeCompareView({ ...base, ...now, tankMl: null }).lines,
    ).toHaveLength(2);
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
    expect(lines(view)[0]).toBe(
      "Desde 33.580 km (14/dez), você rodou 60 km e o painel baixou 60 km.",
    );
    expect(lines(view)[1]).toBe("O painel está acertando.");
  });

  it("has no reference without readings or ranges", () => {
    const view = rangeCompareView({
      ...base,
      fillUps: [row("f", { odometerKm: 33_520 })],
      odometerKm: 33_640,
      rangeKm: 420,
    });
    expect(view.canSave).toBe(true);
    expect(view.lines).toEqual([RANGE_COMPARE_NONE]);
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
    expect(view.lines).toEqual([RANGE_COMPARE_REFILLED]);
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
