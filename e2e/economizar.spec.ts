import { expectNoA11yViolations } from "./axe";
import { BRUNO_STATE } from "./demo";
import { expect, type Page, test } from "./test";

// Planejar › Economizar (doc 02 §6.22). Ana has the reserve, a limit already
// applied to Lazer, Restaurantes left to try, "Energia" marked as fixed and
// assistente_pessoal on; Bruno has none of that. Every flow puts the demo
// back the way it was.

/** The limit goes to this month up to the 10th, then to the next one. */
function targetMonth(): string {
  const [year = 0, month = 0, day = 0] = new Date()
    .toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
    .split("-")
    .map(Number);
  return new Date(Date.UTC(year, month - 1 + (day <= 10 ? 0 : 1), 15))
    .toISOString()
    .slice(0, 7);
}

/** "No ritmo de R$ 1.000,00/mês", the reserve's planned contribution. */
async function plannedContribution(page: Page): Promise<string> {
  await page.goto("/planejar/economizar/reserva");
  const term = page.locator("dt", { hasText: "No ritmo de" });
  await expect(term).toBeVisible({ timeout: 30_000 });
  return (await term.innerText()).replace(/\s+/g, " ");
}

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 });

test.describe("Ana, Economizar", () => {
  test.setTimeout(180_000);

  test("aplica um limite, vê o orçamento e o aporte, e desfaz", async ({
    page,
    context,
  }) => {
    const other = await context.newPage();
    const before = await plannedContribution(other);
    const budgets = `/planejar/orcamentos?mes=${targetMonth()}`;
    // The row of the budget, "Restaurantes: R$ x de R$ y, ...", when there is one.
    const row = other.getByRole("button", { name: /^Restaurantes: / });
    await other.goto(budgets);
    const budgetText = async () =>
      (await row.count()) ? await row.getAttribute("aria-label") : null;
    const budgetBefore = await budgetText();

    await page.goto("/planejar/economizar");
    await expectNoA11yViolations(page);
    await page
      .getByRole("link", { name: /Ver o que pesou\s*: Restaurantes/ })
      .click();
    const apply = page.getByRole("button", { name: /^Aplicar em / });
    await expect(apply).toBeVisible({ timeout: 30_000 });
    await expectNoA11yViolations(page);
    await apply.click();
    await expect(
      page.getByRole("button", { name: "Limite aplicado" }),
    ).toBeDisabled();
    const toast = page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "Limite de Restaurantes aplicado em" });
    await expect(toast).toBeVisible();

    await other.goto(budgets);
    await expect(row).toBeVisible({ timeout: 30_000 });
    expect(await budgetText()).not.toBe(budgetBefore);
    expect(await plannedContribution(other)).not.toBe(before);

    await toast.getByRole("button", { name: "Desfazer" }).click();
    await expect(page.getByText("Limite desfeito")).toBeVisible();
    await expect(apply).toBeEnabled();
    expect(await plannedContribution(other)).toBe(before);
    await other.goto(budgets);
    await expect.poll(budgetText, { timeout: 30_000 }).toBe(budgetBefore);
    await other.close();
  });

  test("corrige o tipo de Energia e vê no relatório", async ({ page }) => {
    await page.goto("/relatorios/fixas-variaveis");
    const types = page.getByRole("radiogroup", { name: "Tipo de gasto" });
    const list = page.locator('section[aria-labelledby="relatorio-itens"]');
    const energy = list.getByRole("button", { name: /Energia/ });
    await expect(energy).toBeVisible({ timeout: 30_000 });
    await expectNoA11yViolations(page);

    const sheet = page.getByRole("dialog", { name: "Tipo de gasto" });
    await energy.click();
    await sheet.getByRole("radio", { name: "Variável" }).click();
    await sheet.getByRole("button", { name: "Salvar" }).click();
    await expect(sheet).toBeHidden();
    await expect(energy).toBeHidden();
    await types.getByRole("radio", { name: "Variáveis" }).click();
    await expect(energy).toBeVisible();

    // Back to what the demo had: fixed, for every "Energia".
    await energy.click();
    await sheet.getByRole("radio", { name: "Fixa" }).click();
    await sheet.getByRole("button", { name: "Salvar" }).click();
    await expect(sheet).toBeHidden();
    await expect(energy).toBeHidden();
    await types.getByRole("radio", { name: "Fixas" }).click();
    await expect(energy).toBeVisible();
  });

  test("chega pelo Início, por Planejar e por Ajustes (com o Assistente)", async ({
    page,
  }) => {
    await expectEntries(page);
  });
});

/** The three ways in, each landing on the screen. */
async function expectEntries(page: Page) {
  const arrived = async () => {
    await expect(page).toHaveURL(/\/planejar\/economizar$/);
    await expect(heading(page, "Economizar")).toBeVisible({ timeout: 30_000 });
  };

  await page.goto("/inicio");
  await page
    .getByRole("link", { name: "Ver Economizar", exact: true })
    .click({ timeout: 30_000 });
  await arrived();

  await page.goto("/planejar/orcamentos");
  await page.locator('[data-tip="savings-link"]:visible').click();
  await arrived();

  await page.goto("/ajustes");
  await page
    .getByRole("link", { name: /Onde economizar e a sua reserva/ })
    .click();
  await arrived();
}

test.describe("Bruno, sem o Assistente", () => {
  test.use({ storageState: BRUNO_STATE });
  test.setTimeout(180_000);

  test("tem as três entradas", async ({ page }) => {
    await page.goto("/ajustes");
    await expect(
      page.getByRole("link", { name: /Orçamentos, metas e simulador/ }),
    ).toHaveCount(0);
    await expectEntries(page);
  });

  test("cria a reserva a partir de uma meta", async ({ page }) => {
    const name = "Colchão e2e";
    await page.goto("/planejar/metas");
    await page
      .getByRole("button", { name: /^(Criar|Nova) meta$/ })
      .first()
      .click({ timeout: 30_000 });
    const dialog = page.getByRole("dialog", { name: "Nova meta" });
    await dialog.getByLabel("Nome").fill(name);
    await dialog.getByLabel("Quanto quer juntar").fill("500000");
    await dialog.getByRole("button", { name: "Criar meta" }).click();
    await expect(dialog).toBeHidden();

    await page.goto("/planejar/economizar/reserva");
    await page.getByLabel("Onde fica").selectOption({ label: `Meta: ${name}` });
    await expectNoA11yViolations(page);
    // Without a full month closed yet, the person says what the month costs.
    const cost = page.getByLabel("Quanto custa o seu mês?");
    if (await cost.isVisible()) await cost.fill("300000");
    await page.getByRole("button", { name: "Criar reserva" }).click();
    await expect(heading(page, "Reserva de emergência")).toBeVisible();
    const stop = page.getByRole("button", {
      name: "Deixar de usar como reserva",
    });
    await expect(stop).toBeVisible({ timeout: 30_000 });
    await expectNoA11yViolations(page);

    await page.getByRole("link", { name: "Ver a meta" }).click();
    await expect(heading(page, name)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("link", { name: "Ver reserva" })).toBeVisible();

    // Leave Bruno without a reserve and without the goal.
    await page.getByRole("link", { name: "Ver reserva" }).click();
    await stop.click();
    await expect(page.getByLabel("Onde fica")).toBeVisible();
    await page.goto("/planejar/metas");
    await page.getByRole("link", { name: new RegExp(name) }).click();
    await page.getByRole("button", { name: "Arquivar meta" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Arquivar/ })
      .click();
    await expect(
      page.getByRole("link", { name: new RegExp(name) }),
    ).toHaveCount(0);
  });
});
