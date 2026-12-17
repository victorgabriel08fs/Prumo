import type { SliceInput } from "@/components/charts/slices";
import type { AccountListItem } from "@/server/domain/accounts";
import { type AccountGroup, accountGroupOf } from "./account-meta";

/** One fixed color per group, so a group keeps its color as others come and go. */
const GROUP_COLORS: Partial<Record<AccountGroup, string>> = {
  available: "var(--chart-1)",
  benefits: "var(--chart-2)",
  savings_boxes: "var(--chart-3)",
  investments: "var(--chart-4)",
};

const GROUP_LABELS: Partial<Record<AccountGroup, string>> = {
  available: "Disponível",
  benefits: "Benefícios",
  savings_boxes: "Caixinhas",
  investments: "Investimentos",
};

const ORDER: AccountGroup[] = [
  "available",
  "benefits",
  "savings_boxes",
  "investments",
];

/**
 * Where the assets are (doc 02 §6.7): the sum of each group but the cards,
 * among the accounts counted in the net worth. Groups that sum to zero or
 * less (an overdraft) are left out: a slice cannot be negative.
 */
export function assetSlices(counted: readonly AccountListItem[]): {
  slices: SliceInput[];
  totalCents: number;
} {
  const slices: SliceInput[] = [];
  for (const group of ORDER) {
    const value = counted
      .filter((account) => accountGroupOf(account.type) === group)
      .reduce((total, account) => total + account.balanceCents, 0);
    const color = GROUP_COLORS[group];
    const label = GROUP_LABELS[group];
    if (value > 0 && color && label)
      slices.push({ key: group, label, value, color });
  }
  return {
    slices,
    totalCents: slices.reduce((total, slice) => total + slice.value, 0),
  };
}
