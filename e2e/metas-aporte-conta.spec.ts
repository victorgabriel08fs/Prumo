import { expectNoA11yViolations } from "./axe";
import { expect, type Page, test } from "./test";
import { chooseTheme } from "./theme";

// Aporte de meta sem conta vinculada saindo de uma conta (doc 02 §6.10): a
// "Viagem ao Japão" da demo. O aporte vira um lançamento "Aporte em meta" no
// Extrato; excluí-lo (ou Desfazer no aviso) devolve o valor ao guardado. Os
// valores da demo mudam com outros specs, então cada checagem compara com a
// leitura feita aqui (uma diferença). Ao fim o estado da demo volta ao que era.

test.describe.configure({ mode: "serial" });

const GOAL = "Viagem ao Japão";
const toast = (page: Page) => page.locator("[data-sonner-toast]");

async function openGoal(page: Page) {
  await page.goto("/planejar/metas");
  await page
    .getByRole("link", { name: new RegExp(GOAL) })
    .first()
    .click({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/planejar\/metas\/[0-9a-f-]+$/);
  await expect(page.locator("h1:visible")).toHaveText(GOAL, {
    timeout: 30_000,
  });
}

/** "Guardado" of the goal screen, in cents. */
async function saved(page: Page) {
  const money = page
    .locator('section[aria-label="Progresso da meta"]:visible')
    .locator('[data-slot="money"] [aria-hidden="true"]')
    .first();
  await expect(money).toBeVisible({ timeout: 30_000 });
  const text = (await money.textContent()) ?? "";
  return Number(text.replace(/\D/g, ""));
}

async function contribute(page: Page) {
  await page.getByRole("button", { name: "Aportar", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Aportar" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  return sheet;
}

async function fillAndSubmit(page: Page) {
  const sheet = await contribute(page);
  // Default: the money does not leave an account.
  await expect(
    sheet.getByRole("radio", { name: /Não sai de conta/ }),
  ).toBeChecked();
  await sheet.locator("label").filter({ hasText: "Conta principal" }).click();
  await expect(
    sheet.getByRole("radio", { name: /Conta principal/ }),
  ).toBeChecked();
  await expect(sheet.getByLabel("Data")).toBeVisible();
  await expect(
    sheet.getByText(
      "O valor sai de Conta principal e soma ao guardado da meta.",
    ),
  ).toBeVisible();
  // The field starts with the goal's planned monthly contribution.
  const amount = sheet.getByLabel("Valor do aporte");
  await amount.fill("");
  await amount.pressSequentially("100");
  await expect(amount).toHaveValue("100");
  await sheet.getByRole("button", { name: "Aportar", exact: true }).click();
  await expect(
    toast(page).filter({
      hasText:
        "Aporte de R$ 100,00 saiu de Conta principal e somou ao guardado",
    }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(sheet).toBeHidden();
}

let before = 0;

test("aportar R$ 100,00 de uma conta soma ao guardado e aparece no Extrato", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openGoal(page);
  before = await saved(page);

  // Sheet accessibility, in both themes; the demo goes back to dark.
  for (const theme of ["Claro", "Escuro"] as const) {
    await chooseTheme(page, theme);
    await openGoal(page);
    const open = await contribute(page);
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
    await expect(open).toBeHidden();
  }
  await openGoal(page);

  await fillAndSubmit(page);
  await expect
    .poll(() => saved(page), { timeout: 30_000 })
    .toBe(before + 10_000);

  await page.goto("/extrato");
  const row = page
    .getByRole("button", {
      name: /^Aporte · Viagem ao Japão, aporte em meta de R\$ 100,00/,
    })
    .first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.click();
  const detail = page.getByRole("dialog");
  await expect(detail.getByText("Aporte em meta").first()).toBeVisible();
  await expect(
    detail.getByText(
      "Excluir este lançamento tira o valor do guardado da meta.",
    ),
  ).toBeVisible();
  await expect(detail.getByRole("link", { name: "Ver meta" })).toBeVisible();
});

test("excluir o lançamento no Extrato devolve o valor ao guardado", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/extrato");
  await page
    .getByRole("button", { name: /^Aporte · Viagem ao Japão, aporte em meta/ })
    .first()
    .click({ timeout: 30_000 });
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Excluir", exact: true })
    .click();
  await expect(
    toast(page).filter({ hasText: "Lançamento excluído" }),
  ).toBeVisible({ timeout: 30_000 });

  await openGoal(page);
  expect(await saved(page)).toBe(before);
});

test("Desfazer no aviso do aporte devolve o guardado e tira o lançamento", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openGoal(page);
  await fillAndSubmit(page);
  await expect
    .poll(() => saved(page), { timeout: 30_000 })
    .toBe(before + 10_000);
  await toast(page).getByRole("button", { name: "Desfazer" }).click();
  await expect.poll(() => saved(page), { timeout: 30_000 }).toBe(before);

  await page.goto("/extrato");
  await expect(page.locator("h1:visible")).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole("button", { name: /^Aporte · Viagem ao Japão/ }),
  ).toHaveCount(0);
});
