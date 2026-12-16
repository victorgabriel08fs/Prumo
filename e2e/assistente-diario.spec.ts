import { expect, type Page, test } from "@playwright/test";
import { journalDemoDays } from "../scripts/demo-dates";
import { parse } from "../src/lib/finance";
import { expectNoA11yViolations } from "./axe";
import { BRUNO_STATE } from "./demo";
import { chooseTheme } from "./theme";

// Assistente, diário (behind assistente_pessoal). The demo turns the flag on
// for Ana only and gives her seven pages over the last four weeks, none for
// today. Bruno has no flag: the area does not exist for him. Each test leaves
// today without a page. The fields stream in with a hidden twin for an
// instant, so the selectors go by role (hidden elements are left out).

const SAO_PAULO_TODAY = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
const DAYS = () => journalDemoDays(parse(SAO_PAULO_TODAY()));

const SAVED = /^Salvo( às \d{2}:\d{2})?$/;
const SENTENCE = "Escrevi esta frase de teste do diário";

/** Lists and cards fade in; axe reads the colour mid-fade. */
async function settle(page: Page) {
  await page.waitForTimeout(1_500);
}

function writingArea(page: Page) {
  return page.getByRole("textbox", { name: "Como foi o seu dia?" });
}

/** Opens today's editor and waits for the field to be ready. */
async function openToday(page: Page) {
  await page.goto(`/assistente/diario/${SAO_PAULO_TODAY()}`);
  await expect(writingArea(page)).toBeVisible({ timeout: 30_000 });
}

/** Types into a field that may be tapped before it is hydrated. */
async function typeInto(field: ReturnType<typeof writingArea>, text: string) {
  await expect(async () => {
    await field.fill(text);
    await expect(field).toHaveValue(text, { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

/** Deletes today's page, if there is one, so the demo stays as it was. */
async function clearToday(page: Page) {
  await openToday(page);
  const remove = page.getByRole("button", { name: "Apagar a página" });
  if (await remove.isVisible()) {
    await remove.click();
    await expect(remove).toBeHidden({ timeout: 15_000 });
  }
}

test.describe("Ana, com a flag", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

  test("escreve pelo Resumo, salva, recarrega e o Resumo não mostra o texto", async ({
    page,
  }) => {
    await page.goto("/assistente");
    const card = page.getByRole("region", { name: "Diário" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await card.getByRole("link", { name: "Escrever sobre hoje" }).click();
    await expect(page).toHaveURL(/\/assistente\/diario\/\d{4}-\d{2}-\d{2}$/);
    await expect(
      page.getByRole("heading", { name: "Hoje", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    const area = writingArea(page);
    await typeInto(area, SENTENCE);
    await expect(page.getByText(SAVED).first()).toBeVisible({
      timeout: 20_000,
    });

    await page.reload();
    await expect(writingArea(page)).toHaveValue(SENTENCE, { timeout: 30_000 });

    await page.goto("/assistente");
    const again = page.getByRole("region", { name: "Diário" });
    await expect(again.getByText("Você escreveu hoje")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText(SENTENCE)).toHaveCount(0);
    await clearToday(page);
  });

  test("?pergunta= abre o campo focado, persiste e o X fecha o vazio", async ({
    page,
  }) => {
    await page.goto(
      `/assistente/diario/${SAO_PAULO_TODAY()}?pergunta=grateful`,
    );
    const field = page.getByRole("textbox", {
      name: "Pelo que você agradece hoje?",
    });
    await expect(field).toBeVisible({ timeout: 30_000 });
    await expect(field).toBeFocused({ timeout: 10_000 });
    await typeInto(field, "Um café quente");
    await expect(page.getByText(SAVED).first()).toBeVisible({
      timeout: 20_000,
    });
    await page.reload();
    await expect(
      page.getByRole("textbox", { name: "Pelo que você agradece hoje?" }),
    ).toHaveValue("Um café quente", { timeout: 30_000 });

    // An empty question closes with its X; this one has text, so no X.
    await expect(
      page.getByRole("button", { name: "Fechar a pergunta “Agradeço”" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "O que deu certo hoje?" }).click();
    const open = page.getByRole("textbox", { name: "O que deu certo hoje?" });
    await expect(open).toBeVisible();
    await page
      .getByRole("button", { name: "Fechar a pergunta “Deu certo”" })
      .click();
    await expect(open).toHaveCount(0);
    await clearToday(page);
  });

  test("ontem: perguntas no passado, contexto do dia e navegação", async ({
    page,
  }) => {
    await openToday(page);
    const next = page.getByRole("button", { name: "Próximo dia" });
    await expect(next).toBeDisabled();
    await page.getByRole("link", { name: /^Dia anterior/ }).click();
    await expect(
      page.getByRole("heading", { name: "Ontem", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("textbox", { name: "Como foi esse dia?" }),
    ).toBeVisible();
    // The page of yesterday has its prompts answered: asked in the past.
    await expect(
      page.getByRole("textbox", { name: "O que deu certo nesse dia?" }),
    ).toHaveValue("Entreguei o relatório.");
    await expect(
      page.getByRole("button", { name: "O que deu certo hoje?" }),
    ).toHaveCount(0);
    const context = page.getByRole("region", { name: "Neste dia" });
    await expect(context).toBeVisible();
    await expect(context.getByText("Sem humor registrado")).toHaveCount(0);
    await expect(context.getByText(/de sono/)).toBeVisible();
    await expect(context.getByText("Beber água")).toBeVisible();
    await page.getByRole("link", { name: /^Próximo dia/ }).click();
    await expect(
      page.getByRole("heading", { name: "Hoje", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("button", { name: "Próximo dia" }),
    ).toBeDisabled();
  });

  test("aba Diário: lista por mês, busca sem acento, vazia e limpar; termo fora da URL", async ({
    page,
  }) => {
    await page.goto("/assistente/diario");
    const days = DAYS();
    await expect(
      page.getByRole("region", { name: "Como foi o seu dia?" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "Páginas", level: 2 }),
    ).toBeVisible();
    await expect(
      page.locator(`a[href="/assistente/diario/${days.yesterday}"]`),
    ).toBeVisible();
    await expect(page.locator("h3").first()).toBeVisible();

    const search = page.getByRole("searchbox", { name: "Buscar no diário" });
    await search.fill("reuniao");
    await expect(
      page.getByRole("status").filter({ hasText: "1 " }),
    ).toBeVisible({
      timeout: 15_000,
    });
    // The list fades out while the results fade in: only the result has a mark.
    const hit = page.locator(
      `a[href="/assistente/diario/${days.meeting}"]:has(mark)`,
    );
    await expect(hit).toBeVisible();
    await expect(hit.locator("mark")).toHaveText("reunião");
    await expect(page).not.toHaveURL(/reuniao/);

    await search.fill("xyzw");
    await expect(page.getByText("Nada encontrado.")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Limpar busca" }).click();
    await expect(search).toHaveValue("");
    await expect(
      page.locator(`a[href="/assistente/diario/${days.yesterday}"]`),
    ).toBeVisible();
    await expect(page).not.toHaveURL(/xyzw/);
  });

  test("apaga a página de hoje, desfaz, apaga de novo e o Resumo volta ao convite", async ({
    page,
  }) => {
    await openToday(page);
    await typeInto(writingArea(page), SENTENCE);
    await expect(page.getByText(SAVED).first()).toBeVisible({
      timeout: 20_000,
    });
    const remove = page.getByRole("button", { name: "Apagar a página" });
    await remove.click();
    await expect(writingArea(page)).toHaveValue("", { timeout: 15_000 });
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(writingArea(page)).toHaveValue(SENTENCE, { timeout: 15_000 });

    await remove.click();
    await expect(writingArea(page)).toHaveValue("", { timeout: 15_000 });
    await page.goto("/assistente");
    await expect(
      page
        .getByRole("region", { name: "Diário" })
        .getByRole("link", { name: "Escrever sobre hoje" }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("offline com o campo em foco: Não salvo na tela, volta a conexão e salva", async ({
    page,
    context,
  }) => {
    await openToday(page);
    const area = writingArea(page);
    await area.click();
    await context.setOffline(true);
    await typeInto(area, "Texto escrito sem conexão");
    await area.focus();
    const failed = page.getByText("Não salvo");
    await expect(failed).toBeVisible({ timeout: 30_000 });
    await expect(failed).toBeInViewport();
    await expect(
      page.getByRole("button", { name: "Tentar de novo" }),
    ).toBeInViewport();
    // The text stays in the field.
    await expect(area).toHaveValue("Texto escrito sem conexão");

    await context.setOffline(false);
    const retry = page.getByRole("button", { name: "Tentar de novo" });
    if (await retry.isVisible()) await retry.click();
    await expect(page.getByText(SAVED).first()).toBeVisible({
      timeout: 30_000,
    });
    await page.reload();
    await expect(writingArea(page)).toHaveValue("Texto escrito sem conexão", {
      timeout: 30_000,
    });
    await clearToday(page);
  });

  test("conflito: duas páginas no mesmo dia avisam e oferecem Recarregar", async ({
    page,
    context,
  }) => {
    await openToday(page);
    const other = await context.newPage();
    await openToday(other);
    await typeInto(writingArea(page), "Primeira versão");
    await expect(page.getByText(SAVED).first()).toBeVisible({
      timeout: 20_000,
    });
    await typeInto(writingArea(other), "Segunda versão");
    await expect(other.getByRole("button", { name: "Recarregar" })).toBeVisible(
      { timeout: 30_000 },
    );
    await expect(other.getByText("Não salvo")).toBeVisible();
    // The text is kept for copying.
    await expect(writingArea(other)).toHaveValue("Segunda versão");
    await other.close();
    await clearToday(page);
  });

  test("movimento reduzido: abrir pergunta e salvar não desloca a área, sem Hydration", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await openToday(page);
    const area = writingArea(page);
    const docTop = () =>
      area.evaluate(
        (node) => node.getBoundingClientRect().top + window.scrollY,
      );
    const before = await docTop();
    await page.getByRole("button", { name: "O que te preocupou?" }).click();
    await expect(
      page.getByRole("textbox", { name: "O que te preocupou?" }),
    ).toBeFocused({ timeout: 10_000 });
    await typeInto(area, "Linha");
    await expect(page.getByText(SAVED).first()).toBeVisible({
      timeout: 20_000,
    });
    await settle(page);
    expect(await docTop()).toBe(before);
    await page.reload();
    await expect(writingArea(page)).toBeVisible({ timeout: 30_000 });
    expect(errors.filter((text) => /hydrat/i.test(text))).toEqual([]);
    await clearToday(page);
  });

  for (const theme of ["Escuro", "Claro"] as const) {
    test(`telas do diário passam no axe (${theme})`, async ({ page }) => {
      await chooseTheme(page, theme);
      await page.goto("/assistente");
      await expect(page.getByRole("region", { name: "Diário" })).toBeVisible({
        timeout: 30_000,
      });
      await settle(page);
      await expectNoA11yViolations(page);

      await page.goto("/assistente/diario");
      await expect(
        page.getByRole("heading", { name: "Páginas", level: 2 }),
      ).toBeVisible({ timeout: 30_000 });
      await settle(page);
      await expectNoA11yViolations(page);

      await openToday(page);
      await settle(page);
      await expectNoA11yViolations(page);

      await page.goto(`/assistente/diario/${DAYS().yesterday}`);
      await expect(
        page.getByRole("heading", { name: "Ontem", level: 1 }),
      ).toBeVisible({ timeout: 30_000 });
      await settle(page);
      await expectNoA11yViolations(page);
    });
  }
});

test.describe("Bruno, sem a flag", () => {
  test.use({ storageState: BRUNO_STATE });
  test.setTimeout(120_000);

  test("o diário não existe: 404 e nada do Assistente", async ({ page }) => {
    for (const path of [
      "/assistente/diario",
      `/assistente/diario/${SAO_PAULO_TODAY()}`,
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { name: "Página não encontrada" }),
      ).toBeVisible({ timeout: 30_000 });
      await expect(
        page.getByRole("heading", { name: "Assistente", level: 1 }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("navigation", { name: "Seções do Assistente" }),
      ).toHaveCount(0);
    }
  });
});

test.describe("Ana, Ver no Extrato", () => {
  test.setTimeout(120_000);

  test("o link do Neste dia leva ao Extrato do próprio dia", async ({
    page,
  }) => {
    const { yesterday } = DAYS();
    await page.goto(`/assistente/diario/${yesterday}`);
    const link = page.getByRole("link", { name: "Ver no Extrato" });
    await expect(link).toBeVisible({ timeout: 30_000 });
    await expect(link).toHaveAttribute("href", new RegExp(`dia=${yesterday}`));
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/extrato\\?.*dia=${yesterday}`), {
      timeout: 30_000,
    });
    await expect(
      page.getByRole("button", { name: /^Dia \d{1,2}\/[a-zç]{3}$/ }),
    ).toBeVisible({ timeout: 30_000 });
  });
});
