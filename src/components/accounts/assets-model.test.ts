import { describe, expect, it } from "vitest";
import type { AccountListItem } from "@/server/domain/accounts";
import { assetSlices } from "./assets-model";

const account = (
  type: AccountListItem["type"],
  balanceCents: number,
): AccountListItem => ({ type, balanceCents }) as AccountListItem;

describe("assetSlices", () => {
  it("sums each group with its fixed color and leaves the cards out", () => {
    const { slices, totalCents } = assetSlices([
      account("checking", 60_000),
      account("cash", 10_000),
      account("investment", 30_000),
      account("credit_card", -50_000),
    ]);
    expect(slices).toEqual([
      {
        key: "available",
        label: "Disponível",
        value: 70_000,
        color: "var(--chart-1)",
      },
      {
        key: "investments",
        label: "Investimentos",
        value: 30_000,
        color: "var(--chart-4)",
      },
    ]);
    expect(totalCents).toBe(100_000);
  });

  it("drops groups that are not positive", () => {
    const { slices } = assetSlices([
      account("checking", -1_000),
      account("savings_box", 5_000),
    ]);
    expect(slices.map((slice) => slice.key)).toEqual(["savings_boxes"]);
  });
});
