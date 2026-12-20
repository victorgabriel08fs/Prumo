import { describe, expect, it, vi } from "vitest";
import { emptyDraft } from "@/stores/quick-add";
import { moreHint, moreSummary } from "./more-options";

vi.mock("server-only", () => ({}));

const tags = [
  { id: "g1", name: "viagem" },
  { id: "g2", name: "casa" },
];

describe("moreSummary", () => {
  it("é vazio sem nenhuma opção", () => {
    expect(moreSummary(emptyDraft(), tags)).toEqual([]);
  });

  it("lista parcelas, etiqueta e nota", () => {
    const draft = {
      ...emptyDraft(),
      installments: 6,
      tagIds: ["g1"],
      notes: " feira ",
    };
    expect(moreSummary(draft, tags)).toEqual(["6x", "viagem", "nota"]);
  });

  it("conta as etiquetas quando são várias", () => {
    const draft = { ...emptyDraft(), tagIds: ["g1", "g2"] };
    expect(moreSummary(draft, tags)).toEqual(["2 etiquetas"]);
  });

  it("mostra a repetição, mas não junto das parcelas", () => {
    const repeating = { ...emptyDraft(), repeat: "monthly" as const };
    expect(moreSummary(repeating, tags)).toEqual(["Todo mês"]);
    const both = { ...repeating, installments: 3 };
    expect(moreSummary(both, tags)).toEqual(["3x"]);
  });

  it("ignora parcelas fora de despesa e nota só com espaços", () => {
    const draft = {
      ...emptyDraft("income"),
      installments: 4,
      notes: "   ",
    };
    expect(moreSummary(draft, tags)).toEqual([]);
  });
});

describe("moreHint", () => {
  it("só despesa oferece parcelar", () => {
    expect(moreHint("expense")).toContain("parcelar");
    expect(moreHint("income")).not.toContain("parcelar");
  });
});
