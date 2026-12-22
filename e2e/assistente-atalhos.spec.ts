import { expectNoA11yViolations } from "./axe";
import { BRUNO_STATE, markRecapSeen, RAFA_EMAIL, RAFA_PASSWORD } from "./demo";
import { waitUntilHydrated } from "./ready";
import { type BrowserContext, devices, expect, type Page, test } from "./test";
import { chooseTheme } from "./theme";

// Acessos rápidos ao Assistente no celular: a aba no lugar de Planejar e o
// menu do "+" (segurar, clique direito, Shift+F10). Ana tem a flag e a
// autorização, Rafa a flag sem autorização, Bruno nenhuma das duas.

test.setTimeout(120_000);

const bar = (page: Page) =>
  page.getByRole("navigation", { name: "Navegação principal" });
const fab = (page: Page) =>
  bar(page).getByRole("button", { name: "Nova transação" });
const menu = (page: Page) => page.getByRole("menu");

/** A touch press that is held (the long press that opens the menu). */
async function holdPlus(page: Page) {
  await fab(page).dispatchEvent("pointerdown", {
    pointerType: "touch",
    isPrimary: true,
    clientX: 180,
    clientY: 740,
  });
  await page.waitForTimeout(800);
}

async function openByRightClick(page: Page) {
  await expect(fab(page)).toBeVisible({ timeout: 30_000 });
  // The flag arrives after the first paint: retry until the menu answers.
  await expect(async () => {
    await fab(page).click({ button: "right", timeout: 3_000 });
    await expect(menu(page)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

test.describe("Ana, com a flag e a autorização", () => {
  test("a barra troca Planejar pelo Assistente, sem piscar Planejar", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.addInitScript(() => {
      const w = window as unknown as { __sawPlan?: boolean };
      const look = () => {
        if (
          document.querySelector('[data-slot="tab-bar"] a[href^="/planejar"]')
        )
          w.__sawPlan = true;
      };
      new MutationObserver(look).observe(document, {
        childList: true,
        subtree: true,
      });
    });
    await page.goto("/inicio");
    const assistant = bar(page).getByRole("link", {
      name: "Assistente",
      exact: true,
    });
    await expect(assistant).toBeVisible({ timeout: 30_000 });
    await expect(bar(page).getByRole("link")).toHaveCount(4);
    await expect(bar(page).getByRole("link", { name: "Planejar" })).toHaveCount(
      0,
    );
    expect(
      await page.evaluate(
        () => (window as unknown as { __sawPlan?: boolean }).__sawPlan,
      ),
    ).toBeFalsy();

    await assistant.click();
    await expect(page).toHaveURL(/\/assistente$/);
    await expect(assistant).toHaveAttribute("aria-current", "page");

    // Planejar left the bar: no tab is current there, and Ajustes leads to it.
    await page.goto("/planejar/orcamentos");
    await expect(bar(page).locator('[aria-current="page"]')).toHaveCount(0);
    await page.goto("/ajustes");
    await page
      .locator("#conteudo")
      .getByRole("link", { name: /^Planejar/ })
      .click();
    await expect(page).toHaveURL(/\/planejar\/orcamentos/);
  });

  test("o menu do + cabe na tela a 360 px e devolve o foco ao +", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/inicio");
    await openByRightClick(page);
    const items = menu(page).getByRole("menuitem");
    await expect(items).toHaveText([
      "Nova despesa",
      "Nova receita",
      "Transferência",
      "Registrar humor",
      "Marcar hábito",
      "Escrever no diário",
      "Abastecer",
    ]);
    const box = await menu(page).boundingBox();
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(360);
    const fabBox = await fab(page).boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(
      fabBox?.y ?? 0,
    );

    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await expect(fab(page)).toBeFocused();

    // A pick that opens the sheet: focus returns to the "+" once it closes.
    await openByRightClick(page);
    await menu(page).getByRole("menuitem", { name: "Nova receita" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("radio", { name: "Receita" })).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(fab(page)).toBeFocused();
  });

  test("segurar o + abre o menu; o toque curto abre a Despesa", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/inicio");
    await expect(fab(page)).toBeVisible({ timeout: 30_000 });
    await expect(async () => {
      await holdPlus(page);
      await expect(menu(page)).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();

    // The click right after a long press is ignored (the release): wait it out.
    await page.waitForTimeout(700);
    await fab(page).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(menu(page)).toHaveCount(0);
    await expect(dialog.getByRole("radio", { name: "Despesa" })).toBeChecked();
  });

  test("Shift+F10 abre o menu pelo teclado", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/inicio");
    await expect(fab(page)).toBeVisible({ timeout: 30_000 });
    await expect(async () => {
      await fab(page).focus();
      await page.keyboard.press("Shift+F10");
      await expect(menu(page)).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
  });

  test("os atalhos levam ao humor, aos hábitos e ao diário", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/inicio");

    await openByRightClick(page);
    await menu(page).getByRole("menuitem", { name: "Registrar humor" }).click();
    await expect(page).toHaveURL(/\/assistente#humor-hoje$/);
    // The Início the person came from may stay mounted, hidden, with its own
    // mood card: only the visible one counts.
    const mood = page
      .getByText("Como você está hoje?")
      .filter({ visible: true });
    await expect(mood).toBeVisible({ timeout: 30_000 });
    await expect(async () => {
      const top = (await mood.boundingBox())?.y ?? -1;
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(780 - 80);
    }).toPass({ timeout: 10_000 });

    await openByRightClick(page);
    await menu(page).getByRole("menuitem", { name: "Marcar hábito" }).click();
    await expect(page).toHaveURL(/\/assistente#habitos-hoje$/);
    await expect(page.locator("#habitos-hoje")).toBeInViewport({
      timeout: 30_000,
    });

    await openByRightClick(page);
    await menu(page)
      .getByRole("menuitem", { name: "Escrever no diário" })
      .click();
    await expect(page).toHaveURL(/\/assistente\/diario$/);
  });

  for (const theme of ["Escuro", "Claro"] as const) {
    test(`menu aberto sem violações de acessibilidade (${theme})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 780 });
      await chooseTheme(page, theme);
      await page.goto("/inicio");
      await openByRightClick(page);
      await page.waitForTimeout(400);
      await expectNoA11yViolations(page);
      if (theme === "Claro") await chooseTheme(page, "Escuro");
    });
  }
});

test.describe("Rafa, com a flag e sem autorização", () => {
  let context: BrowserContext;
  let rafa: Page;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({
      ...devices["Pixel 7"],
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      storageState: { cookies: [], origins: [] },
      // The sign-in limit counts per address.
      extraHTTPHeaders: { "x-forwarded-for": "203.0.113.64" },
    });
    rafa = await context.newPage();
    await rafa.goto("/entrar");
    await rafa.getByLabel("E-mail").fill(RAFA_EMAIL);
    await rafa.getByLabel("Senha", { exact: true }).fill(RAFA_PASSWORD);
    await rafa.getByRole("button", { name: "Entrar com senha" }).click();
    await expect(rafa).toHaveURL(/\/inicio/, { timeout: 60_000 });
    await waitUntilHydrated(rafa);
    await markRecapSeen(rafa);
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("Registrar humor cai na tela de autorização", async () => {
    await rafa.goto("/inicio");
    await openByRightClick(rafa);
    await menu(rafa).getByRole("menuitem", { name: "Registrar humor" }).click();
    await expect(rafa).toHaveURL(/\/assistente\/autorizar$/, {
      timeout: 30_000,
    });
  });
});

test.describe("Bruno, sem a flag", () => {
  test.use({ storageState: BRUNO_STATE });

  test("a barra mantém Planejar e o + não abre menu", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/inicio");
    await expect(
      bar(page).getByRole("link", { name: "Planejar", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      bar(page).getByRole("link", { name: "Assistente" }),
    ).toHaveCount(0);
    await page.waitForTimeout(1_000);
    await fab(page).click({ button: "right" });
    await expect(menu(page)).toHaveCount(0);
  });

  test("Ajustes não tem a linha Planejar", async ({ page }) => {
    await page.goto("/ajustes");
    await expect(
      page.getByRole("heading", { name: "Organização" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.locator("#conteudo").getByRole("link", { name: /^Planejar/ }),
    ).toHaveCount(0);
  });
});
