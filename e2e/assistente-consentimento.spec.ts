import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import { expectNoA11yViolations } from "./axe";
import { BRUNO_STATE, markRecapSeen, RAFA_EMAIL, RAFA_PASSWORD } from "./demo";
import { waitUntilHydrated } from "./ready";
import { type BrowserContext, devices, expect, type Page, test } from "./test";
import { chooseTheme } from "./theme";

// Autorização do Assistente (LGPD art. 11, I; doc 02 §6.14 e §6.20). Rafa tem
// a flag `assistente_pessoal` e nenhuma autorização: autoriza, registra, revoga
// (apaga), autoriza de novo e revoga outra vez, e a demo fica como estava
// (sem autorização). Ana, que autorizou, vê as contagens e exporta; Bruno,
// sem a flag, vê a 404. Serial: Rafa é uma só sessão e o login conta para o
// limite de 5 por minuto.

test.describe.configure({ mode: "serial" });

const GATE = "/assistente/autorizar";
const BOX = /Autorizo o Prumo a guardar e usar/;
const REVOKE_STATUS =
  "Autorização revogada. Seus registros do Assistente foram apagados.";

let context: BrowserContext;
let rafa: Page;

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({
    ...devices["Pixel 7"],
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    storageState: { cookies: [], origins: [] },
    // The sign-in limit counts per address.
    extraHTTPHeaders: { "x-forwarded-for": "203.0.113.61" },
  });
  rafa = await context.newPage();
  await rafa.goto("/entrar");
  await rafa.getByLabel("E-mail").fill(RAFA_EMAIL);
  await rafa.getByLabel("Senha", { exact: true }).fill(RAFA_PASSWORD);
  await rafa.getByRole("button", { name: "Entrar com senha" }).click();
  await expect(rafa).toHaveURL(/\/inicio/, { timeout: 60_000 });
  await waitUntilHydrated(rafa);
  await markRecapSeen(rafa);
});

test.afterAll(async () => {
  await context.close();
});

function boxOf(page: Page) {
  return page.getByRole("checkbox", { name: BOX });
}

/** The server redirect may land after the first paint: wait for the page. */
async function expectGate(page: Page) {
  await expect(page).toHaveURL(new RegExp(`${GATE}$`), { timeout: 30_000 });
  await expect(
    page.getByRole("heading", { level: 2, name: "Antes de começar" }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page
      .getByText("As horas e a qualidade do sono e a energia de cada dia")
      .first(),
  ).toBeVisible();
  await expect(
    page
      .getByText("Os gastos que você marcar como impulso, se quiser marcar")
      .first(),
  ).toBeVisible();
}

/** Ticks the box and authorizes; waits for the Resumo. */
async function authorize(page: Page) {
  await page.goto(GATE);
  await expectGate(page);
  await expect(async () => {
    await boxOf(page).check();
    await expect(boxOf(page)).toBeChecked({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await page.getByRole("button", { name: "Autorizar e começar" }).click();
  await expect(page).toHaveURL(/\/assistente$/, { timeout: 30_000 });
}

/** Revokes from Ajustes › Autorização do Assistente with the word. */
async function revoke(page: Page) {
  await page.goto("/ajustes/assistente");
  await expect(
    page.getByRole("heading", { level: 1, name: "Autorização do Assistente" }),
  ).toBeVisible({ timeout: 30_000 });
  const open = page.getByRole("button", { name: "Revogar e apagar dados" });
  // The button can be tapped before it is hydrated: tap until the sheet opens.
  const sheet = page.getByRole("dialog", { name: "Revogar a autorização?" });
  await expect(async () => {
    if (!(await sheet.isVisible())) await open.click();
    await expect(sheet).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  const confirm = sheet.getByRole("button", { name: "Revogar e apagar" });
  const field = sheet.getByLabel(/Para confirmar, digite/);
  await expect(field).toBeFocused();
  await field.fill("apagr");
  await expect(confirm).toBeDisabled();
  await field.fill("apagar");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(sheet).toBeHidden({ timeout: 30_000 });
}

test.describe("Rafa, com a flag e sem autorização", () => {
  test.setTimeout(180_000);

  test("as telas do Assistente levam à autorização; o Início não pede humor nem hábitos", async () => {
    await rafa.goto("/assistente/semana");
    await expectGate(rafa);
    await rafa.goto("/assistente/humor");
    await expectGate(rafa);

    await rafa.goto("/inicio");
    await rafa.waitForLoadState("networkidle");
    await expect(
      rafa.getByRole("region", { name: "Como você está hoje?" }),
    ).toHaveCount(0);
    await expect(
      rafa.getByRole("region", { name: "Como foi a noite?" }),
    ).toHaveCount(0);
    await expect(
      rafa.getByRole("region", { name: "Hábitos de hoje" }),
    ).toHaveCount(0);
  });

  test("enviar sem marcar mostra o erro e põe o foco na caixa; Agora não leva ao Início", async () => {
    await rafa.goto(GATE);
    await expectGate(rafa);
    const submit = rafa.getByRole("button", { name: "Autorizar e começar" });
    await expect(async () => {
      await submit.click();
      await expect(
        rafa.getByText("Marque a caixa para autorizar."),
      ).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await expect(boxOf(rafa)).toBeFocused();
    await expect(boxOf(rafa)).toHaveAttribute("aria-invalid", "true");
    await expect(boxOf(rafa)).not.toBeChecked();

    await rafa.getByRole("link", { name: "Agora não" }).click();
    await expect(rafa).toHaveURL(/\/inicio/, { timeout: 30_000 });
    // Nothing was authorized: the area is still closed.
    await rafa.goto("/assistente");
    await expectGate(rafa);
  });

  for (const theme of ["Escuro", "Claro"] as const) {
    test(`a tela de autorização passa no axe (${theme})`, async () => {
      await chooseTheme(rafa, theme);
      await rafa.goto(GATE);
      await expectGate(rafa);
      await rafa.waitForTimeout(1_500);
      await expectNoA11yViolations(rafa);
    });
  }

  test("sem rolagem lateral a 360 px", async () => {
    await rafa.setViewportSize({ width: 360, height: 740 });
    await rafa.goto(GATE);
    await expectGate(rafa);
    const overflow = await rafa.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    await rafa.setViewportSize(devices["Pixel 7"].viewport);
  });

  test("autorizar anuncia o status antes de abrir o Assistente e registra o humor", async () => {
    await rafa.goto(GATE);
    await expectGate(rafa);
    await expect(async () => {
      await boxOf(rafa).check();
      await expect(boxOf(rafa)).toBeChecked({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await rafa.getByRole("button", { name: "Autorizar e começar" }).click();
    // The announcement is there while the screen is still the authorization.
    await expect(
      rafa
        .getByRole("status")
        .filter({ hasText: "Autorizado. Abrindo o Assistente." }),
    ).toBeAttached({ timeout: 10_000 });
    await expect(rafa).toHaveURL(/\/assistente$/, { timeout: 30_000 });

    const conteudo = rafa.locator("#conteudo");
    await expect(async () => {
      await conteudo.getByRole("radio", { name: "Bem", exact: true }).click();
      await conteudo.getByRole("button", { name: "Salvar" }).click();
      await expect(rafa.getByText("Humor de hoje salvo.")).toBeVisible({
        timeout: 3_000,
      });
    }).toPass({ timeout: 30_000 });
  });

  test("Ajustes mostra a autorização e a contagem do humor; palavra errada não revoga; a certa apaga", async () => {
    await rafa.goto("/ajustes");
    const row = rafa.getByRole("link", { name: /Autorização e dados/ });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row).toContainText(/Autorizado em \d{1,2} de \w+ de \d{4}/);

    await rafa.goto("/ajustes/assistente");
    await expect(
      rafa
        .getByRole("region", { name: "Situação da autorização" })
        .getByText(/Você autorizou o Assistente em/),
    ).toBeVisible({
      timeout: 30_000,
    });
    const kept = rafa.getByRole("list", { name: "O que está guardado" });
    await expect(
      kept.getByRole("listitem").filter({ hasText: "Humor" }),
    ).toContainText("1 dia");
    await rafa.waitForTimeout(1_500);
    await expectNoA11yViolations(rafa);

    await revoke(rafa);
    // The focus lands on the status card, which says what happened.
    const card = rafa.getByRole("region", { name: "Situação da autorização" });
    await expect(card).toBeFocused({ timeout: 10_000 });
    await expect(
      rafa.getByRole("status").filter({ hasText: REVOKE_STATUS }),
    ).toBeAttached();
    await expect(card).toContainText(REVOKE_STATUS);
    await expect(
      rafa.getByRole("heading", { name: "O que está guardado" }),
    ).toBeHidden({ timeout: 10_000 });
    await expect(
      rafa.getByRole("button", { name: "Revogar e apagar dados" }),
    ).toHaveCount(0);
  });

  test("depois de revogar as telas voltam à autorização e o humor de hoje some", async () => {
    await rafa.goto("/assistente/humor");
    await expectGate(rafa);
    await authorize(rafa);
    const conteudo = rafa.locator("#conteudo");
    await expect(conteudo.getByRole("button", { name: "Salvar" })).toBeVisible({
      timeout: 30_000,
    });
    // Nothing from before: today's mood is not picked.
    await expect(
      conteudo.getByRole("radio", { name: "Bem", exact: true }),
    ).not.toBeChecked();
  });

  test("movimento reduzido: a autorização carrega sem erro de hidratação (e a demo volta a ficar sem autorização)", async () => {
    await revoke(rafa);
    await rafa.emulateMedia({ reducedMotion: "reduce" });
    const errors: string[] = [];
    rafa.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await rafa.goto(GATE);
    await expectGate(rafa);
    await rafa.reload();
    await expectGate(rafa);
    await expect(
      rafa.getByRole("button", { name: "Autorizar e começar" }),
    ).toBeVisible();
    expect(errors.filter((text) => /hydrat/i.test(text))).toEqual([]);
    await rafa.emulateMedia({ reducedMotion: "no-preference" });
  });
});

test.describe("Ana, que autorizou", () => {
  test.setTimeout(120_000);

  test("Ajustes mostra as contagens com a unidade", async ({ page }) => {
    await page.goto("/ajustes/assistente");
    await expect(
      page
        .getByRole("region", { name: "Situação da autorização" })
        .getByText(/Você autorizou o Assistente em/),
    ).toBeVisible({
      timeout: 30_000,
    });
    const kept = page.getByRole("list", { name: "O que está guardado" });
    await expect(kept).toBeVisible();
    const row = (label: string) =>
      kept.getByRole("listitem").filter({ hasText: label });
    await expect(row("Humor")).toContainText(/\d+ dias?/);
    await expect(row("Sono e energia")).toContainText(/\d+ noites?/);
    await expect(row("Gastos marcados")).toContainText(/\d+ marcaç(ão|ões)/);
    await expect(row("Hábitos")).toContainText(/\d+ hábitos?/);
    await expect(row("Metas pessoais")).toContainText(/\d+ metas? pessoais?/);
    await expect(row("Diário")).toContainText(/\d+ páginas?/);
    await expect(row("Foco da semana")).toContainText(/\d+ semanas?/);
  });

  test("Exportar todos os dados traz o Assistente e o LEIA-ME fala dele", async ({
    page,
  }) => {
    await page.goto("/ajustes");
    const exportRow = page.getByRole("button", {
      name: /Exportar todos os dados/,
    });
    await expect(exportRow).toBeVisible({ timeout: 30_000 });
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 60_000 }),
      exportRow.click(),
    ]);
    const files = unzipSync(
      new Uint8Array(await readFile(await download.path())),
    );
    const data = JSON.parse(strFromU8(files["prumo-dados.json"])) as {
      assistant: {
        consent: { version: string; revokedAt: string | null };
        moods: unknown[];
        journal: unknown[];
      };
    };
    expect(data.assistant.consent.version).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.assistant.consent.revokedAt).toBeNull();
    expect(data.assistant.moods.length).toBeGreaterThan(0);
    expect(data.assistant.journal.length).toBeGreaterThan(0);
    expect(strFromU8(files["LEIA-ME.txt"])).toContain("Assistente");
  });
});

test.describe("Bruno, sem a flag", () => {
  test.use({ storageState: BRUNO_STATE });

  test("/assistente/autorizar e /ajustes/assistente não existem", async ({
    page,
  }) => {
    for (const path of [GATE, "/ajustes/assistente"]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { name: "Página não encontrada" }),
      ).toBeVisible({ timeout: 30_000 });
    }
  });
});
