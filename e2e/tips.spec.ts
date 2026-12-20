import { expect, type Page, test } from "@playwright/test";
import { actionSaved, OWNER_STATE, setTips } from "./demo";

// Tips and novidades (doc 02 §6.16). The suite runs with the balloons off
// (see auth.setup.ts); these tests turn them on, play the first-access
// sequence of the Início and a novidade, and leave them off again. They need
// the fresh demo of `npm run test:e2e`: the demo account predates every
// novidade, and novidades, once seen, stay seen.

test.describe.configure({ mode: "serial" });

/** Longer than a balloon takes to appear on a settled page. */
const BALLOON_DELAY_MS = 3_000;

async function expectLoaded(page: Page) {
  await expect(page.getByText("Carregando…")).toHaveCount(0, {
    timeout: 30_000,
  });
}

/** "Rever dicas" in Preferências: back on, and off to the Início. */
async function reviewTips(page: Page) {
  await page.goto("/ajustes/preferencias");
  await expectLoaded(page);
  // With the tips on, the balloon of this screen ("Seu Início, do seu jeito")
  // may come up over the button, and under load it can land after the click
  // started: let it settle, and dismiss it, before clicking.
  await page.waitForTimeout(BALLOON_DELAY_MS);
  if ((await page.getByRole("dialog").count()) > 0) {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.getByRole("button", { name: /^Rever dicas/ }).click();
  await expect(page).toHaveURL(/\/inicio$/, { timeout: 30_000 });
}

test.afterAll(async ({ browser }) => {
  // Leaves the balloons off even if a test above failed halfway.
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    storageState: OWNER_STATE,
  });
  await setTips(await context.newPage(), false);
  await context.close();
});

test("primeiro acesso: dicas do Início em sequência, a partir do +", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await reviewTips(page);
  const first = page.getByRole("dialog", { name: "Registre em segundos" });
  await expect(first).toBeVisible({ timeout: 30_000 });
  await expect(first.getByText("Dica 1 de 3")).toBeVisible();
  // The focus moves in, and screen readers hear which tip this is.
  await expect(first).toBeFocused();
  await expect(
    page.locator('[aria-live="polite"]').filter({ hasText: "Dica 1 de 3" }),
  ).toHaveCount(1);

  // The balloon sits right above the "+", which stays reachable through the
  // spotlight.
  const plus = page.locator('[data-tip="quick-add"]:visible');
  const [plusBox, balloonBox] = await Promise.all([
    plus.boundingBox(),
    first.boundingBox(),
  ]);
  if (!plusBox || !balloonBox) throw new Error("sem caixa do + ou do balão");
  const centre = plusBox.x + plusBox.width / 2;
  expect(balloonBox.y + balloonBox.height).toBeLessThan(plusBox.y);
  expect(balloonBox.x).toBeLessThan(centre);
  expect(balloonBox.x + balloonBox.width).toBeGreaterThan(centre);
  const hit = await page.evaluate(
    ([x, y]) =>
      document
        .elementFromPoint(x ?? 0, y ?? 0)
        ?.closest("[data-tip]")
        ?.getAttribute("data-tip"),
    [centre, plusBox.y + plusBox.height / 2],
  );
  expect(hit).toBe("quick-add");

  await first.getByRole("button", { name: "Próxima" }).click();
  const second = page.getByRole("dialog", {
    name: "Quanto deve sobrar no mês",
  });
  await expect(second).toBeVisible();
  await expect(second.getByText("Dica 2 de 3")).toBeVisible();
  await second.getByRole("button", { name: "Próxima" }).click();
  const third = page.getByRole("dialog", { name: "Modo discreto" });
  await expect(third).toBeVisible();
  const saved = actionSaved(page, "inicio-modo-discreto");
  await third.getByRole("button", { name: "Entendi" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The focus left with the balloon.
  expect(
    await page.evaluate(() =>
      Boolean(document.activeElement?.closest("[data-coach-mark]")),
    ),
  ).toBe(false);
  await saved;

  // Seen is seen: a reload does not bring them back.
  await page.reload();
  await expectLoaded(page);
  await page.waitForTimeout(BALLOON_DELAY_MS);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("“Rever dicas” traz as dicas de volta; “Pular dicas” oferece desligar", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await reviewTips(page);
  const first = page.getByRole("dialog", { name: "Registre em segundos" });
  await expect(first).toBeVisible({ timeout: 30_000 });

  // Esc dismisses one tip; the next comes.
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("dialog", { name: "Quanto deve sobrar no mês" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Pular dicas" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Dicas desta tela puladas.")).toBeVisible();
  await page.getByRole("button", { name: "Não mostrar mais" }).click();
  await expect(page.getByText(/^Pronto, sem mais dicas/)).toBeVisible();

  await page.goto("/ajustes/preferencias");
  await expect(
    page.getByRole("switch", { name: "Mostrar dicas nas telas" }),
  ).toHaveAttribute("aria-checked", "false");
});

test("novidade: aparece para quem já usava o app antes dela", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await setTips(page, true);

  await page.goto("/relatorios/visao-geral");
  const news = page.getByRole("dialog", { name: "Três relatórios novos" });
  await expect(news).toBeVisible({ timeout: 30_000 });
  await expect(news.getByText("Novidade", { exact: true })).toBeVisible();
  const seen = actionSaved(page, "novidade-relatorios");
  await news.getByRole("button", { name: "Entendi" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await seen;
  // It stands in for the basic tip about the tabs: no second balloon.
  await page.waitForTimeout(BALLOON_DELAY_MS);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The other novidades are still unread: the avatar says so…
  await page.goto("/inicio");
  await expect(
    page.getByRole("link", { name: /^Perfil e ajustes\W+31 novidades$/ }),
  ).toBeVisible({ timeout: 30_000 });

  // …and Ajustes › Novidades marks them, then reads them.
  const read = actionSaved(page, "novidade-atalhos-do-app");
  await page.goto("/ajustes/novidades");
  const item = (title: string) =>
    page.getByRole("listitem").filter({ hasText: title });
  await expect(item("Três relatórios novos")).toBeVisible({ timeout: 30_000 });
  await expect(
    item("Três relatórios novos").getByText("Nova", { exact: true }),
  ).toHaveCount(0);
  await expect(
    item("Atalhos no ícone do app").getByText("Nova", { exact: true }),
  ).toBeVisible();
  // By title: the text of the novidade "por conta" also says "Quanto dá para
  // gastar por dia".
  const itemTitled = (title: string) =>
    page.getByRole("listitem").filter({
      has: page.getByRole("heading", { name: title, exact: true }),
    });
  // Ana has notificacoes_push on: its novidade shows, with the way there.
  await expect(
    item("Notificações no aparelho").getByText("Nova", { exact: true }),
  ).toBeVisible();
  const enablePush = item("Notificações no aparelho").getByRole("link", {
    name: "Ativar notificações",
  });
  await expect(enablePush).toBeVisible();
  await expect(enablePush).toHaveAttribute("href", "/ajustes/notificacoes");
  // The daily notices, behind the same flag.
  await expect(
    item("Avisos todo dia pela manhã").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    item("Avisos todo dia pela manhã").getByRole("link", {
      name: "Escolher avisos",
    }),
  ).toHaveAttribute("href", "/ajustes/notificacoes");
  // The unusual-spending notice, behind the same flag.
  await expect(
    itemTitled("Aviso de gasto fora do padrão").getByText("Nova", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    itemTitled("Aviso de gasto fora do padrão").getByRole("link", {
      name: "Escolher avisos",
    }),
  ).toHaveAttribute("href", "/ajustes/notificacoes");
  // And inicio_personalizavel on: its novidade leads to Preferências.
  await expect(
    item("Monte o seu Início").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    item("Monte o seu Início").getByRole("link", {
      name: "Personalizar o Início",
    }),
  ).toHaveAttribute("href", "/ajustes/preferencias");
  // The blocks of the reports, also behind inicio_personalizavel.
  await expect(
    item("Mais blocos para o Início").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    item("Mais blocos para o Início").getByRole("link", {
      name: "Personalizar o Início",
    }),
  ).toHaveAttribute("href", "/ajustes/preferencias");
  // Quanto dá para gastar por dia, also behind inicio_personalizavel.
  await expect(
    itemTitled("Quanto dá para gastar por dia").getByText("Nova", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    itemTitled("Quanto dá para gastar por dia").getByRole("link", {
      name: "Personalizar o Início",
    }),
  ).toHaveAttribute("href", "/ajustes/preferencias");
  // The same block, by account, behind the same flag.
  await expect(
    item("Quanto dá para gastar, por conta").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    item("Quanto dá para gastar, por conta").getByRole("link", {
      name: "Personalizar o Início",
    }),
  ).toHaveAttribute("href", "/ajustes/preferencias");
  // Maior gasto da semana, behind the same flag.
  await expect(
    itemTitled("Maior gasto da semana").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    itemTitled("Maior gasto da semana").getByRole("link", {
      name: "Personalizar o Início",
    }),
  ).toHaveAttribute("href", "/ajustes/preferencias");
  // Parcelas a terminar, behind the same flag.
  await expect(
    itemTitled("Parcelas a terminar").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    itemTitled("Parcelas a terminar").getByRole("link", {
      name: "Personalizar o Início",
    }),
  ).toHaveAttribute("href", "/ajustes/preferencias");
  // Comparado ao mês passado, behind the same flag.
  await expect(
    itemTitled("Comparado ao mês passado").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    itemTitled("Comparado ao mês passado").getByRole("link", {
      name: "Personalizar o Início",
    }),
  ).toHaveAttribute("href", "/ajustes/preferencias");
  // Assinaturas do mês, behind the same flag.
  await expect(
    itemTitled("Assinaturas do mês").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    itemTitled("Assinaturas do mês").getByRole("link", {
      name: "Personalizar o Início",
    }),
  ).toHaveAttribute("href", "/ajustes/preferencias");
  // The subcategories, for everyone: no flag, and the way to Ajustes › Categorias.
  await expect(
    item("Subcategorias").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    item("Subcategorias").getByRole("link", { name: "Ver categorias" }),
  ).toHaveAttribute("href", "/ajustes/categorias");
  // The caixinhas, for everyone: no flag, and the way to the new-account form.
  await expect(
    item("Caixinhas").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    item("Caixinhas").getByRole("link", { name: "Criar caixinha" }),
  ).toHaveAttribute("href", "/contas/nova?tipo=caixinha");
  // The benefício, for everyone: no flag, and the way to the new-account form.
  await expect(
    item("Conta de benefício").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    item("Conta de benefício").getByRole("link", { name: "Criar benefício" }),
  ).toHaveAttribute("href", "/contas/nova?tipo=beneficio");
  // The bell, behind central_notificacoes (on for Ana): Ajustes › Novidades
  // only, no balloon; it leads back to the Início.
  await expect(
    item("Notificações num lugar só").getByText("Nova", { exact: true }),
  ).toBeVisible();
  await expect(
    item("Notificações num lugar só").getByRole("link", {
      name: "Ver no Início",
    }),
  ).toHaveAttribute("href", "/inicio");
  await read;

  await page.goto("/inicio");
  await expect(
    page.getByRole("link", { name: "Perfil e ajustes", exact: true }),
  ).toBeVisible({ timeout: 30_000 });
});

test("em Preferências, a dica aponta para Personalizar o Início", async ({
  page,
}) => {
  // BUG (dev): the new "Nova transação" section pushes the Início row below
  // the fold (top 862 of 915 px on a Pixel 7, behind the tab bar); a balloon
  // needs 60% of its anchor on screen, so the tip never shows. Move the
  // section below Início, or let the host scroll to the anchor. test.fail()
  // flips to a failure once it is fixed.
  test.fail(
    true,
    "A seção Nova transação empurra a linha do Início para baixo da dobra",
  );
  test.setTimeout(120_000);
  // Ana has inicio_personalizavel on; the tips are still on from above.
  await setTips(page, true);
  await page.reload();
  const tip = page.getByRole("dialog", { name: "Seu Início, do seu jeito" });
  await expect(tip).toBeVisible({ timeout: 30_000 });
  const row = page.locator('[data-tip="home-customize"]');
  await expect(row).toBeVisible();
  await expect(
    row.getByRole("button", { name: /^Personalizar o Início/ }),
  ).toBeVisible();
  const seen = actionSaved(page, "preferencias-inicio");
  await tip.getByRole("button", { name: "Entendi" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await seen;
});

test("com as dicas desligadas, nenhum balão aparece", async ({ page }) => {
  test.setTimeout(120_000);
  await setTips(page, false);
  // The Extrato tip was never seen, and still does not show.
  await page.goto("/extrato");
  await expectLoaded(page);
  await page.waitForTimeout(BALLOON_DELAY_MS);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("“Dicas de uso” em Ajustes abre Preferências já na seção das dicas", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // A short phone: the section sits below the fold of Preferências, and the
  // tap comes from a scrolled Ajustes.
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/ajustes");
  await expectLoaded(page);
  await expect(page.getByRole("link", { name: /^Dicas de uso/ })).toContainText(
    "Desligadas",
  );
  await page.getByRole("link", { name: /^Dicas de uso/ }).click();
  await expect(page).toHaveURL(/\/ajustes\/preferencias#preferencias-dicas$/);
  // "Rever dicas" whole on screen, above the tab bar.
  const review = page.getByRole("button", { name: /^Rever dicas/ });
  const tabBar = page.locator('[data-slot="tab-bar"]');
  await expect
    .poll(
      async () => {
        const [button, bar] = await Promise.all([
          review.boundingBox(),
          tabBar.boundingBox(),
        ]);
        return Boolean(
          button && bar && button.y >= 0 && button.y + button.height <= bar.y,
        );
      },
      { timeout: 30_000 },
    )
    .toBe(true);
});
