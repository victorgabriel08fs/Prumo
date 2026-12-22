import { describe, expect, it } from "vitest";
import { actionErrorMessage } from "./action-result";
import {
  editScopeLock,
  editScopeOptions,
  editScopePrompt,
  groupByDay,
  recurrenceLabel,
  type StatementItem,
  splitScheduled,
  summarize,
  toRowData,
  transferEnds,
} from "./statement-data";
import {
  categoryTree,
  categoryWithDescendants,
  filterOptionGroups,
  hasActiveFilters,
  parseStatementParams,
  pendingBillsHref,
  statementCategoryIds,
  statementHref,
} from "./statement-params";

const ACCOUNT = "0199E3A0-0000-7000-8000-000000000001";

function item(patch: Partial<StatementItem>): StatementItem {
  return {
    id: crypto.randomUUID(),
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
    notes: null,
    tags: [],
    goalId: null,
    expenseType: "variable",
    expenseTypeSource: null,
    dateLocked: false,
    ...patch,
  };
}

describe("edit scope", () => {
  const recurring = item({ recurring: true });
  const installment = (number: number) =>
    item({ installment: { number, count: 6, totalCents: 59_988 } });

  it("offers this, the next ones or all of a recurrence", () => {
    expect(editScopeOptions(recurring).map((option) => option.label)).toEqual([
      "Só este",
      "Este e os próximos",
      "Todos",
    ]);
    expect(editScopePrompt(recurring)).toContain("Os já pagos não mudam");
  });

  it("skips 'the next ones' on the first and last installments", () => {
    expect(
      editScopeOptions(installment(1)).map((option) => option.value),
    ).toEqual(["this", "all"]);
    expect(
      editScopeOptions(installment(3)).map((option) => option.value),
    ).toEqual(["this", "future", "all"]);
    expect(
      editScopeOptions(installment(6)).map((option) => option.value),
    ).toEqual(["this", "all"]);
    expect(editScopePrompt(installment(3))).toMatch(/^Esta é a parcela 3 de 6/);
  });

  it("keeps a new date, or an installment's new amount, to this entry", () => {
    const none = { date: false, amount: false };
    expect(editScopeLock(item({}), { ...none, date: true })).toBeNull();
    expect(editScopeLock(recurring, none)).toBeNull();
    expect(editScopeLock(recurring, { ...none, amount: true })).toBeNull();
    expect(editScopeLock(recurring, { ...none, date: true })).toContain(
      "nova data",
    );
    expect(editScopeLock(installment(2), { ...none, amount: true })).toContain(
      "novo valor",
    );
  });
});

describe("recurrenceLabel", () => {
  const monthly = {
    freq: "monthly",
    interval: 1,
    byMonthDay: 16,
    endOn: null,
  } as const;

  it("says the day of the month", () => {
    expect(recurrenceLabel(monthly, "2026-10-16")).toBe("Todo mês, no dia 16");
    expect(
      recurrenceLabel(
        { ...monthly, interval: 2, byMonthDay: 31 },
        "2026-10-31",
      ),
    ).toBe("A cada 2 meses, no último dia");
  });

  it("names the weekday with the right article", () => {
    const weekly = { ...monthly, freq: "weekly", byMonthDay: null } as const;
    expect(recurrenceLabel(weekly, "2026-10-14")).toBe("Toda quarta");
    expect(recurrenceLabel({ ...weekly, interval: 2 }, "2026-10-17")).toBe(
      "A cada 2 semanas, no sábado",
    );
  });

  it("gives the date of yearly entries and the end when there is one", () => {
    const yearly = { ...monthly, freq: "yearly" } as const;
    expect(recurrenceLabel(yearly, "2026-10-16")).toBe("Todo ano, em 16/out");
    expect(
      recurrenceLabel({ ...monthly, endOn: "2027-03-01" }, "2026-10-16"),
    ).toBe("Todo mês, no dia 16, até 1º de março de 2027");
  });
});

describe("tag filter", () => {
  const TAG = "0199E3A0-0000-7000-8000-0000000000AA";

  it("reads ?etiqueta= as a lowercase uuid and ignores anything else", () => {
    expect(parseStatementParams({ etiqueta: TAG }).tagId).toBe(
      TAG.toLowerCase(),
    );
    expect(parseStatementParams({ etiqueta: "viagem" }).tagId).toBeNull();
    expect(parseStatementParams({ etiqueta: ["x", TAG] }).tagId).toBeNull();
  });

  it("goes back to the URL and counts as an active filter", () => {
    const filters = parseStatementParams({ etiqueta: TAG });
    expect(hasActiveFilters(filters)).toBe(true);
    expect(statementHref(filters, "2026-10")).toBe(
      `/extrato?etiqueta=${TAG.toLowerCase()}`,
    );
    expect(hasActiveFilters(parseStatementParams({}))).toBe(false);
  });
});

describe("parseStatementParams", () => {
  it("reads every filter", () => {
    expect(
      parseStatementParams({
        mes: "2026-09",
        conta: ACCOUNT,
        categoria: ["0199e3a0-0000-7000-8000-000000000002", "x"],
        tipo: "despesa",
        status: "pendente",
        q: "  farmácia ",
        dia: "2026-09-10",
      }),
    ).toEqual({
      month: "2026-09",
      day: "2026-09-10",
      accountId: ACCOUNT.toLowerCase(),
      categoryId: "0199e3a0-0000-7000-8000-000000000002",
      tagId: null,
      kind: "expense",
      status: "pending",
      q: "farmácia",
    });
  });

  it("ignores malformed values instead of trusting them", () => {
    expect(
      parseStatementParams({
        mes: "2026-13",
        conta: "1; drop table",
        tipo: "outro",
        status: "PAGO",
        q: "x".repeat(80),
        dia: "2026-02-30",
      }),
    ).toEqual({
      month: null,
      day: null,
      accountId: null,
      categoryId: null,
      tagId: null,
      kind: null,
      status: null,
      q: "x".repeat(60),
    });
  });

  it("tells when filters besides the month are on", () => {
    expect(hasActiveFilters(parseStatementParams({ mes: "2026-09" }))).toBe(
      false,
    );
    expect(hasActiveFilters(parseStatementParams({ status: "pago" }))).toBe(
      true,
    );
    expect(hasActiveFilters(parseStatementParams({ dia: "2026-09-10" }))).toBe(
      true,
    );
  });

  it("reads only a real calendar day as `dia`", () => {
    for (const dia of ["2026-02-30", "2026-1-5", "ontem", "2026-13-01", ""]) {
      expect(parseStatementParams({ dia }).day).toBeNull();
    }
    expect(parseStatementParams({ dia: "2028-02-29" }).day).toBe("2028-02-29");
  });
});

describe("statementHref", () => {
  const none = parseStatementParams({});

  it("drops the current month and empty filters", () => {
    expect(statementHref({ ...none, month: "2026-10" }, "2026-10")).toBe(
      "/extrato",
    );
  });

  it("keeps the filters when switching months", () => {
    expect(
      statementHref(
        { ...none, month: "2026-09", kind: "transfer", q: "pix" },
        "2026-10",
      ),
    ).toBe("/extrato?mes=2026-09&tipo=transferencia&q=pix");
  });

  it("keeps the day with its month", () => {
    expect(
      statementHref(
        { ...none, month: "2026-09", day: "2026-09-10" },
        "2026-10",
      ),
    ).toBe("/extrato?mes=2026-09&dia=2026-09-10");
    expect(
      statementHref(
        { ...none, month: "2026-10", day: "2026-10-02" },
        "2026-10",
      ),
    ).toBe("/extrato?dia=2026-10-02");
  });
});

describe("pendingBillsHref", () => {
  it("leaves the month out while the bills are in the current one", () => {
    expect(pendingBillsHref("2026-12", "2026-12")).toBe(
      "/extrato?status=pendente",
    );
  });

  it("opens the next month when the first bill is there", () => {
    expect(pendingBillsHref("2027-01", "2026-12")).toBe(
      "/extrato?mes=2027-01&status=pendente",
    );
  });
});

describe("categoryWithDescendants", () => {
  const categories = [
    { id: "food", parentId: null },
    { id: "market", parentId: "food" },
    { id: "bakery", parentId: "market" },
    { id: "restaurant", parentId: "food" },
    { id: "salary", parentId: null },
  ];

  it("brings the subcategories of a parent, at any depth", () => {
    expect(categoryWithDescendants(categories, "food")).toEqual([
      "food",
      "market",
      "restaurant",
      "bakery",
    ]);
    expect(categoryWithDescendants(categories, "market")).toEqual([
      "market",
      "bakery",
    ]);
  });

  it("is only the category itself when it has no children", () => {
    expect(categoryWithDescendants(categories, "salary")).toEqual(["salary"]);
    expect(categoryWithDescendants(categories, "bakery")).toEqual(["bakery"]);
  });

  it("is empty for an id that is not in the list", () => {
    expect(categoryWithDescendants(categories, "someone-else")).toEqual([]);
  });

  it("ends on a cycle", () => {
    const cycle = [
      { id: "a", parentId: "b" },
      { id: "b", parentId: "a" },
    ];
    expect(categoryWithDescendants(cycle, "a")).toEqual(["a", "b"]);
  });
});

describe("statementCategoryIds", () => {
  // Everything the page reads: Mercado (active) with Feira (active) and
  // Padaria (archived); Viagem archived with no children.
  const categories = [
    { id: "market", parentId: null, archived: false },
    { id: "fair", parentId: "market", archived: false },
    { id: "bakery", parentId: "market", archived: true },
    { id: "trip", parentId: null, archived: true },
    { id: "salary", parentId: null, archived: false },
  ];

  it("brings every subcategory of the parent, archived ones included", () => {
    expect(statementCategoryIds(categories, "market")).toEqual([
      "market",
      "fair",
      "bakery",
    ]);
  });

  it("filters by an archived category, alone or as a subcategory", () => {
    expect(statementCategoryIds(categories, "trip")).toEqual(["trip"]);
    expect(statementCategoryIds(categories, "bakery")).toEqual(["bakery"]);
  });

  it("is empty for someone else's id or no id at all", () => {
    expect(statementCategoryIds(categories, "someone-else")).toEqual([]);
    expect(statementCategoryIds(categories, null)).toEqual([]);
  });
});

describe("filterOptionGroups", () => {
  const groups = [
    {
      title: "Despesas",
      options: [
        { id: "market", label: "Mercado" },
        { id: "fair", label: "Mercado › Feira" },
        { id: "health", label: "Saúde" },
        { id: "education", label: "Educação" },
      ],
    },
    {
      title: "Receitas",
      options: [{ id: "salary", label: "Salário" }],
    },
    {
      title: "Arquivadas",
      options: [{ id: "bakery", label: "Mercado › Padaria" }],
    },
  ];
  const ids = (list: { options: { id: string }[] }[]) =>
    list.map((group) => group.options.map((option) => option.id));

  it("keeps everything, in order, for an empty or blank search", () => {
    expect(filterOptionGroups(groups, "")).toEqual(groups);
    expect(filterOptionGroups(groups, "  ")).toEqual(groups);
  });

  it("matches the whole label: a parent brings its subcategories, in tree order", () => {
    expect(ids(filterOptionGroups(groups, "mercado"))).toEqual([
      ["market", "fair"],
      ["bakery"],
    ]);
    expect(
      filterOptionGroups(groups, "mercado").map((group) => group.title),
    ).toEqual(["Despesas", "Arquivadas"]);
  });

  it("ignores accents, ç and case", () => {
    expect(ids(filterOptionGroups(groups, "saude"))).toEqual([["health"]]);
    expect(ids(filterOptionGroups(groups, "EDUCAC"))).toEqual([["education"]]);
    expect(ids(filterOptionGroups(groups, "salario"))).toEqual([["salary"]]);
  });

  it("drops every group when nothing matches", () => {
    expect(filterOptionGroups(groups, "farmácia")).toEqual([]);
  });
});

describe("categoryTree", () => {
  const ids = (list: { id: string }[]) => list.map((item) => item.id);

  it("puts each subcategory right after its parent, keeping the order of the parents", () => {
    expect(
      ids(
        categoryTree([
          { id: "housing", parentId: null },
          { id: "market-fair", parentId: "market" },
          { id: "market", parentId: null },
          { id: "transport", parentId: null },
          { id: "housing-rent", parentId: "housing" },
          { id: "market-bakery", parentId: "market" },
        ]),
      ),
    ).toEqual([
      "housing",
      "housing-rent",
      "market",
      "market-fair",
      "market-bakery",
      "transport",
    ]);
  });

  it("nests deeper levels under their own parent", () => {
    expect(
      ids(
        categoryTree([
          { id: "c", parentId: "b" },
          { id: "a", parentId: null },
          { id: "b", parentId: "a" },
          { id: "d", parentId: null },
        ]),
      ),
    ).toEqual(["a", "b", "c", "d"]);
  });

  it("sends a subcategory whose parent is not in the list to the end", () => {
    expect(
      ids(
        categoryTree([
          { id: "orphan", parentId: "archived" },
          { id: "orphan-child", parentId: "orphan" },
          { id: "market", parentId: null },
          { id: "salary", parentId: null },
        ]),
      ),
    ).toEqual(["market", "salary", "orphan", "orphan-child"]);
  });

  it("keeps every category once, even in a cycle", () => {
    expect(
      ids(
        categoryTree([
          { id: "a", parentId: "b" },
          { id: "b", parentId: "a" },
          { id: "c", parentId: null },
        ]),
      ),
    ).toEqual(["c", "a", "b"]);
  });
});

describe("splitScheduled", () => {
  it("puts pending entries first, soonest first", () => {
    const later = item({
      id: "p2",
      status: "pending",
      occurredOn: "2026-10-20",
    });
    const sooner = item({
      id: "p1",
      status: "pending",
      occurredOn: "2026-10-16",
    });
    const paid = item({ id: "ok" });
    const { scheduled, settled } = splitScheduled([later, paid, sooner]);
    expect(scheduled.map((entry) => entry.id)).toEqual(["p1", "p2"]);
    expect(settled.map((entry) => entry.id)).toEqual(["ok"]);
  });
});

describe("groupByDay", () => {
  it("groups consecutive days with income − expenses as the total", () => {
    const groups = groupByDay([
      item({ occurredOn: "2026-10-14", amountCents: -6450 }),
      item({ occurredOn: "2026-10-14", amountCents: -2290 }),
      item({
        occurredOn: "2026-10-07",
        kind: "income",
        amountCents: 780_000,
      }),
      item({
        occurredOn: "2026-10-07",
        kind: "transfer",
        amountCents: -100_000,
      }),
      item({ occurredOn: "2026-10-05", kind: "transfer", amountCents: -500 }),
    ]);
    expect(groups.map((group) => [group.date, group.totalCents])).toEqual([
      ["2026-10-14", -8740],
      ["2026-10-07", 780_000],
      ["2026-10-05", undefined],
    ]);
  });
});

describe("summarize", () => {
  it("adds paid and pending flows apart and transfers on their own", () => {
    expect(
      summarize([
        item({ amountCents: -6450 }),
        item({ kind: "income", amountCents: 780_000 }),
        item({ status: "pending", amountCents: -210_000 }),
        item({ kind: "income", status: "pending", amountCents: 65_000 }),
        item({ kind: "transfer", amountCents: -100_000 }),
        item({ kind: "adjustment", amountCents: 1234 }),
      ]),
    ).toEqual({
      incomeCents: 780_000,
      expenseCents: 6450,
      pendingIncomeCents: 65_000,
      pendingExpenseCents: 210_000,
      transferCents: 100_000,
    });
  });
});

describe("transfer rows", () => {
  const outgoing = item({
    kind: "transfer",
    description: "Para Reserva",
    amountCents: -100_000,
    counterpartName: "Reserva",
    categoryName: null,
  });

  it("say where the money left from", () => {
    expect(toRowData(outgoing).subtitle).toBe(
      "Transferência · de Conta principal",
    );
    expect(transferEnds(outgoing)).toEqual({
      from: "Conta principal",
      to: "Reserva",
    });
  });

  it("flip for the incoming leg", () => {
    const incoming = { ...outgoing, amountCents: 100_000 };
    expect(toRowData(incoming).subtitle).toBe(
      "Transferência · para Conta principal",
    );
    expect(transferEnds(incoming)).toEqual({
      from: "Reserva",
      to: "Conta principal",
    });
  });

  it("leave other rows on the default subtitle", () => {
    expect(toRowData(item({})).subtitle).toBeUndefined();
  });
});

describe("actionErrorMessage", () => {
  it("passes server messages through", () => {
    expect(
      actionErrorMessage({ serverError: "Lançamento não encontrado(a)." }),
    ).toBe("Lançamento não encontrado(a).");
  });

  it("uses the first validation message", () => {
    expect(
      actionErrorMessage({
        validationErrors: {
          formErrors: [],
          fieldErrors: { amountCents: ["O valor precisa ser maior que zero."] },
        },
      }),
    ).toBe("O valor precisa ser maior que zero.");
  });

  it("is null on success", () => {
    expect(actionErrorMessage({})).toBeNull();
    expect(actionErrorMessage(undefined)).not.toBeNull();
  });
});
