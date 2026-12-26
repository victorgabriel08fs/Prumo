import { describe, expect, it } from "vitest";
import {
  accountCountLabel,
  applyChange,
  categoryChanges,
  categoryCountLabel,
  categorySummaryLabel,
  monthStrip,
  periodExample,
  periodRange,
  startDaySummary,
} from "./model";

describe("mudanças de categorias", () => {
  it("arquiva o que foi desligado antes de restaurar o que voltou", () => {
    expect(categoryChanges(new Set(["a", "b"]), new Set(["b", "c"]))).toEqual([
      { id: "a", archived: true },
      { id: "c", archived: false },
    ]);
    expect(categoryChanges(new Set(["a"]), new Set(["a"]))).toEqual([]);
  });

  it("depois de falhar no meio, só reenvia o que faltou", () => {
    const off = new Set(["a", "b"]);
    const [first] = categoryChanges(off, new Set());
    const archived = applyChange(new Set(), first as never);
    expect(categoryChanges(off, archived)).toEqual([
      { id: "b", archived: true },
    ]);
    // Switching the one already archived back on restores it.
    expect(categoryChanges(new Set(), archived)).toEqual([
      { id: "a", archived: false },
    ]);
  });

  it("applyChange não altera o conjunto recebido", () => {
    const before = new Set(["a"]);
    expect(applyChange(before, { id: "a", archived: false }).size).toBe(0);
    expect(before.has("a")).toBe(true);
  });
});

describe("rótulos", () => {
  it("conta categorias e contas no singular e no plural", () => {
    expect(categoryCountLabel(16, 18)).toBe("16 de 18 ligadas");
    expect(categoryCountLabel(1, 18)).toBe("1 de 18 ligada");
    expect(categoryCountLabel(0, 18)).toBe("Nenhuma ligada");
    expect(categorySummaryLabel(16)).toBe("16 categorias ligadas");
    expect(categorySummaryLabel(1)).toBe("1 categoria ligada");
    expect(categorySummaryLabel(0)).toBe("Nenhuma categoria ligada");
    expect(accountCountLabel(1)).toBe("1 conta cadastrada");
    expect(accountCountLabel(3)).toBe("3 contas cadastradas");
    expect(startDaySummary(5)).toBe("Seu mês começa no dia 5");
  });

  it("exemplo do período", () => {
    expect(periodExample("2026-10", 5)).toBe("Outubro vai de 5/out a 4/nov.");
  });

  it("período em destaque no desktop", () => {
    expect(periodRange("2026-10", 5)).toBe("5/out a 4/nov");
    expect(periodRange("2026-10", 1)).toBe("1/out a 31/out");
    expect(periodRange("2027-02", 28)).toBe("28/fev a 27/mar");
  });
});

describe("faixa do mês", () => {
  it("no dia 1 cobre exatamente o primeiro mês", () => {
    const strip = monthStrip("2026-10", 1);
    expect(strip).toMatchObject({
      firstLabel: "Outubro",
      secondLabel: "Novembro",
      offset: 0,
    });
    expect(strip.length).toBe(strip.firstDays);
    expect(strip.firstDays).toBeCloseTo(31 / 61);
  });

  it("no dia 28 avança para o segundo mês", () => {
    const strip = monthStrip("2026-10", 28);
    expect(strip.offset).toBeCloseTo(27 / 61);
    expect(strip.length).toBeCloseTo(31 / 61);
    expect(strip.offset + strip.length).toBeLessThanOrEqual(1);
  });

  it.each([
    ["2027-02", 28, 31],
    ["2028-02", 29, 31],
  ])("fevereiro (%s)", (month, february, march) => {
    const strip = monthStrip(month, 10);
    expect(strip.firstDays).toBeCloseTo(february / (february + march));
    expect(strip.length).toBeCloseTo(february / (february + march));
  });

  it("de dezembro para janeiro", () => {
    const strip = monthStrip("2026-12", 5);
    expect(strip.firstLabel).toBe("Dezembro");
    expect(strip.secondLabel).toBe("Janeiro");
    expect(strip.length).toBeCloseTo(31 / 62);
  });
});
