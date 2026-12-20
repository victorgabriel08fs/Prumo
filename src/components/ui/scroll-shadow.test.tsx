import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ScrollShadow, scrollEdges } from "./scroll-shadow";

describe("scrollEdges", () => {
  it("has no edge when the content fits", () => {
    expect(scrollEdges(0, 300, 300)).toEqual({ start: false, end: false });
  });

  it("shows only the end at the top of a long content", () => {
    expect(scrollEdges(0, 300, 900)).toEqual({ start: false, end: true });
  });

  it("shows both edges in the middle", () => {
    expect(scrollEdges(200, 300, 900)).toEqual({ start: true, end: true });
  });

  it("shows only the start at the bottom, within a pixel or two", () => {
    expect(scrollEdges(599, 300, 900)).toEqual({ start: true, end: false });
  });
});

describe("ScrollShadow", () => {
  it("renders hidden, decorative shadows before it is measured", () => {
    const html = renderToStaticMarkup(
      <ScrollShadow className="max-h-40">
        <p>Conteúdo</p>
      </ScrollShadow>,
    );
    expect(html).toContain("Conteúdo");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("pointer-events-none");
    expect(html).toContain("opacity-0");
    expect(html).not.toContain("opacity-100");
  });

  it("uses a mask on the horizontal axis, not shadows", () => {
    const html = renderToStaticMarkup(
      <ScrollShadow axis="x">
        <p>Chips</p>
      </ScrollShadow>,
    );
    expect(html).toContain("overflow-x-auto");
    expect(html).not.toContain("scroll-shadow-start");
  });
});
