import { expectNoA11yViolations } from "./axe";
import { BIG_TEXT, expectNoHorizontalScroll } from "./layout";
import { expect, type Page, test } from "./test";

// Onboarding (doc 02 §6.2) on a short phone. Nothing here saves: the demo
// owner already has accounts, no category is switched and "Concluir" is
// aborted on the network. The final screen is covered by smoke.spec.ts.

const TITLES = [
  "Seu dinheiro, claro como deveria ser",
  "Sua primeira conta",
  "Categorias",
  "Seu mês",
] as const;

async function walk(page: Page, check: (title: string) => Promise<void>) {
  for (const [index, title] of TITLES.entries()) {
    const heading = page.getByRole("heading", { level: 1, name: title });
    await expect(heading).toBeVisible({ timeout: 30_000 });
    // The first load leaves the focus alone; a new step takes it.
    if (index === 0) await expect(heading).not.toBeFocused();
    else await expect(heading).toBeFocused();
    await expect(
      page.getByRole("progressbar", { name: "Progresso" }),
    ).toHaveAttribute("aria-valuetext", `Passo ${index + 1} de 4`);
    await check(title);
    if (index === 3) break;
    await page
      .getByRole("button", { name: index === 0 ? "Começar" : "Continuar" })
      .click();
  }
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const scale of ["100%", "200%"]) {
  test(`os quatro passos não rolam para o lado a 360 px e ${scale}`, async ({
    page,
  }) => {
    await page.goto("/onboarding");
    if (scale === "200%") await page.addStyleTag({ content: BIG_TEXT });
    await walk(page, (title) =>
      expectNoHorizontalScroll(page, `${title} a ${scale}`),
    );
  });
}

for (const theme of ["dark", "light"] as const) {
  test(`os quatro passos sem violações de acessibilidade no tema ${theme}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    // Only this device's choice: the account's theme is not written.
    await page.addInitScript((value) => {
      localStorage.setItem("meu-finan:tema", value);
    }, theme);
    await page.goto("/onboarding");
    await walk(page, async () => {
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      // The 120 ms fade of the step must be over, or axe measures it halfway.
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((item) => item.finished)),
      );
      await expectNoA11yViolations(page);
    });
  });
}

test("sem conexão ao concluir: fica no passo, avisa e devolve o foco ao botão", async ({
  page,
}) => {
  await page.goto("/onboarding");
  await walk(page, async () => {});
  let aborted = 0;
  await page.route("**/onboarding", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    aborted += 1;
    return route.abort();
  });
  const finish = page.getByRole("button", { name: "Concluir" });
  await finish.click();
  await expect(page.getByText("Sem conexão. Tente de novo.")).toBeVisible();
  await expect(finish).toBeFocused();
  await expect(finish).toBeEnabled();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole("heading", { name: "Seu mês" })).toBeVisible();
  expect(aborted).toBe(1);
});
