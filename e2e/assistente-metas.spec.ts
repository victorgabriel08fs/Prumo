import { expectNoA11yViolations } from "./axe";
import { BRUNO_STATE } from "./demo";
import { expect, type Page, test } from "./test";
import { chooseTheme } from "./theme";

// Assistente, metas pessoais (behind assistente_pessoal). The demo gives Ana
// "Tirar a certificação de nuvem" (due in 10 days, 2 of 5 steps), "Fazer o
// curso de inglês" (linked to the financial goal "Curso de inglês"), "Ler
// “O Hobbit”" (every step done, still active), a done "Correr 5 km" and an
// archived "Organizar as fotos". Bruno has no flag.

/** Cards and rows fade in and bars grow; axe reads the colour mid-fade. */
async function settle(page: Page) {
  await page.waitForTimeout(1_500);
}

async function openHub(page: Page) {
  await page.goto("/assistente");
  const card = page.getByRole("region", { name: "Próximos passos" });
  await expect(card).toBeVisible({ timeout: 30_000 });
  return card;
}

test.describe("Ana, com a flag", () => {
  test.setTimeout(240_000);

  test("marca o próximo passo no Assistente e conclui uma meta", async ({
    page,
  }) => {
    let card = await openHub(page);
    await expect(
      card.getByRole("link", { name: "Tirar a certificação de nuvem" }),
    ).toBeVisible();
    await expect(
      card.getByRole("link", { name: "Fazer o curso de inglês" }),
    ).toBeVisible();

    // The next step of the certification: marking it brings the next one.
    const step = card.getByRole("checkbox", { name: "Fazer um simulado" });
    await expect(step).toHaveAttribute("aria-checked", "false");
    await expect(async () => {
      await step.click();
      await expect(
        card.getByRole("checkbox", { name: "Marcar a prova" }),
      ).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 20_000 });
    await page.reload();
    card = page.getByRole("region", { name: "Próximos passos" });
    await expect(
      card.getByRole("checkbox", { name: "Marcar a prova" }),
    ).toBeVisible({ timeout: 30_000 });

    // The book has every step done: "Concluir meta" celebrates, and it leaves.
    await expect(
      card.getByRole("link", { name: "Ler “O Hobbit”" }),
    ).toBeVisible();
    await card.getByRole("button", { name: "Concluir meta" }).click();
    await expect(page.getByText("Meta concluída.")).toBeAttached();
    await expect(
      card.getByRole("link", { name: "Ler “O Hobbit”" }),
    ).toHaveCount(0, { timeout: 10_000 });

    await page.goto("/assistente/metas");
    await page
      .getByRole("button", { name: /Mostrar concluídas/ })
      .click({ timeout: 30_000 });
    await expect(
      page
        .getByRole("region", { name: "Metas concluídas" })
        .getByRole("link", { name: "Ler “O Hobbit”" }),
    ).toBeVisible();
  });

  test("cria, ordena, arquiva, reativa e exclui na lista", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/assistente/metas");
    await expect(
      page.getByRole("heading", { name: "Metas", level: 2 }),
    ).toBeVisible({ timeout: 30_000 });

    await page.getByRole("button", { name: "Nova meta" }).click();
    const sheet = page.getByRole("dialog", { name: "Nova meta" });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel("Nome").fill("Aprender violão");
    await sheet.getByRole("radio", { name: "Lazer" }).click();
    await sheet.getByRole("switch", { name: "Definir um prazo" }).click();
    const inSixty = new Date(Date.now() + 60 * 86_400_000).toLocaleDateString(
      "sv-SE",
      { timeZone: "America/Sao_Paulo" },
    );
    await sheet.getByRole("textbox", { name: "Prazo" }).fill(inSixty);
    await sheet
      .getByRole("textbox", { name: "Etapa 1", exact: true })
      .fill("Comprar um violão");
    await sheet.getByRole("button", { name: "Adicionar etapa" }).click();
    await sheet
      .getByRole("textbox", { name: "Etapa 2", exact: true })
      .fill("Aprender três acordes");
    await sheet.getByRole("button", { name: "Criar meta" }).click();
    await expect(
      page.getByText("Meta “Aprender violão” criada."),
    ).toBeVisible();
    await expect(sheet).toBeHidden();
    const active = page.getByRole("region", { name: "Metas ativas" });
    await expect(
      active.getByRole("link", { name: "Aprender violão" }),
    ).toBeVisible();

    // No horizontal scroll at 360px.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // Reorder: up one, then "Desfazer".
    await page.getByRole("button", { name: "Mudar a ordem" }).click();
    const order = page.getByRole("dialog", { name: "Ordem das metas" });
    await order.getByRole("button", { name: "Subir Aprender violão" }).click();
    await order.getByRole("button", { name: "Salvar ordem" }).click();
    await expect(page.getByText("Ordem salva.")).toBeVisible();
    await page.getByRole("button", { name: "Desfazer" }).click();

    // Archive from the detail with "Desfazer", then archive and reactivate.
    await active.getByRole("link", { name: "Aprender violão" }).click();
    await expect(page).toHaveURL(/\/assistente\/metas\/[0-9a-f-]+$/);
    const detail = page.url();
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    let edit = page.getByRole("dialog", { name: "Editar meta" });
    await edit.getByRole("button", { name: "Arquivar meta" }).click();
    await expect(
      page.getByText("Meta “Aprender violão” arquivada."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(
      page.getByRole("button", { name: "Concluir meta" }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    edit = page.getByRole("dialog", { name: "Editar meta" });
    await edit.getByRole("button", { name: "Arquivar meta" }).click();
    await expect(edit).toBeHidden();
    await page.goto("/assistente/metas");
    await page
      .getByRole("button", { name: /Mostrar arquivadas/ })
      .click({ timeout: 30_000 });
    const archived = page.getByRole("region", { name: "Metas arquivadas" });
    await archived
      .getByRole("listitem")
      .filter({ hasText: "Aprender violão" })
      .getByRole("button", { name: "Reativar" })
      .click();
    await expect(
      page.getByText("Meta “Aprender violão” reativada."),
    ).toBeVisible();

    // Delete, after the confirmation.
    await page.goto(detail);
    await page
      .getByRole("button", { name: "Editar", exact: true })
      .click({ timeout: 30_000 });
    edit = page.getByRole("dialog", { name: "Editar meta" });
    await edit.getByRole("button", { name: "Excluir meta" }).click();
    const confirm = page.getByRole("dialog", {
      name: "Excluir “Aprender violão”?",
    });
    await confirm.getByRole("button", { name: "Excluir meta" }).click();
    await expect(
      page.getByText("Meta “Aprender violão” excluída."),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/assistente\/metas$/, { timeout: 15_000 });
  });

  test("o detalhe: etapas, meta financeira e concluir com etapas abertas", async ({
    page,
  }) => {
    await page.goto("/assistente/metas");
    await page
      .getByRole("link", { name: "Fazer o curso de inglês" })
      .click({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "Fazer o curso de inglês", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("img", { name: "1 de 3 etapas feitas" }),
    ).toBeVisible();

    // Add with Enter, rename, delete and bring it back in place.
    const input = page.getByLabel("Nova etapa");
    await input.fill("Fazer o teste de nível");
    await input.press("Enter");
    const added = page.getByRole("checkbox", {
      name: "Fazer o teste de nível",
    });
    await expect(added).toBeVisible({ timeout: 15_000 });
    await expect(input).toBeFocused();
    await page
      .getByRole("button", { name: "Editar “Fazer o teste de nível”" })
      .click();
    const stepSheet = page.getByRole("dialog", { name: "Editar etapa" });
    await stepSheet.getByLabel("Etapa").fill("Fazer o teste de nivelamento");
    await stepSheet.getByRole("button", { name: "Salvar" }).click();
    await expect(
      page.getByRole("checkbox", { name: "Fazer o teste de nivelamento" }),
    ).toBeVisible({ timeout: 15_000 });
    const titles = () =>
      page
        .getByRole("checkbox")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("aria-label")),
        );
    const before = await titles();
    await page
      .getByRole("button", { name: "Editar “Fazer a inscrição”" })
      .click();
    await page
      .getByRole("dialog", { name: "Editar etapa" })
      .getByRole("button", { name: "Excluir etapa" })
      .click();
    await expect(page.getByText("Etapa excluída.")).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "Fazer a inscrição" }),
    ).toHaveCount(0, {
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(
      page.getByRole("checkbox", { name: "Fazer a inscrição" }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect.poll(titles).toEqual(before);

    // The financial goal, read-only.
    const financial = page.getByRole("region", { name: "Meta financeira" });
    await expect(financial.getByText("Curso de inglês")).toBeVisible();
    await financial.getByRole("link", { name: "Ver meta financeira" }).click();
    await expect(page).toHaveURL(/\/planejar\/metas\/[0-9a-f-]+$/);
    await page.goBack();

    // "Concluir meta" with open steps asks first; "Voltar" leaves it.
    await page
      .getByRole("button", { name: "Concluir meta" })
      .click({ timeout: 30_000 });
    await expect(page.getByText(/^Ainda há \d+ etapas abertas/)).toBeVisible();
    await page.getByRole("button", { name: "Voltar" }).click();
    await expect(
      page.getByRole("button", { name: "Concluir meta" }),
    ).toBeVisible();

    // Remove the step added here, to leave the demo as it was.
    await page
      .getByRole("button", { name: "Editar “Fazer o teste de nivelamento”" })
      .click();
    await page
      .getByRole("dialog", { name: "Editar etapa" })
      .getByRole("button", { name: "Excluir etapa" })
      .click();
    await expect(page.getByText("Etapa excluída.")).toBeVisible();
  });

  test("360 px: o chip Relacionamentos não quebra no meio e Concluída aparece uma vez sem mexer em Etapas", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/assistente/metas");
    await page
      .getByRole("button", { name: "Nova meta" })
      .click({ timeout: 30_000 });
    const sheet = page.getByRole("dialog", { name: "Nova meta" });
    const chip = sheet.getByRole("radio", { name: "Relacionamentos" });
    await expect(chip).toBeVisible();
    // One line box for the word: a mid-word break would give two.
    const lines = await chip.evaluate((node) => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      let max = 0;
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        if (!text.textContent?.includes("Relacionamentos")) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        max = Math.max(max, range.getClientRects().length);
      }
      return max;
    });
    expect(lines).toBe(1);

    await sheet.getByLabel("Nome").fill("Meta de uma etapa");
    await sheet
      .getByRole("textbox", { name: "Etapa 1", exact: true })
      .fill("Única etapa");
    await sheet.getByRole("button", { name: "Criar meta" }).click();
    await page
      .getByRole("link", { name: "Meta de uma etapa" })
      .click({ timeout: 30_000 });
    const heading = page.getByRole("heading", { name: "Etapas", level: 2 });
    await expect(heading).toBeVisible({ timeout: 30_000 });
    const step = page.getByRole("checkbox", { name: "Única etapa" });
    await step.click();
    await expect(step).toHaveAttribute("aria-checked", "true");
    await page.waitForTimeout(500);
    const before = await heading.boundingBox();
    await page.getByRole("button", { name: "Concluir meta" }).click();
    await expect(page.getByRole("status")).toContainText("Meta concluída");
    await page.waitForTimeout(2_000);
    // The header holds the badge once (the other state is hidden).
    await expect(
      page.getByText("Concluída", { exact: true }).locator("visible=true"),
    ).toHaveCount(1);
    expect(await heading.boundingBox()).toEqual(before);

    // Clean up: reopen is not needed, the edit sheet deletes it.
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    const edit = page.getByRole("dialog", { name: "Editar meta" });
    await edit.getByRole("button", { name: "Excluir meta" }).click();
    await page
      .getByRole("dialog", { name: "Excluir “Meta de uma etapa”?" })
      .getByRole("button", { name: "Excluir meta" })
      .click();
    await expect(page).toHaveURL(/\/assistente\/metas$/, { timeout: 30_000 });
  });

  for (const theme of ["Escuro", "Claro"] as const) {
    test(`a lista, o detalhe e o Assistente passam no axe (${theme})`, async ({
      page,
    }) => {
      await chooseTheme(page, theme);
      await page.goto("/assistente/metas");
      await expect(
        page.getByRole("link", { name: "Fazer o curso de inglês" }),
      ).toBeVisible({ timeout: 30_000 });
      await settle(page);
      await expectNoA11yViolations(page);
      await page
        .getByRole("link", { name: "Tirar a certificação de nuvem" })
        .click();
      await expect(
        page.getByRole("heading", {
          name: "Tirar a certificação de nuvem",
          level: 1,
        }),
      ).toBeVisible({ timeout: 30_000 });
      await settle(page);
      await expectNoA11yViolations(page);
      await openHub(page);
      await settle(page);
      await expectNoA11yViolations(page);
    });
  }
});

test.describe("Ana, com movimento reduzido", () => {
  test.use({ reducedMotion: "reduce" });
  test.setTimeout(120_000);

  test("marcar não desloca nada e a hidratação não reclama", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (/hydrat/i.test(message.text())) errors.push(message.text());
    });
    await page.goto("/assistente/metas");
    await page
      .getByRole("link", { name: "Fazer o curso de inglês" })
      .click({ timeout: 30_000 });
    const step = page.getByRole("checkbox", { name: "Concluir o nível 1" });
    await expect(step).toBeVisible({ timeout: 30_000 });
    const row = page.getByRole("listitem").filter({ has: step });
    const box = await row.boundingBox();
    await step.click();
    await expect(step).toHaveAttribute("aria-checked", "true");
    await page.waitForTimeout(500);
    expect(await row.boundingBox()).toEqual(box);
    await step.click();
    await expect(step).toHaveAttribute("aria-checked", "false");

    const card = await openHub(page);
    const item = card.getByRole("listitem").first();
    await item.scrollIntoViewIfNeeded();
    const before = await item.boundingBox();
    const next = item.getByRole("checkbox");
    const name = await next.getAttribute("aria-label");
    await next.click();
    await page.waitForTimeout(800);
    expect(await item.boundingBox()).toEqual(before);
    // Put it back: unmark the step on the goal's detail.
    await item.getByRole("link").first().click();
    const again = page.getByRole("checkbox", { name: name ?? "" });
    await expect(again).toHaveAttribute("aria-checked", "true", {
      timeout: 30_000,
    });
    await again.click();
    await expect(again).toHaveAttribute("aria-checked", "false");

    await page.reload();
    await expect(
      page.getByRole("img", { name: /etapas feitas|Sem etapas/ }),
    ).toBeVisible({
      timeout: 30_000,
    });
    expect(errors).toEqual([]);
  });
});

test.describe("Bruno, sem a flag", () => {
  test.use({ storageState: BRUNO_STATE });
  test.setTimeout(120_000);

  test("as metas não existem: tela de página não encontrada", async ({
    page,
  }) => {
    await page.goto("/assistente/metas");
    await expect(page.getByText("Página não encontrada")).toBeVisible({
      timeout: 30_000,
    });
    await page.goto("/assistente/metas/0190a000-0000-7000-8000-000000000001");
    await expect(page.getByText("Página não encontrada")).toBeVisible({
      timeout: 30_000,
    });
  });
});
