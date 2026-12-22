import { expectNoA11yViolations } from "./axe";
import { expect, type Page, test } from "./test";

// Marcar pago em lote nos Agendados (doc 02 §6.4), como Ana. Cria os próprios
// lançamentos (uma conta fixa e uma variável, pendentes e no passado), só
// seleciona esses e os exclui no fim: os outros testes dependem dos itens da
// demo.

test.describe.configure({ mode: "serial" });

const RUN = Date.now().toString(36);
const FIXED = `Lote fixo ${RUN}`;
const VARIABLE = `Lote variável ${RUN}`;

/** `YYYY-MM-DD` of today (São Paulo) minus `back` days. */
function day(back: number) {
  const base = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  const date = new Date(`${base}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - back);
  return date.toISOString().slice(0, 10);
}

// Both in the same month, the one the Extrato lists.
const LATER = day(3);
const EARLIER = day(4).slice(0, 7) === LATER.slice(0, 7) ? day(4) : LATER;
const STATEMENT = `/extrato?mes=${LATER.slice(0, 7)}`;

const toast = (page: Page, text: string) =>
  page.locator("[data-sonner-toast]").filter({ hasText: text });

const row = (page: Page, description: string) =>
  page.getByRole("button", { name: new RegExp(`^${description},`) });

const box = (page: Page, description: string) =>
  page.getByRole("checkbox", { name: new RegExp(`^${description},`) });

const scheduled = (page: Page) =>
  page.getByRole("region", { name: /^Agendados/ });

async function create(
  page: Page,
  description: string,
  occurredOn: string,
  repeat: boolean,
) {
  await page.goto("/inicio");
  await page.getByRole("button", { name: "Nova transação" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Nova transação" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  for (const key of ["1", "2"]) {
    await sheet.getByRole("button", { name: key, exact: true }).click();
  }
  await sheet.getByPlaceholder("Descrição (opcional)").fill(description);
  // The default account may be the card, whose entries are paid on their own.
  await sheet.getByRole("button", { name: /^Conta: / }).click();
  await page
    .getByRole("dialog", { name: "Conta" })
    .getByRole("button", { name: /Conta principal/ })
    .first()
    .click();
  await sheet.getByRole("button", { name: /^Data: / }).click();
  await sheet.getByLabel("Escolher outra data").fill(occurredOn);
  const paid = sheet.getByRole("switch");
  await expect(paid).toHaveAttribute("aria-checked", "true");
  await paid.click();
  await expect(paid).toHaveAttribute("aria-checked", "false");
  if (repeat) {
    await sheet.getByRole("button", { name: /^Mais/ }).click();
    await sheet.getByRole("button", { name: "Mensal" }).click();
  }
  await sheet.getByRole("button", { name: "Salvar despesa" }).click();
  await expect(sheet).toBeHidden({ timeout: 30_000 });
}

test("cria duas contas pendentes", async ({ page }) => {
  test.setTimeout(180_000);
  await create(page, FIXED, EARLIER, true);
  await create(page, VARIABLE, LATER, false);
});

test("seleciona, paga no dia de cada uma, desfaz e paga hoje", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto(STATEMENT);
  const select = scheduled(page).getByRole("button", { name: "Selecionar" });
  const pay = page.getByRole("button", { name: "Marcar pago" });

  // Nothing selected, nothing to pay; Esc leaves and gives the focus back.
  await select.click();
  await expect(page.getByText("0 selecionados")).toBeVisible();
  await expect(pay).toBeDisabled();
  await box(page, FIXED).check();
  await expect(page.getByText("1 selecionado", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(box(page, FIXED)).toHaveCount(0);
  await expect(select).toBeFocused();

  // Holding a row starts the selection with it.
  await row(page, FIXED).click({ delay: 700 });
  await expect(box(page, FIXED)).toBeChecked();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await box(page, VARIABLE).check();
  await expect(page.getByText("2 selecionados")).toBeVisible();
  await expectNoA11yViolations(page);

  await pay.click();
  const sheet = page.getByRole("dialog", { name: "Quando foi o pagamento?" });
  await expect(sheet).toBeVisible({ timeout: 15_000 });
  await expect(
    sheet.getByText("A data vale para os 2 lançamentos selecionados."),
  ).toBeVisible();
  // A fixed and a variable one: today is the suggestion.
  await expect(sheet.getByRole("radio", { name: /^Hoje · / })).toBeChecked();
  await expectNoA11yViolations(page);
  await sheet
    .getByRole("radio", { name: "Dia do registro de cada um" })
    .check();
  await sheet.getByRole("button", { name: "Confirmar pagamento" }).click();

  const paid = toast(page, "2 lançamentos marcados como pagos");
  await expect(paid).toBeVisible({ timeout: 15_000 });
  await expect(box(page, FIXED)).toHaveCount(0);
  for (const description of [FIXED, VARIABLE]) {
    await expect(row(page, description)).toHaveAccessibleName(/, pago/);
  }

  await paid.getByRole("button", { name: "Desfazer" }).click();
  for (const description of [FIXED, VARIABLE]) {
    await expect(
      scheduled(page).getByRole("button", {
        name: new RegExp(`^${description},`),
      }),
    ).toBeVisible({ timeout: 15_000 });
  }

  await select.click();
  await box(page, FIXED).check();
  await box(page, VARIABLE).check();
  await pay.click();
  await sheet.getByRole("button", { name: "Confirmar pagamento" }).click();
  await expect(paid.first()).toBeVisible({ timeout: 15_000 });
  for (const description of [FIXED, VARIABLE]) {
    await expect(row(page, description)).toHaveAccessibleName(/, hoje, pago/, {
      timeout: 15_000,
    });
  }
});

test("exclui o que criou", async ({ page }) => {
  test.setTimeout(120_000);
  for (const description of [FIXED, VARIABLE]) {
    // Paid today: they are in today's month.
    await page.goto("/extrato");
    await row(page, description).first().click({ timeout: 30_000 });
    const detail = page.getByRole("dialog", { name: description });
    await detail.getByRole("button", { name: "Excluir" }).click();
    if (description === FIXED) {
      await detail.getByRole("button", { name: "Este e os próximos" }).click();
    }
    await expect(row(page, description)).toHaveCount(0, { timeout: 15_000 });
  }
});
