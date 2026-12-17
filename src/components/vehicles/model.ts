import { type SpokenOptions, spokenMoney } from "@/components/charts/format";
import { addMonths, isoMonth, parseMonth } from "@/lib/finance/dates";
import {
  averageKmPerLiter,
  averagePricePerLiterMillis,
  type ConsumptionSegment,
  checkDashboardRange,
  compareRange,
  consumptionSegments,
  costPerKmCents,
  estimateFuelLeft,
  type FillUpPoint,
  type FuelKind,
  monthlySpend,
  pricePerLiterMillis,
  type RangeReference,
  rangeAccuracy,
  rangePrecision,
  rangeReference,
  type SavedRangeReading,
  sortFillUps,
} from "@/lib/finance/fuel";
import { monthLabel, monthNameLabel, shortDateLabel } from "@/lib/format/date";
import {
  formatCostPerKm,
  formatKm,
  formatKmPerLiter,
  formatLiters,
  formatPercentDelta,
} from "@/lib/format/fuel";
import {
  FUEL_LABEL,
  fuelsFor,
  RANGE_MAX_KM,
  READING_RANGE_MIN_KM,
  type VehicleFuel,
} from "@/lib/vehicles/rules";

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

/** One month of "Gasto por mês": zeros when there was no fill-up. */
export type MonthPoint = {
  /** `YYYY-MM`. */
  month: string;
  /** "dez": under the column. */
  abbrev: string;
  totalCents: number;
  count: number;
  litersMl: number;
  /** The month still running ("até hoje"). */
  partial: boolean;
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
  /** The last 6 contiguous months up to the current one, oldest first. */
  monthSeries: MonthPoint[];
  /** Newest first, grouped by the screen by day. */
  items: FillUpItem[];
  /** The latest price paid per fuel (calculators). */
  lastPriceMillis: Partial<Record<FuelKind, number>>;
  /** The latest fill-up (the odometer hint of the sheet). */
  last: { occurredOn: string; odometerKm: number } | null;
  /** "Última leitura: …" of "Precisão da autonomia", with a saved one. */
  lastReadingLine: string | null;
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

/** "92%": the on-board computer's precision, a whole percentage. */
export function formatPrecision(precision: number): string {
  return `${Math.round(precision * 100)}%`;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * The 6 months ending in `current` (`YYYY-MM`), oldest first, with zeros
 * where there was no fill-up.
 */
export function monthSeries(
  spend: readonly {
    month: string;
    totalCents: number;
    litersMl: number;
    count: number;
  }[],
  current: string,
): MonthPoint[] {
  const byMonth = new Map(spend.map((entry) => [entry.month, entry]));
  return Array.from({ length: 6 }, (_, index) => {
    const month = isoMonth(addMonths(parseMonth(current), index - 5));
    const entry = byMonth.get(month);
    return {
      month,
      abbrev: monthNameLabel(month).slice(0, 3),
      totalCents: entry?.totalCents ?? 0,
      count: entry?.count ?? 0,
      litersMl: entry?.litersMl ?? 0,
      partial: month === current,
    };
  });
}

/** "dezembro de 2026 · 3 abastecimentos · 112,40 l · R$ 420,00" pieces. */
export function monthSpendLine(point: MonthPoint): string {
  const name = monthLabel(point.month);
  if (point.count === 0) return `${name} · nenhum abastecimento`;
  return `${name} · ${plural(point.count, "abastecimento", "abastecimentos")} · ${formatLiters(point.litersMl)}`;
}

/** What a screen reader hears for a column: "dezembro de 2026: R$ 420,00 em 3 abastecimentos". */
export function monthSpendSpoken(
  point: MonthPoint,
  { hideValues = false }: SpokenOptions = {},
): string {
  const name = monthLabel(point.month);
  if (point.count === 0) return `${name}: nenhum abastecimento`;
  return `${name}: ${spokenMoney(point.totalCents, { hideValues })} em ${plural(point.count, "abastecimento", "abastecimentos")}`;
}

export function buildVehicleView(
  vehicle: {
    fuel: VehicleFuel;
    tankMl: number | null;
    fillUps: (FillUpPoint & {
      transaction: { id: string; accountName: string } | null;
    })[];
    rangeReadings?: SavedRangeReading[];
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
      detail: `Precisão média de ${formatPrecision(rangePrecision(accuracy.meanAbsError))} em ${plural(accuracy.readings.length, "abastecimento", "abastecimentos")}.`,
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
    monthSeries: monthSeries(spend, month),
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
    lastReadingLine: lastReadingLine(vehicle.rangeReadings ?? []),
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

// ---------------------------------------------------------------- range readings

function latestReading(
  readings: readonly SavedRangeReading[],
): SavedRangeReading | null {
  let latest: SavedRangeReading | null = null;
  for (const reading of readings) {
    if (!latest || reading.odometerKm > latest.odometerKm) latest = reading;
  }
  return latest;
}

/** "Última leitura: 33.640 km, painel 420 km (14/dez)."; null without any. */
export function lastReadingLine(
  readings: readonly SavedRangeReading[],
): string | null {
  const latest = latestReading(readings);
  if (!latest) return null;
  return `Última leitura: ${formatKm(latest.odometerKm)}, painel ${formatKm(latest.rangeKm)} (${shortDateLabel(latest.occurredOn)}).`;
}

/** "33.640 km · painel 420 km · 14/dez" of a saved reading's row. */
export function readingLine(reading: SavedRangeReading): string {
  return `${formatKm(reading.odometerKm)} · painel ${formatKm(reading.rangeKm)} · ${shortDateLabel(reading.occurredOn)}`;
}

export const READING_RANGE_ERROR = "Use um número entre 0 e 3.000 km.";
export const RANGE_COMPARE_PROMPT =
  "Informe o odômetro e a autonomia do painel.";
export const RANGE_COMPARE_NONE =
  "Ainda não há leitura anterior. Salve esta para comparar na próxima.";
export const RANGE_COMPARE_REFILLED =
  "Você abasteceu depois da última leitura. Salve esta para comparar na próxima.";
/** How many saved readings "Comparar autonomia" lists (the latest ones). */
export const RANGE_READINGS_SHOWN = 5;

export const RANGE_NEEDS_TANK =
  "Informe a capacidade do tanque no veículo para medir a precisão na hora.";
export const RANGE_NEEDS_AVERAGE =
  "Com dois abastecimentos de tanque cheio, a gente mede a precisão na hora.";
export const RANGE_NEEDS_FULL_TANK =
  "Depois do próximo tanque cheio, a gente mede a precisão na hora.";

export type RangeCompareInput = {
  fillUps: readonly FillUpPoint[];
  readings: readonly SavedRangeReading[];
  initialOdometerKm: number | null;
  tankMl: number | null;
  /** The vehicle's average consumption, for what is left in the tank. */
  kmPerLiter: number | null;
  /** What is typed, as numbers (null while empty). */
  odometerKm: number | null;
  rangeKm: number | null;
};

export type RangeCompareView = {
  /** "Último: 33.520 km" under the odometer field. */
  hint: string | null;
  errors: { odometer?: string; range?: string };
  /** Both fields filled and valid: the reading can be saved. */
  canSave: boolean;
  /** "Precisão do computador de bordo: 92%", when it can be measured. */
  headline: string | null;
  /** The live result, one sentence per line. */
  lines: string[];
};

type ReadingMeasure = {
  /** Why there is no trend: a fill-up since the reference, or no reference. */
  referenceKind: "none" | "refilled" | "ok";
  left: ReturnType<typeof estimateFuelLeft> | null;
  now: ReturnType<typeof checkDashboardRange> | null;
  trend: {
    reference: RangeReference;
    result: ReturnType<typeof compareRange>;
  } | null;
};

/**
 * What a reading (odometer, dashboard range) measures against the fill-ups and
 * readings given: 1. right now, the dashboard against the fuel left by the
 * average consumption since the last full tank (partial fill-ups added);
 * 2. since the reference, did the dashboard go down as much as the car was
 * driven? Shared by the form and the precision chart.
 */
function measureReading(
  input: Pick<
    RangeCompareInput,
    "fillUps" | "readings" | "tankMl" | "kmPerLiter"
  >,
  odometer: number,
  range: number,
): ReadingMeasure {
  let lastFull: FillUpPoint | null = null;
  for (const point of input.fillUps) {
    if (!point.fullTank || point.odometerKm > odometer) continue;
    if (!lastFull || point.odometerKm > lastFull.odometerKm) lastFull = point;
  }
  let addedMl = 0;
  for (const point of input.fillUps) {
    if (
      lastFull &&
      point.odometerKm > lastFull.odometerKm &&
      point.odometerKm <= odometer
    ) {
      addedMl += point.litersMl;
    }
  }
  const left =
    lastFull && input.kmPerLiter !== null
      ? estimateFuelLeft({
          tankMl: input.tankMl,
          kmPerLiter: input.kmPerLiter,
          lastFullTankOdometerKm: lastFull.odometerKm,
          nowOdometerKm: odometer,
          addedMl,
        })
      : null;
  const now = left && left.km > 0 ? checkDashboardRange(range, left.km) : null;
  const found = rangeReference(input.fillUps, input.readings, odometer);
  const trend =
    found.kind === "ok"
      ? {
          reference: found.reference,
          result: compareRange(found.reference, {
            odometerKm: odometer,
            rangeKm: range,
          }),
        }
      : null;
  return { referenceKind: found.kind, left, now, trend };
}

/**
 * "Comparar autonomia" (doc 02 §6.21, doc 03 §15): validates what is typed
 * and compares it with the reference (the latest saved reading or full tank
 * with a noted range), unless the tank was filled since.
 */
export function rangeCompareView(input: RangeCompareInput): RangeCompareView {
  const reading = latestReading(input.readings);
  let lastFillUp: FillUpPoint | null = null;
  for (const point of input.fillUps) {
    if (!lastFillUp || point.odometerKm > lastFillUp.odometerKm) {
      lastFillUp = point;
    }
  }
  // The highest odometer known: a new reading has to pass it.
  const floor =
    reading && (!lastFillUp || reading.odometerKm >= lastFillUp.odometerKm)
      ? { odometerKm: reading.odometerKm, source: "reading" as const }
      : lastFillUp
        ? { odometerKm: lastFillUp.odometerKm, source: "fill_up" as const }
        : null;
  const hint = floor ? `Último: ${formatKm(floor.odometerKm)}` : null;

  const errors: RangeCompareView["errors"] = {};
  const odometer =
    input.odometerKm === null ? null : Math.round(input.odometerKm);
  const range = input.rangeKm === null ? null : Math.round(input.rangeKm);
  if (odometer !== null) {
    if (
      input.initialOdometerKm !== null &&
      odometer < input.initialOdometerKm
    ) {
      errors.odometer = `O odômetro não pode ser menor que o inicial do veículo (${formatKm(input.initialOdometerKm)}).`;
    } else if (floor && odometer <= floor.odometerKm) {
      errors.odometer =
        floor.source === "reading"
          ? `O odômetro precisa ser maior que o da leitura anterior (${formatKm(floor.odometerKm)}).`
          : `O odômetro precisa ser maior que o do último abastecimento (${formatKm(floor.odometerKm)}).`;
    }
  }
  if (
    range !== null &&
    (range < READING_RANGE_MIN_KM || range > RANGE_MAX_KM)
  ) {
    errors.range = READING_RANGE_ERROR;
  }
  const filled = odometer !== null && range !== null;
  const valid = filled && !errors.odometer && !errors.range;
  const view = { hint, errors, canSave: valid, headline: null };
  if (!filled || odometer === null || range === null) {
    return { ...view, lines: [RANGE_COMPARE_PROMPT] };
  }
  // The field errors already say what is wrong; repeating the prompt would not.
  if (!valid) return { ...view, lines: [] };

  const { referenceKind, left, now, trend } = measureReading(
    input,
    odometer,
    range,
  );
  const trendSentence = trend
    ? `Desde ${formatKm(trend.reference.odometerKm)} (${shortDateLabel(trend.reference.occurredOn)}), você rodou ${formatKm(trend.result.drivenKm)} e ${
        trend.result.dropKm >= 0
          ? `o painel baixou ${formatKm(trend.result.dropKm)}`
          : `o painel subiu ${formatKm(-trend.result.dropKm)}`
      }.`
    : null;

  if (now && left && input.kmPerLiter !== null) {
    const lines = [
      `O painel mostra ${formatKm(range)}. Pelo seu consumo médio (${formatKmPerLiter(input.kmPerLiter)}), sobram cerca de ${formatLiters(left.litersMl, 0)}, que rendem ${formatKm(Math.round(left.km / 10) * 10)}.`,
      now.verdict === "accurate"
        ? "O painel está acertando."
        : `O painel promete ${formatPercentDelta(now.error)} a ${now.verdict === "over" ? "mais" : "menos"} do que o tanque rende.`,
    ];
    if (trend && trendSentence) {
      lines.push(
        `${trendSentence} Nesse trecho, a precisão foi de ${formatPrecision(trend.result.precision)}.`,
      );
    }
    return {
      ...view,
      headline: `Precisão do computador de bordo: ${formatPrecision(now.precision)}`,
      lines,
    };
  }

  const missing = !input.tankMl
    ? RANGE_NEEDS_TANK
    : input.kmPerLiter === null
      ? RANGE_NEEDS_AVERAGE
      : RANGE_NEEDS_FULL_TANK;
  if (trend && trendSentence) {
    return {
      ...view,
      headline: `Precisão do computador de bordo: ${formatPrecision(trend.result.precision)}`,
      lines: [
        trendSentence,
        trend.result.verdict === "accurate"
          ? "O painel está acertando."
          : `O painel está descontando ${formatPercentDelta(trend.result.error)} a ${trend.result.verdict === "over" ? "mais" : "menos"} do que você roda.`,
      ],
    };
  }
  return {
    ...view,
    lines: [
      referenceKind === "refilled"
        ? RANGE_COMPARE_REFILLED
        : RANGE_COMPARE_NONE,
      missing,
    ],
  };
}

export type ReadingPrecisionPoint = {
  id: string;
  occurredOn: string;
  odometerKm: number;
  /** 0–1, as `rangePrecision` gives it. */
  precision: number;
};

/**
 * Precision of each saved reading (doc 02 §6.21), the same number
 * `rangeCompareView` shows as "Precisão do computador de bordo" had the
 * reading been typed back then: only fill-ups and readings before it count.
 * It uses the vehicle's current average `kmPerLiter` (the history of the
 * average is not kept), so a past point can move when the average does.
 * Readings with no measurable precision are left out; ordered by odometer.
 */
export function readingPrecisionSeries(input: {
  fillUps: readonly FillUpPoint[];
  readings: readonly SavedRangeReading[];
  tankMl: number | null;
  kmPerLiter: number | null;
}): ReadingPrecisionPoint[] {
  const series: ReadingPrecisionPoint[] = [];
  for (const reading of input.readings) {
    const before = {
      fillUps: input.fillUps.filter(
        (point) => point.odometerKm < reading.odometerKm,
      ),
      readings: input.readings.filter(
        (other) => other.odometerKm < reading.odometerKm,
      ),
      tankMl: input.tankMl,
      kmPerLiter: input.kmPerLiter,
    };
    const { now, trend } = measureReading(
      before,
      reading.odometerKm,
      reading.rangeKm,
    );
    const precision = now?.precision ?? trend?.result.precision ?? null;
    if (precision === null) continue;
    series.push({
      id: reading.id,
      occurredOn: reading.occurredOn,
      odometerKm: reading.odometerKm,
      precision,
    });
  }
  return series.sort((a, b) => a.odometerKm - b.odometerKm);
}

/** "Precisão do computador de bordo em 5 leituras: de 88% a 95%, última 92%." */
export function precisionSummary(
  points: readonly ReadingPrecisionPoint[],
): string {
  const values = points.map((point) => point.precision);
  const last = points.at(-1);
  if (!last) return "";
  return `Precisão do computador de bordo em ${points.length} leituras: de ${formatPrecision(Math.min(...values))} a ${formatPrecision(Math.max(...values))}, última ${formatPrecision(last.precision)}.`;
}

/** "14/dez, 33.640 km: precisão 92%": one position of the scrub. */
export function precisionValueText(point: ReadingPrecisionPoint): string {
  return `${shortDateLabel(point.occurredOn)}, ${formatKm(point.odometerKm)}: precisão ${formatPrecision(point.precision)}`;
}
