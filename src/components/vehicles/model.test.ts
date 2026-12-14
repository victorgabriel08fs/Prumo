import { describe, expect, it } from "vitest";
import type { FillUpPoint } from "@/lib/finance/fuel";
import {
  buildVehicleView,
  fillUpLine,
  monthShortLabel,
  odometerHint,
  rangeSentence,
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
