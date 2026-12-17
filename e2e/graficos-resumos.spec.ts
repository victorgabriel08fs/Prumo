import { expect, type Page, test } from "@playwright/test";
import { expectNoA11yViolations } from "./axe";
import { expectNoHorizontalScroll } from "./layout";
import { chooseTheme } from "./theme";

// Gráficos nos resumos (doc 02 §9.1, §6.4, §6.7, §6.8, §6.12), as Ana: a
// rosca dos ativos em Contas, o saldo de 6 meses no detalhe da conta, as
// Faturas do cartão, a barra e a rosca das etiquetas e o gasto por mês do
// veículo. Cada tela, a 360 px, nos dois temas, sem violações do axe nem
// rolagem lateral. Só leitura.

const THEMES = [
  ["Escuro", "dark"],
  ["Claro", "light"],
] as const;

async function inBothThemes(
  page: Page,
  check: () => Promise<void>,
): Promise<void> {
  try {
    for (const [name, theme] of THEMES) {
      await chooseTheme(page, name);
      await page.setViewportSize({ width: 360, height: 900 });
      await check();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    }
  } finally {
    await chooseTheme(page, "Escuro");
  }
}

test("Contas: rosca dos ativos com legenda e tabela", async ({ page }) => {
  test.setTimeout(240_000);
  await inBothThemes(page, async () => {
    await page.goto("/contas");
    const section = page.getByRole("heading", {
      name: "Onde está o seu dinheiro",
    });
    await expect(section).toBeVisible({ timeout: 30_000 });
    const donut = page.getByRole("img", { name: /^Ativos: / });
    await expect(donut).toBeVisible();
    await expect(
      page
        .getByText("Sem os cartões, que entram como dívida.")
        .filter({ visible: true }),
    ).toBeVisible();
    await expectNoHorizontalScroll(page, "Contas a 360 px");
    await expectNoA11yViolations(page);

    await page
      .getByRole("button", { name: "Ver como tabela" })
      .filter({ visible: true })
      .first()
      .click();
    await expect(
      page.getByRole("table", { name: "Ativos por grupo" }),
    ).toBeVisible();
    await expectNoA11yViolations(page);
    await page
      .getByRole("button", { name: "Ver como gráfico" })
      .first()
      .click();
  });
});

test("Contas: o modo discreto mascara a fala da rosca", async ({ page }) => {
  test.setTimeout(120_000);
  // The switch lives on the Início; the mode holds across the app.
  await page.goto("/inicio");
  const hide = page.getByRole("button", { name: "Ocultar valores" });
  await hide.click();
  await expect(hide).toHaveAttribute("aria-pressed", "true");
  try {
    await page.goto("/contas");
    const donut = page
      .getByRole("img", { name: /^Ativos: / })
      .filter({ visible: true });
    await expect(donut).toBeVisible({ timeout: 30_000 });
    await expect(donut).toHaveAccessibleName(/valor oculto/);
    await expect(donut).not.toHaveAccessibleName(/R\$/);
  } finally {
    await page.goto("/inicio");
    await page.getByRole("button", { name: "Ocultar valores" }).click();
  }
});

test("detalhe da conta: saldo nos últimos 6 meses, com a tabela", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await inBothThemes(page, async () => {
    await page.goto("/contas");
    await page
      .getByRole("link", { name: /^Conta principal/ })
      .first()
      .click({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/contas\/[0-9a-f-]+$/);
    const card = page.getByRole("region", {
      name: "Saldo nos últimos 6 meses",
    });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText("No fim de cada mês")).toBeVisible();
    await expect(
      card.getByRole("slider", { name: "Percorrer o saldo mês a mês" }),
    ).toBeVisible();
    await expectNoHorizontalScroll(page, "detalhe da conta a 360 px");
    await expectNoA11yViolations(page);

    await card.getByRole("button", { name: "Ver como tabela" }).click();
    const table = card.getByRole("table", { name: "Saldo no fim de cada mês" });
    await expect(table).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Saldo" }),
    ).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test("cartão: Faturas escolhe o mês sem navegar, sem rolagem lateral a 360 px", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await inBothThemes(page, async () => {
    await page.goto("/contas");
    await page
      .getByRole("link", { name: /^Cartão Principal/ })
      .first()
      .click({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/cartoes\/[0-9a-f-]+$/);
    const card = page.getByRole("region", { name: "Faturas" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText(/^Fatura de /).first()).toBeVisible();
    await expect(
      card.getByText("* aberta ou futura: o valor ainda pode mudar"),
    ).toBeVisible();
    await expectNoHorizontalScroll(page, "cartão a 360 px");
    await expectNoA11yViolations(page);

    await card.getByRole("button", { name: "Ver como tabela" }).click();
    const table = card.getByRole("table", {
      name: "Valor das faturas por mês",
    });
    await expect(table).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Situação" }),
    ).toBeVisible();
    await expectNoA11yViolations(page);
    await card.getByRole("button", { name: "Ver como gráfico" }).click();

    // Tapping a column only selects it: the address does not change.
    const url = page.url();
    const columns = card.getByRole("button", { name: /^fatura de /i });
    if ((await columns.count()) > 1) {
      await columns.first().click();
      expect(page.url()).toBe(url);
    }
  });
});

test("Etiquetas: barra na lista e rosca por categoria no detalhe", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await inBothThemes(page, async () => {
    await page.goto("/relatorios/etiquetas?periodo=3");
    const region = page.getByRole("region", { name: "Por etiqueta" });
    await expect(region).toBeVisible({ timeout: 30_000 });
    // The bar is decoration under the name: it adds nothing to the link's name.
    const link = region.getByRole("link", { name: /^viagem\s/ });
    await expect(link).toBeVisible();
    await expect(link.locator('[aria-hidden="true"]').last()).toBeAttached();
    await expectNoHorizontalScroll(page, "Etiquetas a 360 px");
    await expectNoA11yViolations(page);

    await link.click();
    await expect(page).toHaveURL(/\/relatorios\/etiquetas\/[0-9a-f-]{36}/);
    const card = page.getByRole("region", { name: "Por categoria" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByRole("img", { name: /^Despesas/ })).toBeVisible();
    await expectNoHorizontalScroll(page, "detalhe da etiqueta a 360 px");
    await expectNoA11yViolations(page);
    await card.getByRole("button", { name: "Ver como tabela" }).click();
    await expect(card.getByRole("table")).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test("Veículos: gasto por mês do Onix, com a tabela", async ({ page }) => {
  test.setTimeout(240_000);
  await inBothThemes(page, async () => {
    await page.goto("/veiculos");
    await page.getByRole("link", { name: /Onix/ }).click({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "Onix", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    const card = page.getByRole("region", { name: "Gasto por mês" });
    await expect(card).toBeVisible();
    await expect(card.getByText(/abastecimentos?/).first()).toBeVisible();
    await expectNoHorizontalScroll(page, "veículo a 360 px");
    await expectNoA11yViolations(page);

    await card.getByRole("button", { name: "Ver como tabela" }).click();
    const table = card.getByRole("table", {
      name: "Gasto com combustível por mês",
    });
    await expect(table).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Abastecimentos" }),
    ).toBeVisible();
    await expectNoA11yViolations(page);
  });
});
