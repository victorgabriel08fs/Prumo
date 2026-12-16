import { assertInteger } from "./guards";

/**
 * Fuel consumption and cost of a vehicle (Veículos, flag `veiculos`; doc 03
 * §15). Everything is an integer: distances in km, volumes in millilitres,
 * money in cents and prices per litre in millis (thousandths of a real, so
 * R$ 5,899/l = 5899). Consumption is only measured between two full tanks:
 * the litres put in from the fill-up after one full tank up to the next full
 * tank (partials included) are what the car burned over that distance.
 */

export type FuelKind = "gasoline" | "ethanol" | "diesel";

export const FUEL_KINDS: readonly FuelKind[] = [
  "gasoline",
  "ethanol",
  "diesel",
];

export type FillUpPoint = {
  id: string;
  /** `YYYY-MM-DD`. */
  occurredOn: string;
  odometerKm: number;
  litersMl: number;
  totalCents: number;
  fuel: FuelKind;
  fullTank: boolean;
  /** The fill-up before this one was not recorded: the stretch is unknown. */
  missedPrevious: boolean;
  /** Range the dashboard showed right after filling up, in km. */
  dashboardRangeKm: number | null;
};

export type ConsumptionSegment = {
  /** The full tank that opens the stretch. */
  fromId: string;
  /** The full tank that closes it. */
  toId: string;
  distanceKm: number;
  litersMl: number;
  totalCents: number;
  /** Fuels put in along the stretch, without repeats, in order. */
  fuels: FuelKind[];
  kmPerLiter: number;
};

/** By date, then odometer: the order the car went through them. */
export function sortFillUps<
  T extends Pick<FillUpPoint, "occurredOn" | "odometerKm">,
>(points: readonly T[]): T[] {
  return [...points].sort((a, b) =>
    a.occurredOn === b.occurredOn
      ? a.odometerKm - b.odometerKm
      : a.occurredOn < b.occurredOn
        ? -1
        : 1,
  );
}

function assertPoint(point: FillUpPoint): void {
  assertInteger(point.odometerKm, "odometerKm", 0);
  assertInteger(point.litersMl, "litersMl", 0);
  assertInteger(point.totalCents, "totalCents", 0);
}

/**
 * The stretches between consecutive full tanks. A fill-up marked "faltou
 * registrar o anterior" breaks the chain (it only opens a new stretch when it
 * is itself full); fill-ups before the first full tank measure nothing.
 * Stretches with no distance or no litres are dropped.
 */
export function consumptionSegments(
  points: readonly FillUpPoint[],
): ConsumptionSegment[] {
  const segments: ConsumptionSegment[] = [];
  let anchor: FillUpPoint | null = null;
  let litersMl = 0;
  let totalCents = 0;
  let fuels: FuelKind[] = [];
  const reset = (next: FillUpPoint | null) => {
    anchor = next;
    litersMl = 0;
    totalCents = 0;
    fuels = [];
  };
  for (const point of sortFillUps(points)) {
    assertPoint(point);
    if (point.missedPrevious) {
      reset(point.fullTank ? point : null);
      continue;
    }
    if (!anchor) {
      if (point.fullTank) reset(point);
      continue;
    }
    litersMl += point.litersMl;
    totalCents += point.totalCents;
    if (!fuels.includes(point.fuel)) fuels.push(point.fuel);
    if (!point.fullTank) continue;
    const from: FillUpPoint = anchor;
    const distanceKm = point.odometerKm - from.odometerKm;
    if (distanceKm > 0 && litersMl > 0) {
      segments.push({
        fromId: from.id,
        toId: point.id,
        distanceKm,
        litersMl,
        totalCents,
        fuels,
        kmPerLiter: (distanceKm * 1000) / litersMl,
      });
    }
    reset(point);
  }
  return segments;
}

/**
 * Σ distance / Σ litres. With `fuel`, only the stretches run on that fuel
 * alone (a flex car that mixed both counts only in the overall average).
 * Null without stretches.
 */
export function averageKmPerLiter(
  segments: readonly ConsumptionSegment[],
  fuel?: FuelKind,
): number | null {
  const chosen = fuel
    ? segments.filter((s) => s.fuels.length === 1 && s.fuels[0] === fuel)
    : segments;
  let distance = 0;
  let liters = 0;
  for (const segment of chosen) {
    distance += segment.distanceKm;
    liters += segment.litersMl;
  }
  return distance > 0 && liters > 0 ? (distance * 1000) / liters : null;
}

/** Cents per km over the measured stretches (not rounded); null without any. */
export function costPerKmCents(
  segments: readonly ConsumptionSegment[],
): number | null {
  let distance = 0;
  let cents = 0;
  for (const segment of segments) {
    distance += segment.distanceKm;
    cents += segment.totalCents;
  }
  return distance > 0 ? cents / distance : null;
}

export type MonthlySpend = {
  /** `YYYY-MM` (calendar month). */
  month: string;
  totalCents: number;
  litersMl: number;
  count: number;
};

/** Spending and litres per calendar month, oldest first. */
export function monthlySpend(points: readonly FillUpPoint[]): MonthlySpend[] {
  const byMonth = new Map<string, MonthlySpend>();
  for (const point of points) {
    assertPoint(point);
    const month = point.occurredOn.slice(0, 7);
    const entry = byMonth.get(month) ?? {
      month,
      totalCents: 0,
      litersMl: 0,
      count: 0,
    };
    entry.totalCents += point.totalCents;
    entry.litersMl += point.litersMl;
    entry.count += 1;
    byMonth.set(month, entry);
  }
  return [...byMonth.values()].sort((a, b) =>
    a.month < b.month ? -1 : a.month > b.month ? 1 : 0,
  );
}

/** Price per litre in millis: total × 10 000 / ml, rounded. */
export function pricePerLiterMillis(
  totalCents: number,
  litersMl: number,
): number {
  assertInteger(totalCents, "totalCents", 0);
  assertInteger(litersMl, "litersMl", 1);
  return Math.round((totalCents * 10_000) / litersMl);
}

/** Total in cents for `litersMl` at `priceMillis`, rounded. */
export function totalFromPrice(litersMl: number, priceMillis: number): number {
  assertInteger(litersMl, "litersMl", 0);
  assertInteger(priceMillis, "priceMillis", 0);
  return Math.round((litersMl * priceMillis) / 10_000);
}

/** Millilitres that `totalCents` buys at `priceMillis`, rounded. */
export function litersFromTotal(
  totalCents: number,
  priceMillis: number,
): number {
  assertInteger(totalCents, "totalCents", 0);
  assertInteger(priceMillis, "priceMillis", 1);
  return Math.round((totalCents * 10_000) / priceMillis);
}

/** Price per litre weighted by volume (Σ cents / Σ ml); null without litres. */
export function averagePricePerLiterMillis(
  points: readonly FillUpPoint[],
  fuel?: FuelKind,
): number | null {
  let cents = 0;
  let ml = 0;
  for (const point of points) {
    if (fuel && point.fuel !== fuel) continue;
    assertPoint(point);
    cents += point.totalCents;
    ml += point.litersMl;
  }
  return ml > 0 ? pricePerLiterMillis(cents, ml) : null;
}

export type RangeReading = {
  fillUpId: string;
  shownKm: number;
  /** What a full tank gave on the stretch that followed (km/l × tank). */
  realKm: number;
  /** (shown − real) / real: positive when the dashboard promised more. */
  error: number;
};

export type RangeAccuracy = {
  readings: RangeReading[];
  /** Mean signed error; null without readings. */
  meanError: number | null;
  /** Mean of |error|; null without readings. */
  meanAbsError: number | null;
};

/**
 * How well the dashboard's range matched reality: one reading per full tank
 * with a noted range that opens a measured stretch. Needs the tank's
 * capacity (in ml); without it there are no readings.
 */
export function rangeAccuracy(
  points: readonly FillUpPoint[],
  segments: readonly ConsumptionSegment[],
  tankMl: number | null,
): RangeAccuracy {
  const empty: RangeAccuracy = {
    readings: [],
    meanError: null,
    meanAbsError: null,
  };
  if (!tankMl || tankMl <= 0) return empty;
  const opening = new Map(segments.map((s) => [s.fromId, s]));
  const readings: RangeReading[] = [];
  for (const point of sortFillUps(points)) {
    if (!point.fullTank || point.dashboardRangeKm === null) continue;
    const segment = opening.get(point.id);
    if (!segment) continue;
    const realKm = (segment.kmPerLiter * tankMl) / 1000;
    if (realKm <= 0) continue;
    readings.push({
      fillUpId: point.id,
      shownKm: point.dashboardRangeKm,
      realKm,
      error: (point.dashboardRangeKm - realKm) / realKm,
    });
  }
  if (readings.length === 0) return empty;
  const sum = readings.reduce((acc, r) => acc + r.error, 0);
  const sumAbs = readings.reduce((acc, r) => acc + Math.abs(r.error), 0);
  return {
    readings,
    meanError: sum / readings.length,
    meanAbsError: sumAbs / readings.length,
  };
}

export type TripCostInput = {
  distanceKm: number;
  kmPerLiter: number;
  priceMillis: number;
  roundTrip?: boolean;
};

/** Litres and money for a trip (doubled for a round trip). */
export function tripCost(input: TripCostInput): {
  litersMl: number;
  totalCents: number;
} {
  const distance = input.distanceKm * (input.roundTrip ? 2 : 1);
  if (
    !Number.isFinite(distance) ||
    distance < 0 ||
    !Number.isFinite(input.kmPerLiter) ||
    input.kmPerLiter <= 0
  ) {
    throw new RangeError(
      `distanceKm must be >= 0 and kmPerLiter > 0 (received ${input.distanceKm}, ${input.kmPerLiter})`,
    );
  }
  const litersMl = Math.round((distance * 1000) / input.kmPerLiter);
  return { litersMl, totalCents: totalFromPrice(litersMl, input.priceMillis) };
}

/** The classic rule: ethanol pays off below 70% of the gasoline price. */
export const ETHANOL_RULE_RATIO = 0.7;

export type EthanolOrGasolineInput = {
  ethanolMillis: number;
  gasolineMillis: number;
  /** The car's measured consumption on each fuel, when known. */
  ethanolKmL?: number | null;
  gasolineKmL?: number | null;
};

export type EthanolOrGasoline = {
  /** Ethanol price / gasoline price. */
  ratio: number;
  /** Below it ethanol pays off: km/l ethanol ÷ km/l gasoline, or 0,70. */
  threshold: number;
  better: "ethanol" | "gasoline" | "tie";
  basis: "rule70" | "measured";
  /** Cents per km on each fuel, only when measured. */
  costPerKm?: { ethanol: number; gasoline: number };
};

/** Which fuel costs less per km, by the car's own numbers or the 70% rule. */
export function ethanolOrGasoline(
  input: EthanolOrGasolineInput,
): EthanolOrGasoline {
  assertInteger(input.ethanolMillis, "ethanolMillis", 1);
  assertInteger(input.gasolineMillis, "gasolineMillis", 1);
  const ratio = input.ethanolMillis / input.gasolineMillis;
  const kmE = input.ethanolKmL ?? null;
  const kmG = input.gasolineKmL ?? null;
  const measured = kmE !== null && kmG !== null && kmE > 0 && kmG > 0;
  const threshold = measured ? kmE / kmG : ETHANOL_RULE_RATIO;
  const better =
    Math.abs(ratio - threshold) < 1e-9
      ? "tie"
      : ratio < threshold
        ? "ethanol"
        : "gasoline";
  return {
    ratio,
    threshold,
    better,
    basis: measured ? "measured" : "rule70",
    ...(measured
      ? {
          costPerKm: {
            ethanol: input.ethanolMillis / 10 / kmE,
            gasoline: input.gasolineMillis / 10 / kmG,
          },
        }
      : {}),
  };
}

export type OdometerCandidate = {
  id?: string;
  occurredOn: string;
  odometerKm: number;
};

export type OdometerNeighbor = { occurredOn: string; odometerKm: number };

export type OdometerCheck =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "below_initial"
        | "not_after_previous"
        | "not_before_next"
        | "duplicate";
      neighbor?: OdometerNeighbor;
    };

/**
 * The odometer of a fill-up must grow with the date: above the highest
 * reading dated before it, below the lowest dated after it, never repeated
 * and not below the vehicle's initial reading. Ignores the candidate's own
 * id (an edit).
 */
export function checkOdometer(
  existing: readonly OdometerCandidate[],
  candidate: OdometerCandidate,
  initialKm: number | null,
): OdometerCheck {
  assertInteger(candidate.odometerKm, "odometerKm", 0);
  if (initialKm !== null && candidate.odometerKm < initialKm) {
    return { ok: false, reason: "below_initial" };
  }
  let previous: OdometerNeighbor | null = null;
  let next: OdometerNeighbor | null = null;
  for (const point of existing) {
    if (candidate.id !== undefined && point.id === candidate.id) continue;
    if (point.odometerKm === candidate.odometerKm) {
      return {
        ok: false,
        reason: "duplicate",
        neighbor: {
          occurredOn: point.occurredOn,
          odometerKm: point.odometerKm,
        },
      };
    }
    if (point.occurredOn < candidate.occurredOn) {
      if (!previous || point.odometerKm > previous.odometerKm) {
        previous = {
          occurredOn: point.occurredOn,
          odometerKm: point.odometerKm,
        };
      }
    } else if (point.occurredOn > candidate.occurredOn) {
      if (!next || point.odometerKm < next.odometerKm) {
        next = { occurredOn: point.occurredOn, odometerKm: point.odometerKm };
      }
    }
  }
  if (previous && candidate.odometerKm <= previous.odometerKm) {
    return { ok: false, reason: "not_after_previous", neighbor: previous };
  }
  if (next && candidate.odometerKm >= next.odometerKm) {
    return { ok: false, reason: "not_before_next", neighbor: next };
  }
  return { ok: true };
}

/** A reading of the dashboard's range at some odometer. */
export type RangePoint = { odometerKm: number; rangeKm: number };

/** A range reading saved on its own ("Comparar autonomia"). */
export type SavedRangeReading = RangePoint & { id: string; occurredOn: string };

export type RangeReference = RangePoint & {
  /** `YYYY-MM-DD`: the fill-up's date or the day the reading was saved. */
  occurredOn: string;
  source: "reading" | "fill_up";
};

export type RangeReferenceResult =
  | { kind: "none" }
  /** A fill-up came after the reference: the dashboard was reset. */
  | { kind: "refilled"; reference: RangeReference; refilledAtKm: number }
  | { kind: "ok"; reference: RangeReference };

/**
 * What a range typed now is compared with (doc 03 §15): the latest, by
 * odometer, of the saved readings and the full tanks with a noted dashboard
 * range (a reading wins a tie). A fill-up after it, up to `nowOdometerKm`
 * when given, means the tank was filled since: the comparison is not valid.
 */
export function rangeReference(
  fillUps: readonly Pick<
    FillUpPoint,
    "occurredOn" | "odometerKm" | "fullTank" | "dashboardRangeKm"
  >[],
  readings: readonly Pick<
    SavedRangeReading,
    "occurredOn" | "odometerKm" | "rangeKm"
  >[],
  nowOdometerKm?: number,
): RangeReferenceResult {
  let reference: RangeReference | null = null;
  for (const reading of readings) {
    assertInteger(reading.odometerKm, "odometerKm", 0);
    assertInteger(reading.rangeKm, "rangeKm", 0);
    if (!reference || reading.odometerKm > reference.odometerKm) {
      reference = {
        odometerKm: reading.odometerKm,
        rangeKm: reading.rangeKm,
        occurredOn: reading.occurredOn,
        source: "reading",
      };
    }
  }
  for (const point of fillUps) {
    assertInteger(point.odometerKm, "odometerKm", 0);
    if (!point.fullTank || point.dashboardRangeKm === null) continue;
    if (!reference || point.odometerKm > reference.odometerKm) {
      reference = {
        odometerKm: point.odometerKm,
        rangeKm: point.dashboardRangeKm,
        occurredOn: point.occurredOn,
        source: "fill_up",
      };
    }
  }
  if (!reference) return { kind: "none" };
  let refilledAtKm: number | null = null;
  for (const point of fillUps) {
    if (point.odometerKm <= reference.odometerKm) continue;
    if (nowOdometerKm !== undefined && point.odometerKm > nowOdometerKm) {
      continue;
    }
    if (refilledAtKm === null || point.odometerKm < refilledAtKm) {
      refilledAtKm = point.odometerKm;
    }
  }
  return refilledAtKm === null
    ? { kind: "ok", reference }
    : { kind: "refilled", reference, refilledAtKm };
}

/** Below 1% either way the dashboard is "acertando". */
export const RANGE_ACCURATE_BELOW = 0.01;

export type RangeComparison = {
  /** Kilometres driven since the reference. */
  drivenKm: number;
  /** How much the dashboard's range went down (negative if it went up). */
  dropKm: number;
  /** (drop − driven) / driven: positive when the dashboard takes off more. */
  error: number;
  /** 1 − |error|, floored at 0 (doc 03 §15.5). */
  precision: number;
  verdict: "over" | "under" | "accurate";
};

/**
 * How precise the on-board computer is for a signed relative error: 1 − |error|,
 * floored at 0 (an error of 100% or more is 0% precise).
 */
export function rangePrecision(error: number): number {
  if (!Number.isFinite(error)) return 0;
  return Math.max(0, 1 - Math.abs(error));
}

function rangeVerdict(error: number): "over" | "under" | "accurate" {
  return Math.abs(error) < RANGE_ACCURATE_BELOW
    ? "accurate"
    : error > 0
      ? "over"
      : "under";
}

export type DashboardRangeCheck = {
  /** (shown − estimated) / estimated: positive when the dashboard promises more. */
  error: number;
  precision: number;
  verdict: "over" | "under" | "accurate";
};

/**
 * The range on the dashboard against what the fuel left gives by the car's
 * average consumption (doc 03 §15.5): one reading is enough.
 */
export function checkDashboardRange(
  shownKm: number,
  estimatedKm: number,
): DashboardRangeCheck {
  assertInteger(shownKm, "shownKm", 0);
  if (!Number.isFinite(estimatedKm) || estimatedKm <= 0) {
    throw new RangeError(
      `estimatedKm must be above 0 (received ${estimatedKm})`,
    );
  }
  const error = (shownKm - estimatedKm) / estimatedKm;
  return {
    error,
    precision: rangePrecision(error),
    verdict: rangeVerdict(error),
  };
}

/**
 * The dashboard's range now against the reference: did it go down as much as
 * the car was driven? Needs some distance driven (`now` past `ref`).
 */
export function compareRange(
  ref: RangePoint,
  now: RangePoint,
): RangeComparison {
  assertInteger(ref.odometerKm, "odometerKm", 0);
  assertInteger(now.odometerKm, "odometerKm", 0);
  assertInteger(ref.rangeKm, "rangeKm", 0);
  assertInteger(now.rangeKm, "rangeKm", 0);
  const drivenKm = now.odometerKm - ref.odometerKm;
  if (drivenKm <= 0) {
    throw new RangeError(
      `now.odometerKm must be above ref.odometerKm (received ${now.odometerKm} <= ${ref.odometerKm})`,
    );
  }
  const dropKm = ref.rangeKm - now.rangeKm;
  const error = (dropKm - drivenKm) / drivenKm;
  return {
    drivenKm,
    dropKm,
    error,
    precision: rangePrecision(error),
    verdict: rangeVerdict(error),
  };
}

/**
 * Fuel left by the car's average consumption: the tank minus what was burned
 * since the last full tank, plus what partial fill-ups put in since
 * (`addedMl`), never above the tank. Null without the data or when the
 * estimate runs out.
 */
export function estimateFuelLeft(input: {
  tankMl: number | null;
  kmPerLiter: number | null;
  lastFullTankOdometerKm: number | null;
  nowOdometerKm: number;
  addedMl?: number;
}): { litersMl: number; km: number } | null {
  const { tankMl, kmPerLiter, lastFullTankOdometerKm, nowOdometerKm } = input;
  const addedMl = input.addedMl ?? 0;
  if (
    !tankMl ||
    tankMl <= 0 ||
    kmPerLiter === null ||
    !Number.isFinite(kmPerLiter) ||
    kmPerLiter <= 0 ||
    lastFullTankOdometerKm === null ||
    nowOdometerKm < lastFullTankOdometerKm
  ) {
    return null;
  }
  const burnedMl =
    ((nowOdometerKm - lastFullTankOdometerKm) * 1000) / kmPerLiter;
  const litersMl = Math.min(
    tankMl,
    Math.round(tankMl - burnedMl + Math.max(0, addedMl)),
  );
  if (litersMl <= 0) return null;
  return { litersMl, km: (litersMl * kmPerLiter) / 1000 };
}
