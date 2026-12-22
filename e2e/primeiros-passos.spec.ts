import { expectNoA11yViolations } from "./axe";
import { BRUNO_STATE } from "./demo";
import { expect, test } from "./test";

// "Primeiros passos" do Início (doc 02 §6.3), só leitura. Bruno entrou há
// poucos dias (a demo data a conta dele) e ainda não tem tudo feito; Ana usa o
// app há mais de um ano e não vê o cartão.

test.describe("pessoa nova", () => {
  test.use({ storageState: BRUNO_STATE });

  test("mostra o que já foi feito e o caminho do que falta", async ({
    page,
  }) => {
    await page.goto("/inicio");
    const heading = page.getByRole("heading", { name: "Primeiros passos" });
    await expect(heading).toBeVisible({ timeout: 30_000 });
    // Com o grupo que Ana abriu com ele, são cinco passos.
    await expect(page.getByText(/^[1-4] de 5 prontos$/)).toBeVisible();
    for (const step of [
      "Criar uma conta",
      "Registrar um lançamento",
      "Criar um orçamento",
      "Criar uma meta",
      "Dividir despesas com alguém",
    ]) {
      await expect(page.getByText(step, { exact: true })).toBeVisible();
    }
    await expect(
      page.getByRole("link", { name: /Criar um orçamento/ }),
    ).toHaveAttribute("href", "/planejar/orcamentos");
    await expectNoA11yViolations(page);
  });
});

test("quem usa o app há mais de 30 dias não vê o cartão", async ({ page }) => {
  await page.goto("/inicio");
  await expect(page.locator("[data-home-block]").first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByRole("heading", { name: "Primeiros passos" }),
  ).toHaveCount(0);
});
