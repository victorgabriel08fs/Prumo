import { expect, type Locator, type Page, test } from "@playwright/test";
import { openNewEntry, setEntryLayout } from "./lancamento";

// Edição por linha do detalhe do lançamento (doc 02 §6.6): cada linha abre uma
// mini-folha, salva ao confirmar e, em "Só este", oferece Desfazer. Não há mais
// o botão "Editar". Os lançamentos são criados aqui, com nome único.

test.describe.configure({ mode: "serial" });

const RUN = `e${Date.now().toString(36).slice(-5)}`;
const SIMPLE = `Feira ${RUN}`;
const INSTALLED = `Sofá ${RUN}`;
const NOTE = `Mimo ${RUN}`;
const KEYBOARD = 300;

declare global {
  interface Window {
    __keyboard?: (px: number) => void;
  }
}

/** Replaces `window.visualViewport` by one the test moves (iOS keyboard). */
async function fakeIosKeyboard(page: Page) {
  await page.addInitScript(() => {
    const target = new EventTarget();
    let covered = 0;
    const fake = Object.defineProperties(target, {
      offsetLeft: { value: 0 },
      offsetTop: { value: 0 },
      pageLeft: { value: 0 },
      pageTop: { value: 0 },
      scale: { value: 1 },
      width: { get: () => document.documentElement.clientWidth },
      height: { get: () => document.documentElement.clientHeight - covered },
    });
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      get: () => fake,
    });
    window.__keyboard = (px: number) => {
      covered = px;
      target.dispatchEvent(new Event("resize"));
    };
  });
}

async function create(
  page: Page,
  description: string,
  keys: string[],
  extra?: (sheet: Locator) => Promise<void>,
) {
  await setEntryLayout(page, "compact");
  const sheet = await openNewEntry(page);
  const keypad = sheet.getByRole("group", { name: "Teclado numérico" });
  for (const key of keys) {
    await keypad.getByRole("button", { name: key, exact: true }).click();
  }
  await sheet.getByPlaceholder("Descrição (opcional)").fill(description);
  await sheet.getByRole("button", { name: "Mercado", exact: true }).click();
  // The default account may be the card: pick a plain one.
  await sheet.getByRole("button", { name: /^Conta: / }).click();
  await page
    .getByRole("dialog", { name: "Conta" })
    .getByRole("button", { name: /Conta principal/ })
    .first()
    .click();
  await extra?.(sheet);
  await sheet.getByRole("button", { name: "Salvar despesa" }).click();
  await expect(sheet).toBeHidden({ timeout: 30_000 });
}

async function openDetail(page: Page, description: string) {
  await page.goto("/extrato");
  await page
    .getByRole("button", { name: new RegExp(description) })
    .first()
    .click({ timeout: 30_000 });
  const detail = page.getByRole("dialog", { name: description });
  await expect(detail).toBeVisible();
  return detail;
}

test.afterAll(async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    storageState: "e2e/.auth/owner.json",
  });
  const page = await context.newPage();
  await setEntryLayout(page, "compact");
  await context.close();
});

test("o detalhe não tem mais Editar e as linhas viram botões “Mudar”", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await create(page, SIMPLE, ["2", "0"]);
  const detail = await openDetail(page, SIMPLE);
  await expect(detail.getByRole("button", { name: "Editar" })).toHaveCount(0);
  for (const name of [
    /^Valor: R\$ 20,00\. Mudar$/,
    new RegExp(`^Descrição: ${SIMPLE}\\. Mudar$`),
    /^Categoria: Mercado\. Mudar$/,
    /^Conta: .*\. Mudar$/,
    /^Data: .*\. Mudar$/,
    /^Status: .*\. Mudar$/,
    /^Etiquetas: .*\. Mudar$/,
    /^Nota: .*\. Mudar$/,
  ]) {
    await expect(detail.getByRole("button", { name })).toBeVisible();
  }
  await expect(detail.getByRole("button", { name: "Dividir" })).toBeVisible();
  await expect(detail.getByRole("button", { name: "Excluir" })).toBeVisible();
});

test("categoria: tocar numa categoria salva e o toast desfaz", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const detail = await openDetail(page, SIMPLE);
  await detail.getByRole("button", { name: /^Categoria: / }).click();
  const field = page.getByRole("dialog", { name: "Mudar categoria" });
  await expect(field).toBeVisible();
  await field.getByRole("button", { name: "Restaurantes" }).click();
  await expect(field).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText("Categoria alterada")).toBeVisible();
  await expect(
    detail.getByRole("button", { name: "Categoria: Restaurantes. Mudar" }),
  ).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("Alteração desfeita")).toBeVisible();
  await expect(
    detail.getByRole("button", { name: "Categoria: Mercado. Mudar" }),
  ).toBeVisible({ timeout: 15_000 });
});

test("valor: o teclado próprio da mini-folha soma e salva", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const detail = await openDetail(page, SIMPLE);
  await detail.getByRole("button", { name: /^Valor: / }).click();
  const field = page.getByRole("dialog", { name: "Mudar valor" });
  await expect(field).toBeVisible();
  await field
    .getByRole("group", { name: "Teclado numérico" })
    .getByRole("button", { name: "5", exact: true })
    .click();
  await field.getByRole("button", { name: "Salvar valor" }).click();
  await expect(page.getByText("Valor alterado")).toBeVisible();
  await expect(
    detail.getByRole("button", { name: "Valor: R$ 205,00. Mudar" }),
  ).toBeVisible({ timeout: 15_000 });
});

test("parcela: a data vale só para ela e a descrição pergunta o escopo", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await create(page, INSTALLED, ["9", "0", "0"], async (sheet) => {
    await sheet.getByRole("button", { name: /^Mais/ }).click();
    await sheet.getByRole("switch", { name: "Parcelar" }).click();
    await sheet.getByRole("button", { name: "Mais uma parcela" }).click();
    await sheet.getByRole("button", { name: "Teclado" }).click();
  });
  const detail = await openDetail(page, INSTALLED);

  // The date of a series entry only ever applies to it: no question, a hint.
  await detail.getByRole("button", { name: /^Data: / }).click();
  const date = page.getByRole("dialog", { name: "Mudar data" });
  await date.getByRole("button", { name: "Ontem", exact: true }).click();
  await expect(
    date.getByText("A nova data vale só para este lançamento."),
  ).toBeVisible();
  await date.getByRole("button", { name: "Salvar data" }).click();
  await expect(date).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText("Data alterada")).toBeVisible();

  // The description is shared by the series: the sheet asks how far it goes.
  await detail.getByRole("button", { name: /^Descrição: / }).click();
  const field = page.getByRole("dialog", { name: "Mudar descrição" });
  await field
    .getByRole("textbox", { name: "Descrição" })
    .fill(`${INSTALLED} novo`);
  await field.getByRole("button", { name: "Salvar descrição" }).click();
  await expect(
    field.getByRole("button", { name: "Só esta parcela" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    field.getByRole("button", { name: "Todas as parcelas" }),
  ).toBeVisible();
  // "Cancelar" goes back to the field. (It comes back with the original
  // text, not what was typed: reported to dev as a small UX bug.)
  await field.getByRole("button", { name: "Cancelar" }).click();
  const again = field.getByRole("textbox", { name: "Descrição" });
  await expect(again).toBeVisible();
  await again.fill(`${INSTALLED} novo`);
  await field.getByRole("button", { name: "Salvar descrição" }).click();
  await field.getByRole("button", { name: "Todas as parcelas" }).click();
  await expect(field).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText("Parcelas atualizadas")).toBeVisible();
});

test("nota com o teclado do iOS: Salvar nota fica à vista e salva", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await fakeIosKeyboard(page);
  const detail = await openDetail(page, SIMPLE);
  await detail.getByRole("button", { name: /^Nota: / }).click();
  const field = page.getByRole("dialog", { name: "Nota" });
  await expect(field).toBeVisible();
  const area = field.getByRole("textbox", { name: "Nota" });
  await area.click();
  await area.fill(NOTE);
  await page.evaluate((px) => window.__keyboard?.(px), KEYBOARD);
  await page.waitForTimeout(600);
  const save = field.getByRole("button", { name: "Salvar nota" });
  const box = await save.boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  if (!box) throw new Error("sem medidas");
  expect(
    box.y + box.height,
    "Salvar nota abaixo do teclado",
  ).toBeLessThanOrEqual(height - KEYBOARD + 1);
  expect(box.y).toBeGreaterThanOrEqual(0);
  await save.click();
  await expect(page.getByText("Nota salva")).toBeVisible();
  await page.evaluate(() => window.__keyboard?.(0));
  await expect(detail.getByText(NOTE)).toBeVisible({ timeout: 15_000 });
});
