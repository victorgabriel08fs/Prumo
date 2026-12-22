import { expectNoA11yViolations } from "./axe";
import {
  BRUNO_EMAIL,
  BRUNO_PASSWORD,
  LIA_EMAIL,
  LIA_PASSWORD,
  LIA_PIN,
  markRecapSeen,
} from "./demo";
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

// Bloqueio por inatividade (doc 01 §11.3, doc 02 §6.1). O servidor de e2e roda
// com IDLE_LOCK_SECONDS=20, então 20 s sem uso bloqueiam quem tem a flag
// `bloqueio_inatividade` (só a Lia, na demo). O Bruno não a tem e nunca trava.
// Serial: cada entrada conta para o limite de 5 por minuto. A Lia tem PIN
// (e2e/bloqueio-pin.spec.ts cobre o PIN em detalhe): aqui a senha entra por
// "Esqueci o PIN", e o PIN serve nos testes que só precisam desbloquear.

test.describe.configure({ mode: "serial" });
test.use({ storageState: { cookies: [], origins: [] } });

const LOCK_WAIT = 45_000;
const LOCKED_HEADING = "Prumo bloqueado";

let nextAddress = 20;

async function newPerson(browser: Browser): Promise<BrowserContext> {
  nextAddress += 1;
  return browser.newContext({
    ...devices["Pixel 7"],
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    storageState: { cookies: [], origins: [] },
    // The sign-in limit counts per address.
    extraHTTPHeaders: { "x-forwarded-for": `203.0.113.${nextAddress}` },
  });
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar com senha" }).click();
  await expect(page).toHaveURL(/\/inicio/, { timeout: 60_000 });
  await waitUntilHydrated(page);
  await markRecapSeen(page);
}

async function typePin(scope: Page | Locator, pin: string) {
  for (const digit of pin) {
    await scope.getByRole("button", { name: digit, exact: true }).click();
  }
}

/** "Esqueci o PIN", then the password; the "Crie um PIN novo" step is skipped. */
async function unlockWithPassword(
  scope: Page | Locator,
  password = LIA_PASSWORD,
) {
  await scope.getByRole("button", { name: "Esqueci o PIN" }).click();
  await scope.getByLabel("Senha", { exact: true }).fill(password);
  await scope.getByRole("button", { name: "Desbloquear" }).click();
  await expect(
    scope.getByRole("heading", { name: "Crie um PIN novo" }),
  ).toBeVisible({ timeout: 30_000 });
  await scope.getByRole("button", { name: "Agora não" }).click();
}

// The layer is a <dialog>; its name follows the heading, which changes in the
// "Crie um PIN novo" step.
function lockedLayer(page: Page) {
  return page.locator("dialog[open]");
}

async function waitForLock(page: Page) {
  await expect(lockedLayer(page)).toBeVisible({ timeout: LOCK_WAIT });
}

test("a camada abre sozinha; Esc não a fecha; senha vazia ou errada são recusadas; a senha certa a fecha", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await newPerson(browser);
  const page = await context.newPage();
  await signIn(page, LIA_EMAIL, LIA_PASSWORD);

  await waitForLock(page);
  const layer = lockedLayer(page);
  await expectNoA11yViolations(page);

  // Esc does not close the layer.
  await page.keyboard.press("Escape");
  await expect(layer).toBeVisible();

  // Empty and wrong passwords stay on the layer.
  await layer.getByRole("button", { name: "Esqueci o PIN" }).click();
  await layer.getByRole("button", { name: "Desbloquear" }).click();
  await expect(layer.getByText("Digite a senha.")).toBeVisible();
  await layer.getByLabel("Senha", { exact: true }).fill("senha-errada-123");
  await layer.getByRole("button", { name: "Desbloquear" }).click();
  await expect(layer.getByText("Senha incorreta.")).toBeVisible({
    timeout: 30_000,
  });
  await expect(layer).toBeVisible();

  // The right one asks for a new PIN; "Agora não" closes the layer.
  await layer.getByLabel("Senha", { exact: true }).fill(LIA_PASSWORD);
  await layer.getByRole("button", { name: "Desbloquear" }).click();
  await expect(
    layer.getByRole("heading", { name: "Crie um PIN novo" }),
  ).toBeVisible({ timeout: 30_000 });
  await layer.getByRole("button", { name: "Agora não" }).click();
  await expect(layer).toBeHidden({ timeout: 30_000 });
  await context.close();
});

test("com a sessão vencida, abrir uma URL leva a /desbloquear e a senha volta para ela; voltar externo cai no Início", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await newPerson(browser);
  const page = await context.newPage();
  await signIn(page, LIA_EMAIL, LIA_PASSWORD);
  await waitForLock(page);

  // Tampering with the deadline kept on the device changes nothing: the
  // server measures the idle time.
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("meu-finan:bloqueio:")) {
        localStorage.setItem(
          key,
          JSON.stringify({ deadline: Date.now() + 3_600_000 }),
        );
      }
    }
  });

  await page.goto("/extrato?mes=2026-05");
  await expect(page).toHaveURL(
    /\/desbloquear\?voltar=%2Fextrato%3Fmes%3D2026-05$/,
  );
  await expect(
    page.getByRole("heading", { name: LOCKED_HEADING }),
  ).toBeVisible();
  await expectNoA11yViolations(page);

  // /entrar with a locked session goes to the unlock, not to the app.
  await page.goto("/entrar");
  await expect(page).toHaveURL(/\/desbloquear/);

  // An outside address in `voltar` is refused: back to the Início.
  await page.goto(
    `/desbloquear?voltar=${encodeURIComponent("//exemplo.invalid")}`,
  );
  await unlockWithPassword(page);
  await expect(page).toHaveURL(/\/inicio$/, { timeout: 60_000 });
  await waitUntilHydrated(page);
  await waitForLock(page);

  await page.goto("/extrato?mes=2026-05");
  await expect(page).toHaveURL(/\/desbloquear\?voltar=/);
  await typePin(page, LIA_PIN);
  await expect(page).toHaveURL(/\/extrato\?mes=2026-05$/, { timeout: 60_000 });
  await context.close();
});

test("bloqueada, a sessão não abre rotas nem endpoints de segurança", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await newPerson(browser);
  const page = await context.newPage();
  await signIn(page, LIA_EMAIL, LIA_PASSWORD);
  await waitForLock(page);

  const notifications = await page.request.get("/api/notificacoes");
  expect(notifications.status()).toBe(401);
  expect((await notifications.json()).error.code).toBe("SESSION_LOCKED");

  const register = await page.request.get(
    "/api/auth/passkey/generate-register-options",
    { headers: { origin: new URL(page.url()).origin } },
  );
  expect(register.status()).toBe(403);
  expect((await register.json()).code).toBe("SESSION_LOCKED");

  // Signing out stays open, and goes to /entrar with a full load.
  await page.evaluate(() => Reflect.set(window, "e2eMarca", true));
  await lockedLayer(page)
    .getByRole("button", { name: "Não é você? Sair" })
    .click();
  await expect(page).toHaveURL(/\/entrar$/, { timeout: 30_000 });
  expect(
    await page.evaluate(() => Reflect.get(window, "e2eMarca") === true),
    "sair carrega a página de novo",
  ).toBe(false);
  await context.close();
});

test("duas abas: desbloquear numa fecha a camada da outra", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await newPerson(browser);
  const first = await context.newPage();
  await signIn(first, LIA_EMAIL, LIA_PASSWORD);
  const second = await context.newPage();
  await second.goto("/extrato");
  await expect(second.getByRole("heading", { name: "Extrato" })).toBeVisible({
    timeout: 30_000,
  });

  await waitForLock(first);
  await waitForLock(second);

  const layer = lockedLayer(first);
  await typePin(layer, LIA_PIN);
  await expect(layer).toBeHidden({ timeout: 30_000 });
  await expect(lockedLayer(second)).toBeHidden({ timeout: 30_000 });
  await context.close();
});

test("quem usa o app não é bloqueado, e o Bruno, sem a flag, nunca é", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const lia = await newPerson(browser);
  const page = await lia.newPage();
  await signIn(page, LIA_EMAIL, LIA_PASSWORD);

  const bruno = await newPerson(browser);
  const brunoPage = await bruno.newPage();
  await signIn(brunoPage, BRUNO_EMAIL, BRUNO_PASSWORD);

  // 35 s (above the 20 s lock) with a touch every 5 s.
  for (let step = 0; step < 7; step += 1) {
    await page.mouse.click(10, 300);
    await page.waitForTimeout(5_000);
  }
  await expect(lockedLayer(page)).toBeHidden();

  // Bruno waits the same time, idle: nothing locks, no redirect.
  await brunoPage.waitForTimeout(25_000);
  await brunoPage.goto("/extrato");
  await expect(brunoPage).toHaveURL(/\/extrato/);
  await expect(
    brunoPage.getByRole("dialog", { name: LOCKED_HEADING }),
  ).toHaveCount(0);
  const api = await brunoPage.request.get("/api/notificacoes");
  expect(api.status()).not.toBe(401);
  await lia.close();
  await bruno.close();
});

test("Ajustes › Segurança: escolher 5 min salva e avisa; a camada cabe a 360 px com texto a 200%", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await newPerson(browser);
  const page = await context.newPage();
  await signIn(page, LIA_EMAIL, LIA_PASSWORD);

  await page.goto("/ajustes/seguranca");
  await expect(
    page.getByRole("heading", { name: "Bloqueio automático" }),
  ).toBeVisible({ timeout: 30_000 });
  const group = page.getByRole("radiogroup", { name: "Bloquear depois de" });
  await group.getByRole("radio", { name: "5 min", exact: true }).click();
  await expect(
    page.getByText("Bloqueio depois de 5 minutos sem uso."),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    group.getByRole("radio", { name: "5 min", exact: true }),
  ).toBeChecked();

  await page.setViewportSize({ width: 360, height: 640 });
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await waitForLock(page);
  const noSideScroll = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(noSideScroll, "sem rolagem lateral").toBe(true);
  await context.close();
});

// Doc 02 §6.1 / WCAG 2.2.5: unlocking over the screen keeps what was typed.
test("desbloquear pela camada mantém a Nova transação aberta", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await newPerson(browser);
  const page = await context.newPage();
  await signIn(page, LIA_EMAIL, LIA_PASSWORD);
  await page.getByRole("button", { name: "Nova transação" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Nova transação" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  // Lia has no account yet: the sheet only asks for one (no amount to type).
  const noAccount = sheet.getByText("Crie uma conta primeiro", {
    exact: false,
  });
  await expect(noAccount).toBeVisible();

  await waitForLock(page);
  const layer = lockedLayer(page);
  // Esc and a wrong PIN leave the sheet below as it was…
  await page.keyboard.press("Escape");
  await expect(layer).toBeVisible();
  await expect(sheet, "Esc").toBeVisible();
  await typePin(layer, "111111");
  await expect(layer.getByText(/PIN incorreto/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(sheet, "PIN errado").toBeVisible();
  // …and so does unlocking.
  await typePin(layer, LIA_PIN);
  await expect(layer).toBeHidden({ timeout: 30_000 });
  await expect(sheet, "desbloquear").toBeVisible();
  await expect(noAccount).toBeVisible();
  await context.close();
});
