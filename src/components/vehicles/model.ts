import {
  averageKmPerLiter,
  averagePricePerLiterMillis,
  type ConsumptionSegment,
  consumptionSegments,
  costPerKmCents,
  type FillUpPoint,
  type FuelKind,
  monthlySpend,
  pricePerLiterMillis,
  rangeAccuracy,
  sortFillUps,
} from "@/lib/finance/fuel";
import { monthLabel, monthNameLabel } from "@/lib/format/date";
import {
  formatCostPerKm,
  formatKm,
  formatKmPerLiter,
  formatLiters,
  formatPercentDelta,
} from "@/lib/format/fuel";
import { FUEL_LABEL, fuelsFor, type VehicleFuel } from "@/lib/vehicles/rules";

/**
 * View-model of Veículos (doc 02 §6.21): pure, so the screens and the tests
 * share it. Every metric comes from src/lib/finance/fuel.
 */

/** "11,8 km/l · R$ 0,49/km", or what is still missing. */
export function vehicleSummaryLine(summary: {
  fillUpCount: number;
  kmPerLiter: number | null;
  costPerKmCents: number | null;
}): string {
  if (summary.fillUpCount === 0) return "Nenhum abastecimento ainda";
  if (summary.kmPerLiter === null || summary.costPerKmCents === null) {
    return "Sem consumo medido ainda";
  }
  return `${formatKmPerLiter(summary.kmPerLiter)} · ${formatCostPerKm(summary.costPerKmCents)}`;
}

/** "em dez" after the month's spend on the overview. */
export function monthShortLabel(todayIso: string): string {
  return `em ${monthNameLabel(todayIso.slice(0, 7)).slice(0, 3)}`;
}

/** "Veículos" row of Ajustes: "1 veículo", "3 veículos" or what it does. */
export function vehiclesSettingsLine(count: number): string {
  if (count === 0) return "Abastecimentos e consumo";
  return count === 1 ? "1 veículo" : `${count} veículos`;
}

export type FillUpItem = FillUpPoint & {
  /** km/l of the stretch this full tank closes. */
  closesKmPerLiter: number | null;
  transaction: { id: string; accountName: string } | null;
};

export type MonthItem = {
  month: string;
  label: string;
  detail: string;
  totalCents: number;
};

export type RangeView =
  | { kind: "no_tank" }
  | { kind: "no_readings" }
  | {
      kind: "readings";
      sentence: string;
      detail: string;
    };

export type VehicleView = {
  segments: ConsumptionSegment[];
  kmPerLiter: number | null;
  /** Flex only: per fuel, when measured on that fuel alone. */
  perFuel: { fuel: FuelKind; kmPerLiter: number | null }[];
  lastSegmentKmPerLiter: number | null;
  costPerKmCents: number | null;
  monthName: string;
  monthSpendCents: number;
  averagePriceMillis: number | null;
  range: RangeView;
  /** Last 6 months with fill-ups, newest first. */
  months: MonthItem[];
  /** Newest first, grouped by the screen by day. */
  items: FillUpItem[];
  /** The latest price paid per fuel (calculators). */
  lastPriceMillis: Partial<Record<FuelKind, number>>;
  /** The latest fill-up (the odometer hint of the sheet). */
  last: { occurredOn: string; odometerKm: number } | null;
};

/** The sentence of "Precisão da autonomia" for a mean signed error. */
export function rangeSentence(meanError: number): string {
  if (Math.abs(meanError) < 0.01) {
    return "O painel acerta: erro médio abaixo de 1%.";
  }
  return meanError > 0
    ? `O painel promete, em média, ${formatPercentDelta(meanError)} a mais do que o carro roda.`
    : `O painel promete, em média, ${formatPercentDelta(meanError)} a menos do que o carro roda.`;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function buildVehicleView(
  vehicle: {
    fuel: VehicleFuel;
    tankMl: number | null;
    fillUps: (FillUpPoint & {
      transaction: { id: string; accountName: string } | null;
    })[];
  },
  todayIso: string,
): VehicleView {
  const points = sortFillUps(vehicle.fillUps);
  const segments = consumptionSegments(points);
  const closing = new Map(segments.map((s) => [s.toId, s.kmPerLiter]));
  const month = todayIso.slice(0, 7);
  const spend = monthlySpend(points);
  const accuracy = rangeAccuracy(points, segments, vehicle.tankMl);
  let range: RangeView;
  if (!vehicle.tankMl) range = { kind: "no_tank" };
  else if (accuracy.meanError === null || accuracy.meanAbsError === null) {
    range = { kind: "no_readings" };
  } else {
    range = {
      kind: "readings",
      sentence: rangeSentence(accuracy.meanError),
      detail: `Erro médio de ${formatPercentDelta(accuracy.meanAbsError)} em ${plural(accuracy.readings.length, "abastecimento", "abastecimentos")}.`,
    };
  }
  const lastPriceMillis: Partial<Record<FuelKind, number>> = {};
  for (const point of points) {
    if (point.litersMl > 0) {
      lastPriceMillis[point.fuel] = pricePerLiterMillis(
        point.totalCents,
        point.litersMl,
      );
    }
  }
  const lastPoint = points.at(-1);
  return {
    segments,
    kmPerLiter: averageKmPerLiter(segments),
    perFuel:
      vehicle.fuel === "flex"
        ? fuelsFor("flex").map((fuel) => ({
            fuel,
            kmPerLiter: averageKmPerLiter(segments, fuel),
          }))
        : [],
    lastSegmentKmPerLiter: segments.at(-1)?.kmPerLiter ?? null,
    costPerKmCents: costPerKmCents(segments),
    monthName: monthNameLabel(month),
    monthSpendCents:
      spend.find((entry) => entry.month === month)?.totalCents ?? 0,
    averagePriceMillis: averagePricePerLiterMillis(points),
    range,
    months: spend
      .slice(-6)
      .reverse()
      .map((entry) => ({
        month: entry.month,
        label: monthLabel(entry.month),
        detail: `${plural(entry.count, "abastecimento", "abastecimentos")} · ${formatLiters(entry.litersMl)}`,
        totalCents: entry.totalCents,
      })),
    items: [...points].reverse().map((point) => ({
      ...point,
      closesKmPerLiter: closing.get(point.id) ?? null,
      transaction:
        vehicle.fillUps.find((each) => each.id === point.id)?.transaction ??
        null,
    })),
    lastPriceMillis,
    last: lastPoint
      ? { occurredOn: lastPoint.occurredOn, odometerKm: lastPoint.odometerKm }
      : null,
  };
}

/** "12.340 km · 40,12 l · Gasolina" of a fill-up row. */
export function fillUpLine(point: FillUpPoint): string {
  return `${formatKm(point.odometerKm)} · ${formatLiters(point.litersMl)} · ${FUEL_LABEL[point.fuel]}`;
}

/** "Último: 12.340 km em 5/dez" under the odometer field. */
export function odometerHint(
  last: { occurredOn: string; odometerKm: number } | null,
  shortDate: (date: string) => string,
): string | null {
  if (!last) return null;
  return `Último: ${formatKm(last.odometerKm)} em ${shortDate(last.occurredOn)}`;
}
