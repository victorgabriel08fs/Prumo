import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildFirstSteps } from "@/lib/home/first-steps";
import { FirstStepsCard } from "./first-steps-card";

describe("FirstStepsCard", () => {
  const steps = buildFirstSteps({
    hasTransaction: true,
    hasBudget: false,
    hasGoal: false,
    importing: true,
    hasShare: null,
  });
  if (!steps) throw new Error("sem passos");
  const html = renderToStaticMarkup(<FirstStepsCard {...steps} />);

  it("says how many are ready", () => {
    expect(html.replaceAll("<!-- -->", "")).toContain("2 de 4 prontos");
  });

  it("speaks the done steps and links only the others", () => {
    expect(html.match(/>feito</g)).toHaveLength(2);
    expect(html).not.toContain('href="/importar"');
    expect(html).toContain('href="/planejar/orcamentos"');
    expect(html).toContain('href="/planejar/metas"');
    expect(html).not.toContain('href="/compartilhado"');
  });
});
