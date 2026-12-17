import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RangeView, ReadingPrecisionPoint } from "./model";
import { RangeAccuracyCard } from "./range-accuracy-card";

const point = (
  id: string,
  odometerKm: number,
  precision: number,
): ReadingPrecisionPoint => ({
  id,
  occurredOn: "2026-12-14",
  odometerKm,
  precision,
});

const range: RangeView = { kind: "none" } as unknown as RangeView;

function render(precision: ReadingPrecisionPoint[]) {
  return renderToStaticMarkup(
    <RangeAccuracyCard
      range={range}
      lastReadingLine={null}
      precision={precision}
      onEditVehicle={() => {}}
      onCompare={() => {}}
    />,
  );
}

describe("RangeAccuracyCard precision chart", () => {
  it("shows the chart with two readings or more", () => {
    const html = render([point("a", 33_640, 0.88), point("b", 33_700, 0.95)]);
    expect(html).toContain("Precisão a cada leitura");
    expect(html).toContain(
      "Precisão do computador de bordo em 2 leituras: de 88% a 95%, última 95%.",
    );
    expect(html).toContain("Ver como tabela");
    expect(html).toContain("100%");
  });

  it("hides it with fewer than two", () => {
    expect(render([point("a", 33_640, 0.88)])).not.toContain(
      "Precisão a cada leitura",
    );
    expect(render([])).not.toContain("Precisão a cada leitura");
  });
});
