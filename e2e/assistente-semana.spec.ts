import { journalDemoDays, weekDemoStarts } from "../scripts/demo-dates";
import { parse } from "../src/lib/finance";
import { expectNoA11yViolations } from "./axe";
import { BRUNO_STATE } from "./demo";
import { expect, type Page, test } from "./test";
import { chooseTheme } from "./theme";

// Assistente, revisão semanal (behind assistente_pessoal). The demo gives
// Ana the focus of last week and of this one, and none for the next week
// (each test that picks one removes it again). Bruno has no flag.

const SAO_PAULO_TODAY = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
const WEEKS = () => weekDemoStarts(parse(SAO_PAULO_TODAY()));
const CURRENT_FOCUS = "Cozinhar em casa pelo menos 4 vezes";
const LAST_FOCUS = "Dormir antes da meia-noite";
const NEXT_FOCUS = "Caminhar três vezes";
const NEXT_QUESTION = "Qual é o seu foco para a próxima semana?";

/** Cards and bars grow in; axe reads the colour mid-fade. */
async function settle(page: Page) {
  await page.waitForTimeout(1_500);
}

async function openWeek(page: Page, query = "") {
  await page.goto(`/assistente/semana${query}`);
  await expect(
    page.getByRole("heading", { name: "Revisão da semana", level: 1 }),
  ).toBeVisible({ timeout: 30_000 });
}

/** Types into a field that may be tapped before it is hydrated. */
async function typeInto(page: Page, label: string, text: string) {
  const field = page.getByRole("textbox", { name: label });
  await expect(async () => {
    await field.fill(text);
    await expect(field).toHaveValue(text, { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

/** Removes the next week's focus, if a test left one. */
async function clearNext(page: Page) {
  await openWeek(page);
  const block = page.locator("#foco-da-proxima-semana");
  const remove = block.getByRole("button", { name: "Remover" });
  if (await remove.isVisible()) {
    await remove.click();
    await expect(
      block.getByRole("textbox", { name: NEXT_QUESTION }),
    ).toBeVisible({ timeout: 15_000 });
  }
}

test.describe("Ana, com a flag", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

  test("o Resumo mostra o foco e leva à revisão da semana", async ({
    page,
  }) => {
    await page.goto("/assistente");
    const card = page.getByRole("region", { name: "Sua semana" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText("Seu foco nesta semana")).toBeVisible();
    await expect(
      card.getByText(CURRENT_FOCUS).filter({ visible: true }),
    ).toBeVisible();
    await card.getByRole("link", { name: "Ver revisão" }).click();
    await expect(page).toHaveURL(/\/assistente\/semana$/);
    await expect(
      page.getByRole("heading", { name: "Revisão da semana", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/^Esta semana/).first()).toBeVisible();
    await expect(
      page.getByText(CURRENT_FOCUS).filter({ visible: true }).first(),
    ).toBeVisible();
    for (const name of [
      "Gastos",
      "Humor",
      "Sono e energia",
      "Hábitos",
      "Metas",
      "Diário",
    ]) {
      await expect(page.getByRole("region", { name })).toBeVisible();
    }
    await expect(
      page.getByRole("list", { name: "Dia a dia" }).getByRole("listitem"),
    ).toHaveCount(7);
  });

  test("gastos: orçamento da semana e links com o mês", async ({ page }) => {
    await openWeek(page);
    const spending = page.getByRole("region", { name: "Gastos" });
    const bar = spending.getByRole("progressbar", {
      name: "Orçamento da semana",
    });
    await expect(bar).toHaveAttribute(
      "aria-valuetext",
      /% do orçamento da semana$/,
    );
    await expect(
      spending.getByRole("link", { name: "Ver orçamentos" }),
    ).toHaveAttribute("href", /\/planejar\/orcamentos\?mes=\d{4}-\d{2}$/);
  });

  test("escolhe, mantém e remove o foco da próxima semana", async ({
    page,
  }) => {
    await clearNext(page);
    await typeInto(page, NEXT_QUESTION, NEXT_FOCUS);
    await page.getByRole("button", { name: "Salvar foco" }).click();
    await expect(page.getByText("Foco salvo.")).toBeAttached({
      timeout: 15_000,
    });
    const block = page.locator("#foco-da-proxima-semana");
    await expect(
      block.getByText(NEXT_FOCUS).filter({ visible: true }),
    ).toBeVisible();
    expect(page.url()).not.toContain("Caminhar");

    await page.reload();
    await expect(
      page
        .locator("#foco-da-proxima-semana")
        .getByText(NEXT_FOCUS)
        .filter({ visible: true }),
    ).toBeVisible({ timeout: 30_000 });

    // "Editar" then Esc: back to the sentence, the focus on "Editar".
    const saved = page
      .locator("#foco-da-proxima-semana")
      .filter({ visible: true });
    await saved.getByRole("button", { name: "Editar" }).click();
    await expect(saved.getByRole("button", { name: "Cancelar" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(saved.getByRole("button", { name: "Editar" })).toBeFocused();

    // The Resumo shows this week's focus, never the next one's text.
    await page.goto("/assistente");
    const card = page.getByRole("region", { name: "Sua semana" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText(NEXT_FOCUS)).toHaveCount(0);

    await openWeek(page);
    await page
      .locator("#foco-da-proxima-semana")
      .getByRole("button", { name: "Remover" })
      .click();
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(
      page
        .locator("#foco-da-proxima-semana")
        .getByText(NEXT_FOCUS)
        .filter({ visible: true }),
    ).toBeVisible({ timeout: 15_000 });
    await clearNext(page);
  });

  test("navega entre semanas e ?semana= inválida mostra esta semana", async ({
    page,
  }) => {
    await openWeek(page);
    await expect(
      page.getByRole("link", { name: "Ir para esta semana" }),
    ).toHaveCount(0);
    await page.getByRole("link", { name: /^Semana anterior:/ }).click();
    await expect(page).toHaveURL(
      new RegExp(`/assistente/semana\\?semana=${WEEKS().previous}$`),
    );
    await expect(page.getByText(/^Semana passada/)).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText("Seu foco naquela semana")).toBeVisible();
    await expect(
      page.getByText(LAST_FOCUS).filter({ visible: true }),
    ).toBeVisible();
    // The block at the end is this week's focus: the same line as on top.
    const end = page.locator("#foco-da-proxima-semana");
    await expect(
      end.getByRole("heading", { name: "Esta semana" }),
    ).toBeVisible();
    await expect(
      end.getByText(CURRENT_FOCUS).filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Ir para esta semana" }),
    ).toBeVisible();
    await page.getByRole("link", { name: /^Próxima semana:/ }).click();
    await expect(page).toHaveURL(/\/assistente\/semana$/);

    await openWeek(page, "?semana=lixo");
    await expect(page.getByText(/^Esta semana/).first()).toBeVisible();
  });

  test("diário: só os dias, com links, nunca o texto", async ({ page }) => {
    await openWeek(page);
    const journal = page.getByRole("region", { name: "Diário" });
    const { yesterday } = journalDemoDays(parse(SAO_PAULO_TODAY()));
    if (yesterday >= WEEKS().current) {
      await expect(
        journal.locator(`a[href="/assistente/diario/${yesterday}"]`),
      ).toBeVisible();
    }
    await expect(page.getByText("terminei o relatório")).toHaveCount(0);
    await expect(page.getByText("Entreguei o relatório")).toHaveCount(0);
  });

  test("modo discreto: nenhum valor em Gastos", async ({ page }) => {
    // The switch lives on the Início; the mode holds across the app.
    await page.goto("/inicio");
    const toggle = page.getByRole("button", { name: "Ocultar valores" });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await openWeek(page);
    const spending = page.getByRole("region", { name: "Gastos" });
    await expect(spending.locator("[data-privacy-value]").first()).toBeHidden();
    await page.goto("/inicio");
    await page.getByRole("button", { name: "Ocultar valores" }).click();
  });

  test("360 px: os 7 dias na mesma linha", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await openWeek(page);
    await settle(page);
    const items = page
      .getByRole("list", { name: "Dia a dia" })
      .getByRole("listitem");
    const tops = await items.evaluateAll((nodes) =>
      nodes.map((node) => Math.round(node.getBoundingClientRect().top)),
    );
    expect(new Set(tops).size).toBe(1);
  });

  test("movimento reduzido: sem Hydration e salvar não desloca", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (/Hydration/i.test(message.text())) errors.push(message.text());
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await clearNext(page);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Revisão da semana", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    // Page coordinates: typing scrolls the field into view.
    const block = page
      .locator("#foco-da-proxima-semana")
      .filter({ visible: true });
    const topOf = () =>
      block.evaluate(
        (node) => node.getBoundingClientRect().top + window.scrollY,
      );
    const before = await topOf();
    await typeInto(page, NEXT_QUESTION, NEXT_FOCUS);
    await page.getByRole("button", { name: "Salvar foco" }).click();
    await expect(
      page
        .locator("#foco-da-proxima-semana")
        .getByText(NEXT_FOCUS)
        .filter({ visible: true }),
    ).toBeVisible({ timeout: 15_000 });
    expect(await topOf()).toBe(before);
    expect(errors).toEqual([]);
    await clearNext(page);
  });

  for (const theme of ["Claro", "Escuro"] as const) {
    test(`acessível no tema ${theme}`, async ({ page }) => {
      await chooseTheme(page, theme);
      await openWeek(page);
      await settle(page);
      await expectNoA11yViolations(page);
      await page.goto("/assistente");
      await expect(
        page.getByRole("region", { name: "Sua semana" }),
      ).toBeVisible({
        timeout: 30_000,
      });
      await settle(page);
      await expectNoA11yViolations(page);
    });
  }
});

test.describe("Bruno, sem a flag", () => {
  test.use({ storageState: BRUNO_STATE });
  test.setTimeout(120_000);

  test("a revisão não existe: 404", async ({ page }) => {
    await page.goto("/assistente/semana");
    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "Revisão da semana", level: 1 }),
    ).toHaveCount(0);
  });
});
