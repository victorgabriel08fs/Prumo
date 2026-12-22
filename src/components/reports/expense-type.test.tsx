// Relatórios › Fixas e variáveis (doc 02 §6.12): copy, colors and states.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { expenseMix } from "@/lib/finance";
import type { ExpenseTypeItem } from "@/server/domain/expense-type-report";

vi.mock("server-only", () => ({}));
vi.mock("@/server/actions/savings", () => ({
  setExpenseTypeAction: vi.fn(),
  restoreExpenseTypeAction: vi.fn(),
}));

const {
  changeSentence,
  itemNote,
  itemStatementHref,
  mixSegments,
  repeatsLabel,
} = await import("./expense-type-model");
const { ExpenseItemsCard, ExpenseMixCard, ExpenseMonthsCard, ItemRow } =
  await import("./expense-type-view");

const nbsp = (value: string | null) => value?.replace(/\u00a0/g, " ");

const mix = expenseMix({
  fixedCents: 260_000,
  installmentCents: 52_000,
  variableCents: 246_000,
});

const item = (over: Partial<ExpenseTypeItem>): ExpenseTypeItem => ({
  key: "k",
  type: "fixed",
  source: null,
  description: "Aluguel",
  cents: 210_000,
  count: 1,
  transactionId: "t1",
  recurrence: { id: "r1", freq: "monthly", interval: 1 },
  installment: null,
  previousCents: null,
  ...over,
});

describe("Fixas e variáveis model", () => {
  it("orders the segments with shares that add up to 100", () => {
    const segments = mixSegments(mix);
    expect(segments.map((s) => s.label)).toEqual([
      "Fixas",
      "Parcelas",
      "Variáveis",
    ]);
    expect(segments.reduce((sum, s) => sum + s.percent, 0)).toBe(100);
  });

  it("says why a line is where it is", () => {
    expect(itemNote(item({}))).toEqual({ text: "Repete todo mês" });
    expect(itemNote(item({ source: "name" }))).toEqual({
      text: "Marcada por você como fixa",
    });
    expect(itemNote(item({ previousCents: 208_900 }))).toEqual({
      changeCents: 1_100,
    });
    expect(
      itemNote(
        item({ type: "installment", installment: { number: 3, count: 10 } }),
      ),
    ).toEqual({ text: "Parcela 3 de 10" });
    expect(
      itemNote(item({ type: "variable", recurrence: null, count: 4 })),
    ).toEqual({ text: "4 lançamentos" });
    expect(itemNote(item({ recurrence: null }))).toBeNull();
    expect(repeatsLabel("weekly", 2)).toBe("Repete a cada 2 semanas");
  });

  it("compares with the month before, with and without values", () => {
    const before = expenseMix({
      fixedCents: 258_900,
      installmentCents: 0,
      variableCents: 213_000,
    });
    expect(nbsp(changeSentence("2026-11", mix, before))).toBe(
      "As variáveis subiram R$ 330,00 em novembro. As fixas, R$ 11,00.",
    );
    expect(
      changeSentence("2026-11", mix, before, { hideValues: true }),
    ).not.toContain("330");
    expect(nbsp(changeSentence("2026-11", before, mix))).toBe(
      "As variáveis caíram R$ 330,00 em novembro. As fixas, R$ 11,00.",
    );
    expect(changeSentence("2026-11", mix, mix)).toBe(
      "As variáveis ficaram iguais em novembro. As fixas ficaram iguais.",
    );
    expect(
      changeSentence(
        "2026-11",
        mix,
        expenseMix({
          fixedCents: 0,
          installmentCents: 0,
          variableCents: 0,
        }),
      ),
    ).toBeNull();
  });

  it("links to the statement of the month by name", () => {
    expect(itemStatementHref("Energia", "2026-11", "2026-12")).toBe(
      "/extrato?mes=2026-11&tipo=despesa&q=Energia",
    );
  });
});

describe("Fixas e variáveis cards", () => {
  it("shows the total and each type with its share", () => {
    const html = renderToStaticMarkup(
      <ExpenseMixCard month="2026-11" mix={mix} />,
    );
    expect(html).toContain("Despesas de novembro");
    expect(html).toContain(
      'aria-label="Fixas 47%, Parcelas 9%, Variáveis 44%"',
    );
  });

  it("keeps amounts apart for privacy mode in the columns", () => {
    const months = ["2026-10", "2026-11"].map((month) => ({ month, ...mix }));
    const html = renderToStaticMarkup(<ExpenseMonthsCard months={months} />);
    expect(html).toContain("fixas valor oculto");
    expect(html).toContain("Ver como tabela");
    expect(html).toContain("ficaram iguais");
  });

  it("opens the sheet from a line, but sends installments to the statement", () => {
    const row = (value: ExpenseTypeItem) =>
      renderToStaticMarkup(
        <ItemRow item={value} href="/extrato" onPick={() => {}} />,
      );
    expect(row(item({}))).toContain('aria-haspopup="dialog"');
    expect(
      row(
        item({
          type: "installment",
          installment: { number: 1, count: 3 },
          recurrence: null,
        }),
      ),
    ).toContain('href="/extrato"');
  });

  it("says when a type has nothing", () => {
    const html = renderToStaticMarkup(
      <ExpenseItemsCard
        month="2026-11"
        currentMonth="2026-12"
        items={{ fixed: [], installment: [], variable: [item({})] }}
      />,
    );
    expect(html).toContain("Nenhuma despesa fixa em novembro.");
  });
});
