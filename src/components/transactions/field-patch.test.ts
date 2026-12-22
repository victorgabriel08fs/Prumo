import { describe, expect, it } from "vitest";
import { fieldPatch, restorePatch } from "./field-patch";
import type { StatementItem } from "./statement-data";

const base: StatementItem = {
  id: "t1",
  description: "Supermercado",
  amountCents: -6450,
  kind: "expense",
  status: "paid",
  occurredOn: "2026-10-14",
  accountId: "a1",
  accountName: "Conta principal",
  accountType: "checking",
  categoryId: "c1",
  categoryName: "Mercado",
  categoryIcon: "shopping-cart",
  categoryColor: "cat-3",
  transferId: null,
  counterpartName: null,
  installment: null,
  recurring: false,
  recurrence: null,
  notes: "feira",
  tags: [
    { id: "g1", name: "casa", archived: false },
    { id: "g2", name: "mês", archived: false },
  ],
  goalId: null,
  expenseType: "variable",
  expenseTypeSource: null,
  dateLocked: false,
};

describe("fieldPatch", () => {
  it("changes only the edited field", () => {
    expect(fieldPatch(base, "amount", 7000)).toEqual({ amountCents: 7000 });
    expect(fieldPatch(base, "description", "  Feira ")).toEqual({
      description: "Feira",
    });
    expect(fieldPatch(base, "category", null)).toEqual({ categoryId: null });
    expect(fieldPatch(base, "account", "a2")).toEqual({ accountId: "a2" });
    expect(fieldPatch(base, "date", "2026-10-15")).toEqual({
      occurredOn: "2026-10-15",
    });
    expect(fieldPatch(base, "tags", ["g1"])).toEqual({ tagIds: ["g1"] });
    expect(fieldPatch(base, "notes", " nova ")).toEqual({ notes: "nova" });
  });

  it("returns null when nothing changes", () => {
    expect(fieldPatch(base, "amount", 6450)).toBeNull();
    expect(fieldPatch(base, "description", "Supermercado")).toBeNull();
    expect(fieldPatch(base, "description", "   ")).toBeNull();
    expect(fieldPatch(base, "category", "c1")).toBeNull();
    expect(fieldPatch(base, "account", "a1")).toBeNull();
    expect(fieldPatch(base, "date", "2026-10-14")).toBeNull();
    expect(fieldPatch(base, "tags", ["g2", "g1"])).toBeNull();
    expect(fieldPatch(base, "notes", "feira ")).toBeNull();
  });

  it("an empty note removes it, and an empty one stays empty", () => {
    expect(fieldPatch(base, "notes", "  ")).toEqual({ notes: null });
    expect(fieldPatch({ ...base, notes: null }, "notes", "")).toBeNull();
  });

  it("restorePatch puts the current value back", () => {
    expect(restorePatch(base, "amount")).toEqual({ amountCents: 6450 });
    expect(restorePatch(base, "category")).toEqual({ categoryId: "c1" });
    expect(restorePatch(base, "tags")).toEqual({ tagIds: ["g1", "g2"] });
    expect(restorePatch({ ...base, notes: null }, "notes")).toEqual({
      notes: null,
    });
  });
});
