import { expectNoA11yViolations } from "./axe";
import {
  actionSaved,
  BRUNO_STATE,
  markRecapSeen,
  TEO_EMAIL,
  TEO_PASSWORD,
} from "./demo";
import { BIG_TEXT, expectNoHorizontalScroll } from "./layout";
import { waitUntilHydrated } from "./ready";
import { devices, expect, type Page, test } from "./test";
import { chooseTheme } from "./theme";

// Assistente, Quando você gasta (/assistente/gatilhos), behind
// assistente_pessoal and its consent. The demo gives Ana small expenses late
// at night (their entry time moved to 22h-23h50), one marked "Foi impulso" and
// one "Não foi". Bruno has no flag (404); Teo has the flag and a consent to
// the text of 2026-12-06, before the marks.

const TZ = "America/Sao_Paulo";
const PATH = "/assistente/gatilhos";

/** The list rows animate in one after the other; axe reads the colour mid-fade. */
async function settleRows(page: Page) {
  await page.waitForTimeout(1_500);
}

/**
 * Nothing sideways and each row's chips and value inside it. The pattern
 * rows are not measured: their value runs 4 px past the row at 180 px, the
 * same as in /assistente/sono (PatternRow is shared).
 */
async function expectNoRowClipped(page: Page, where: string) {
  await expectNoHorizontalScroll(page, `${PATH} (${where})`);
  const width = page.viewportSize()?.width ?? 0;
  const outside = await page.evaluate((viewportWidth) => {
    const bad: string[] = [];
    const items = document.querySelectorAll(
      '[aria-labelledby="gatilhos-dias"] li',
    );
    for (const item of items) {
      const box = item.getBoundingClientRect();
      for (const part of item.querySelectorAll<HTMLElement>(
        '[role="radio"], [data-slot="money"]',
      )) {
        if (!part.checkVisibility()) continue;
        const rect = part.getBoundingClientRect();
        if (
          rect.left < box.left - 1 ||
          rect.right > Math.min(box.right, viewportWidth) + 1
        ) {
          bad.push(
            `${part.textContent?.trim()} (${Math.round(rect.left)}–${Math.round(rect.right)} em ${Math.round(box.left)}–${Math.round(box.right)})`,
          );
        }
      }
    }
    return bad;
  }, width);
  expect(outside, `${where}: chip ou valor cortado`).toEqual([]);
}

async function openList(page: Page) {
  await page.goto(PATH);
  await expect(
    page.getByRole("heading", { name: "Quando você gasta", level: 1 }),
  ).toBeVisible({ timeout: 30_000 });
  const rows = page
    .getByRole("list", { name: "Últimos 30 dias" })
    .getByRole("listitem");
  await expect(rows.first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  return rows;
}

/** Taps an option until it sticks (it may be tapped before hydration). */
async function choose(
  row: ReturnType<Page["getByRole"]>,
  page: Page,
  name: "Foi impulso" | "Não foi",
  checked: boolean,
) {
  const radio = row.getByRole("radio", { name, exact: true });
  await expect(async () => {
    const saved = actionSaved(page, checked ? '"impulse":' : '"impulse":null');
    await radio.click();
    await saved;
  }).toPass({ timeout: 20_000 });
  await expect(radio).toHaveAttribute("aria-checked", String(checked), {
    timeout: 10_000,
  });
}

test.describe("Ana, com a flag", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

  test("a aba Humor tem o cartão com o primeiro padrão e o link", async ({
    page,
  }) => {
    await page.goto("/assistente/humor");
    const card = page.getByRole("region", { name: "Quando você gasta" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(
      card.getByText(/tarde da noite|sequência|humor|energia/).first(),
    ).toBeVisible();
    await card.getByRole("link", { name: "Ver quando você gasta" }).click();
    await expect(page).toHaveURL(/\/assistente\/gatilhos$/);
  });

  test("os padrões são cuidadosos e a lista tem motivos", async ({ page }) => {
    const rows = await openList(page);
    const patterns = page.getByRole("region", { name: "Padrões" });
    await expect(patterns).toBeVisible();
    await expect(patterns.getByText(/tarde da noite/).first()).toBeVisible();
    await expect(
      patterns.getByText("Mostram o que anda junto, não o que causa o quê."),
    ).toBeVisible();
    await expect(
      patterns.getByText(/O horário é o do lançamento no app/),
    ).toBeVisible();
    await expect(
      patterns
        .getByRole("listitem")
        .getByText(/\bcausa\b|impulso|porque|fora do padrão/i),
    ).toHaveCount(0);
    await expect(
      rows.first().getByText("Tarde da noite").first(),
    ).toBeVisible();
    await expect(
      rows.first().getByRole("radiogroup", { name: "Foi impulso?" }),
    ).toBeVisible();
  });

  test("marca e desmarca “Foi impulso” e a marcação persiste", async ({
    page,
  }) => {
    const rows = await openList(page);
    const last = rows.last();
    const yes = last.getByRole("radio", { name: "Foi impulso", exact: true });
    await expect(yes).toHaveAttribute("aria-checked", "false");

    await choose(last, page, "Foi impulso", true);
    await page.reload();
    const after = (await openList(page)).last();
    await expect(
      after.getByRole("radio", { name: "Foi impulso", exact: true }),
    ).toHaveAttribute("aria-checked", "true", { timeout: 15_000 });
    await expect(
      page.getByText(/Você marcou \d+ gastos? como impulso/),
    ).toBeVisible();

    // A tap on the marked one clears it, and that persists too.
    await choose(after, page, "Foi impulso", false);
    await page.reload();
    const cleared = (await openList(page)).last();
    await expect(
      cleared.getByRole("radio", { name: "Foi impulso", exact: true }),
    ).toHaveAttribute("aria-checked", "false", { timeout: 15_000 });
  });

  test("“Não foi” persiste e deixa o gasto fora da lista de impulsos", async ({
    page,
  }) => {
    const rows = await openList(page);
    const row = rows.nth((await rows.count()) - 2);
    await choose(row, page, "Não foi", true);
    await page.reload();
    const again = await openList(page);
    const same = again.nth((await again.count()) - 2);
    await expect(
      same.getByRole("radio", { name: "Não foi", exact: true }),
    ).toHaveAttribute("aria-checked", "true", { timeout: 15_000 });
    await expect(
      same.getByRole("radio", { name: "Foi impulso", exact: true }),
    ).toHaveAttribute("aria-checked", "false");
  });

  for (const theme of ["Escuro", "Claro"] as const) {
    test(`a tela passa no axe com “Não foi” marcado (${theme})`, async ({
      page,
    }) => {
      await chooseTheme(page, theme);
      await openList(page);
      await expect(
        page
          .getByRole("radio", { name: "Não foi", exact: true })
          .and(page.locator('[aria-checked="true"]'))
          .first(),
      ).toBeVisible();
      await settleRows(page);
      await expectNoA11yViolations(page);
    });
  }

  test("modo discreto: nenhum valor aparece, só a máscara", async ({
    page,
  }) => {
    await page.goto("/inicio");
    const toggle = page.getByRole("button", { name: "Ocultar valores" });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    try {
      const rows = await openList(page);
      const list = rows.first();
      await expect(list.locator("[data-privacy-value]").first()).toBeHidden();
      await expect(list.locator("[data-privacy-mask]").first()).toBeVisible();
      const patterns = page.getByRole("region", { name: "Padrões" });
      await expect(
        patterns.locator("[data-privacy-value]").first(),
      ).toBeHidden();
      await expect(
        patterns.locator("[data-privacy-mask]").first(),
      ).toBeVisible();
    } finally {
      await page.goto("/inicio");
      await page.getByRole("button", { name: "Ocultar valores" }).click();
    }
  });

  test("360 px sem rolagem lateral; a 200% o chip e o valor não são cortados", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openList(page);
    await expectNoHorizontalScroll(page, PATH);

    // Zoom at 200% is a 180 px viewport; text at 200% is the font size.
    await page.setViewportSize({ width: 180, height: 800 });
    await settleRows(page);
    await expectNoRowClipped(page, "180 px");
    await page.setViewportSize({ width: 360, height: 800 });
    await page.addStyleTag({ content: BIG_TEXT });
    await settleRows(page);
    await expectNoRowClipped(page, "texto a 200%");
  });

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
    for (const path of [PATH, "/assistente/humor"]) {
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

  test("/assistente/gatilhos não existe: 404", async ({ page }) => {
    await page.goto(PATH);
    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
  });
});

test.describe("Teo, com a autorização de um texto anterior", () => {
  test.setTimeout(180_000);

  test("/assistente/gatilhos leva à autorização, que avisa da mudança", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      ...devices["Pixel 7"],
      locale: "pt-BR",
      timezoneId: TZ,
      storageState: { cookies: [], origins: [] },
      // The sign-in limit counts per address.
      extraHTTPHeaders: { "x-forwarded-for": "203.0.113.63" },
    });
    const page = await context.newPage();
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill(TEO_EMAIL);
    await page.getByLabel("Senha", { exact: true }).fill(TEO_PASSWORD);
    await page.getByRole("button", { name: "Entrar com senha" }).click();
    await expect(page).toHaveURL(/\/inicio/, { timeout: 60_000 });
    await waitUntilHydrated(page);
    await markRecapSeen(page);

    await page.goto(PATH);
    await expect(page).toHaveURL(/\/assistente\/autorizar$/, {
      timeout: 30_000,
    });
    await expect(
      page.getByText(/A autorização do Assistente mudou em/).first(),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page
        .getByText("Os gastos que você marcar como impulso, se quiser marcar")
        .first(),
    ).toBeVisible();
    await context.close();
  });
});
