import { expectNoA11yViolations } from "./axe";
import { LIA_EMAIL, LIA_PASSWORD, LIA_PIN, markRecapSeen } from "./demo";
import { waitUntilHydrated } from "./ready";
import {
  type Browser,
  type BrowserContext,
  devices,
  expect,
  type Locator,
  type Page,
  test,
} from "./test";

// Desbloqueio por PIN (doc 01 §11.3, doc 02 §6.1 e §6.14). O servidor de e2e
// roda com IDLE_LOCK_SECONDS=20; a Lia tem a flag `bloqueio_inatividade` e o
// PIN 731946 (scripts/demo.ts). Cada teste termina com o PIN da Lia de volta
// em 731946 e o contador de erros zerado (um login por senha o zera).
// Serial: cada entrada conta para o limite de 5 por minuto.

test.describe.configure({ mode: "serial" });
test.use({ storageState: { cookies: [], origins: [] } });

const LOCK_WAIT = 45_000;
const LOCKED_HEADING = "Prumo bloqueado";
const OTHER_PIN = "482915";

let nextAddress = 120;

async function newPerson(browser: Browser): Promise<BrowserContext> {
  nextAddress += 1;
  return browser.newContext({
    ...devices["Pixel 7"],
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    storageState: { cookies: [], origins: [] },
    extraHTTPHeaders: { "x-forwarded-for": `203.0.113.${nextAddress}` },
  });
}

async function signIn(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(LIA_EMAIL);
  await page.getByLabel("Senha", { exact: true }).fill(LIA_PASSWORD);
  await page.getByRole("button", { name: "Entrar com senha" }).click();
  await expect(page).toHaveURL(/\/inicio/, { timeout: 60_000 });
  await waitUntilHydrated(page);
  await markRecapSeen(page);
}

// The layer is a <dialog>; its name follows the heading, which changes in the
// "Crie um PIN novo" step.
const lockedLayer = (page: Page) => page.locator("dialog[open]");

const waitForLock = (page: Page) =>
  expect(lockedLayer(page)).toBeVisible({ timeout: LOCK_WAIT });

async function typePin(scope: Page | Locator, pin: string) {
  for (const digit of pin) {
    await scope.getByRole("button", { name: digit, exact: true }).click();
  }
}

async function sessionCookie(context: BrowserContext) {
  const cookies = await context.cookies();
  return cookies.find((cookie) => cookie.name.includes("session_token"))?.value;
}

async function openSecurity(page: Page) {
  await page.goto("/ajustes/seguranca");
  await expect(
    page.getByRole("heading", { name: "Bloqueio automático" }),
  ).toBeVisible({ timeout: 30_000 });
}

/** Types a PIN twice in the sheet or the layer (the second step says so). */
async function createPin(scope: Page | Locator, pin: string) {
  await typePin(scope, pin);
  await expect(scope.getByText(/Digite o PIN de novo/)).toBeVisible();
  await typePin(scope, pin);
}

test("o PIN desbloqueia pela camada na mesma sessão, sem recarregar, e mantém a Nova transação aberta", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await newPerson(browser);
  const page = await context.newPage();
  await signIn(page);
  await page.getByRole("button", { name: "Nova transação" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Nova transação" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  // Lia has no account yet: the sheet only asks for one (no amount to type).
  const noAccount = sheet.getByText("Crie uma conta primeiro", {
    exact: false,
  });
  await expect(noAccount).toBeVisible();

  const before = await sessionCookie(context);
  expect(before).toBeTruthy();
  await page.evaluate(() => Reflect.set(window, "e2eMarca", true));
  await waitForLock(page);
  const layer = lockedLayer(page);
  await expect(
    layer.getByText("Digite seu PIN.", { exact: true }),
  ).toBeVisible();
  await expectNoA11yViolations(page);

  // The physical keyboard types too.
  await layer.getByRole("group", { name: "PIN" }).focus();
  await page.keyboard.type(LIA_PIN);
  await expect(layer).toBeHidden({ timeout: 30_000 });
  expect(await sessionCookie(context), "a mesma sessão").toBe(before);
  expect(
    await page.evaluate(() => Reflect.get(window, "e2eMarca") === true),
    "sem recarregar a página",
  ).toBe(true);
  await expect(sheet).toBeVisible();
  await expect(noAccount).toBeVisible();
  await context.close();
});

test("PIN errado mostra as tentativas; a última avisa e cabe a 360×780; o certo zera; 5 erros pedem a senha e um PIN novo", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await newPerson(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await waitForLock(page);
  const layer = lockedLayer(page);

  // The status slot under the dots is reserved: the error does not move the
  // buttons below it.
  const forgot = layer.getByRole("button", { name: "Esqueci o PIN" });
  await page.waitForTimeout(600); // the layer's entry animation (240 ms) ends
  const forgotBefore = await forgot.boundingBox();
  expect(forgotBefore).not.toBeNull();

  await typePin(layer, "111111");
  await expect(
    layer.getByText("PIN incorreto. Você tem mais 4 tentativas."),
  ).toBeVisible({ timeout: 30_000 });
  const forgotAfter = await forgot.boundingBox();
  expect(forgotAfter?.y, "Esqueci o PIN não se mexe com o erro").toBe(
    forgotBefore?.y,
  );
  await typePin(layer, "222222");
  await expect(
    layer.getByText("PIN incorreto. Você tem mais 3 tentativas."),
  ).toBeVisible({ timeout: 30_000 });

  // The right PIN clears the count: four more wrong ones are allowed again.
  await typePin(layer, LIA_PIN);
  await expect(layer).toBeHidden({ timeout: 30_000 });
  await waitForLock(page);

  await typePin(layer, "111111");
  await expect(
    layer.getByText("PIN incorreto. Você tem mais 4 tentativas."),
  ).toBeVisible({ timeout: 30_000 });
  await typePin(layer, "222222");
  await expect(
    layer.getByText("PIN incorreto. Você tem mais 3 tentativas."),
  ).toBeVisible({ timeout: 30_000 });
  await typePin(layer, "333333");
  await expect(
    layer.getByText("PIN incorreto. Você tem mais 2 tentativas."),
  ).toBeVisible({ timeout: 30_000 });
  await typePin(layer, "444444");
  const lastWarning = layer.getByText(
    /Na próxima errada, o desbloqueio vai pedir (a passkey ou )?a senha\./,
  );
  await expect(lastWarning).toBeVisible({ timeout: 30_000 });

  // "Esqueci o PIN" and "Sair" are on screen without scrolling (360×780).
  const viewportHeight = page.viewportSize()?.height ?? 780;
  for (const name of ["Esqueci o PIN", "Não é você? Sair"]) {
    const box = await layer.getByRole("button", { name }).boundingBox();
    expect(box, name).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? 0), name).toBeLessThanOrEqual(
      viewportHeight,
    );
  }
  await page.screenshot({
    path: "test-results/bloqueio-pin-ultima-tentativa-360x780.png",
  });

  // The fifth wrong one blocks the PIN: password (or passkey), then a new PIN.
  await typePin(layer, "555555");
  await expect(
    layer.getByText(
      /Muitas tentativas com o PIN\. Desbloqueie com (a passkey ou )?a senha\./,
    ),
  ).toBeVisible({ timeout: 30_000 });
  await expect(layer.getByLabel("Senha", { exact: true })).toBeVisible();
  await layer.getByLabel("Senha", { exact: true }).fill(LIA_PASSWORD);
  await layer.getByRole("button", { name: "Desbloquear" }).click();
  await expect(
    layer.getByRole("heading", { name: "Crie um PIN novo" }),
  ).toBeVisible({ timeout: 30_000 });

  // A weak PIN is refused; two different ones too; then it is saved.
  await typePin(layer, "123456");
  await expect(
    layer.getByText("Esse PIN é fácil de adivinhar. Escolha outro."),
  ).toBeVisible();
  await typePin(layer, OTHER_PIN);
  await typePin(layer, "482916");
  await expect(
    layer.getByText("Os PINs não são iguais. Digite de novo."),
  ).toBeVisible();
  await createPin(layer, OTHER_PIN);
  await expect(layer).toBeHidden({ timeout: 30_000 });

  // The next lock takes the new PIN, not the old one.
  await waitForLock(page);
  await typePin(layer, LIA_PIN);
  await expect(layer.getByText(/PIN incorreto/)).toBeVisible({
    timeout: 30_000,
  });
  await typePin(layer, OTHER_PIN);
  await expect(layer).toBeHidden({ timeout: 30_000 });

  // Back to the demo PIN, with the current one (also covers "Trocar PIN").
  await openSecurity(page);
  await page.getByRole("button", { name: "Trocar PIN" }).click();
  const sheet = page.getByRole("dialog", { name: "Digite o PIN atual" });
  await expect(sheet).toBeVisible();
  await typePin(sheet, OTHER_PIN);
  await expect(
    page.getByRole("dialog", { name: "Crie um PIN de 6 números" }),
  ).toBeVisible();
  await createPin(page.getByRole("dialog"), LIA_PIN);
  await expect(page.getByText("PIN trocado.")).toBeVisible({
    timeout: 30_000,
  });
  await context.close();
});

test("a página /desbloquear aceita o PIN e volta para o caminho", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await newPerson(browser);
  const page = await context.newPage();
  await signIn(page);
  await waitForLock(page);

  await page.goto("/extrato?mes=2026-05");
  await expect(page).toHaveURL(/\/desbloquear\?voltar=/);
  await expect(
    page.getByRole("heading", { name: LOCKED_HEADING }),
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await typePin(page, "111111");
  await expect(page.getByText(/PIN incorreto/)).toBeVisible({
    timeout: 30_000,
  });
  await typePin(page, LIA_PIN);
  await expect(page).toHaveURL(/\/extrato\?mes=2026-05$/, { timeout: 60_000 });
  await context.close();
});

test("Ajustes: troca de PIN recusa o PIN atual errado já no primeiro passo", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await newPerson(browser);
  const page = await context.newPage();
  await signIn(page);
  await openSecurity(page);

  await page.getByRole("button", { name: "Trocar PIN" }).click();
  const sheet = page.getByRole("dialog", { name: "Digite o PIN atual" });
  await expect(sheet).toBeVisible();
  await typePin(sheet, "111111");
  await expect(sheet.getByText("PIN atual incorreto.")).toBeVisible({
    timeout: 30_000,
  });
  // Still on the first step: the new PIN was not asked.
  await expect(sheet).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: "Crie um PIN de 6 números" }),
  ).toHaveCount(0);

  // The right one goes on.
  await typePin(sheet, LIA_PIN);
  await expect(
    page.getByRole("dialog", { name: "Crie um PIN de 6 números" }),
  ).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Cancelar" }).click();
  await context.close();
});

test("Ajustes: criar recusa PIN fraco; remover e criar de novo; o desbloqueio sem PIN pede a senha", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await newPerson(browser);
  const page = await context.newPage();
  await signIn(page);
  await openSecurity(page);

  await page.getByRole("button", { name: "Remover PIN" }).click();
  const confirm = page.getByRole("dialog", { name: "Remover o PIN?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Remover PIN" }).click();
  await expect(page.getByText("PIN removido.")).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByText("Sem PIN, o desbloqueio pede a passkey ou a senha."),
  ).toBeVisible();

  // The session is new (signed in a moment ago), so creating needs no sign-in.
  await page.getByRole("button", { name: "Criar PIN", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Crie um PIN de 6 números" });
  await expect(sheet).toBeVisible();
  await typePin(sheet, "000000");
  await expect(
    sheet.getByText("Esse PIN é fácil de adivinhar. Escolha outro."),
  ).toBeVisible();
  await typePin(sheet, LIA_PIN);
  await expect(
    page.getByRole("dialog", { name: "Digite o PIN de novo" }),
  ).toBeVisible();
  await typePin(page.getByRole("dialog"), "731947");
  await expect(
    page.getByText("Os PINs não são iguais. Digite de novo."),
  ).toBeVisible();
  await createPin(page.getByRole("dialog"), LIA_PIN);
  await expect(page.getByText("PIN criado.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Trocar PIN" })).toBeVisible();
  await context.close();
});

test("os tempos do bloqueio: 1 min a 4 horas e Nunca; Nunca avisa e não bloqueia", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await newPerson(browser);
  const page = await context.newPage();
  await signIn(page);
  await openSecurity(page);

  const group = page.getByRole("radiogroup", { name: "Bloquear depois de" });
  const labels = ["1 min", "5 min", "15 min", "30 min", "1 hora", "4 horas"];
  for (const label of [...labels, "Nunca"]) {
    await expect(
      group.getByRole("radio", { name: label, exact: true }),
    ).toBeVisible();
  }

  await group.getByRole("radio", { name: "4 horas", exact: true }).click();
  await expect(
    page.getByText("Bloqueio depois de 4 horas sem uso."),
  ).toBeVisible({ timeout: 30_000 });
  await group.getByRole("radio", { name: "1 min", exact: true }).click();
  await expect(
    page.getByText("Bloqueio depois de 1 minuto sem uso."),
  ).toBeVisible({ timeout: 30_000 });

  await group.getByRole("radio", { name: "Nunca", exact: true }).click();
  await expect(page.getByText("Bloqueio automático desligado.")).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByText("Com o bloqueio em Nunca, o PIN não é pedido."),
  ).toBeVisible();
  await expect(
    group.getByRole("radio", { name: "Nunca", exact: true }),
  ).toBeChecked();

  // Idle for longer than the 20 s cap: nothing locks.
  await page.waitForTimeout(30_000);
  await expect(lockedLayer(page)).toHaveCount(0);
  await page.goto("/extrato");
  await expect(page).toHaveURL(/\/extrato/);

  // Back to 15 minutes, the default.
  await openSecurity(page);
  await group.getByRole("radio", { name: "15 min", exact: true }).click();
  await expect(
    page.getByText("Bloqueio depois de 15 minutos sem uso."),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText("Com o bloqueio em Nunca, o PIN não é pedido."),
  ).toHaveCount(0);
  await context.close();
});
