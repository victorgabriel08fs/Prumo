import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { moodMoney } from "@/lib/finance/mood-money";
import type { MoodMoneyOverview } from "@/server/domain/mood-money";
import { MoodMoneyCard } from "./mood-money-card";

const day = (n: number) => `2026-11-${String(n).padStart(2, "0")}`;

/** `bad` bad days then `good` good days, R$ 50 spent on each bad day. */
function overview(
  bad: number,
  good: number,
  categories: MoodMoneyOverview["money"]["categories"] = [],
): MoodMoneyOverview {
  const moods = [
    ...Array.from({ length: bad }, (_, k) => ({ date: day(k + 1), level: 1 })),
    ...Array.from({ length: good }, (_, k) => ({
      date: day(bad + k + 1),
      level: 5,
    })),
  ];
  const money = moodMoney({
    from: day(1),
    to: day(30),
    lastNextDay: day(29),
    moods,
    spentByDay: new Map(moods.slice(0, bad).map((m) => [m.date, 5000])),
    spentByCategoryDay: new Map(),
    incomeByDay: new Map(),
  });
  return {
    from: day(1),
    to: day(30),
    money: { ...money, categories },
    history: [],
  };
}

const category = {
  categoryId: "c1",
  direction: "more_on_low" as const,
  lowAverageCents: 5200,
  highAverageCents: 1200,
  differenceCents: 4000,
  name: "Delivery",
  icon: "utensils",
  color: "orange",
};

describe("MoodMoneyCard", () => {
  it("is the 'Dinheiro e humor' region with its sections", () => {
    const html = renderToStaticMarkup(
      <MoodMoneyCard full overview={overview(6, 6, [category])} />,
    );
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-labelledby="humor-dinheiro"');
    expect(html).toContain("Dinheiro e humor");
    for (const title of [
      "Gasto variável",
      "Por categoria",
      "Depois de receber",
      "No dia seguinte",
    ]) {
      expect(html).toContain(`>${title}</h3>`);
    }
    expect(html).toContain("Delivery");
    expect(html).not.toContain("Primeiros sinais");
  });

  it("marks a preliminary reading and hides an empty category section", () => {
    const html = renderToStaticMarkup(
      <MoodMoneyCard full overview={overview(3, 4)} />,
    );
    expect(html).toContain("Primeiros sinais");
    expect(html).toContain("Por enquanto, nos dias ruins");
    expect(html).not.toContain("Por categoria");
  });

  it("keeps the compact card to the verdict and 'Ver detalhes'", () => {
    const { money } = overview(3, 4);
    const html = renderToStaticMarkup(
      <MoodMoneyCard
        insight={{ ...money.spending, from: day(1), to: day(30) }}
      />,
    );
    expect(html).toContain('aria-labelledby="assistente-dinheiro"');
    expect(html).toContain("Primeiros sinais");
    expect(html).toContain("Ver detalhes");
    expect(html).not.toContain("No dia seguinte");
  });
});
