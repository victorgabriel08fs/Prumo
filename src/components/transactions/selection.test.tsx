import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { batchPaidMessage, SelectionBar } from "./selection-bar";
import type { StatementItem } from "./statement-data";

vi.mock("@/server/actions/transactions", () => ({}));
// Not drawn here, and they bring the whole detail with them.
vi.mock("./transaction-detail-sheet", () => ({
  TransactionDetailSheet: () => null,
  statusOf: () => ({ label: "Agendado" }),
}));
vi.mock("@/components/quick-add/quick-add-trigger", () => ({
  QuickAddButton: () => null,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/extrato",
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));

import { RowList, StatementList } from "./statement-list";
import { pruneSelection, toggleId } from "./use-scheduled-selection";

const TODAY = "2026-12-18";
const item = (id: string, patch: Partial<StatementItem> = {}) =>
  ({
    id,
    description: `Conta ${id}`,
    amountCents: -5_000,
    kind: "expense",
    status: "pending",
    occurredOn: "2026-12-20",
    accountId: "a",
    accountName: "Banco",
    accountType: "checking",
    categoryId: null,
    categoryName: null,
    categoryIcon: null,
    categoryColor: null,
    transferId: null,
    counterpartName: null,
    installment: null,
    recurring: false,
    recurrence: null,
    notes: null,
    tags: [],
    goalId: null,
    dateLocked: false,
    expenseType: "variable",
    expenseTypeSource: null,
    ...patch,
  }) satisfies StatementItem;

describe("SelectionBar", () => {
  const bar = (count: number, allSelected = false) =>
    renderToStaticMarkup(
      <SelectionBar
        count={count}
        allSelected={allSelected}
        paying={false}
        onToggleAll={() => {}}
        onCancel={() => {}}
        onPay={() => {}}
      />,
    );

  it("counts in a live region and needs at least one to pay", () => {
    expect(bar(0)).toMatch(/aria-live="polite"[^>]*>0 selecionados/);
    expect(bar(0).match(/disabled=""/g)).toHaveLength(1);
    expect(bar(1)).toContain(">1 selecionado<");
    expect(bar(3)).toContain(">3 selecionados<");
    expect(bar(3)).not.toContain('disabled=""');
  });

  it("offers to mark or unmark all", () => {
    expect(bar(1)).toContain(">Marcar todos<");
    expect(bar(3, true)).toContain(">Desmarcar todos<");
  });
});

describe("batchPaidMessage", () => {
  const paid = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      id: String(index),
      previousOccurredOn: TODAY,
    }));
  const skipped = { id: "x", description: "Internet", date: "2026-12-22" };

  it("says how many were paid and what stayed pending", () => {
    expect(batchPaidMessage({ paid: paid(3), skipped: [] })).toBe(
      "3 lançamentos marcados como pagos",
    );
    expect(batchPaidMessage({ paid: paid(2), skipped: [skipped] })).toBe(
      "2 pagos. Internet ficou pendente: já existe um lançamento desta conta em 22/12.",
    );
    expect(
      batchPaidMessage({ paid: paid(1), skipped: [skipped, skipped] }),
    ).toBe(
      "1 pago. 2 ficaram pendentes: já existe um lançamento da mesma conta nessa data.",
    );
    expect(batchPaidMessage({ paid: [], skipped: [skipped] })).toMatch(
      /^Internet ficou pendente/,
    );
  });
});

describe("selection", () => {
  it("toggles, and drops what left the list", () => {
    const chosen = toggleId(toggleId(new Set(), "b"), "a");
    expect(pruneSelection(chosen, ["a", "b", "c"])).toEqual(["a", "b"]);
    expect(pruneSelection(chosen, ["b", "c"])).toEqual(["b"]);
    expect([...toggleId(chosen, "a")]).toEqual(["b"]);
  });
});

describe("statement", () => {
  const list = (items: StatementItem[]) =>
    renderToStaticMarkup(
      <StatementList
        items={items}
        hasMore={false}
        today={TODAY}
        monthName="dezembro"
        previousMonth={{ href: "/extrato", name: "novembro" }}
        filtered={false}
        query=""
        categories={[]}
      />,
    );

  it("offers Selecionar only when there are scheduled entries", () => {
    expect(list([item("a")])).toContain(">Selecionar<");
    expect(
      list([item("a", { status: "paid", occurredOn: TODAY })]),
    ).not.toContain("Selecionar");
  });

  it("while selecting, each row is a named checkbox", () => {
    const html = renderToStaticMarkup(
      <RowList
        items={[item("a"), item("b")]}
        today={TODAY}
        onOpen={() => {}}
        selection={{
          ids: ["b"],
          checkId: (id) => `check-${id}`,
          onToggle: () => {},
        }}
      />,
    );
    expect(html).not.toContain("<button");
    const boxes = html.match(/<input[^>]*type="checkbox"[^>]*>/g) ?? [];
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toContain('aria-label="Conta a, despesa de');
    expect(boxes[0]).not.toContain('checked=""');
    expect(boxes[1]).toContain('checked=""');
  });
});
