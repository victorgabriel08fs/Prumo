import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  BR_RULES,
  brRuleFor,
  createDefaultSuggester,
  ruleKey,
} from "./br-categories";

const category = (
  description: string,
  kind: "income" | "expense" = "expense",
) => brRuleFor(description, kind)?.category ?? null;

describe("BR_RULES", () => {
  it("only names default categories, of the same kind", async () => {
    process.env.DATABASE_URL = "pglite:memory";
    const { DEFAULT_CATEGORIES } = await import("@/server/db/seed-defaults");
    const names = new Set(
      DEFAULT_CATEGORIES.map((item) => `${item.kind}|${item.name}`),
    );
    for (const rule of BR_RULES) {
      if (rule.category === null) continue;
      expect(names.has(`${rule.kind}|${rule.category}`), rule.pattern).toBe(
        true,
      );
    }
  });

  it("has each pattern once per kind, in the form it is compared", () => {
    const seen = new Set<string>();
    for (const rule of BR_RULES) {
      expect(ruleKey(rule.pattern)).toBe(rule.pattern);
      const id = `${rule.kind}|${rule.pattern}`;
      expect(seen.has(id), id).toBe(false);
      seen.add(id);
    }
  });
});

describe("brRuleFor", () => {
  it("takes the longest pattern", () => {
    expect(category("UBER *TRIP 1234")).toBe("Transporte");
    expect(category("UBER *EATS")).toBe("Restaurantes");
    expect(category("AUTO POSTO SHELL")).toBe("Transporte");
    expect(category("POSTO DE SAÚDE CENTRAL")).toBe("Saúde");
    expect(category("AMAZON PRIME")).toBe("Assinaturas");
    expect(category("AMAZON BR")).toBe("Compras");
  });

  it("matches whole words and keeps the digits", () => {
    expect(category("CLIMBER LOJA")).toBeNull();
    expect(category("99 POP SP")).toBe("Transporte");
    expect(category("99* TECNOLOGIA LTDA")).toBe("Transporte");
    expect(category("99")).toBe("Transporte");
    expect(category("LOJA 99")).toBeNull();
    expect(category("APPLE.COM/BILL")).toBe("Assinaturas");
  });

  it("does not guess wallets and invoice payments", () => {
    expect(category("MERCADO PAGO")).toBeNull();
    expect(category("Mercado Pago *IFOOD")).toBeNull();
    expect(category("PAGAMENTO DE FATURA")).toBeNull();
    expect(category("PAGAMENTO RECEBIDO", "income")).toBeNull();
    expect(category("MERCADO LIVRE")).toBe("Compras");
  });

  it("depends on the kind", () => {
    expect(category("SALÁRIO EMPRESA X", "income")).toBe("Salário");
    expect(category("SALÁRIO EMPRESA X")).toBeNull();
    expect(category("ESTORNO NETFLIX", "income")).toBe("Reembolsos");
    expect(category("", "income")).toBeNull();
  });
});

describe("createDefaultSuggester", () => {
  it("finds the person's category by name, main ones first", () => {
    const suggest = createDefaultSuggester([
      { id: "sub", kind: "expense", name: "Mercado", parentId: "x" },
      { id: "top", kind: "expense", name: "MERCADO", parentId: null },
      { id: "sub-saude", kind: "expense", name: "Saude", parentId: "x" },
      { id: "renda", kind: "income", name: "Transporte", parentId: null },
    ]);
    expect(suggest("CARREFOUR 12", "expense")).toBe("top");
    expect(suggest("DROGASIL", "expense")).toBe("sub-saude");
    expect(suggest("UBER", "expense")).toBeNull();
    expect(suggest("MERCADO PAGO", "expense")).toBeNull();
  });
});
