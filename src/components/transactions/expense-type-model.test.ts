// "Tipo de gasto" (doc 02 §6.6): choices and copy.
import { describe, expect, it } from "vitest";
import {
  EXPENSE_TYPE_LABEL,
  expenseTypeDone,
  initialScope,
  scopeOptions,
} from "./expense-type-model";

const energy = { description: "Energia", recurring: false };

describe("Tipo de gasto", () => {
  it("offers the name first, then only this entry", () => {
    expect(scopeOptions(energy)).toEqual([
      {
        value: "name",
        label: "Todos com o nome “Energia”",
        hint: "Inclui os anteriores e os próximos",
      },
      { value: "entry", label: "Só este lançamento", hint: null },
    ]);
  });

  it("only offers the series for a recurrence", () => {
    expect(
      scopeOptions({ ...energy, recurring: true }).map((o) => o.value),
    ).toEqual(["series"]);
  });

  it("starts on what marked it", () => {
    expect(initialScope({ ...energy, source: null })).toBe("name");
    expect(initialScope({ ...energy, source: "entry" })).toBe("entry");
    expect(initialScope({ ...energy, source: "name" })).toBe("name");
    expect(initialScope({ ...energy, recurring: true, source: "series" })).toBe(
      "series",
    );
  });

  it("says what happened", () => {
    expect(expenseTypeDone("Energia", "fixed")).toBe(
      "Energia agora conta como fixa",
    );
    expect(expenseTypeDone("Energia", "variable")).toBe(
      "Energia agora conta como variável",
    );
    expect(expenseTypeDone("Energia", null)).toBe(
      "Energia voltou ao automático",
    );
    expect(EXPENSE_TYPE_LABEL.installment).toBe("Parcela");
  });
});
