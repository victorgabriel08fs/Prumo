import { expect, type Page } from "@playwright/test";
import { actionSaved } from "./demo";

// Helpers da Nova transação (doc 02 §6.5) e da preferência de layout (§6.14).

export type EntryLayout = "compact" | "steps";

const LAYOUT_NAME = {
  compact: "Tudo numa tela",
  steps: "Duas etapas",
} as const;

/**
 * Picks the layout of the Nova transação in Ajustes › Preferências and waits
 * for the account to save it. Idempotent; leaves the page on Preferências.
 */
export async function setEntryLayout(page: Page, layout: EntryLayout) {
  await page.goto("/ajustes/preferencias");
  const group = page.getByRole("radiogroup", {
    name: "Layout da Nova transação",
  });
  const radio = group.getByRole("radio", {
    name: new RegExp(LAYOUT_NAME[layout]),
  });
  await expect(group).toBeVisible({ timeout: 30_000 });
  if (!(await radio.isChecked())) {
    const saved = actionSaved(page, `"layout":"${layout}"`);
    await group.getByText(LAYOUT_NAME[layout], { exact: true }).click();
    await saved;
  }
  await expect(radio).toBeChecked();
}

/** Opens the Nova transação from the Início. */
export async function openNewEntry(page: Page) {
  await page.goto("/inicio");
  const sheet = page.getByRole("dialog", { name: "Nova transação" });
  // A tap before hydration does nothing: tap again until the sheet opens.
  await expect(async () => {
    if (!(await sheet.isVisible())) {
      await page
        .getByRole("button", { name: "Nova transação" })
        .first()
        .click();
    }
    await expect(sheet).toBeVisible({ timeout: 4_000 });
  }).toPass({ timeout: 40_000 });
  await page.waitForTimeout(600);
  return sheet;
}
