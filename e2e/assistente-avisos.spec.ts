import { expectNoA11yViolations } from "./axe";
import {
  actionSaved,
  BRUNO_STATE,
  markRecapSeen,
  RAFA_EMAIL,
  RAFA_PASSWORD,
} from "./demo";
import { expectNoHorizontalScroll } from "./layout";
import { waitUntilHydrated } from "./ready";
import {
  type BrowserContext,
  devices,
  expect,
  type Locator,
  type Page,
  test,
} from "./test";
import { chooseTheme } from "./theme";

// Avisos do Assistente em Ajustes › Notificações: só com a flag
// `assistente_pessoal`, a autorização vigente e `notificacoes_push`. Ana (as
// três) vê a seção com o que a demo escolheu (revisão da semana, humor às 14h
// e diário às 21h; hábitos desligados) e a deixa como estava; Rafa (as flags,
// sem autorização) só a vê depois de autorizar, e revogar apaga a escolha;
// Bruno não a vê. O aviso semeado no sino é coberto por sino.spec.ts.

test.describe.configure({ mode: "serial" });

const PATH = "/ajustes/notificacoes";

const section = (page: Page) =>
  page.locator('section[aria-labelledby="notificacoes-assistente"]:visible');
const switchOf = (page: Page, name: string) =>
  section(page).getByRole("switch", { name, exact: true });
const hoursOf = (page: Page, label: string) =>
  section(page).getByRole("radiogroup", {
    name: `Horário do aviso de ${label}`,
  });

async function open(page: Page) {
  await page.goto(PATH);
  await expect(
    page.getByRole("switch", { name: "Receber notificações" }),
  ).toBeVisible({ timeout: 30_000 });
}

/** Taps until hydrated and waits for the Server Action carrying `text`. */
async function saveWith(page: Page, text: string, tap: () => Promise<void>) {
  const saved = actionSaved(page, text);
  await tap();
  expect((await saved).ok()).toBe(true);
}

async function expectChecked(control: Locator, on: boolean) {
  await expect(control).toHaveAttribute("aria-checked", String(on), {
    timeout: 30_000,
  });
}

test.describe("Ana, com as três", () => {
  test("a seção fica entre Avisos e Privacidade, com a escolha da demo", async ({
    page,
  }) => {
    await open(page);
    await expect(section(page)).toBeVisible();
    const order = await page
      .locator("main section[aria-labelledby]")
      .evaluateAll((all) =>
        all.map((el) => el.getAttribute("aria-labelledby")),
      );
    const at = order.indexOf("notificacoes-assistente");
    expect(at).toBeGreaterThan(order.indexOf("notificacoes-avisos"));
    expect(at).toBeLessThan(order.indexOf("notificacoes-privacidade"));
    await expectChecked(switchOf(page, "Revisão da semana"), true);
    await expectChecked(switchOf(page, "Humor do dia"), true);
    await expectChecked(switchOf(page, "Hábitos de hoje"), false);
    await expectChecked(switchOf(page, "Diário"), true);
    await expectChecked(
      hoursOf(page, "Diário").getByRole("radio", { name: "21h" }),
      true,
    );
    await expect(hoursOf(page, "Hábitos de hoje")).toHaveCount(0);
    await expect(
      section(page).getByText("nunca mostram o que você registrou", {
        exact: false,
      }),
    ).toBeVisible();
  });

  test("ligar um aviso mostra o horário, a troca fica salva e desligar o esconde", async ({
    page,
  }) => {
    await open(page);
    const habits = switchOf(page, "Hábitos de hoje");
    await saveWith(page, '"habits":{"on":true', () => habits.click());
    const hours = hoursOf(page, "Hábitos de hoje");
    await expectChecked(hours.getByRole("radio", { name: "20h" }), true);
    await saveWith(page, '"habits":{"on":true,"hour":21', () =>
      hours.getByRole("radio", { name: "21h" }).click(),
    );
    await page.reload();
    await expectChecked(switchOf(page, "Hábitos de hoje"), true);
    await expectChecked(
      hoursOf(page, "Hábitos de hoje").getByRole("radio", { name: "21h" }),
      true,
    );
    // Back to the demo's choice (the hour stays 21h, as the switch hides it).
    await saveWith(page, '"habits":{"on":false', () =>
      switchOf(page, "Hábitos de hoje").click(),
    );
    await expect(hoursOf(page, "Hábitos de hoje")).toHaveCount(0);
    await saveWith(page, '"habits":{"on":true', () =>
      switchOf(page, "Hábitos de hoje").click(),
    );
    await saveWith(page, '"habits":{"on":true,"hour":20', () =>
      hoursOf(page, "Hábitos de hoje")
        .getByRole("radio", { name: "20h" })
        .click(),
    );
    await saveWith(page, '"habits":{"on":false', () =>
      switchOf(page, "Hábitos de hoje").click(),
    );
  });

  test("sem problemas de acessibilidade, no escuro e no claro", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    try {
      for (const name of ["Escuro", "Claro"] as const) {
        await chooseTheme(page, name);
        await open(page);
        await expect(section(page)).toBeVisible();
        await expectNoA11yViolations(page);
      }
    } finally {
      await chooseTheme(page, "Escuro");
    }
  });

  test("com movimento reduzido, recarrega sem erro de hidratação", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      ...devices["Pixel 7"],
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      reducedMotion: "reduce",
      storageState: "e2e/.auth/owner.json",
    });
    const page = await context.newPage();
    const messages: string[] = [];
    page.on("console", (message) => messages.push(message.text()));
    page.on("pageerror", (error) => messages.push(error.message));
    try {
      await open(page);
      await page.reload();
      await expect(section(page)).toBeVisible({ timeout: 30_000 });
      expect(messages.filter((text) => /hydrat/i.test(text))).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("a 360 px a seção não rola para o lado", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page);
    await section(page).scrollIntoViewIfNeeded();
    await expectNoHorizontalScroll(page, "Notificações a 360 px");
  });
});

test.describe("Rafa, com as flags e sem autorização", () => {
  let context: BrowserContext;
  let rafa: Page;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({
      ...devices["Pixel 7"],
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      storageState: { cookies: [], origins: [] },
      // The sign-in limit counts per address.
      extraHTTPHeaders: { "x-forwarded-for": "203.0.113.62" },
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

  async function authorize() {
    await rafa.goto("/assistente/autorizar");
    const box = rafa.getByRole("checkbox", {
      name: /Autorizo o Prumo a guardar e usar/,
    });
    await expect(async () => {
      await box.check();
      await expect(box).toBeChecked({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await rafa.getByRole("button", { name: "Autorizar e começar" }).click();
    await expect(rafa).toHaveURL(/\/assistente$/, { timeout: 30_000 });
  }

  async function revoke() {
    await rafa.goto("/ajustes/assistente");
    const sheet = rafa.getByRole("dialog", { name: "Revogar a autorização?" });
    await expect(async () => {
      if (!(await sheet.isVisible())) {
        await rafa
          .getByRole("button", { name: "Revogar e apagar dados" })
          .click();
      }
      await expect(sheet).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(
      sheet.getByText(
        "Suas finanças não mudam, e os avisos do Assistente param.",
      ),
    ).toBeVisible();
    await sheet.getByLabel(/Para confirmar, digite/).fill("apagar");
    await sheet.getByRole("button", { name: "Revogar e apagar" }).click();
    await expect(sheet).toBeHidden({ timeout: 30_000 });
  }

  test("sem autorização não há seção; revogar apaga a escolha", async () => {
    test.setTimeout(180_000);
    await open(rafa);
    await expect(section(rafa)).toHaveCount(0);

    await authorize();
    await open(rafa);
    await expectChecked(switchOf(rafa, "Revisão da semana"), true);
    await expectChecked(switchOf(rafa, "Humor do dia"), false);
    // No device and no bell: the note says how to receive them.
    await expect(
      section(rafa).getByText("Nenhum aparelho recebe ainda", {
        exact: false,
      }),
    ).toBeVisible();
    await saveWith(rafa, '"mood":{"on":true', () =>
      switchOf(rafa, "Humor do dia").click(),
    );

    await revoke();
    await open(rafa);
    await expect(section(rafa)).toHaveCount(0);

    // Authorizing again starts from the defaults; the demo ends as it was.
    await authorize();
    await open(rafa);
    await expectChecked(switchOf(rafa, "Humor do dia"), false);
    await revoke();
  });
});

test.describe("Bruno, sem as flags", () => {
  test.use({ storageState: BRUNO_STATE });

  test("não vê a seção", async ({ page }) => {
    await page.goto(PATH);
    await expect(page.locator("h1:visible").first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(section(page)).toHaveCount(0);
  });
});
