import { expectNoA11yViolations } from "./axe";
import { yesterdayMonth } from "./demo";
import { openNewEntry, setEntryLayout } from "./lancamento";
import { expectNoHorizontalScroll } from "./layout";
import { expect, test } from "./test";
import { chooseTheme } from "./theme";

// Os dois layouts da Nova transação (doc 02 §6.5, §6.14): "Tudo numa tela"
// (padrão) e "Duas etapas", escolhidos em Ajustes › Preferências e salvos na
// conta. Cada teste devolve a conta ao padrão.

test.describe.configure({ mode: "serial" });

const RUN = `l${Date.now().toString(36).slice(-5)}`;

test.afterAll(async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    storageState: "e2e/.auth/owner.json",
  });
  const page = await context.newPage();
  await setEntryLayout(page, "compact");
  await chooseTheme(page, "Escuro");
  await context.close();
});

test("Preferências: a seção Nova transação troca o layout e avisa", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await setEntryLayout(page, "compact");
  const group = page.getByRole("radiogroup", {
    name: "Layout da Nova transação",
  });
  await expect(
    group.getByRole("radio", { name: /Tudo numa tela/ }),
  ).toBeChecked();
  await expect(
    page.getByText(/No computador, a Nova transação é sempre uma tela só/),
  ).toBeVisible();
  await group.getByText("Duas etapas", { exact: true }).click();
  await expect(page.getByText("Nova transação em duas etapas.")).toBeVisible();
  await expect(group.getByRole("radio", { name: /Duas etapas/ })).toBeChecked();
  // It stays after a reload (saved on the account).
  await page.reload();
  await expect(group.getByRole("radio", { name: /Duas etapas/ })).toBeChecked();
  await group.getByText("Tudo numa tela", { exact: true }).click();
  await expect(page.getByText("Nova transação em uma tela só.")).toBeVisible();
});

test("Tudo numa tela: o painel Mais preserva o valor e o teclado volta", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await setEntryLayout(page, "compact");
  const sheet = await openNewEntry(page);
  const keypad = sheet.getByRole("group", { name: "Teclado numérico" });
  for (const key of ["3", "5"]) {
    await keypad.getByRole("button", { name: key, exact: true }).click();
  }
  await expect(sheet.getByRole("textbox", { name: "Valor" })).toContainText(
    "35",
  );
  await sheet.getByRole("button", { name: /^Mais/ }).click();
  const more = sheet.getByRole("heading", { name: "Mais opções" });
  await expect(more).toBeVisible();
  await expect(keypad).toHaveCount(0);
  await expect(sheet.getByRole("textbox", { name: "Valor" })).toContainText(
    "35",
  );
  await sheet.getByRole("button", { name: "Teclado" }).click();
  await expect(keypad).toBeVisible();
  await expect(sheet.getByRole("textbox", { name: "Valor" })).toContainText(
    "35",
  );
  // Data panel: choosing a day goes back to the keypad.
  await sheet.getByRole("button", { name: /^Data: / }).click();
  await sheet.getByRole("button", { name: "Ontem" }).click();
  await expect(keypad).toBeVisible();
  await expect(
    sheet.getByRole("button", { name: "Data: Ontem" }),
  ).toBeVisible();
});

test("Tudo numa tela: lança com Adicionar outra e fecha ao salvar sem ele", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await setEntryLayout(page, "compact");
  const sheet = await openNewEntry(page);
  const keypad = sheet.getByRole("group", { name: "Teclado numérico" });
  const toggle = sheet.getByRole("button", {
    name: "Adicionar outra em seguida",
  });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await keypad.getByRole("button", { name: "7", exact: true }).click();
  await sheet.getByPlaceholder("Descrição (opcional)").fill(`Lanche ${RUN}`);
  await sheet.getByRole("button", { name: "Salvar despesa" }).click();
  await expect(page.getByText("Despesa de R$ 7,00 salva")).toBeVisible({
    timeout: 15_000,
  });
  // The toast sits above Salvar and the toggle, never over them.
  await expect
    .poll(async () => {
      const toast = await page.locator("[data-sonner-toast]").boundingBox();
      const button = await toggle.boundingBox();
      if (!toast || !button) return Number.NaN;
      return button.y - (toast.y + toast.height);
    })
    .toBeGreaterThanOrEqual(0);
  // Stays open, cleared, back on the keypad.
  await expect(sheet).toBeVisible();
  await expect(sheet.getByPlaceholder("Descrição (opcional)")).toHaveValue("");
  await toggle.click();
  await keypad.getByRole("button", { name: "8", exact: true }).click();
  await sheet.getByRole("button", { name: "Salvar despesa" }).click();
  await expect(sheet).toBeHidden({ timeout: 15_000 });
});

test("Duas etapas: valor, Continuar, detalhes, salvar; e voltar pelo resumo", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await setEntryLayout(page, "steps");
  const sheet = await openNewEntry(page);
  const next = sheet.getByRole("button", { name: "Continuar" });
  // Step 1: nothing to continue with an empty amount.
  await expect(next).toBeDisabled();
  const keypad = sheet.getByRole("group", { name: "Teclado numérico" });
  for (const key of ["4", "5"]) {
    await keypad.getByRole("button", { name: key, exact: true }).click();
  }
  await expect(next).toBeEnabled();
  await expectNoHorizontalScroll(page, "Duas etapas, passo 1");
  await next.click();

  // Step 2 ("Detalhes"): the summary line is a button back to the amount.
  const details = page.getByRole("dialog", { name: "Detalhes" });
  const summary = details.getByRole("button", {
    name: "Despesa R$ 45,00. Mudar valor",
  });
  await expect(summary).toBeVisible();
  await expect(keypad).toHaveCount(0);
  await expect(details.getByRole("button", { name: "Continuar" })).toHaveCount(
    0,
  );
  await summary.click();
  await expect(keypad).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Continuar" })).toBeEnabled();
  await sheet.getByRole("button", { name: "Continuar" }).click();

  // Details: description, category grid, date/account/status rows, more.
  await details.getByPlaceholder("Descrição (opcional)").fill(`Jantar ${RUN}`);
  await expect(
    details.getByRole("group", { name: /^Categoria/ }),
  ).toBeVisible();
  await expect(details.getByRole("button", { name: /^Conta / })).toBeVisible();
  await expect(details.getByRole("switch", { name: "Status" })).toBeVisible();
  const more = details.getByRole("button", { name: /^Mais opções/ });
  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(details.getByRole("group", { name: "Etiquetas" })).toBeVisible();
  await details.getByRole("button", { name: /^Data / }).click();
  const date = page.getByRole("dialog").last();
  await expect(date.getByRole("button", { name: "Hoje" })).toBeVisible();
  await date.getByRole("button", { name: "Ontem", exact: true }).click();
  await expect(date.getByRole("button", { name: "Salvar data" })).toHaveCount(
    0,
  );
  await expect(
    details.getByRole("button", { name: /^Data .*Ontem/ }),
  ).toBeVisible();
  await expectNoHorizontalScroll(page, "Duas etapas, passo 2");

  await details.getByRole("button", { name: "Salvar despesa" }).click();
  await expect(page.getByText("Despesa de R$ 45,00 salva")).toBeVisible({
    timeout: 15_000,
  });
  await expect(details).toBeHidden({ timeout: 15_000 });

  // The new entry is in the Extrato; and back to one screen.
  await page.goto(`/extrato?mes=${yesterdayMonth()}`);
  await expect(
    page.getByRole("button", { name: new RegExp(`Jantar ${RUN}`) }).first(),
  ).toBeVisible({ timeout: 30_000 });
  await setEntryLayout(page, "compact");
  const again = await openNewEntry(page);
  await expect(
    again.getByRole("group", { name: "Teclado numérico" }),
  ).toBeVisible();
  await expect(again.getByRole("button", { name: /^Data: / })).toBeVisible();
  await expect(again.getByRole("button", { name: "Continuar" })).toHaveCount(0);
});

test("Duas etapas: Adicionar outra volta ao passo 1 e o erro de valor fica no passo 1", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await setEntryLayout(page, "steps");
  const sheet = await openNewEntry(page);
  const keypad = sheet.getByRole("group", { name: "Teclado numérico" });
  await sheet
    .getByRole("button", { name: "Adicionar outra em seguida" })
    .click();
  await keypad.getByRole("button", { name: "9", exact: true }).click();
  await sheet.getByRole("button", { name: "Continuar" }).click();
  const details = page.getByRole("dialog", { name: "Detalhes" });
  await details.getByPlaceholder("Descrição (opcional)").fill(`Outra ${RUN}`);
  await details.getByRole("button", { name: "Salvar despesa" }).click();
  await expect(page.getByText("Despesa de R$ 9,00 salva")).toBeVisible({
    timeout: 15_000,
  });
  await expect(sheet).toBeVisible();
  await expect(keypad).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Continuar" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
});

// An answer that arrived after the field lost the focus (the tap on Salvar) used
// to tell the sheet that a list was open, and Esc stopped closing it.
test("Duas etapas: sugestões que chegam depois do toque em Salvar não prendem o Esc", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await setEntryLayout(page, "steps");
  const sheet = await openNewEntry(page);
  // "Outra" was saved by the test above, so there is something to suggest.
  let release = () => {};
  const tapped = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/inicio*", async (route) => {
    const body = route.request().postData() ?? "";
    if (!body.includes('"q":"Outra')) return route.continue();
    const response = await route.fetch();
    await tapped;
    await route.fulfill({ response });
  });
  const toggle = sheet.getByRole("button", {
    name: "Adicionar outra em seguida",
  });
  if ((await toggle.getAttribute("aria-pressed")) !== "true") {
    await toggle.click();
  }
  await sheet
    .getByRole("group", { name: "Teclado numérico" })
    .getByRole("button", { name: "6", exact: true })
    .click();
  await sheet.getByRole("button", { name: "Continuar" }).click();
  const details = page.getByRole("dialog", { name: "Detalhes" });
  const search = page.waitForRequest((request) =>
    (request.postData() ?? "").includes('"q":"Outra'),
  );
  await details.getByPlaceholder("Descrição (opcional)").fill("Outra");
  await search;
  await details.getByRole("button", { name: "Salvar despesa" }).click();
  release();
  // The save goes out after the answer: actions run one at a time.
  await expect(sheet).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
});

for (const theme of ["Escuro", "Claro"] as const) {
  test(`os dois layouts, tema ${theme}: sem violações nem rolagem lateral`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await chooseTheme(page, theme);
    await page.setViewportSize({ width: 390, height: 844 });

    await setEntryLayout(page, "compact");
    let sheet = await openNewEntry(page);
    await expectNoHorizontalScroll(page, `Tudo numa tela, ${theme}`);
    await expectNoA11yViolations(page);
    await sheet.getByRole("button", { name: /^Mais/ }).click();
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");

    await setEntryLayout(page, "steps");
    sheet = await openNewEntry(page);
    await expectNoA11yViolations(page);
    await sheet
      .getByRole("group", { name: "Teclado numérico" })
      .getByRole("button", { name: "1", exact: true })
      .click();
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await expect(
      page
        .getByRole("dialog", { name: "Detalhes" })
        .getByRole("button", { name: /Mudar valor$/ }),
    ).toBeVisible();
    await expectNoHorizontalScroll(page, `Duas etapas passo 2, ${theme}`);
  });

  test(`Duas etapas, passo 2, tema ${theme}: sem violações de acessibilidade`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await chooseTheme(page, theme);
    await page.setViewportSize({ width: 390, height: 844 });
    await setEntryLayout(page, "steps");
    const sheet = await openNewEntry(page);
    await sheet
      .getByRole("group", { name: "Teclado numérico" })
      .getByRole("button", { name: "1", exact: true })
      .click();
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await expectNoA11yViolations(page);
  });
}

test("tocar na Nota do painel Mais mantém o foco no campo", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await setEntryLayout(page, "compact");
  const sheet = await openNewEntry(page);
  await sheet.getByRole("button", { name: /^Mais/ }).click();
  const note = sheet.getByRole("textbox", { name: "Nota" });
  await note.click();
  await page.waitForTimeout(800);
  await expect(note).toBeFocused();
  await page.keyboard.type("lembrar");
  await expect(note).toHaveValue("lembrar");
});

test("no computador, as duas preferências abrem uma tela só, sem teclado", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    baseURL,
    storageState: "e2e/.auth/owner.json",
    viewport: { width: 1280, height: 800 },
    hasTouch: false,
    isMobile: false,
  });
  const page = await context.newPage();
  for (const layout of ["compact", "steps"] as const) {
    await setEntryLayout(page, layout);
    await page.goto("/inicio");
    await page
      .getByRole("button", { name: "Nova transação" })
      .and(page.locator(":visible"))
      .first()
      .click();
    const sheet = page.getByRole("dialog", { name: "Nova transação" });
    await expect(sheet).toBeVisible({ timeout: 30_000 });
    await expect(sheet.getByRole("button", { name: "Continuar" })).toHaveCount(
      0,
    );
    await expect(
      sheet.getByRole("button", { name: "Salvar despesa" }),
    ).toBeVisible();
    await expect(sheet.getByRole("button", { name: /^Mais/ })).toBeVisible();
    await sheet.getByRole("button", { name: /^Mais/ }).click();
    await expect(sheet.getByRole("button", { name: "Recolher" })).toBeVisible();
    await page.keyboard.press("Escape");
  }
  await setEntryLayout(page, "compact");
  await context.close();
});
