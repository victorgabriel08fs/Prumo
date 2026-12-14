import { NBSP } from "./money";

/**
 * Fuel and distance formats in pt-BR (doc 02 §10.1): "11,8 km/l",
 * "40,12 l", "R$ 5,899/l", "12.340 km", "R$ 0,49/km", "6,1%". Volumes are
 * integer ml, prices per litre in millis, costs per km in cents.
 */

const formats = new Map<string, Intl.NumberFormat>();

function decimal(digits: number): Intl.NumberFormat {
  const key = String(digits);
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat("pt-BR", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    formats.set(key, format);
  }
  return format;
}

/** "11,8 km/l" (one decimal). */
export function formatKmPerLiter(kmPerLiter: number): string {
  return `${decimal(1).format(kmPerLiter)}${NBSP}km/l`;
}

/** "40,12 l" from millilitres (two decimals; "25,0 l" with `digits` 1). */
export function formatLiters(ml: number, digits = 2): string {
  return `${decimal(digits).format(ml / 1000)}${NBSP}l`;
}

/** "R$ 5,899/l" from millis (three decimals). */
export function formatPricePerLiter(millis: number): string {
  return `R$${NBSP}${decimal(3).format(millis / 1000)}/l`;
}

/** "12.340 km". */
export function formatKm(km: number): string {
  return `${decimal(0).format(Math.round(km))}${NBSP}km`;
}

/** "R$ 0,49/km" from cents per km (not rounded). */
export function formatCostPerKm(centsPerKm: number): string {
  return `R$${NBSP}${decimal(2).format(centsPerKm / 100)}/km`;
}

/** "6,1%" from a ratio, always as a magnitude (the copy says more or less). */
export function formatPercentDelta(ratio: number): string {
  return `${decimal(1).format(Math.abs(ratio) * 100)}%`;
}
