import { expect, type Page, test } from "@playwright/test";
import { isMoodCheckInTime } from "../src/lib/mood/levels";
import { MOOD_MONEY_FOOTNOTE } from "../src/lib/mood/money-copy";
import { expectNoA11yViolations } from "./axe";
import { BRUNO_STATE } from "./demo";
import { chooseTheme } from "./theme";

// Assistente, humor (doc 02 §6.21), behind assistente_pessoal. The demo turns
// the flag on for Ana only and gives her about 24 moods over the last 40
// days, none for today: her Início shows the check-in. Bruno has no flag: the
// area does not exist for him.

/**
 * Whether the server shows the Início check-in now: from 14h in Ana's time
 * zone (the demo's default, São Paulo). Same rule as `isMoodCheckInTime`.
 */
function checkInTime(): boolean {
  return isMoodCheckInTime(Date.now(), "America/Sao_Paulo");
}

/** The history rows fade in one after the other; axe reads the colour mid-fade. */
async function settleRows(page: Page) {
  await page.waitForTimeout(1_500);
}

test.describe("Ana, com a flag", () => {
  test.setTimeout(180_000);

  test("registra o humor no Início, edita, apaga e desfaz", async ({
    page,
  }) => {
    await page.goto("/inicio");
    const card = page.getByRole("region", { name: "Como você está hoje?" });
    if (checkInTime()) {
      await expect(card).toBeVisible({ timeout: 30_000 });
      await expectNoA11yViolations(page);

      // One tap saves it; the card thanks her and goes away.
      await expect(async () => {
        await card.getByRole("radio", { name: "Bem", exact: true }).click();
        await expect(page.getByText("Humor de hoje salvo.")).toBeVisible({
          timeout: 3_000,
        });
      }).toPass({ timeout: 20_000 });
      await expect(card).toBeHidden({ timeout: 10_000 });
      // The demo has no night for today: the same card asks about it next.
      await expect(
        page.getByRole("region", { name: "Como foi a noite?" }),
      ).toBeVisible({ timeout: 10_000 });
      // The mood went inert: the night's title takes the focus.
      await expect(
        page.getByRole("heading", { name: "Como foi a noite?" }),
      ).toBeFocused();
    } else {
      // Before 14h the Início does not ask; the Assistente takes it.
      await page.waitForLoadState("networkidle");
      await expect(card).toHaveCount(0);
      await page.goto("/assistente");
      const conteudo = page.locator("#conteudo");
      await expect(async () => {
        await conteudo.getByRole("radio", { name: "Bem", exact: true }).click();
        await conteudo.getByRole("button", { name: "Salvar" }).click();
        await expect(page.getByText("Humor de hoje salvo.")).toBeVisible({
          timeout: 3_000,
        });
      }).toPass({ timeout: 30_000 });
    }

    // The Assistente shows it picked.
    await page.goto("/assistente");
    await expect(
      page.getByRole("heading", { name: "Assistente", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    const today = page.getByRole("region", { name: /Como você está hoje/ });
    await expect(
      page.getByRole("radio", { name: "Bem", exact: true }),
    ).toHaveAttribute("aria-checked", "true");
    // "Padrões" takes the place of the spending card once there are patterns.
    await expect(page.getByRole("region", { name: "Padrões" })).toBeVisible();
    await expect(today).toHaveCount(0);

    // A note, saved.
    await page
      .locator("#conteudo")
      .getByLabel("Quer anotar algo?")
      .fill("Dia tranquilo");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Humor de hoje salvo.").last()).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvo" })).toBeVisible();

    // No horizontal scroll at 360 px.
    await page.setViewportSize({ width: 360, height: 800 });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);

    // History: edit yesterday, delete it and undo.
    await page
      .getByRole("navigation", { name: "Seções do Assistente" })
      .getByRole("link", { name: "Humor" })
      .click();
    await expect(page).toHaveURL(/\/assistente\/humor/);
    const yesterday = page.getByRole("button", { name: /Ontem/ });
    await expect(yesterday).toBeVisible({ timeout: 30_000 });
    await yesterday.click();
    const sheet = page.getByRole("dialog", { name: "Humor de ontem" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("radio", { name: "Muito bem", exact: true }).click();
    await sheet.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Humor salvo.")).toBeVisible();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("button", { name: /Ontem/ })).toContainText(
      "Muito bem",
    );

    await page.getByRole("button", { name: /Ontem/ }).click();
    await page.getByRole("button", { name: "Apagar registro" }).click();
    await expect(page.getByText("Registro apagado.")).toBeVisible();
    await expect(page.getByRole("button", { name: /Ontem/ })).not.toContainText(
      "Muito bem",
    );
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(page.getByRole("button", { name: /Ontem/ })).toContainText(
      "Muito bem",
      { timeout: 15_000 },
    );
    await settleRows(page);
    await expectNoA11yViolations(page);
  });

  test("a linha do histórico mostra o dinheiro e a folha leva ao Extrato do dia", async ({
    page,
  }) => {
    await page.goto("/assistente/humor");
    await settleRows(page);
    // A day with a recorded mood and money, picked from what the demo has.
    const row = page
      .getByRole("button")
      .filter({ hasText: /Muito mal|Mal|Mais ou menos|Bem|Muito bem/ })
      .filter({ hasText: /Gasto variável|Receita/ })
      .first();
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.click();
    const sheet = page.getByRole("dialog", { name: /^Humor de / });
    await expect(sheet).toBeVisible();
    await expect(
      sheet.getByRole("heading", { name: "Neste dia" }),
    ).toBeVisible();
    await expect(sheet.getByText("Recorrentes e parcelas")).toBeVisible();
    const link = sheet.getByRole("link", { name: "Ver lançamentos do dia" });
    const href = (await link.getAttribute("href")) ?? "";
    const day = /dia=(\d{4}-\d{2}-\d{2})/.exec(href)?.[1];
    expect(day).toBeTruthy();

    await link.click();
    await expect(page).toHaveURL(new RegExp(`/extrato\\?.*dia=${day}`), {
      timeout: 30_000,
    });
    const chip = page.getByRole("button", { name: /^Dia \d{1,2}\/[a-zç]{3}$/ });
    await expect(chip).toBeVisible({ timeout: 30_000 });
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator('[data-slot="day-header"] h2:visible'),
    ).toHaveCount(1);
    await expect(
      page.locator('[data-slot="day-header"] h2').getByText(/, humor: /),
    ).toBeAttached();

    // Back lands on Humor with the sheet closed.
    await page.goBack();
    await expect(page).toHaveURL(/\/assistente\/humor$/, { timeout: 30_000 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  for (const theme of ["Escuro", "Claro"] as const) {
    test(`o veredito aparece e a tela passa no axe (${theme})`, async ({
      page,
    }) => {
      await chooseTheme(page, theme);
      await page.goto("/assistente/humor");
      await expect(
        page.getByRole("region", { name: "Dinheiro e humor" }),
      ).toBeVisible({
        timeout: 30_000,
      });
      await expect(
        page.locator("#conteudo").getByText(MOOD_MONEY_FOOTNOTE),
      ).toBeVisible();
      await settleRows(page);
      await expectNoA11yViolations(page);
    });
  }
});

test.describe("Bruno, sem a flag", () => {
  test.use({ storageState: BRUNO_STATE });
  test.setTimeout(120_000);

  test("a área não existe: 404 e nenhum link", async ({ page }) => {
    await expect(
      page.getByRole("region", { name: "Como você está hoje?" }),
    ).toHaveCount(0);
    await expect(page.locator('a[href^="/assistente"]')).toHaveCount(0);
    await page.goto("/ajustes");
    await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator('a[href^="/assistente"]')).toHaveCount(0);

    for (const path of [
      "/assistente",
      "/assistente/humor",
      "/assistente/habitos",
      "/assistente/metas",
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { name: "Página não encontrada" }),
      ).toBeVisible({ timeout: 30_000 });
      // The title and the tabs never show before the 404.
      await expect(
        page.getByRole("navigation", { name: "Seções do Assistente" }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("heading", { name: "Assistente" }),
      ).toHaveCount(0);
    }
  });
});
