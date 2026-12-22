import { BRUNO_STATE, markRecapSeen, RAFA_EMAIL, RAFA_PASSWORD } from "./demo";
import { waitUntilHydrated } from "./ready";
import { type Browser, expect, type Page, test } from "./test";

// Humor do dia no cabeçalho do Extrato (Assistente, atrás de
// assistente_pessoal e da autorização). Ana (flag e autorização) vê o ícone,
// lido como ", humor: Bem"; Bruno (sem flag) e Rafa (flag, sem autorização)
// não veem nada.

/** "AAAA-MM" of the month before the current one, in São Paulo. */
function previousMonth(): string {
  const [year, month] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .split("-")
    .map(Number);
  return new Date(Date.UTC(year ?? 2026, (month ?? 1) - 2, 1))
    .toISOString()
    .slice(0, 7);
}

const MONTH = previousMonth();

async function openStatement(page: Page) {
  await page.goto(`/extrato?mes=${MONTH}`);
  await expect(page.locator('[data-slot="day-header"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText("Carregando…")).toHaveCount(0, {
    timeout: 30_000,
  });
}

test.describe("Ana, com a flag e a autorização", () => {
  test.setTimeout(120_000);

  test("o cabeçalho do dia traz o humor, lido pelo leitor de tela", async ({
    page,
  }) => {
    await openStatement(page);
    await expect(
      page
        .locator('[data-slot="day-header"] h2')
        .getByText(/, humor: /)
        .first(),
    ).toBeAttached({ timeout: 30_000 });
    // The icon is decoration: only the text is read.
    await expect(
      page
        .locator('[data-slot="day-header"] h2 svg[aria-hidden="true"]')
        .first(),
    ).toBeAttached();
  });
});

test.describe("Bruno, sem a flag", () => {
  test.use({ storageState: BRUNO_STATE });
  test.setTimeout(120_000);

  test("o Extrato não mostra humor", async ({ page }) => {
    await openStatement(page);
    await expect(page.getByText(/humor:/)).toHaveCount(0);
  });
});

test.describe("Rafa, com a flag e sem autorização", () => {
  test.setTimeout(180_000);

  async function signIn(browser: Browser) {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      // The sign-in limit counts per address.
      extraHTTPHeaders: { "x-forwarded-for": "203.0.113.62" },
    });
    const page = await context.newPage();
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill(RAFA_EMAIL);
    await page.getByLabel("Senha", { exact: true }).fill(RAFA_PASSWORD);
    await page.getByRole("button", { name: "Entrar com senha" }).click();
    await expect(page).toHaveURL(/\/inicio/, { timeout: 60_000 });
    await waitUntilHydrated(page);
    await markRecapSeen(page);
    return { context, page };
  }

  test("o Extrato não mostra humor", async ({ browser }) => {
    const { context, page } = await signIn(browser);
    try {
      await page.goto("/extrato");
      await expect(
        page.getByRole("button", { name: /^Conta: / }).first(),
      ).toBeVisible({ timeout: 30_000 });
      await page.waitForLoadState("networkidle");
      await expect(page.getByText(/humor:/)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});
