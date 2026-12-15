import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SleepNightsCard } from "./sleep-nights-card";
import { SleepNightsChart } from "./sleep-nights-chart";

const days = Array.from({ length: 30 }, (_, offset) => {
  const day = new Date(Date.UTC(2026, 11, 15 - offset))
    .toISOString()
    .slice(0, 10);
  return {
    day,
    entry:
      offset % 3 === 0
        ? {
            day,
            minutes: 420 + offset * 30,
            quality: 2 as const,
            energy: 4 as const,
          }
        : null,
  };
});

describe("SleepNightsChart", () => {
  const html = renderToStaticMarkup(
    <SleepNightsChart days={days} todayIso="2026-12-15" />,
  );

  it("scrubs the nights with a named range input outside the image", () => {
    expect(html).toContain('type="range"');
    expect(html).toContain('aria-label="Percorrer as noites"');
    expect(html).toContain('max="29"');
    expect(html).toContain('value="29"');
    expect(html).toContain(
      'aria-valuetext="Hoje, 15 de dezembro de 2026: 7 horas, dormiu mal, energia alta"',
    );
    const image = html.indexOf('role="img"');
    expect(html.indexOf('type="range"')).toBeGreaterThan(image);
    expect(html.slice(image, html.indexOf('type="range"'))).toContain(
      "</div></div><p",
    );
  });

  it("describes the whole chart to screen readers", () => {
    expect(html).toContain(
      "Horas de sono nos últimos 30 dias: 10 noites registradas",
    );
  });

  it("reads the mean first, and draws the 7h reference", () => {
    expect(html).toContain("Média por noite");
    expect(html).toContain("10 noites registradas");
    expect(html).toContain("linear-gradient");
    expect(html).toContain(">7h<");
  });

  it("colours the bars with the chart token and never by quality", () => {
    expect(html).toContain("--bar:var(--chart-7)");
    expect(html).not.toMatch(/--(success|danger|warning)/);
  });
});

describe("SleepNightsCard", () => {
  const html = renderToStaticMarkup(
    <SleepNightsCard days={days} todayIso="2026-12-15" />,
  );
  it("names the region and offers the table", () => {
    expect(html).toContain('aria-labelledby="sono-grafico"');
    expect(html).toContain("Horas por noite");
    expect(html).toContain("Ver como tabela");
    expect(html).toContain("Tracejado: 7h por noite.");
  });
});
