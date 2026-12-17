/**
 * Slices of a donut (doc 02 §9.1): at most six, the rest folded into one
 * neutral "Outras N" slice. Pure: no I/O.
 */

export const SLICE_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
] as const;

export const OTHER_SLICE_COLOR = "var(--border-strong)";

export const MAX_SLICES = 6;

export type SliceInput = {
  key: string;
  label: string;
  value: number;
  color?: string;
};

export type DonutSlice = {
  key: string;
  label: string;
  value: number;
  /** Ratio of the total, 0 to 1. */
  share: number;
  color: string;
  /** The folded "Outras N" slice. */
  other?: true;
};

/**
 * Drops values at or below zero, keeps the given order and folds everything
 * past the fifth into one "other" slice when there are more than six.
 */
export function foldSlices(
  items: readonly SliceInput[],
  otherLabel: (count: number) => string,
): DonutSlice[] {
  const positive = items.filter((item) => item.value > 0);
  const total = positive.reduce((sum, item) => sum + item.value, 0);
  const share = (value: number) => (total > 0 ? value / total : 0);
  const make = (item: SliceInput, index: number): DonutSlice => ({
    key: item.key,
    label: item.label,
    value: item.value,
    share: share(item.value),
    color: item.color ?? SLICE_COLORS[index % SLICE_COLORS.length],
  });
  if (positive.length <= MAX_SLICES) return positive.map(make);

  const shown = positive.slice(0, MAX_SLICES - 1).map(make);
  const rest = positive.slice(MAX_SLICES - 1);
  const restValue = rest.reduce((sum, item) => sum + item.value, 0);
  return [
    ...shown,
    {
      key: "outros",
      label: otherLabel(rest.length),
      value: restValue,
      share: share(restValue),
      color: OTHER_SLICE_COLOR,
      other: true,
    },
  ];
}
