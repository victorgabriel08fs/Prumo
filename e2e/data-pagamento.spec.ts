import { expect, type Page, test } from "@playwright/test";
import { expectNoA11yViolations } from "./axe";

// Marcar como pago pergunta quando foi o pagamento (doc 02 §6.5), como Ana.
// Cria os próprios lançamentos (uma conta fixa, com "Todo mês", e uma variável,
// ambas pendentes e no passado) e só paga esses: os outros testes dependem dos
// itens da demo.

test.describe.configure({ mode: "serial" });

const RUN = Date.now().toString(36);
const FIXED = `Internet fixa ${RUN}`;
const VARIABLE = `Feira variável ${RUN}`;

const MONTHS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

/** `YYYY-MM-DD` of today (São Paulo) minus `back` days. */
function day(back: number) {
  const base = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  const date = new Date(`${base}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - back);
  return date.toISOString().slice(0, 10);
}

/** "13/dez", the way the sheet writes a day. */
const label = (iso: string) =>
  `${iso.slice(8, 10)}/${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

const LONG = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "13 de dezembro de 2026", the way the detail writes a day. */
const long = (iso: string) => {
  const dayOfMonth = Number(iso.slice(8, 10));
  return `${dayOfMonth === 1 ? "1º" : dayOfMonth} de ${LONG[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`;
};

const toast = (page: Page) => page.locator("[data-sonner-toast]");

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

const asked = (page: Page) =>
  page.getByRole("dialog", { name: "Quando foi o pagamento?" });

test("cria uma conta fixa e uma variável, pendentes e no passado", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await create(page, FIXED, day(5), true);
  await create(page, VARIABLE, day(3), false);
});

test("conta fixa: sugere o dia do registro e Desfazer devolve a data", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const detail = await openDetail(page, FIXED);
  await detail.getByRole("button", { name: "Marcar como pago" }).click();

  const sheet = asked(page);
  await expect(sheet).toBeVisible({ timeout: 15_000 });
  await expect(
    sheet.getByText(`Esta conta estava marcada para ${label(day(5))}.`),
  ).toBeVisible();
  const record = sheet.getByRole("radio", {
    name: new RegExp(`^Dia do registro · ${label(day(5))}`),
  });
  await expect(record).toBeChecked();
  await expect(record).toBeFocused();
  await expect(sheet.getByText("Sugerido")).toHaveCount(1);
  await expect(
    sheet.getByRole("radio", { name: /^Hoje · / }),
  ).not.toBeChecked();
  await expectNoA11yViolations(page);

  // "Outra data" validates before anything is sent.
  await sheet.getByRole("radio", { name: "Outra data" }).check();
  await sheet.getByLabel("Data do pagamento").fill("");
  await sheet.getByRole("button", { name: "Confirmar pagamento" }).click();
  await expect(sheet.getByText("Escolha uma data.")).toBeVisible();

  // Paying on another day moves the entry.
  await sheet.getByLabel("Data do pagamento").fill(day(4));
  await sheet.getByRole("button", { name: "Confirmar pagamento" }).click();
  await expect(sheet).toBeHidden({ timeout: 15_000 });
  await expect(
    toast(page).filter({ hasText: "Marcado como pago" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("dialog", { name: FIXED }).getByText(long(day(4))),
  ).toBeVisible({ timeout: 15_000 });

  await toast(page).getByRole("button", { name: "Desfazer" }).click();
  await expect(
    page.getByRole("dialog", { name: FIXED }).getByText(long(day(5))),
  ).toBeVisible({ timeout: 15_000 });
});

test("conta variável: sugere hoje e paga no dia escolhido", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const detail = await openDetail(page, VARIABLE);
  await detail.getByRole("button", { name: "Marcar como pago" }).click();

  const sheet = asked(page);
  await expect(sheet).toBeVisible({ timeout: 15_000 });
  const today = sheet.getByRole("radio", { name: /^Hoje · / });
  await expect(today).toBeChecked();
  await expect(today).toBeFocused();
  await expect(
    sheet.getByRole("radio", { name: /^Dia do registro · / }),
  ).not.toBeChecked();

  // The date field never goes past today.
  await sheet.getByRole("radio", { name: "Outra data" }).check();
  await expect(sheet.getByLabel("Data do pagamento")).toHaveAttribute(
    "max",
    day(0),
  );

  await sheet.getByRole("radio", { name: /^Dia do registro · / }).check();
  await sheet.getByRole("button", { name: "Confirmar pagamento" }).click();
  await expect(sheet).toBeHidden({ timeout: 15_000 });
  await expect(
    toast(page).filter({ hasText: "Marcado como pago" }),
  ).toBeVisible({ timeout: 15_000 });
});

test("Cancelar fecha a folha e deixa o lançamento pendente", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const detail = await openDetail(page, FIXED);
  await detail.getByRole("button", { name: "Marcar como pago" }).click();
  const sheet = asked(page);
  await expect(sheet).toBeVisible({ timeout: 15_000 });
  await sheet.getByRole("button", { name: "Cancelar" }).click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByRole("dialog", { name: FIXED }).getByText(long(day(5))),
  ).toBeVisible();
  await expect(
    page
      .getByRole("dialog", { name: FIXED })
      .getByRole("button", { name: "Marcar como pago" }),
  ).toBeVisible();
});
