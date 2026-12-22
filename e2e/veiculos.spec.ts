import { expectNoA11yViolations } from "./axe";
import { BRUNO_STATE } from "./demo";
import { BIG_TEXT, expectNoHorizontalScroll } from "./layout";
import { expect, type Page, test } from "./test";
import { chooseTheme } from "./theme";

// Veículos (flag `veiculos`, doc 02 §6.21): Ana tem a flag e o "Onix" do demo;
// Bruno não tem a flag e vê a 404. Os testes de Ana seguem em ordem e criam o
// próprio veículo ("Gol E2E"), sem mexer no Onix.

test.setTimeout(120_000);

const bar = (page: Page) =>
  page.getByRole("navigation", { name: "Navegação principal" });
const fab = (page: Page) =>
  bar(page).getByRole("button", { name: "Nova transação" });
const sheet = (page: Page) => page.getByRole("dialog");

/** Fills the fill-up sheet: litres and total (price is derived). */
async function fillUp(
  page: Page,
  v: {
    odometer: string;
    liters: string;
    total: string;
    full?: boolean;
    fuel?: "Gasolina" | "Etanol";
    range?: string;
    link?: "Não lançar" | "Lançar agora" | "Já está no extrato";
  },
) {
  const dialog = sheet(page);
  await expect(
    dialog.getByRole("heading", { name: "Novo abastecimento" }),
  ).toBeVisible({ timeout: 30_000 });
  await dialog.getByLabel("Odômetro", { exact: true }).fill(v.odometer);
  if (v.fuel) await dialog.getByRole("radio", { name: v.fuel }).click();
  await dialog.getByLabel("Litros", { exact: true }).fill(v.liters);
  await dialog.getByLabel("Valor total", { exact: true }).fill(v.total);
  if (v.full === false) {
    await dialog.getByRole("switch", { name: /Tanque cheio/ }).click();
  }
  if (v.range) {
    await dialog.getByLabel(/Autonomia no painel/).fill(v.range);
  }
  await dialog
    .getByRole("radio", { name: v.link ?? "Não lançar", exact: true })
    .click();
}

const save = (page: Page, name = "Salvar abastecimento") =>
  sheet(page).getByRole("button", { name }).click();

test.describe("Ana, com a flag", () => {
  test.describe.configure({ mode: "serial" });

  test("Ajustes (360 px) e a barra lateral levam a Veículos", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/ajustes");
    const row = page
      .locator("#conteudo")
      .getByRole("link", { name: /^Veículos/ });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row).toContainText("1 veículo");
    await expectNoHorizontalScroll(page, "Ajustes");
    await row.click();
    await expect(page).toHaveURL(/\/veiculos$/);
    await expect(
      page.getByRole("heading", { name: "Veículos", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /Onix/ })).toContainText(
      "km/l",
    );
    // No tab and no block on the Início.
    await expect(bar(page).getByRole("link", { name: "Veículos" })).toHaveCount(
      0,
    );

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/inicio");
    const side = page.getByRole("link", { name: "Veículos", exact: true });
    await expect(side).toBeVisible({ timeout: 30_000 });
    await side.click();
    await expect(page).toHaveURL(/\/veiculos$/);
    await expect(side).toHaveAttribute("aria-current", "page");
  });

  test("segurar o + oferece Abastecer, que abre a folha de novo abastecimento", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/inicio");
    await fab(page).dispatchEvent("pointerdown", {
      pointerType: "touch",
      isPrimary: true,
      clientX: 180,
      clientY: 740,
    });
    await page.waitForTimeout(800);
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("menuitem", { name: "Abastecer" }).click();
    await expect(
      sheet(page).getByRole("heading", { name: "Novo abastecimento" }),
    ).toBeVisible({ timeout: 30_000 });
    // The sheet is already on the only vehicle: no "Veículo" field.
    await expect(sheet(page).getByLabel("Veículo")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(/\/veiculos$/, { timeout: 30_000 });
  });

  test("cria um veículo flex e mede o consumo entre dois tanques cheios", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/veiculos");
    await page.getByRole("button", { name: "Novo veículo" }).first().click();
    const dialog = sheet(page);
    await expect(
      dialog.getByRole("heading", { name: "Novo veículo" }),
    ).toBeVisible({ timeout: 30_000 });
    // Save without a name: the error names the field.
    await dialog.getByRole("button", { name: "Salvar veículo" }).click();
    await expect(dialog.getByText("Dê um nome ao veículo.")).toBeVisible();
    await dialog.getByLabel("Nome").fill("Gol E2E");
    await dialog.getByRole("radio", { name: "Flex" }).click();
    await dialog.getByLabel(/Capacidade do tanque/).fill("44");
    await dialog.getByRole("button", { name: "Salvar veículo" }).click();
    await expect(page.getByText("Veículo Gol E2E salvo.")).toBeVisible();
    // Saving a new vehicle opens its page.
    await expect(page).toHaveURL(/\/veiculos\/[0-9a-f-]{36}$/, {
      timeout: 30_000,
    });
    await expect(
      page.getByRole("heading", { name: "Gol E2E", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Nenhum abastecimento ainda" }),
    ).toBeVisible();
    await expect(page.getByText("Consumo médio")).toHaveCount(0);

    // First full tank: price per litre is derived from litres and total.
    await page.getByRole("button", { name: "Abastecer" }).first().click();
    await fillUp(page, {
      odometer: "10000",
      liters: "40",
      total: "236,00",
      range: "560",
    });
    await expect(sheet(page).getByLabel("Preço por litro")).toHaveValue(
      "5,900",
    );
    await save(page);
    await expect(page.getByText("Abastecimento salvo.")).toBeVisible();
    await expect(
      page.getByText("Encha o tanque em dois abastecimentos"),
    ).toBeVisible();

    // A partial one, then the full tank that closes the stretch.
    await page.getByRole("button", { name: "Abastecer" }).first().click();
    await fillUp(page, {
      odometer: "10200",
      liters: "20",
      total: "118,00",
      full: false,
    });
    await expect(sheet(page).getByLabel(/Autonomia no painel/)).toHaveCount(0);
    await save(page);
    await expect(page.getByText("Abastecimento salvo.").first()).toBeVisible();
    await page.getByRole("button", { name: "Abastecer" }).first().click();
    await fillUp(page, {
      odometer: "10420",
      liters: "15",
      total: "88,50",
    });
    await save(page);
    await expect(page.getByText("12,0 km/l").first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText("Consumo médio")).toBeVisible();
    await expect(page.getByText("Custo por km")).toBeVisible();
    await expect(page.getByText("R$ 5,900/l").first()).toBeVisible();
    await expect(page.getByText("Parcial").first()).toBeVisible();
    await expect(page.getByText("Tanque cheio").first()).toBeVisible();
    // Precision of the dashboard range: 560 shown against 528 real.
    await expect(
      page.getByText(/O painel promete, em média, 6,1% a mais/),
    ).toBeVisible();
    await expectNoHorizontalScroll(page, "detalhe do veículo");
  });

  test("recusa um odômetro fora da ordem das datas", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/veiculos");
    await page.getByRole("link", { name: /Gol E2E/ }).click();
    await page.getByRole("button", { name: "Abastecer" }).first().click();
    await fillUp(page, { odometer: "10500", liters: "10", total: "59,00" });
    // Yesterday, with an odometer above fill-ups made today.
    const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString(
      "en-CA",
      { timeZone: "America/Sao_Paulo" },
    );
    await sheet(page).getByLabel("Data", { exact: true }).fill(yesterday);
    await save(page);
    await expect(
      sheet(page).getByText(
        /O odômetro precisa ser menor que o do abastecimento seguinte/,
      ),
    ).toBeVisible();
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("Lançar agora cria a despesa no extrato; o Desfazer a descarta", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/veiculos");
    await page.getByRole("link", { name: /Gol E2E/ }).click();
    await page.getByRole("button", { name: "Abastecer" }).first().click();
    await fillUp(page, {
      odometer: "10800",
      liters: "30",
      total: "180,00",
      fuel: "Etanol",
      link: "Lançar agora",
    });
    const dialog = sheet(page);
    await expect(
      dialog.getByText("Entra no extrato como “Combustível · Gol E2E”."),
    ).toBeVisible();
    await dialog.getByLabel("Pago com").selectOption({ index: 1 });
    await save(page);
    await expect(
      page.getByText("Abastecimento salvo e lançado no extrato."),
    ).toBeVisible();
    await expect(page.getByText("No extrato").first()).toBeVisible();

    await page.goto("/extrato");
    await expect(page.getByText("Combustível · Gol E2E").first()).toBeVisible({
      timeout: 30_000,
    });

    // New fill-up launched, then undone: both disappear.
    await page.goto("/veiculos");
    await page.getByRole("link", { name: /Gol E2E/ }).click();
    await page.getByRole("button", { name: "Abastecer" }).first().click();
    await fillUp(page, {
      odometer: "11000",
      liters: "12",
      total: "77,77",
      link: "Lançar agora",
    });
    await sheet(page).getByLabel("Pago com").selectOption({ index: 1 });
    await save(page);
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(page.getByText("11.000 km")).toHaveCount(0, {
      timeout: 30_000,
    });
    await page.goto("/extrato");
    await expect(page.getByText("Combustível · Gol E2E").first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText("77,77")).toHaveCount(0);
  });

  test("Já está no extrato lista a despesa próxima e liga o abastecimento", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/veiculos");
    await page.getByRole("link", { name: /Gol E2E/ }).click();
    // Deleting the fill-up launched before keeps its expense in the Extrato,
    // now free to be linked.
    await page.getByRole("button", { name: /10\.800 km/ }).click();
    await sheet(page)
      .getByRole("button", { name: "Excluir abastecimento" })
      .click();
    await sheet(page)
      .getByRole("button", { name: "Excluir abastecimento" })
      .click();
    await expect(page.getByText("Abastecimento excluído.")).toBeVisible();
    await expect(page.getByRole("button", { name: /10\.800 km/ })).toHaveCount(
      0,
    );

    await page.getByRole("button", { name: "Abastecer" }).first().click();
    await fillUp(page, {
      odometer: "10900",
      liters: "30",
      total: "180,00",
      link: "Já está no extrato",
    });
    const dialog = sheet(page);
    const candidates = dialog.getByRole("radiogroup", {
      name: "Lançamento do abastecimento",
    });
    await expect(candidates).toBeVisible({ timeout: 30_000 });
    await candidates
      .getByRole("radio", { name: /Combustível · Gol E2E/ })
      .click();
    await save(page);
    await expect(page.getByText("Abastecimento salvo.").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: /10\.900 km.*No extrato/ }),
    ).toBeVisible({ timeout: 30_000 });

    // Linked once: the same expense is no longer offered.
    await page.getByRole("button", { name: "Abastecer" }).first().click();
    await fillUp(page, {
      odometer: "11300",
      liters: "30",
      total: "180,00",
      link: "Já está no extrato",
    });
    await expect(
      sheet(page).getByRole("radio", { name: /Combustível · Gol E2E/ }),
    ).toHaveCount(0, { timeout: 30_000 });
    await page.keyboard.press("Escape");
  });

  test("edita e exclui um abastecimento, com Desfazer", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/veiculos");
    await page.getByRole("link", { name: /Gol E2E/ }).click();
    await page.getByRole("button", { name: /10\.200 km/ }).click();
    const dialog = sheet(page);
    await expect(
      dialog.getByRole("heading", { name: "Editar abastecimento" }),
    ).toBeVisible({ timeout: 30_000 });
    await dialog.getByLabel("Litros", { exact: true }).fill("21");
    await dialog.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByText("Alterações salvas.")).toBeVisible();

    await page.getByRole("button", { name: /10\.200 km/ }).click();
    await dialog.getByRole("button", { name: "Excluir abastecimento" }).click();
    await expect(
      sheet(page).getByText("Excluir este abastecimento?"),
    ).toBeVisible();
    await sheet(page)
      .getByRole("button", { name: "Excluir abastecimento" })
      .click();
    await expect(page.getByText("Abastecimento excluído.")).toBeVisible();
    await expect(page.getByRole("button", { name: /10\.200 km/ })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(page.getByRole("button", { name: /10\.200 km/ })).toBeVisible({
      timeout: 30_000,
    });
  });

  test("as calculadoras de viagem e de etanol ou gasolina", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/veiculos");
    await page.getByRole("link", { name: /Onix/ }).click();
    await page.getByRole("button", { name: "Custo de uma viagem" }).click();
    const dialog = sheet(page);
    await dialog.getByLabel("Distância").fill("300");
    await dialog.getByLabel("Consumo").fill("12");
    // The price starts as the last one paid ("5,990"). Tapping it selects it
    // all, so typing replaces it.
    const price = dialog.getByLabel("Preço por litro");
    await price.click();
    await page.keyboard.type("5,899");
    await expect(price).toHaveValue("5,899");
    const result = dialog.getByRole("status");
    await expect(result).toContainText("Cerca de 25,0 l");
    await expect(result.locator('[data-slot="money"]')).toContainText("147,48");
    await dialog.getByRole("switch", { name: "Ida e volta" }).click();
    await expect(result).toContainText("Cerca de 50,0 l");
    await expect(result.locator('[data-slot="money"]')).toContainText("294,95");
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();

    await page.getByRole("button", { name: "Etanol ou gasolina?" }).click();
    // Same as above: tapping a prefilled price selects it.
    for (const [label, value] of [
      ["Preço do etanol", "4,09"],
      ["Preço da gasolina", "5,89"],
    ]) {
      const field = sheet(page).getByLabel(label);
      await field.click();
      await page.keyboard.type(value);
      await expect(field).toHaveValue(value);
    }
    await expect(sheet(page).getByRole("status")).toContainText(
      /O etanol (custa|compensa)/,
    );
    await page.keyboard.press("Escape");
  });

  test("Comparar autonomia: compara sem salvar, salva e compara de novo a partir da leitura", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/veiculos");
    await page.getByRole("link", { name: /Onix/ }).click();
    await expect(
      page.getByRole("heading", { name: "Onix", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Comparar agora" }).click();
    const dialog = sheet(page);
    await expect(
      dialog.getByRole("heading", { name: "Comparar autonomia" }),
    ).toBeVisible({ timeout: 30_000 });
    const result = dialog.locator("output");
    await expect(result).toHaveText(
      "Informe o odômetro e a autonomia do painel.",
    );
    // The demo has two saved readings (33.580 and 33.640 km).
    await expect(
      dialog.getByRole("button", { name: /Excluir a leitura de 33\.640/ }),
    ).toBeVisible();

    // Live comparison, nothing saved.
    await dialog.getByLabel("Odômetro agora").fill("33700");
    await dialog.getByLabel("Autonomia no painel").fill("330");
    await expect(result).toBeVisible();
    await expect(result).toContainText(/Precisão do computador de bordo: \d+%/);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "Comparar agora" }).click();
    await expect(
      dialog.getByRole("button", { name: /Excluir a leitura de 33\.700/ }),
    ).toHaveCount(0);

    // An odometer below the last reading is refused, with an error on the field.
    await dialog.getByLabel("Odômetro agora").fill("100");
    await dialog.getByLabel("Autonomia no painel").fill("330");
    await dialog.getByRole("button", { name: "Salvar leitura" }).click();
    // The focus goes to the field, and its message stays there with it.
    await expect(dialog.getByLabel("Odômetro agora")).toBeFocused();
    await expect(dialog.getByText(/não pode ser menor/)).toBeVisible();
    await expect(result).toBeHidden();

    // Save: the sheet closes and the card shows the last reading.
    await dialog.getByLabel("Odômetro agora").fill("33700");
    await dialog.getByRole("button", { name: "Salvar leitura" }).click();
    await expect(page.getByText("Leitura salva.")).toBeVisible({
      timeout: 30_000,
    });
    await expect(dialog).toBeHidden();

    // Compare again: the new reading is listed and is the starting point.
    await page.getByRole("button", { name: "Comparar agora" }).click();
    await expect(
      dialog.getByRole("button", { name: /Excluir a leitura de 33\.700/ }),
    ).toBeVisible({ timeout: 30_000 });
    await dialog.getByLabel("Odômetro agora").fill("33800");
    await dialog.getByLabel("Autonomia no painel").fill("240");
    await expect(result).toBeVisible();
    await expect(result).toContainText("km");
    await expectNoHorizontalScroll(page, "Comparar autonomia");

    // Delete the reading: the undo of the toast brings it back.
    await dialog
      .getByRole("button", { name: /Excluir a leitura de 33\.700/ })
      .click();
    await expect(page.getByText("Leitura excluída.")).toBeVisible({
      timeout: 30_000,
    });
  });

  test("Abastecer na Nova transação registra o abastecimento ali mesmo", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/inicio");
    await fab(page).click();
    const dialog = sheet(page);
    await expect(
      dialog.getByRole("heading", { name: "Nova transação" }),
    ).toBeVisible({ timeout: 30_000 });
    await dialog.getByRole("radio", { name: "Abastecer" }).click();
    // Choosing does not navigate: the fill-up form loads inside the sheet.
    const vehiclePicker = dialog.getByLabel("Veículo", { exact: true });
    await expect(vehiclePicker).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/inicio/);
    await expect(
      dialog.getByRole("heading", { name: "Nova transação" }),
    ).toBeVisible();
    await expectNoHorizontalScroll(page, "Nova transação, Abastecer");

    // Two vehicles (Onix and Gol E2E): the person picks one.
    await vehiclePicker.selectOption({ label: "Gol E2E" });
    await dialog.getByLabel("Odômetro", { exact: true }).fill("11500");
    await dialog.getByLabel("Litros", { exact: true }).fill("10");
    await dialog.getByLabel("Valor total", { exact: true }).fill("60,00");
    await expect(dialog.getByLabel("Preço por litro")).toHaveValue("6,000");
    await dialog
      .getByRole("radio", { name: "Não lançar", exact: true })
      .click();
    await page.addStyleTag({ content: BIG_TEXT });
    await expectNoHorizontalScroll(page, "Nova transação, Abastecer a 200%");
    await dialog.getByRole("button", { name: "Salvar abastecimento" }).click();
    await expect(page.getByText("Abastecimento salvo.")).toBeVisible({
      timeout: 30_000,
    });
    await expect(dialog).toBeHidden();

    await page.goto("/veiculos");
    await page.getByRole("link", { name: /Gol E2E/ }).click();
    await expect(page.getByRole("button", { name: /11\.500 km/ })).toBeVisible({
      timeout: 30_000,
    });
  });

  test("a folha de novo abastecimento no iPhone estreito não rola para o lado", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/veiculos");
    await page.getByRole("link", { name: /Onix/ }).click();
    await page.getByRole("button", { name: "Abastecer" }).first().click();
    const dialog = sheet(page);
    await expect(
      dialog.getByRole("heading", { name: "Novo abastecimento" }),
    ).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(400);
    await expectNoHorizontalScroll(page, "Novo abastecimento");
    const overflow = await dialog.evaluate((el) => {
      const wide = [...el.querySelectorAll("input")].filter(
        (input) =>
          input.getBoundingClientRect().right >
          el.getBoundingClientRect().right + 1,
      );
      return {
        scroll: el.scrollWidth - el.clientWidth,
        wide: wide.map((input) => input.type),
      };
    });
    expect(overflow.scroll).toBeLessThanOrEqual(0);
    expect(overflow.wide).toEqual([]);
  });

  test("excluir o veículo pede confirmação e mantém os lançamentos", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/veiculos");
    await page.getByRole("link", { name: /Gol E2E/ }).click();
    await page.getByRole("button", { name: "Editar veículo" }).click();
    await sheet(page).getByRole("button", { name: "Excluir veículo" }).click();
    await expect(sheet(page).getByText("Excluir Gol E2E?")).toBeVisible();
    await expect(
      sheet(page).getByText(/Os abastecimentos dele também são excluídos/),
    ).toBeVisible();
    await sheet(page).getByRole("button", { name: "Excluir veículo" }).click();
    await expect(page).toHaveURL(/\/veiculos$/, { timeout: 30_000 });
    await expect(page.getByText("Veículo Gol E2E excluído.")).toBeVisible();
    await expect(page.getByRole("link", { name: /Gol E2E/ })).toHaveCount(0);
    await page.goto("/extrato");
    await expect(page.getByText("Combustível · Gol E2E").first()).toBeVisible({
      timeout: 30_000,
    });
  });

  test("360 px sem rolagem lateral, texto a 200% e sem violações nos dois temas", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 360, height: 780 });
    for (const theme of ["Escuro", "Claro"] as const) {
      await chooseTheme(page, theme);
      await page.goto("/veiculos");
      await expect(page.getByRole("link", { name: /Onix/ })).toBeVisible({
        timeout: 30_000,
      });
      await expectNoA11yViolations(page);
      await page.getByRole("link", { name: /Onix/ }).click();
      await expect(
        page.getByRole("heading", { name: "Onix", level: 1 }),
      ).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText("Consumo médio")).toBeVisible();
      await expectNoHorizontalScroll(page, "detalhe do Onix");
      await expectNoA11yViolations(page);
      await page.getByRole("button", { name: "Abastecer" }).first().click();
      await expect(
        sheet(page).getByRole("heading", { name: "Novo abastecimento" }),
      ).toBeVisible();
      await page.waitForTimeout(400);
      await expectNoA11yViolations(page);
      await page.keyboard.press("Escape");
      if (theme === "Claro") await chooseTheme(page, "Escuro");
    }
    await page.goto("/veiculos");
    await page.addStyleTag({ content: BIG_TEXT });
    await expectNoHorizontalScroll(page, "Veículos a 200%");
    await page.getByRole("link", { name: /Onix/ }).click();
    await expect(page.getByText("Consumo médio")).toBeVisible({
      timeout: 30_000,
    });
    await page.addStyleTag({ content: BIG_TEXT });
    await expectNoHorizontalScroll(page, "detalhe a 200%");
  });
});

test.describe("Bruno, sem a flag", () => {
  test.use({ storageState: BRUNO_STATE });

  test("/veiculos e o detalhe respondem 404 e Ajustes não tem a linha", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/veiculos");
    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
    await page.goto("/veiculos/0190b000-0000-7000-8000-000000000001");
    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
    await page.goto("/ajustes");
    await expect(
      page.getByRole("heading", { name: "Organização" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.locator("#conteudo").getByRole("link", { name: /^Veículos/ }),
    ).toHaveCount(0);
    await page.waitForTimeout(1_000);
    await fab(page).click({ button: "right" });
    await expect(page.getByRole("menu")).toHaveCount(0);
  });
});
