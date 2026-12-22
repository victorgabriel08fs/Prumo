import { describe, expect, it } from "vitest";
import type { FlagKey } from "@/lib/flags/registry";
import {
  isTipId,
  MAX_TIPS_PER_SCREEN,
  NOVIDADE_IDS,
  TIP_FLAG_KEYS,
  TIP_IDS,
  TIPS,
  tipById,
} from "./registry";
import { matchRoute } from "./select";

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** One concrete path per pattern, to find the tips that share a screen. */
const sample = (route: string) =>
  route.replace(/\/:[^/]+/g, "/x").replace(/\/\*$/, "/x");

describe("tips registry", () => {
  it("has unique, stable-looking ids", () => {
    expect(new Set(TIP_IDS).size).toBe(TIP_IDS.length);
    for (const id of TIP_IDS) expect(id).toMatch(KEBAB);
    expect(isTipId("inicio-lancamento-rapido")).toBe(true);
    expect(isTipId("*")).toBe(false);
    expect(isTipId(42)).toBe(false);
    expect(tipById("inicio-previsao")?.anchor).toBe("forecast");
  });

  it("dates every tip and keeps routes and anchors well formed", () => {
    for (const tip of TIPS) {
      expect(tip.since, tip.id).toMatch(ISO_DATE);
      for (const route of tip.routes) expect(route, tip.id).toMatch(/^\//);
      if (tip.anchor !== null) expect(tip.anchor, tip.id).toMatch(KEBAB);
      // A tip with a screen needs something to point at, and vice versa.
      expect(tip.routes.length > 0, tip.id).toBe(tip.anchor !== null);
      if (tip.kind === "primeiros-passos") {
        expect(tip.anchor, tip.id).not.toBeNull();
      }
    }
  });

  it("writes short copy in the app's voice", () => {
    for (const tip of TIPS) {
      expect(tip.title.length, tip.id).toBeLessThanOrEqual(32);
      for (const body of [tip.body, tip.desktopBody ?? ""]) {
        expect(body.length, tip.id).toBeLessThanOrEqual(150);
        expect(body.trim(), tip.id).toBe(body);
      }
      expect(tip.body, tip.id).toMatch(/[.!?]$/);
      // Plain words: no exclamation marks or emoji.
      expect(`${tip.title} ${tip.body}`, tip.id).not.toMatch(
        /!|\p{Emoji_Presentation}/u,
      );
    }
  });

  it("gives every novidade an icon and points replacements at basics", () => {
    for (const tip of TIPS) {
      if (tip.kind === "novidade") {
        expect(tip.icon, tip.id).toBeDefined();
        expect(NOVIDADE_IDS).toContain(tip.id);
      }
      for (const id of tip.replaces ?? []) {
        expect(tip.kind, tip.id).toBe("novidade");
        expect(tipById(id)?.kind, `${tip.id} → ${id}`).toBe("primeiros-passos");
      }
      if (tip.link) expect(tip.link.href, tip.id).toMatch(/^\//);
    }
  });

  it("keeps each screen within the sequence limit", () => {
    const paths = new Set(TIPS.flatMap((tip) => tip.routes.map(sample)));
    for (const path of paths) {
      const onScreen = TIPS.filter((tip) =>
        tip.routes.some((route) => matchRoute(route, path)),
      );
      expect(onScreen.length, path).toBeLessThanOrEqual(MAX_TIPS_PER_SCREEN);
    }
  });

  it("gates every link to a flagged screen behind its flag", () => {
    // A link to one of these screens would lead to a 404 while the flag is off.
    const FLAGGED_ROUTES: Record<string, FlagKey> = {
      "/importar": "importar_extrato",
      "/ajustes/notificacoes": "notificacoes_push",
      "/compartilhado": "financas_compartilhadas",
    };
    for (const tip of TIPS) {
      const href = tip.link?.href;
      if (!href) continue;
      for (const [route, flag] of Object.entries(FLAGGED_ROUTES)) {
        if (href.startsWith(route)) {
          expect(tip.when?.flag, tip.id).toBe(flag);
        }
      }
    }
  });

  it("lists the feature flags tips depend on", () => {
    const used = TIPS.flatMap((tip) => (tip.when?.flag ? [tip.when.flag] : []));
    expect([...TIP_FLAG_KEYS].sort()).toEqual([...new Set(used)].sort());
  });
});

describe("novidade-dia-nao-util", () => {
  const tip = TIPS.find((entry) => entry.id === "novidade-dia-nao-util");

  it("is gated by the flag, lives only in Ajustes › Novidades and fits the title limit", () => {
    expect(tip?.kind).toBe("novidade");
    expect(tip?.when).toEqual({ flag: "alerta_dia_nao_util" });
    expect(tip?.routes).toEqual([]);
    expect(tip?.anchor).toBeNull();
    expect((tip?.title ?? "").length).toBeLessThanOrEqual(32);
    expect(TIP_FLAG_KEYS).toContain("alerta_dia_nao_util");
  });
});

describe("novidade-lancamento-por-texto", () => {
  const tip = TIPS.find(
    (entry) => entry.id === "novidade-lancamento-por-texto",
  );

  it("is gated by the flag, lives only in Ajustes › Novidades and fits the title limit", () => {
    expect(tip?.kind).toBe("novidade");
    expect(tip?.when).toEqual({ flag: "lancamento_por_texto" });
    expect(tip?.routes).toEqual([]);
    expect(tip?.anchor).toBeNull();
    expect((tip?.title ?? "").length).toBeLessThanOrEqual(32);
    expect(TIP_FLAG_KEYS).toContain("lancamento_por_texto");
  });
});

describe("novidade-veiculos", () => {
  const tip = TIPS.find((entry) => entry.id === "novidade-veiculos");

  it("is gated by the flag, links to /veiculos and fits the title limit", () => {
    expect(tip?.kind).toBe("novidade");
    expect(tip?.when).toEqual({ flag: "veiculos" });
    expect(tip?.routes).toEqual([]);
    expect(tip?.anchor).toBeNull();
    expect(tip?.since).toBe("2026-12-14");
    expect(tip?.link?.href).toBe("/veiculos");
    expect(tip?.icon).toBe("car");
    expect((tip?.title ?? "").length).toBeLessThanOrEqual(32);
    expect(TIP_FLAG_KEYS).toContain("veiculos");
  });
});

describe("Economizar", () => {
  it("announces the screen and explains the types on their report", () => {
    const news = tipById("novidade-economizar");
    expect(news?.kind).toBe("novidade");
    expect(news?.since).toBe("2026-12-22");
    expect(news?.when).toBeUndefined();
    expect(news?.link?.href).toBe("/planejar/economizar");
    expect(news?.anchor).toBe("savings-link");
    const tip = tipById("gasto-fixo-variavel");
    expect(tip?.routes).toEqual(["/relatorios/fixas-variaveis"]);
    expect(tip?.anchor).toBe("report-tab-fixas-variaveis");
  });
});
