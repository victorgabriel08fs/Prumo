import { describe, expect, it } from "vitest";
import { donutSummary } from "./donut-model";
import { foldSlices } from "./slices";

const slices = foldSlices(
  [
    { key: "a", label: "Moradia", value: 96_000 },
    { key: "b", label: "Mercado", value: 60_000 },
    { key: "c", label: "Lazer", value: 84_000 },
  ],
  (n) => `Outras ${n} categorias`,
);

describe("donutSummary", () => {
  it("speaks the total and each share", () => {
    expect(
      donutSummary("Despesas de outubro", slices, 240_000).replaceAll(
        "\u00a0",
        " ",
      ),
    ).toBe(
      "Despesas de outubro: R$ 2.400 no total. Moradia 40%, Mercado 25%, Lazer 35%.",
    );
  });

  it("hides the total in privacy mode but keeps the shares", () => {
    const text = donutSummary("Despesas de outubro", slices, 240_000, {
      hideValues: true,
    });
    expect(text).toBe(
      "Despesas de outubro: valor oculto no total. Moradia 40%, Mercado 25%, Lazer 35%.",
    );
    expect(text).not.toContain("R$");
  });

  it("reads only the total without slices", () => {
    expect(donutSummary("Ativos", [], 0).replaceAll("\u00a0", " ")).toBe(
      "Ativos: R$ 0 no total.",
    );
  });
});
