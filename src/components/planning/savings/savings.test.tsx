// The models, copy and states of the Economizar screens (doc 02 §6.22):
// server renders with the Server Actions stubbed.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { GroupedColumnChart } from "@/components/charts/grouped-column-chart";
import { SplitBar } from "@/components/charts/split-bar";
import { expenseMix, savingLimitRange } from "@/lib/finance";
import type { BudgetItem } from "@/server/domain/budgets";
import type { ReserveDetail } from "@/server/domain/reserve";
import type {
  AppliedLimit,
  SavingOpportunityDetail,
  SavingsOverview,
} from "@/server/domain/savings";
import { SavingsBlock } from "./home-block";
import {
  closestToLimit,
  contributionsSummary,
  coveredLabel,
  dayOfMonthLabel,
  missingMonthsText,
  monthRangeText,
  sooner,
} from "./model";
import { OpportunityView } from "./opportunity-view";
import { ReserveForm } from "./reserve-form";
import { ReserveMeter } from "./reserve-meter";
import { ReserveView } from "./reserve-view";
import { SavingsView } from "./savings-view";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/server/actions/savings", () => ({
  applySavingLimitAction: vi.fn(),
  undoSavingLimitAction: vi.fn(),
  saveReserveAction: vi.fn(),
  clearReserveAction: vi.fn(),
}));
vi.mock("@/server/actions/planning", () => ({
  contributeToGoalAction: vi.fn(),
  undoGoalContributionAction: vi.fn(),
}));
vi.mock("@/server/actions/transactions", () => ({
  discardCreatedAction: vi.fn(),
}));

const text = (html: string) =>
  html
    .replace(/<span class="sr-only">[^<]*<\/span>/g, "")
    .replace(/<span data-privacy-mask="".*?<\/span><\/span>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ");

const category = {
  categoryId: "c1",
  name: "Restaurantes",
  icon: "utensils",
  color: "cat-2" as const,
};

const comparison = {
  lastCents: 76_000,
  averageCents: 52_000,
  excessCents: 24_000,
  suggestedLimitCents: 52_000,
  savingCents: 24_000,
  isOpportunity: true,
};

const overview = (over: Partial<SavingsOverview> = {}): SavingsOverview => ({
  hasRecords: true,
  missingMonths: 0,
  month: "2026-11",
  targetMonth: "2027-01",
  opportunities: [{ ...category, ...comparison }],
  totalCents: 24_000,
  applied: [],
  mix: expenseMix({
    fixedCents: 260_000,
    installmentCents: 52_000,
    variableCents: 246_000,
  }),
  cost: null,
  ...over,
});

const reserve = (over: Partial<ReserveDetail> = {}) =>
  ({
    goal: {
      id: "g1",
      name: "Reserva de emergência",
      currentCents: 540_000,
      targetCents: 1_440_000,
      monthlyPlanCents: 50_000,
      monthlyRate: 0,
      reserveMonths: 3,
      linked: false,
      accountId: null,
      accountName: null,
    },
    complete: false,
    costCents: 480_000,
    monthsCovered: 1.1,
    newTargetCents: null,
    contributions: [0, 50_000, 0, 50_000, 50_000, 50_000].map(
      (cents, index) => ({
        month: `2026-${String(index + 7).padStart(2, "0")}`,
        cents,
      }),
    ),
    nextStep: {
      amountCents: 50_000,
      savedCents: 0,
      done: false,
      incomeOn: "2027-01-05",
    },
    projections: {
      current: { eta: { year: 2028, month: 6 } },
      withSavings: { eta: { year: 2027, month: 11 } },
      monthsSooner: 7,
    },
    ...over,
  }) as unknown as ReserveDetail;

describe("copy", () => {
  it("says the months and dates as the screens need", () => {
    expect(coveredLabel(1.1)).toBe("1,1 mês");
    expect(coveredLabel(0)).toBe("0 meses");
    expect(coveredLabel(3)).toBe("3 meses");
    expect(missingMonthsText(1)).toContain("Com mais 1 mês fechado,");
    expect(missingMonthsText(2)).toContain("Com mais 2 meses fechados,");
    expect(monthRangeText(["2026-09", "2026-10", "2026-11"])).toBe(
      "de setembro a novembro",
    );
    expect(monthRangeText(["2026-11"])).toBe("de novembro");
    expect(dayOfMonthLabel("2027-01-05")).toBe("5 de janeiro");
    expect(sooner(7)).toBe(", 7 meses antes");
    expect(sooner(0)).toBe("");
    expect(contributionsSummary([{ cents: 1 }, { cents: 0 }])).toBe(
      "Você guardou em 1 dos últimos 2 meses.",
    );
  });

  it("picks the limit of the month closest to its budget", () => {
    const applied = (categoryId: string, month: string) =>
      ({ ...category, categoryId, month }) as unknown as AppliedLimit;
    const budget = (categoryId: string, spentCents: number) =>
      ({
        categoryId,
        budgetCents: 100,
        spentCents,
        scheduledCents: 0,
        pace: { projectedCents: null },
      }) as unknown as BudgetItem;
    const found = closestToLimit(
      [
        applied("a", "2026-12"),
        applied("b", "2026-12"),
        applied("c", "2027-01"),
      ],
      [budget("a", 10), budget("b", 90), budget("c", 99)],
      "2026-12",
    );
    expect(found?.limit.categoryId).toBe("b");
    expect(closestToLimit([], [], "2026-12")).toBeNull();
  });
});

describe("Economizar", () => {
  it("shows the total, its effect on the reserve and the categories", () => {
    const html = text(
      renderToStaticMarkup(
        <SavingsView overview={overview()} reserve={reserve()} />,
      ),
    );
    expect(html).toContain("dá para guardar mais");
    expect(html).toContain("nov/2027, 7 meses antes.");
    expect(html).toContain("em novembro. Sua média é");
    expect(html).toContain("Para onde foi novembro");
  });

  it("says when there is not enough history, or nothing to save", () => {
    const young = text(
      renderToStaticMarkup(
        <SavingsView
          overview={overview({
            missingMonths: 2,
            opportunities: [],
            totalCents: 0,
          })}
          reserve={null}
        />,
      ),
    );
    expect(young).toContain("Ainda estamos conhecendo seus gastos");
    expect(young).toContain("Criar reserva");
    expect(young).not.toContain("dá para guardar mais");

    const within = text(
      renderToStaticMarkup(
        <SavingsView
          overview={overview({ opportunities: [], totalCents: 0 })}
          reserve={null}
        />,
      ),
    );
    expect(within).toContain("Você ficou dentro da sua média");
  });
});

const detail = (
  over: Partial<SavingOpportunityDetail> = {},
): SavingOpportunityDetail => ({
  category,
  status: "opportunity",
  missingMonths: 0,
  months: [54_000, 49_000, 53_000, 76_000].map((cents, index) => ({
    month: `2026-${String(index + 8).padStart(2, "0")}`,
    cents,
  })),
  comparison,
  topDescriptions: [{ description: "Delivery", cents: 41_000, count: 9 }],
  targetMonth: "2027-01",
  committedCents: 18_000,
  targetVariableCents: 0,
  currentBudgetCents: null,
  applied: null,
  range: savingLimitRange(76_000),
  reserve: null,
  plan: {
    lastCents: 76_000,
    committedCents: 18_000,
    monthlyPlanCents: null,
    previous: null,
  },
  ...over,
});

describe("Oportunidade", () => {
  it("previews the budget with the same calculation as the server", () => {
    const html = renderToStaticMarkup(
      <OpportunityView detail={detail()} reserveGoal={null} />,
    );
    expect(text(html)).toContain("Aplicar em janeiro");
    expect(text(html)).toMatch(/Orçamento em janeiro: R\$\s700,00/);
    expect(text(html)).toContain(
      "Define o orçamento de Restaurantes. Dá para desfazer.",
    );
    expect(html).toContain('type="range"');
    expect(html).toContain("data-reference");
  });

  it("has no control when the category is within its average", () => {
    const html = text(
      renderToStaticMarkup(
        <OpportunityView
          detail={detail({ status: "within", range: null })}
          reserveGoal={null}
        />,
      ),
    );
    expect(html).toContain("Restaurantes está dentro da sua média.");
    expect(html).not.toContain("Aplicar em");
  });

  it("disables the button on the limit already applied to the month", () => {
    const html = renderToStaticMarkup(
      <OpportunityView
        detail={detail({
          applied: {
            ...category,
            month: "2027-01",
            limitCents: 52_000,
          } as unknown as AppliedLimit,
        })}
        reserveGoal={null}
      />,
    );
    expect(html).toMatch(/disabled=""[^>]*>Limite aplicado</);
    expect(html).not.toContain("Aplicar em janeiro");
  });
});

describe("Reserva", () => {
  const view = (data: ReserveDetail) =>
    renderToStaticMarkup(
      <ReserveView
        reserve={data}
        cost={null}
        savingCents={33_000}
        sources={[]}
        todayIso="2026-12-22"
      />,
    );

  it("shows the coverage, the next step and the contributions", () => {
    const html = view(reserve());
    expect(text(html)).toContain("Hoje, sua reserva cobre 1,1 mês");
    expect(text(html)).toContain("em 5 de janeiro, quando o salário cair.");
    expect(text(html)).toContain("Você guardou em 4 dos últimos 6 meses.");
    // Discreet mode: the months covered have a masked twin.
    expect(html).toContain('data-privacy-mask="">•••• meses');
  });

  it("says what the new target would be", () => {
    const html = renderToStaticMarkup(
      <ReserveView
        reserve={reserve({ newTargetCents: 900_000 })}
        cost={{
          totalCents: 300_000,
          fixedCents: 200_000,
          variableCents: 100_000,
          months: ["2026-11"],
        }}
        savingCents={0}
        sources={[]}
        todayIso="2026-12-22"
      />,
    );
    expect(text(html)).toContain("O alvo passaria de R$");
    expect(text(html)).toContain("Atualizar o alvo");
  });

  it("celebrates a complete reserve", () => {
    const html = text(
      view(reserve({ complete: true, monthsCovered: 3, nextStep: null })),
    );
    expect(html).toContain("Reserva completa");
    expect(html).toContain("Você tem 3 meses cobertos.");
  });

  it("asks what a month costs without history", () => {
    const html = text(
      renderToStaticMarkup(
        <ReserveForm
          cost={null}
          savingCents={0}
          goals={[]}
          accounts={[]}
          current={null}
          today={{ year: 2026, month: 12 }}
        />,
      ),
    );
    expect(html).toContain("Quanto custa o seu mês?");
    expect(html).toContain("Criar reserva");
  });
});

describe("home block", () => {
  it("invites to a reserve with what can be saved", () => {
    const html = text(
      renderToStaticMarkup(
        <SavingsBlock reserve={null} totalCents={33_000} limit={null} />,
      ),
    );
    expect(html).toContain("Dá para guardar mais");
    expect(html).toContain("Criar reserva");
  });
});

describe("charts", () => {
  it("names the segments of a split bar by default", () => {
    const html = renderToStaticMarkup(
      <SplitBar
        segments={[
          { key: "a", label: "Fixas", percent: 47, cents: 1, color: "red" },
          { key: "b", label: "Parcelas", percent: 53, cents: 2, color: "blue" },
        ]}
      />,
    );
    expect(html).toContain('aria-label="Fixas 47%, Parcelas 53%"');
  });

  it("draws the reference line only when asked", () => {
    const chart = (reference?: number) =>
      renderToStaticMarkup(
        <GroupedColumnChart
          label="g"
          series={[{ key: "s", label: "s", color: "red" }]}
          groups={[{ key: "a", label: "a", values: [1] }]}
          selected={null}
          onSelect={() => {}}
          ticks={{ min: 0, max: 10, step: 10, values: [0, 10] }}
          formatTick={String}
          describeGroup={() => "a"}
          reference={reference}
        />,
      );
    expect(chart()).not.toContain("data-reference");
    expect(chart(5)).toContain("top:50%");
  });
});

describe("ReserveMeter", () => {
  it("fills the bar with the months of the text, not with the target", () => {
    const html = renderToStaticMarkup(
      <ReserveMeter months={6} monthsCovered={3.5} />,
    );
    const widths = [...html.matchAll(/width:(\d+)%/g)].map((m) => Number(m[1]));
    expect(widths).toEqual([100, 100, 100, 50, 0, 0]);
  });
});
