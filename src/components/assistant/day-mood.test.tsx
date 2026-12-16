import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DayMood } from "./day-mood";

describe("DayMood", () => {
  it("reads the mood after the day and hides the icon", () => {
    const html = renderToStaticMarkup(<DayMood level={4} />);
    expect(html).toContain('<span class="sr-only">, humor: Bem</span>');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toMatch(/text-(danger|warning|success)/);
  });
});
