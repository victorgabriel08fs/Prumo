import { describe, expect, it } from "vitest";
import { PRIMARY_NAV, primaryTabs, VEHICLES_NAV } from "./nav-items";

const hrefs = (items: readonly { href: string }[]) =>
  items.map((item) => item.href);

describe("primaryTabs", () => {
  it("keeps Planejar as the third tab without the flag", () => {
    expect(hrefs(primaryTabs(false))).toEqual(hrefs(PRIMARY_NAV));
  });

  it("swaps Planejar for the Assistente with the flag", () => {
    expect(hrefs(primaryTabs(true))).toEqual([
      "/inicio",
      "/extrato",
      "/assistente",
      "/relatorios/visao-geral",
    ]);
  });

  it("leaves Planejar in the sidebar list", () => {
    expect(hrefs(PRIMARY_NAV)).toContain("/planejar/orcamentos");
  });
});

describe("VEHICLES_NAV", () => {
  it("points at /veiculos, outside the bottom bar and the primary list", () => {
    expect(VEHICLES_NAV).toMatchObject({
      href: "/veiculos",
      match: "/veiculos",
      label: "Veículos",
    });
    expect(hrefs(PRIMARY_NAV)).not.toContain("/veiculos");
    expect(hrefs(primaryTabs(true))).not.toContain("/veiculos");
    expect(hrefs(primaryTabs(false))).not.toContain("/veiculos");
  });
});
