import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CompareBars } from "./compare-bars";
import { DataTable } from "./data-table";
import { DonutChart } from "./donut-chart";
import { GroupedColumnChart } from "./grouped-column-chart";
import { LineChart } from "./line-chart";
import { RankBar } from "./rank-bar";
import { niceTicks } from "./scale";
import { foldSlices } from "./slices";
import { Sparkline } from "./sparkline";
import { SplitBar } from "./split-bar";
import { StackedAreaChart } from "./stacked-area-chart";

describe("StackedAreaChart", () => {
  const render = (selected: number) =>
    renderToStaticMarkup(
      <StackedAreaChart
        layers={[
          {
            key: "a",
            label: "Investido",
            color: "var(--chart-1)",
            values: [0, 10, 20, 30],
          },
          {
            key: "b",
            label: "Juros",
            color: "var(--chart-3)",
            values: [0, 1, 3, 6],
          },
        ]}
        stops={[0, 3]}
        selected={selected}
        onSelectedChange={() => {}}
        scrubLabel="Percorrer o gráfico"
        valueText={(index) => `ponto ${index}`}
        ticks={niceTicks(0, 36, 3)}
        formatTick={(value) => String(value)}
        xLabels={[
          { position: 0, label: "hoje" },
          { position: 1, label: "3 meses" },
        ]}
        marker={{ index: 2, label: "juros > aporte" }}
      />,
    );

  it("scrubs with a range input that speaks the selected point", () => {
    const html = render(1);
    expect(html).toContain('type="range"');
    expect(html).toContain('aria-valuetext="ponto 1"');
    expect(html).toContain('max="1"');
    expect(html).toContain("juros &gt; aporte");
    expect(html).toContain("vector-effect");
  });

  it("clamps an out-of-range selection", () => {
    expect(render(9)).toContain('aria-valuetext="ponto 1"');
  });
});

describe("GroupedColumnChart", () => {
  it("renders one pressed button per group and marks the partial month", () => {
    const html = renderToStaticMarkup(
      <GroupedColumnChart
        label="Receitas e despesas"
        series={[
          { key: "i", label: "Receitas", color: "var(--chart-3)" },
          { key: "e", label: "Despesas", color: "var(--chart-2)" },
        ]}
        groups={[
          { key: "09", label: "set", values: [100, 80] },
          { key: "10", label: "out", partial: true, values: [100, 10] },
        ]}
        selected={0}
        onSelect={() => {}}
        ticks={niceTicks(0, 100)}
        formatTick={(value) => String(value)}
        describeGroup={(index, hideValues) =>
          `grupo ${index}${hideValues ? " oculto" : ""}`
        }
      />,
    );
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(1);
    // Each column named by its content, the version without amounts for
    // privacy mode beside it (CSS shows one, like <Money>).
    expect(html).toContain(
      '<span data-privacy-value="" class="sr-only">grupo 1</span><span data-privacy-mask="" class="sr-only">grupo 1 oculto</span>',
    );
    expect(html).not.toContain('aria-label="grupo');
    expect(html).toContain("out*");
    expect(html).toContain('role="toolbar"');
  });
});

describe("GroupedColumnChart, the months not selected", () => {
  const render = (restColor?: string) =>
    renderToStaticMarkup(
      <GroupedColumnChart
        label="Receitas"
        series={[
          {
            key: "i",
            label: "Receitas",
            color: "var(--chart-3)",
            restColor,
          },
        ]}
        groups={[
          { key: "09", label: "set", values: [100] },
          { key: "10", label: "out", values: [50] },
        ]}
        selected={0}
        onSelect={() => {}}
        ticks={niceTicks(0, 100)}
        formatTick={(value) => String(value)}
        describeGroup={(index) => `grupo ${index}`}
      />,
    );

  it("take the rest color of the series, the selected one its own", () => {
    const html = render("var(--chart-3-rest)");
    expect(html).toContain("--bar:var(--chart-3)");
    expect(html).toContain("--bar:var(--chart-3-rest)");
    expect(html).not.toContain("opacity-40");
  });

  it("fade to 40% when the series has no rest color", () => {
    const html = render();
    expect(html).not.toContain("--chart-3-rest");
    expect(html.match(/opacity-40/g)).toHaveLength(1);
  });

  it("mark the selected month with a stroke under its label", () => {
    const html = render("var(--chart-3-rest)");
    expect(html.match(/h-0.5 w-4[^"]*bg-fg[^"]*opacity-100/g)).toHaveLength(1);
    expect(html.match(/h-0.5 w-4[^"]*bg-fg[^"]*opacity-0/g)).toHaveLength(1);
  });
});

describe("LineChart", () => {
  it("is an image with a summary and labels only the chosen points", () => {
    const html = renderToStaticMarkup(
      <LineChart
        values={[0.1, null, 0.3]}
        ticks={niceTicks(0, 0.3, 2)}
        formatTick={(value) => `${value}`}
        labels={[{ index: 2, text: "set 30%" }]}
        xLabels={[{ position: 0, label: "jul" }]}
        summary="Resumo"
      />,
    );
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Resumo"');
    expect(html).toContain("set 30%");
  });

  it("marks the labels for collision fitting, the last point label first", () => {
    const html = renderToStaticMarkup(
      <LineChart
        values={[0.1, 0.2, 0.3]}
        ticks={niceTicks(0.1, 0.3, 2)}
        formatTick={(value) => `${value}`}
        labels={[
          { index: 0, text: "jul 10%" },
          { index: 2, text: "set 30%" },
        ]}
        xLabels={[{ position: 0, label: "jul" }]}
        summary="Resumo"
      />,
    );
    expect(html).toMatch(/data-fit="" data-priority="1"[^>]*>jul 10%/);
    expect(html).toMatch(/data-fit="" data-priority="2"[^>]*>set 30%/);
    expect(html).toMatch(/data-fit="" data-priority="2"[^>]*>jul</);
  });
});

describe("Sparkline and SplitBar", () => {
  it("draws a sparkline with an end dot", () => {
    const html = renderToStaticMarkup(
      <Sparkline
        values={[1, 3, 2]}
        summary="Subiu para R$ 2"
        hiddenSummary="Subiu para valor oculto"
      />,
    );
    const id = html.match(/role="img" aria-labelledby="([^"]+)"/)?.[1];
    expect(html).toContain(
      `<span id="${id}" class="sr-only"><span data-privacy-value="">Subiu para R$ 2</span><span data-privacy-mask="">Subiu para valor oculto</span></span>`,
    );
    expect(html).not.toContain("aria-label=");
    expect(html).toContain("left:100%");
  });

  it("splits a bar by share and skips empty segments", () => {
    const html = renderToStaticMarkup(
      <SplitBar
        summary="Investido 75%; juros 25%"
        segments={[
          { key: "a", value: 75, color: "var(--chart-1)" },
          { key: "b", value: 25, color: "var(--chart-3)" },
          { key: "c", value: 0, color: "var(--chart-2)" },
        ]}
      />,
    );
    expect(html).toContain("width:75%");
    expect(html).toContain("width:25%");
    expect(html).not.toContain("width:0%");
  });
});

describe("DataTable", () => {
  it("renders row headers and a caption", () => {
    const html = renderToStaticMarkup(
      <DataTable
        caption="Tabela"
        columns={[
          { key: "m", header: "Mês", align: "start" },
          { key: "v", header: "Valor", align: "end" },
        ]}
        rows={[{ key: "1", header: "out", cells: ["R$ 1"], strongLast: true }]}
      />,
    );
    expect(html).toContain("<caption");
    expect(html).toContain('scope="row"');
    expect(html).toContain("font-bold");
    // Nothing scrolls: no region, no tab stop.
    expect(html).not.toContain('role="region"');
    expect(html).not.toContain("tabindex");
  });

  it("lets the keyboard reach a table that scrolls", () => {
    const columns = [
      { key: "m", header: "Mês", align: "start" as const },
      { key: "v", header: "Valor", align: "end" as const },
    ];
    const rows = [{ key: "1", header: "out", cells: ["R$ 1"] }];
    const named = renderToStaticMarkup(
      <DataTable
        caption="Saldo em contas no fim de cada dia"
        columns={columns}
        rows={rows}
        maxHeightClassName="max-h-80"
        regionLabel="Tabela do saldo dia a dia"
      />,
    );
    expect(named).toMatch(
      /^<div role="region" tabindex="0" aria-label="Tabela do saldo dia a dia" class="[^"]*overflow-y-auto[^"]*focus-visible:outline-focus[^"]*max-h-80/,
    );
    const byCaption = renderToStaticMarkup(
      <DataTable
        caption="Gastos por dia"
        columns={columns}
        rows={rows}
        maxHeightClassName="max-h-80"
      />,
    );
    expect(byCaption).toContain('aria-label="Gastos por dia"');
  });
});

describe("DonutChart", () => {
  const slices = foldSlices(
    [
      { key: "a", label: "Moradia", value: 60 },
      { key: "b", label: "Mercado", value: 40 },
    ],
    (n) => `Outras ${n}`,
  );
  const render = (list = slices) =>
    renderToStaticMarkup(
      <DonutChart
        slices={list}
        summary="Despesas: R$ 1 no total."
        hiddenSummary="Despesas: valor oculto no total."
        center={<span>Despesas</span>}
      />,
    );

  it("is named by a privacy pair and draws one arc per slice", () => {
    const html = render();
    expect(html).toContain('role="img"');
    expect(html).toContain(
      '<span data-privacy-value="">Despesas: R$ 1 no total.</span>',
    );
    expect(html).toContain(
      '<span data-privacy-mask="">Despesas: valor oculto no total.</span>',
    );
    expect(html.match(/<circle/g)).toHaveLength(2);
    expect(html).toContain("--slice:var(--chart-1)");
    expect(html).toContain('pathLength="100"');
  });

  it("leaves a gap between arcs, and none for a single slice", () => {
    const [first] = render().match(/stroke-dasharray:[^;"]+/g) ?? [];
    const length = Number(first?.split(":")[1]?.split(" ")[0]);
    expect(length).toBeLessThan(60);
    expect(length).toBeGreaterThan(55);
    const single = foldSlices(
      [{ key: "a", label: "A", value: 5 }],
      (n) => `${n}`,
    );
    expect(render(single)).toContain("stroke-dasharray:100 0");
  });

  it("draws only the track without a total", () => {
    const html = render([]);
    expect(html.match(/<circle/g)).toHaveLength(1);
    expect(html).toContain("stroke-surface-2");
    expect(html).not.toContain("donut-arc");
  });
});

describe("CompareBars", () => {
  const render = (a: number, b: number) =>
    renderToStaticMarkup(
      <CompareBars
        rows={[
          {
            key: "a",
            label: "novembro",
            bars: [{ key: "a", value: a, color: "var(--chart-2)" }],
          },
          {
            key: "b",
            label: "outubro",
            bars: [{ key: "b", value: b, color: "var(--chart-2-rest)" }],
          },
        ]}
        summary="com valores"
        hiddenSummary="valor oculto"
      />,
    );

  it("scales every bar by the largest one", () => {
    const html = render(200, 100);
    expect(html).toContain("width:100%");
    expect(html).toContain("width:50%");
    expect(html).toContain("--bar:var(--chart-2-rest)");
    expect(html).toContain('<span data-privacy-mask="">valor oculto</span>');
  });

  it("draws nothing for a zero value", () => {
    const html = render(100, 0);
    expect(html.match(/meter-grow/g)).toHaveLength(1);
  });
});

describe("RankBar", () => {
  it("never goes below 1,5% and fills with the largest value", () => {
    expect(renderToStaticMarkup(<RankBar value={1} max={1000} />)).toContain(
      "width:1.5%",
    );
    expect(renderToStaticMarkup(<RankBar value={10} max={10} />)).toContain(
      "width:100%",
    );
  });

  it("is paler when muted and empty without a maximum", () => {
    expect(
      renderToStaticMarkup(<RankBar value={5} max={10} muted />),
    ).toContain("bg-border-strong/40");
    expect(renderToStaticMarkup(<RankBar value={0} max={0} />)).toContain(
      "width:0%",
    );
  });
});
