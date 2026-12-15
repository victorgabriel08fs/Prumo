import { expect, test } from "@playwright/test";
import { expectNoA11yViolations } from "./axe";

// Assistente tabs: Resumo · Humor · Sono · Hábitos · Metas · Diário (Ana has the flag).

const TABS = [
  { label: "Resumo", path: "/assistente" },
  { label: "Humor", path: "/assistente/humor" },
  { label: "Sono", path: "/assistente/sono" },
  { label: "Hábitos", path: "/assistente/habitos" },
  { label: "Metas", path: "/assistente/metas" },
  { label: "Diário", path: "/assistente/diario" },
];

test.describe("Ana, abas do Assistente", () => {
  test.setTimeout(180_000);

  test("troca de aba por clique e pelo voltar do navegador", async ({
    page,
  }) => {
    await page.goto("/assistente");
    const nav = page.getByRole("navigation", { name: "Seções do Assistente" });
    await expect(
      page.getByRole("heading", { name: "Assistente", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    for (const tab of [...TABS.slice(1), TABS[0]]) {
      if (!tab) continue;
      await nav.getByRole("link", { name: tab.label }).click();
      await expect(page).toHaveURL(new RegExp(`${tab.path}$`));
      await expect(nav.getByRole("link", { name: tab.label })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
      await expect(
        page.getByRole("heading", { name: tab.label, level: 2, exact: true }),
      ).toBeAttached({ timeout: 30_000 });
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/assistente\/diario$/);
    await expect(nav.getByRole("link", { name: "Diário" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("o detalhe não tem abas e o voltar leva à aba", async ({ page }) => {
    await page.goto("/assistente/habitos");
    await page
      .getByRole("link", { name: "Treinar", exact: true })
      .click({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/assistente\/habitos\/.+/);
    await expect(
      page.getByRole("navigation", { name: "Seções do Assistente" }),
    ).toHaveCount(0);
    await page
      .getByRole("link", { name: /Hábitos/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/assistente\/habitos$/);
  });

  test("cada aba tem alvo de toque de 44px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/assistente");
    const nav = page.getByRole("navigation", { name: "Seções do Assistente" });
    await expect(nav.getByRole("link", { name: "Resumo" })).toBeVisible({
      timeout: 30_000,
    });
    for (const tab of TABS) {
      const link = nav.getByRole("link", { name: tab.label });
      const box = await link.boundingBox();
      if (!box) throw new Error(`sem caixa para ${tab.label}`);
      const x = box.x + box.width / 2;
      // o link tem 32px; o ::after leva o alvo a 44px (6px acima e abaixo)
      const hits = await page.evaluate(
        ({ x, top, bottom }) => {
          const at = (y: number) => document.elementFromPoint(x, y);
          const a = at(top - 5);
          const b = at(bottom + 5);
          const c = at(top - 8);
          return {
            top: a?.closest("a")?.textContent?.trim() ?? null,
            bottom: b?.closest("a")?.textContent?.trim() ?? null,
            outside: c?.closest("a")?.textContent?.trim() ?? null,
          };
        },
        { x, top: box.y, bottom: box.y + box.height },
      );
      expect(hits.top).toBe(tab.label);
      expect(hits.bottom).toBe(tab.label);
      expect(hits.outside).not.toBe(tab.label);
    }
  });

  test("as 6 abas ficam numa linha a 360px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/assistente");
    const nav = page.getByRole("navigation", { name: "Seções do Assistente" });
    await expect(nav.getByRole("link", { name: "Resumo" })).toBeVisible({
      timeout: 30_000,
    });
    const tops: number[] = [];
    for (const tab of TABS) {
      const box = await nav
        .getByRole("link", { name: tab.label })
        .boundingBox();
      if (!box) throw new Error(`sem caixa para ${tab.label}`);
      tops.push(Math.round(box.y));
      // Nenhum rótulo quebra: o link continua com a altura de uma linha.
      expect(box.height).toBeLessThan(40);
    }
    expect(new Set(tops).size).toBe(1);
  });

  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    test(`sem rolagem horizontal e sem violações (${reducedMotion})`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion });
      await page.setViewportSize({ width: 360, height: 780 });
      for (const tab of TABS) {
        await page.goto(tab.path);
        await expect(
          page.getByRole("heading", { name: tab.label, level: 2, exact: true }),
        ).toBeAttached({ timeout: 30_000 });
        await page.waitForTimeout(1_500);
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <=
              document.documentElement.clientWidth,
          ),
        ).toBe(true);
        await expectNoA11yViolations(page);
      }
    });
  }

  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    test(`o conteúdo entra animado ao trocar de aba (${reducedMotion})`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion });
      await page.setViewportSize({ width: 430, height: 900 });
      await page.goto("/assistente");
      const nav = page.getByRole("navigation", {
        name: "Seções do Assistente",
      });
      await expect(
        page.getByRole("heading", { name: "Resumo", exact: true }),
      ).toBeAttached({ timeout: 30_000 });
      await page.evaluate(() => {
        const w = window as unknown as { __frames: string[] };
        w.__frames = [];
        const tick = () => {
          const el = document.querySelector<HTMLElement>(
            "[data-assistant-tab]",
          );
          if (el) {
            const cs = getComputedStyle(el);
            w.__frames.push(`${cs.transform}|${cs.opacity}`);
          }
          if (w.__frames.length < 1200) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await nav.getByRole("link", { name: "Humor" }).click();
      await page.waitForTimeout(600);
      const frames = await page.evaluate(
        () => (window as unknown as { __frames: string[] }).__frames,
      );
      if (reducedMotion === "reduce") {
        expect(frames.some((f) => f.endsWith("|0") || /\|0\./.test(f))).toBe(
          true,
        );
        expect(frames.every((f) => f.startsWith("none"))).toBe(true);
      } else {
        expect(frames.some((f) => !f.startsWith("none"))).toBe(true);
      }
    });
  }
});
