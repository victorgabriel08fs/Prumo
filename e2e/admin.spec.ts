import { BRUNO_STATE } from "./demo";
import { waitUntilHydrated } from "./ready";
import { devices, expect, type Page, test } from "./test";

// Administração (doc 02 §6.17). Runs as the demo administrator (Ana), with
// the session saved by auth.setup.ts, except where noted.

test.describe.configure({ mode: "serial" });

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test("convida uma pessoa e o convite oferece passkey e leva ao onboarding num navegador novo", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await page.goto("/admin/usuarios");
  await expect(
    page.getByRole("heading", { name: "Administração" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Convidar pessoa" }).click();
  const sheet = page.getByRole("dialog", { name: "Convidar pessoa" });
  await sheet.getByLabel("Nome").fill("Elisa Convite");
  await sheet
    .getByLabel("E-mail", { exact: true })
    .fill("elisa.e2e@exemplo.com");
  await sheet.getByRole("button", { name: "Criar convite" }).click();

  const field = page.getByTestId("access-link");
  await expect(field).toBeVisible({ timeout: 30_000 });
  const url = await field.inputValue();
  expect(url).toMatch(/\/convite\/[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{43}$/);
  await page.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  const row = page.getByRole("button", { name: /^Elisa Convite/ });
  await expect(row).toBeVisible();
  await expect(row.getByText("Convite pendente")).toBeVisible();
  expect(errors).toEqual([]);

  // Someone else's phone: no session, only the link. (New contexts inherit
  // the project's options, the saved session included: clear it.)
  const guestContext = await browser.newContext({
    ...devices["Pixel 7"],
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    storageState: { cookies: [], origins: [] },
  });
  const guest = await guestContext.newPage();
  const guestErrors = collectErrors(guest);
  await guest.goto(url);
  await expect(
    guest.getByRole("heading", { name: "Olá, Elisa" }),
  ).toBeVisible();
  await expect(guest.getByLabel("E-mail")).toHaveValue("elisa.e2e@exemplo.com");
  await guest.getByLabel("Senha", { exact: true }).fill("a senha da elisa e2e");
  await guest.getByLabel("Confirme a senha").fill("a senha da elisa e2e");
  // Sem aceitar os termos o convite não segue: erro na caixa e foco nela.
  const legal = guest.getByRole("checkbox", { name: /Li e aceito/ });
  await expect(legal).not.toBeChecked();
  await guest.getByRole("button", { name: "Criar senha e entrar" }).click();
  await expect(
    guest.getByText(
      "Aceite os termos de uso e a política de privacidade para continuar.",
    ),
  ).toBeVisible();
  await expect(legal).toBeFocused();
  await expect(guest).toHaveURL(/\/convite\//);
  await legal.check();
  await guest.getByRole("button", { name: "Criar senha e entrar" }).click();
  // Like the owner's first access: Segurança offers a passkey first.
  await expect(guest).toHaveURL(/\/ajustes\/seguranca\?primeiro=1$/, {
    timeout: 30_000,
  });
  // Visible only: while React reveals the streamed panel, a hidden copy of it
  // can still sit at the end of <body>.
  await expect(
    guest.getByText(/Acesso criado/).filter({ visible: true }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    guest.getByRole("button", { name: "Cadastrar passkey neste aparelho" }),
  ).toBeVisible();
  await guest.getByRole("link", { name: "Pular e continuar" }).click();
  await expect(guest).toHaveURL(/\/onboarding$/, { timeout: 30_000 });
  await expect(
    guest.getByRole("heading", {
      name: "Seu dinheiro, claro como deveria ser",
    }),
  ).toBeVisible({ timeout: 30_000 });

  // The whole onboarding, account step included (the demo's own accounts
  // skip it), then the first Início of a brand-new account: the three
  // first-access tips, and no novidade, since it joined after all of them.
  await guest.getByRole("button", { name: "Começar" }).click();
  await expect(
    guest.getByRole("heading", { name: "Sua primeira conta" }),
  ).toBeVisible();
  // Mistakes keep the step and save nothing: the focus goes to the field.
  const name = guest.getByLabel("Nome").filter({ visible: true });
  await name.fill("");
  await guest.getByRole("button", { name: "Continuar" }).click();
  await expect(guest.getByText("Dê um nome para a conta.")).toBeVisible();
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await name.fill("Conta principal");
  const balance = guest.getByLabel("Saldo atual");
  await balance.fill("abc");
  await guest.getByRole("button", { name: "Continuar" }).click();
  await expect(guest.getByText("Use só números, como 1.234,56.")).toBeVisible();
  await expect(balance).toBeFocused();
  await expect(balance).toHaveAttribute("aria-invalid", "true");
  await balance.fill("1234,56");
  await guest.getByRole("button", { name: "Continuar" }).click();
  await expect(guest.getByRole("heading", { name: "Categorias" })).toBeVisible({
    timeout: 30_000,
  });
  await guest.getByRole("button", { name: "Continuar" }).click();
  await expect(guest.getByRole("heading", { name: "Seu mês" })).toBeVisible();
  await guest.getByRole("button", { name: "Concluir" }).click();
  await expect(
    guest.getByRole("heading", { name: "Tudo no prumo, Elisa" }),
  ).toBeVisible({ timeout: 30_000 });
  const summary = guest.getByRole("list").filter({ visible: true });
  await expect(summary).toContainText("Conta principal");
  await expect(summary).toContainText(/R\$\s1\.234,56/);
  await guest.getByRole("link", { name: "Ir para o Início" }).click();
  await expect(guest).toHaveURL(/\/inicio$/, { timeout: 30_000 });
  await waitUntilHydrated(guest);
  const tip = guest.getByRole("dialog", { name: "Registre em segundos" });
  await expect(tip).toBeVisible({ timeout: 30_000 });
  await expect(tip.getByText("Dica 1 de 3")).toBeVisible();
  await tip.getByRole("button", { name: "Pular dicas" }).click();
  await expect(guest.getByRole("dialog")).toHaveCount(0);
  await expect(
    guest.getByRole("link", { name: "Perfil e ajustes", exact: true }),
  ).toBeVisible();
  expect(guestErrors).toEqual([]);

  // The link works once.
  await guest.goto(url);
  await expect(
    guest.getByRole("heading", { name: "Este link já foi usado" }),
  ).toBeVisible();
  await guestContext.close();

  await page.reload();
  await expect(
    page.getByRole("button", { name: /^Elisa Convite/ }).getByText("Ativo"),
  ).toBeVisible({ timeout: 30_000 });
});

test("desligar importar_extrato tira a entrada de Ajustes e fecha /importar", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  const card = page.locator('[data-flag="importar_extrato"]');
  await page.goto("/admin/flags");
  await card.getByRole("radio", { name: "Desligado" }).click();
  try {
    // Inside the try: if the first request is slow, the flag is still put
    // back for the tests that come after.
    await expect(
      page.getByText("Importar extrato desligado para todos."),
    ).toBeVisible({ timeout: 15_000 });
    await page.goto("/ajustes");
    await expect(
      page.getByRole("link", { name: /Exportar lançamentos/ }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("link", { name: /Importar extrato/ }),
    ).toHaveCount(0);
    await page.goto("/importar");
    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
  } finally {
    // Back to the default, so the import test still finds the screen.
    await page.goto("/admin/flags");
    await card.getByRole("radio", { name: "Padrão" }).click();
    await expect(
      page.getByText(/Importar extrato voltou ao padrão/),
    ).toBeVisible({ timeout: 15_000 });
  }
  await page.goto("/ajustes");
  await expect(
    page.getByRole("link", { name: /Importar extrato/ }),
  ).toBeVisible({ timeout: 30_000 });
  expect(errors).toEqual([]);
});

test("ligar Notificações para uma pessoa concorda com o rótulo e o Desfazer tem 44 px", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await page.goto("/admin/flags");
  await page
    .locator('[data-flag="notificacoes_push"]')
    .getByRole("button", { name: "Ajustar" })
    .click();
  const sheet = page.getByRole("dialog", {
    name: "Notificações por pessoa",
  });
  const bruno = sheet.getByRole("radiogroup", {
    name: "Notificações para Bruno Lima",
  });
  await expect(bruno).toBeVisible({ timeout: 30_000 });
  try {
    await bruno.getByRole("radio", { name: "Ligado", exact: true }).click();
    await expect(
      page.getByText("Notificações ligadas para Bruno."),
    ).toBeVisible();
    // The toast's action is a touch target (doc 02 §3.5).
    const undo = page.getByRole("button", { name: "Desfazer" });
    await expect(undo).toBeVisible();
    expect((await undo.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  } finally {
    // Back to the default, so the other tests still find Bruno without it.
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.request().headers()["next-action"] !== undefined,
    );
    await bruno.getByRole("radio", { name: "Padrão" }).click();
    expect((await saved).ok()).toBe(true);
    await expect(bruno.getByRole("radio", { name: "Padrão" })).toBeChecked();
  }
  expect(errors).toEqual([]);
});

test("o Início a 1280 px não desloca a barra lateral ao carregar", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    const shifts: string[] = [];
    Object.assign(window, { __sideNavShifts: shifts });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          hadRecentInput: boolean;
          sources?: { node: Node | null }[];
        };
        if (shift.hadRecentInput) continue;
        for (const source of shift.sources ?? []) {
          const element =
            source.node instanceof Element
              ? source.node
              : source.node?.parentElement;
          if (
            element?.closest("aside, nav[aria-label='Navegação principal']")
          ) {
            shifts.push(element.tagName.toLowerCase());
          }
        }
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/inicio");
  await expect(page.locator("h1:visible").first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText("Carregando…")).toHaveCount(0, {
    timeout: 30_000,
  });
  await page.waitForTimeout(1500);
  const shifts = await page.evaluate(
    () => (window as unknown as { __sideNavShifts: string[] }).__sideNavShifts,
  );
  expect(shifts).toEqual([]);
});

test.describe("sem ser administrador", () => {
  test.use({ storageState: BRUNO_STATE });

  test("um usuário comum recebe 404 na administração", async ({ page }) => {
    test.setTimeout(120_000);

    // The 404 page instead of the content (the status is 200 once the
    // response streams), and nothing of the panel's data in the HTML.
    for (const path of [
      "/admin/usuarios",
      "/admin/flags",
      "/admin/atividade",
      "/admin/rotina",
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { name: "Página não encontrada" }),
        path,
      ).toBeVisible({ timeout: 30_000 });
      await expect(
        page.getByRole("button", { name: "Convidar pessoa" }),
      ).toHaveCount(0);
      const html = await page.content();
      for (const secret of ["carla@meu-finan.local", "demo@meu-finan.local"]) {
        expect(html, `${path} ${secret}`).not.toContain(secret);
      }
    }

    // Ajustes has no Administração; and the demo turned importar_extrato off
    // for Bruno only (a per-person flag). Notificações (off by default, on only
    // for Ana) neither shows nor opens.
    await page.goto("/ajustes");
    await expect(
      page.getByRole("link", { name: /Exportar lançamentos/ }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Administração")).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /Importar extrato/ }),
    ).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Notificações/ })).toHaveCount(
      0,
    );
    await page.goto("/ajustes/notificacoes");
    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test.describe("sem sessão", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("a administração leva ao login e um link falso não abre", async ({
      page,
    }) => {
      await page.goto("/admin/usuarios");
      await expect(page).toHaveURL(/\/entrar\?voltar=%2Fadmin%2Fusuarios/);
      await page.goto(`/convite/AAAAAAAAAAAAAAAA.${"A".repeat(43)}`);
      await expect(
        page.getByRole("heading", { name: "Página não encontrada" }),
      ).toBeVisible();
      await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
    });
  });
});
