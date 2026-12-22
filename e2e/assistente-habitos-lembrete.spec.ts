import { expectNoA11yViolations } from "./axe";
import { expect, type Locator, type Page, test } from "./test";
import { chooseTheme } from "./theme";

// Lembrete de um hábito (Assistente). The demo gives Ana "Beber água" with a
// reminder at 20h and no device registered, so the notes about turning
// notifications on show. Every test leaves the demo as it was.

async function settle(page: Page) {
  await page.waitForTimeout(1_500);
}

async function openHabit(page: Page, name: string) {
  await page.goto("/assistente/habitos");
  await page
    .getByRole("link", { name, exact: true })
    .click({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/assistente\/habitos\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible({
    timeout: 30_000,
  });
}

/** The detail may keep a hidden copy of the line while the page swaps. */
function line(page: Page, text: string) {
  return page.getByText(text).filter({ visible: true });
}

async function openEdit(page: Page) {
  await page.getByRole("button", { name: "Editar" }).click();
  const sheet = page.getByRole("dialog", { name: "Editar hábito" });
  await expect(sheet).toBeVisible();
  return sheet;
}

async function save(sheet: Locator) {
  await sheet.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(sheet).toBeHidden({ timeout: 15_000 });
}

test.describe("Ana, lembrete do hábito", () => {
  test.setTimeout(240_000);

  test("troca a hora, salva e vê no detalhe; sem aparelho avisa nos dois", async ({
    page,
  }) => {
    await openHabit(page, "Beber água");
    // Detail: the hour chosen and, with no device, the way to turn it on.
    await expect(line(page, "Lembrete: entre 20h e 21h")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "ative as notificações para receber" }),
    ).toHaveAttribute("href", "/ajustes/notificacoes");

    let sheet = await openEdit(page);
    const hours = sheet.getByRole("radiogroup", {
      name: "Horário do lembrete",
    });
    await expect(hours.getByRole("radio")).toHaveCount(6);
    await expect(hours.getByRole("radio", { name: "20h" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(
      sheet.getByText(
        "Chega entre 20h e 21h, se o hábito ainda não estiver marcado.",
      ),
    ).toBeVisible();
    // No device: only text in the sheet, no link out of the form.
    await expect(
      sheet.getByText("ative as notificações em Ajustes"),
    ).toBeVisible();
    await expect(sheet.getByRole("link")).toHaveCount(0);

    await hours.getByRole("radio", { name: "21h" }).click();
    await expect(
      sheet.getByText("Chega entre 21h e 22h, se o hábito"),
    ).toBeVisible();
    await save(sheet);
    await expect(line(page, "Lembrete: entre 21h e 22h")).toBeVisible({
      timeout: 15_000,
    });

    // Persisted: reopen after a reload.
    await page.reload();
    await expect(line(page, "Lembrete: entre 21h e 22h")).toBeVisible({
      timeout: 30_000,
    });
    sheet = await openEdit(page);
    await expect(
      sheet
        .getByRole("radiogroup", { name: "Horário do lembrete" })
        .getByRole("radio", { name: "21h" }),
    ).toHaveAttribute("aria-checked", "true");

    // Back to 20h.
    await sheet
      .getByRole("radiogroup", { name: "Horário do lembrete" })
      .getByRole("radio", { name: "20h" })
      .click();
    await save(sheet);
    await expect(line(page, "Lembrete: entre 20h e 21h")).toBeVisible({
      timeout: 15_000,
    });
  });

  test("desliga o lembrete e liga de novo", async ({ page }) => {
    await openHabit(page, "Beber água");
    let sheet = await openEdit(page);
    const toggle = sheet.getByRole("switch", { name: "Lembrete deste hábito" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(
      sheet.getByRole("radiogroup", { name: "Horário do lembrete" }),
    ).toHaveCount(0, { timeout: 5_000 });
    await save(sheet);

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Beber água", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByText(/Lembrete: entre/).filter({ visible: true }),
    ).toHaveCount(0);
    sheet = await openEdit(page);
    await expect(
      sheet.getByRole("switch", { name: "Lembrete deste hábito" }),
    ).toHaveAttribute("aria-checked", "false");

    // Turning on again brings the default hour (20h); save to restore the demo.
    await sheet.getByRole("switch", { name: "Lembrete deste hábito" }).click();
    await expect(
      sheet
        .getByRole("radiogroup", { name: "Horário do lembrete" })
        .getByRole("radio", { name: "20h" }),
    ).toHaveAttribute("aria-checked", "true");
    await save(sheet);
    await expect(line(page, "Lembrete: entre 20h e 21h")).toBeVisible({
      timeout: 15_000,
    });
  });

  test("novo hábito começa sem lembrete e as setas mudam a hora", async ({
    page,
  }) => {
    await page.goto("/assistente/habitos");
    await page
      .getByRole("button", { name: "Novo hábito" })
      .click({ timeout: 30_000 });
    const sheet = page.getByRole("dialog", { name: "Novo hábito" });
    await expect(sheet).toBeVisible();
    const toggle = sheet.getByRole("switch", { name: "Lembrete deste hábito" });
    await expect(toggle).toHaveAttribute("aria-checked", "false");

    await toggle.click();
    const hours = sheet.getByRole("radiogroup", {
      name: "Horário do lembrete",
    });
    const checked = hours.getByRole("radio", { checked: true });
    await expect(checked).toHaveText("20h");
    await checked.focus();
    await page.keyboard.press("ArrowRight");
    await expect(hours.getByRole("radio", { checked: true })).toHaveText("21h");
    await expect(hours.getByRole("radio", { checked: true })).toBeFocused();
    await page.keyboard.press("Home");
    await expect(hours.getByRole("radio", { checked: true })).toHaveText("14h");
    await page.keyboard.press("End");
    await expect(hours.getByRole("radio", { checked: true })).toHaveText("22h");
    await page.keyboard.press("ArrowLeft");
    await expect(hours.getByRole("radio", { checked: true })).toHaveText("21h");
    // One tab stop in the group.
    await expect(hours.locator('[role="radio"][tabindex="0"]')).toHaveCount(1);

    // Nothing is created: close the sheet.
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  });

  for (const theme of ["Escuro", "Claro"] as const) {
    test(`o sheet com lembrete passa no axe (${theme})`, async ({ page }) => {
      await chooseTheme(page, theme);
      await openHabit(page, "Beber água");
      await settle(page);
      await expectNoA11yViolations(page);
      const sheet = await openEdit(page);
      await expect(
        sheet.getByRole("radiogroup", { name: "Horário do lembrete" }),
      ).toBeVisible();
      await settle(page);
      await expectNoA11yViolations(page);
    });
  }
});
