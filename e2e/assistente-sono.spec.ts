import { isMoodCheckInTime } from "../src/lib/mood/levels";
import { expectNoA11yViolations } from "./axe";
import { BRUNO_STATE, markRecapSeen, RAFA_EMAIL, RAFA_PASSWORD } from "./demo";
import { waitUntilHydrated } from "./ready";
import { devices, expect, type Page, test } from "./test";
import { chooseTheme } from "./theme";

// Assistente, aba Sono (doc 02 §6.21), behind assistente_pessoal. The
// demo gives Ana about 60 nights over the last 75, none for today: her Início
// asks about the night. Bruno has no flag (404); Rafa has it and no consent.

const TZ = "America/Sao_Paulo";

/** Hour of the day in Ana's time zone (the server decides the steps by it). */
function hourNow(): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
}

/** Yesterday as YYYY-MM-DD in Ana's time zone. */
function yesterdayIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(
    new Date(Date.now() - 24 * 60 * 60 * 1000),
  );
}

/** The history rows fade in one after the other; axe reads the colour mid-fade. */
async function settleRows(page: Page) {
  await page.waitForTimeout(1_500);
}

/** Taps a level until it sticks (the picker may be tapped before hydration). */
async function pick(group: ReturnType<Page["getByRole"]>, name: string) {
  const radio = group.getByRole("radio", { name, exact: true });
  await expect(async () => {
    await radio.click();
    await expect(radio).toHaveAttribute("aria-checked", "true", {
      timeout: 2_000,
    });
  }).toPass({ timeout: 20_000 });
}

test.describe("Ana, com a flag", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

  test("o check-in do Início pede a noite e só libera com qualidade e energia", async ({
    page,
  }) => {
    test.skip(hourNow() < 5, "Antes das 5h o Início não pergunta a noite.");
    await page.goto("/inicio");
    // From 14h the mood comes first; it may be saved already by another spec.
    const mood = page.getByRole("region", { name: "Como você está hoje?" });
    if (isMoodCheckInTime(Date.now(), TZ)) {
      await page.waitForLoadState("networkidle");
      if (await mood.isVisible())
        await pick(mood.getByRole("radiogroup"), "Bem");
    }
    const card = page.getByRole("region", { name: "Como foi a noite?" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expectNoA11yViolations(page);

    const save = card.getByRole("button", { name: "Salvar" });
    await expect(save).toBeDisabled();
    await expect(
      card.getByText("Falta escolher como dormiu e a energia."),
    ).toBeVisible();
    await pick(
      card.getByRole("radiogroup", { name: "Como você dormiu?" }),
      "Bem",
    );
    await expect(card.getByText("Falta escolher a energia.")).toBeVisible();
    await pick(
      card.getByRole("radiogroup", { name: "Sua energia no dia" }),
      "Alta",
    );
    await expect(save).toBeEnabled();

    // The hours move by half an hour, by the buttons and by the keyboard.
    const hours = card.getByRole("spinbutton", { name: "Horas de sono" });
    const before = Number(await hours.getAttribute("aria-valuenow"));
    await card.getByRole("button", { name: "Mais meia hora" }).click();
    await expect(hours).toHaveAttribute("aria-valuenow", String(before + 30));
    await hours.focus();
    await page.keyboard.press("ArrowDown");
    await expect(hours).toHaveAttribute("aria-valuenow", String(before));

    await expect(async () => {
      await save.click();
      await expect(page.getByText("Sono de hoje salvo.").first()).toBeVisible({
        timeout: 3_000,
      });
    }).toPass({ timeout: 20_000 });
    await expect(card).toBeHidden({ timeout: 15_000 });
  });

  test("em /assistente/sono registra hoje, edita e apaga um dia", async ({
    page,
  }) => {
    await page.goto("/assistente/sono");
    const nav = page.getByRole("navigation", { name: "Seções do Assistente" });
    await expect(nav.getByRole("link", { name: "Sono" })).toHaveAttribute(
      "aria-current",
      "page",
      { timeout: 30_000 },
    );
    await expect(
      page.getByRole("heading", { name: "Sono", level: 2, exact: true }),
    ).toBeAttached();

    // Today: saved at the Início, or here when it was too early for it.
    const today = page.getByRole("region", { name: "Como foi a noite?" });
    if (await today.getByRole("button", { name: "Salvar" }).isVisible()) {
      await pick(
        today.getByRole("radiogroup", { name: "Como você dormiu?" }),
        "Bem",
      );
      await pick(
        today.getByRole("radiogroup", { name: "Sua energia no dia" }),
        "Alta",
      );
      await today.getByRole("button", { name: "Salvar" }).click();
      await expect(page.getByText("Sono de hoje salvo.")).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Salvo" })).toBeVisible({
      timeout: 15_000,
    });
    await page.reload();
    await expect(page.getByRole("button", { name: "Salvo" })).toBeVisible({
      timeout: 30_000,
    });

    // No horizontal scroll at 360 px.
    await page.setViewportSize({ width: 360, height: 800 });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);

    // The patterns are careful: nothing says what causes what.
    const patterns = page.getByRole("region", { name: "Padrões" });
    await expect(patterns).toBeVisible();
    await expect(
      patterns.getByText("Mostram o que anda junto, não o que causa o quê."),
    ).toBeVisible();
    await expect(patterns.getByText(/\bporque\b|faz você/i)).toHaveCount(0);

    // The chart: the nights can be walked with the keyboard.
    const chart = page.getByRole("region", { name: "Horas por noite" });
    await expect(chart).toBeVisible();
    await expect(chart.getByText("Média por noite")).toBeVisible();
    const slider = chart.getByRole("slider", { name: "Percorrer as noites" });
    await slider.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(chart.getByText("Média por noite")).toBeHidden();
    await expect(chart.getByText("Ontem")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(chart.getByText("Média por noite")).toBeVisible();
    await chart.getByRole("button", { name: "Ver como tabela" }).click();
    await expect(
      chart.getByRole("table", {
        name: "Horas de sono por noite nos últimos 30 dias",
      }),
    ).toBeVisible();
    await chart.getByRole("button", { name: "Ver como gráfico" }).click();
    await expect(slider).toBeVisible();

    // The analyses are careful too.
    const insights = page.getByRole("region", {
      name: "Como você tem dormido",
    });
    await expect(insights).toBeVisible();
    await expect(insights.getByText(/\bporque\b|faz você/i)).toHaveCount(0);

    // Edit yesterday.
    const yesterday = page.getByRole("button", { name: /Ontem/ });
    await expect(yesterday).toBeVisible();
    await yesterday.click();
    const sheet = page.getByRole("dialog", { name: "Sono e energia" });
    await expect(sheet).toBeVisible();
    await pick(
      sheet.getByRole("radiogroup", { name: "Sua energia no dia" }),
      "Muito alta",
    );
    await sheet.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Sono salvo.")).toBeVisible();
    await expect(sheet).toBeHidden();

    // A day without a record: "Salvar" waits for quality and energy.
    const empty = page.getByRole("button", { name: /Sem registro/ }).first();
    await empty.click();
    const emptySheet = page.getByRole("dialog", { name: "Sono e energia" });
    await expect(emptySheet).toBeVisible();
    await expect(
      emptySheet.getByRole("button", { name: "Salvar" }),
    ).toBeDisabled();
    await expect(
      emptySheet.getByText("Falta escolher como dormiu e a energia."),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(emptySheet).toBeHidden();

    // Delete yesterday and undo.
    await page.getByRole("button", { name: /Ontem/ }).click();
    await page.getByRole("button", { name: "Apagar registro" }).click();
    await expect(page.getByText("Registro de sono apagado.")).toBeVisible();
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(page.getByRole("button", { name: /Ontem/ })).not.toContainText(
      "Sem registro",
      { timeout: 15_000 },
    );
  });

  test("as outras telas citam o sono", async ({ page }) => {
    await page.goto("/assistente");
    await expect(
      page.getByRole("heading", { name: "Assistente", level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByText(/^Noite: |^Como foi a noite\?$/).first(),
    ).toBeVisible();
    await expect(page.getByText(/média de 7 dias/i).first()).toBeVisible();

    // The sleep left the Humor tab (it has its own).
    await page.goto("/assistente/humor");
    await expect(
      page.getByRole("heading", { name: "Humor", level: 2, exact: true }),
    ).toBeAttached({ timeout: 30_000 });
    await expect(
      page.getByRole("region", { name: "Sono e energia" }),
    ).toHaveCount(0);

    await page.goto("/assistente/semana");
    const week = page.getByRole("region", { name: "Sono e energia" });
    await expect(week).toBeVisible({ timeout: 30_000 });
    await expect(week.getByText("Média de sono")).toBeVisible();

    await page.goto(`/assistente/diario/${yesterdayIso()}`);
    const context = page.getByRole("region", { name: "Neste dia" });
    await expect(context).toBeVisible({ timeout: 30_000 });
    await expect(context.getByText(/de sono/)).toBeVisible();
  });

  for (const theme of ["Escuro", "Claro"] as const) {
    test(`a tela passa no axe (${theme})`, async ({ page }) => {
      await chooseTheme(page, theme);
      await page.goto("/assistente/sono");
      await expect(page.getByRole("region", { name: "Padrões" })).toBeVisible({
        timeout: 30_000,
      });
      await expect(
        page.getByRole("region", { name: "Horas por noite" }),
      ).toBeVisible();
      await settleRows(page);
      await expectNoA11yViolations(page);
    });
  }

  test("com movimento reduzido não há erro de hidratação", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      ...devices["Pixel 7"],
      locale: "pt-BR",
      timezoneId: TZ,
      reducedMotion: "reduce",
      storageState: "e2e/.auth/owner.json",
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));
    for (const path of ["/assistente/sono", "/inicio"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }
    await context.close();
    expect(errors.filter((text) => /hydrat/i.test(text))).toEqual([]);
  });
});

test.describe("Bruno, sem a flag", () => {
  test.use({ storageState: BRUNO_STATE });
  test.setTimeout(120_000);

  test("/assistente/sono não existe: 404", async ({ page }) => {
    await page.goto("/assistente/sono");
    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
  });
});

test.describe("Rafa, sem autorização", () => {
  test.setTimeout(180_000);

  test("/assistente/sono leva à autorização", async ({ browser }) => {
    const context = await browser.newContext({
      ...devices["Pixel 7"],
      locale: "pt-BR",
      timezoneId: TZ,
      storageState: { cookies: [], origins: [] },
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

    await page.goto("/assistente/sono");
    await expect(page).toHaveURL(/\/assistente\/autorizar$/, {
      timeout: 30_000,
    });
    await expect(
      page
        .getByText("As horas e a qualidade do sono e a energia de cada dia")
        .first(),
    ).toBeVisible({ timeout: 30_000 });
    await context.close();
  });
});
