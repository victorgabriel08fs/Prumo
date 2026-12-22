import { expectNoA11yViolations } from "./axe";
import { BRUNO_STATE } from "./demo";
import { expect, type Page, test } from "./test";
import { chooseTheme } from "./theme";

// Assistente, hábitos (behind assistente_pessoal). The demo turns the flag on
// for Ana only and gives her "Beber água" (every day, done today), "Treinar"
// (3 times a week, not done today), "Ler" (weekdays) and an archived habit.
// Bruno has no flag: the area does not exist for him.

/** Lists and rows fade in; axe reads the colour mid-fade. */
async function settle(page: Page) {
  await page.waitForTimeout(1_500);
}

test.describe("Ana, com a flag", () => {
  test.setTimeout(240_000);

  test("marca no Início e na lista, cria, ordena e arquiva", async ({
    page,
  }) => {
    // Início: the quick card lists today's habits, one tap each.
    await page.goto("/inicio");
    await expect(
      page.getByRole("heading", { name: "Hábitos de hoje" }),
    ).toBeVisible({ timeout: 30_000 });
    const quick = page.getByRole("checkbox", { name: "Treinar", exact: true });
    await expect(quick).toHaveAttribute("aria-checked", "false");
    // When "Treinar" is the last one pending (e.g. on weekends), the card
    // swaps to "Tudo feito hoje." and the checkbox leaves the page.
    const allDone = page.getByText("Tudo feito hoje.");
    await expect(async () => {
      await quick.click();
      await expect(
        quick.and(page.locator('[aria-checked="true"]')).or(allDone),
      ).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 20_000 });

    // The list shows it done; unmark there to leave the demo as it was.
    await page.goto("/assistente/habitos");
    await expect(
      page.getByRole("heading", { name: "Hábitos", level: 2 }),
    ).toBeVisible({ timeout: 30_000 });
    const today = page.getByRole("checkbox", { name: "Treinar, hoje" });
    await expect(today).toHaveAttribute("aria-checked", "true", {
      timeout: 15_000,
    });
    await expect(async () => {
      await today.click();
      await expect(today).toHaveAttribute("aria-checked", "false", {
        timeout: 3_000,
      });
    }).toPass({ timeout: 20_000 });

    // Create one.
    await page.getByRole("button", { name: "Novo hábito" }).click();
    const sheet = page.getByRole("dialog", { name: "Novo hábito" });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel("Nome").fill("Alongar");
    await sheet.getByRole("button", { name: "Criar hábito" }).click();
    await expect(page.getByText("Hábito “Alongar” criado.")).toBeVisible();
    await expect(sheet).toBeHidden();
    const created = page.getByRole("checkbox", { name: "Alongar, hoje" });
    await expect(created).toBeVisible({ timeout: 15_000 });
    await expect(created).toHaveAttribute("aria-checked", "false");

    // A repeated name is refused.
    await page.getByRole("button", { name: "Novo hábito" }).click();
    const again = page.getByRole("dialog", { name: "Novo hábito" });
    await again.getByLabel("Nome").fill("alongar");
    await again.getByRole("button", { name: "Criar hábito" }).click();
    await expect(
      again.getByText("Você já tem um hábito com esse nome."),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(again).toBeHidden();

    // Reorder: the new one goes up.
    await page.getByRole("button", { name: "Mudar a ordem" }).click();
    const order = page.getByRole("dialog", { name: "Ordem dos hábitos" });
    await expect(order).toBeVisible();
    await order.getByRole("button", { name: "Subir Alongar" }).click();
    await order.getByRole("button", { name: "Salvar ordem" }).click();
    await expect(page.getByText("Ordem salva.")).toBeVisible();
    await expect(order).toBeHidden();
    const names = page
      .getByRole("region", { name: "Hábitos ativos" })
      .getByRole("link");
    await expect(names.filter({ hasText: /^Alongar$/ })).toHaveCount(1);
    await settle(page);
    await expectNoA11yViolations(page);

    // Archive it from the detail, then it shows among the archived.
    await page.getByRole("link", { name: "Alongar", exact: true }).click();
    await expect(page).toHaveURL(/\/assistente\/habitos\/[0-9a-f-]+$/);
    await page.getByRole("button", { name: "Editar" }).click();
    const edit = page.getByRole("dialog", { name: "Editar hábito" });
    await edit.getByRole("button", { name: "Arquivar hábito" }).click();
    await expect(page.getByText("Hábito “Alongar” arquivado.")).toBeVisible();
    await page.goto("/assistente/habitos");
    await page
      .getByRole("button", { name: /Mostrar arquivados/ })
      .click({ timeout: 30_000 });
    await expect(
      page
        .getByRole("region", { name: "Hábitos arquivados" })
        .getByRole("link", { name: "Alongar" }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "Alongar, hoje" }),
    ).toHaveCount(0);
  });

  for (const theme of ["Escuro", "Claro"] as const) {
    test(`a lista e o detalhe passam no axe (${theme})`, async ({ page }) => {
      await chooseTheme(page, theme);
      await page.goto("/assistente/habitos");
      await expect(
        page.getByRole("checkbox", { name: "Beber água, hoje" }),
      ).toBeVisible({ timeout: 30_000 });
      await settle(page);
      await expectNoA11yViolations(page);
      await page.getByRole("link", { name: "Treinar", exact: true }).click();
      await expect(page).toHaveURL(/\/assistente\/habitos\/[0-9a-f-]+$/);
      await expect(
        page.getByRole("heading", { name: "Treinar", level: 1 }),
      ).toBeVisible({ timeout: 30_000 });
      await settle(page);
      await expectNoA11yViolations(page);
    });
  }

  test("os padrões aparecem no humor e passam no axe", async ({ page }) => {
    await page.goto("/assistente/humor#padroes");
    const patterns = page.getByRole("region", { name: "Padrões" });
    await patterns.scrollIntoViewIfNeeded({ timeout: 30_000 });
    await expect(patterns).toBeVisible();
    expect(await patterns.getByRole("listitem").count()).toBeGreaterThan(0);
    await settle(page);
    await expectNoA11yViolations(page);

    // The hub shows them instead of the spending card.
    await page.goto("/assistente");
    await expect(page.getByRole("region", { name: "Padrões" })).toBeVisible({
      timeout: 30_000,
    });
  });
});

test.describe("Bruno, sem a flag", () => {
  test.use({ storageState: BRUNO_STATE });
  test.setTimeout(120_000);

  test("os hábitos não existem: tela de página não encontrada", async ({
    page,
  }) => {
    await page.goto("/inicio");
    await expect(page).toHaveURL(/\/inicio/);
    await expect(
      page.getByRole("heading", { name: "Hábitos de hoje" }),
    ).toHaveCount(0);

    // The status is 200 (streaming); the screen is what tells.
    await page.goto("/assistente/habitos");
    await expect(page.getByText("Página não encontrada")).toBeVisible({
      timeout: 30_000,
    });
  });
});
