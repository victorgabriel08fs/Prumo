import {
  litersFromTotal,
  pricePerLiterMillis,
  totalFromPrice,
} from "@/lib/finance/fuel";

/**
 * Litres, price per litre and total of the fill-up form (doc 02 §6.21):
 * "Preencha dois dos três; o outro a gente calcula". The field typed least
 * recently is the one derived from the other two.
 */

export type FillUpField = "liters" | "price" | "total";

export type FillUpFields = {
  litersMl: number | null;
  priceMillis: number | null;
  totalCents: number | null;
};

const FIELDS: readonly FillUpField[] = ["liters", "price", "total"];

function fieldValue(fields: FillUpFields, field: FillUpField): number | null {
  if (field === "liters") return fields.litersMl;
  if (field === "price") return fields.priceMillis;
  return fields.totalCents;
}

/**
 * The three values with the derived one filled in. `lastEdited` lists the
 * fields in the order they were typed (most recent last); the one left out
 * of the two most recently typed (and filled) is computed. Nothing changes
 * until two of the three have a positive value.
 */
export function solveFillUpFields(
  fields: FillUpFields,
  lastEdited: readonly FillUpField[],
): FillUpFields & { derived: FillUpField | null } {
  const known = (field: FillUpField) => {
    const value = fieldValue(fields, field);
    return value !== null && value > 0;
  };
  // Most recent first, without repeats, then any other filled field.
  const order = [...new Set([...lastEdited].reverse())];
  for (const field of FIELDS) if (!order.includes(field)) order.push(field);
  const sources = order.filter(known).slice(0, 2);
  if (sources.length < 2) return { ...fields, derived: null };
  const target = FIELDS.find((field) => !sources.includes(field));
  const litersMl = fields.litersMl ?? 0;
  const priceMillis = fields.priceMillis ?? 0;
  const totalCents = fields.totalCents ?? 0;
  switch (target) {
    case "total":
      return {
        ...fields,
        totalCents: totalFromPrice(litersMl, priceMillis),
        derived: "total",
      };
    case "price":
      return {
        ...fields,
        priceMillis: pricePerLiterMillis(totalCents, litersMl),
        derived: "price",
      };
    default:
      return {
        ...fields,
        litersMl: litersFromTotal(totalCents, priceMillis),
        derived: "liters",
      };
  }
}

/** Litres typed in the form (a decimal) → integer ml; null when not positive. */
export function litersToMl(liters: number | null): number | null {
  if (liters === null || !Number.isFinite(liters) || liters <= 0) return null;
  return Math.round(liters * 1000);
}

/** R$ per litre typed in the form ("5,899") → millis; null when not positive. */
export function priceToMillis(price: number | null): number | null {
  if (price === null || !Number.isFinite(price) || price <= 0) return null;
  return Math.round(price * 1000);
}
