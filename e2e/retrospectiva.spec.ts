import { expectNoA11yViolations } from "./axe";
import {
  BRUNO_STATE,
  markRecapSeen,
  monthNamePtBr,
  RAFA_EMAIL,
  RAFA_PASSWORD,
} from "./demo";
import { expectNoHorizontalScroll } from "./layout";
import { waitUntilHydrated } from "./ready";
import { devices, expect, type Page, test } from "./test";
import { chooseTheme } from "./theme";

// Retrospectiva do mês (doc 02 §6.12): a sequência em tela cheia que conta o
// mês que fechou. Roda como Ana, cujo demo tem sobra a guardar e caixinha.
// Nada é gravado: "Guardar a sobra" só abre a Nova transação.

test.describe.configure({ mode: "serial" });

const part = (page: Page) => page.getByRole("group", { name: /^\d+ de \d+: / });

async function openRecap(page: Page, query = "") {
  await page.goto(`/retrospectiva${query}`);
  await expect(part(page)).toBeVisible({ timeout: 30_000 });
}

/** "2 de 8: Entrou e saiu" → { index: 2, total: 8 }. */
async function position(page: Page) {
  const label = (await part(page).getAttribute("aria-label")) ?? "";
  const [, index, total] = label.match(/^(\d+) de (\d+)/) ?? [];
  return { index: Number(index), total: Number(total) };
}

/** Clicks "Próximo" and waits for the label of the next part. */
async function next(page: Page) {
  const { index, total } = await position(page);
  await page.getByRole("button", { name: "Próximo", exact: true }).click();
  await expect(part(page)).toHaveAttribute(
    "aria-label",
    new RegExp(`^${Math.min(index + 1, total)} de ${total}: `),
  );
}

async function goToPart(page: Page, id: string) {
  const target = page.locator(`[data-slide="${id}"]`);
  for (let i = 0; i < 12 && !(await target.isVisible()); i++) {
    await next(page);
  }
  await expect(target).toBeVisible();
}

/** "5.445 reais e 22 centavos" and "R$ 5.445,22" are the same 544522. */
function cents(value: string) {
  const [reais = "0", centavos = "0"] = value.replace(/[^\d,]/g, "").split(",");
  return Number(reais) * 100 + Number(centavos);
}

function spokenCents(spoken: string) {
  const [, reais = "0", centavos = "0"] =
    spoken.match(/([\d.]+) reais?(?: e (\d+) centavos?)?/) ?? [];
  return Number(reais.replace(/\./g, "")) * 100 + Number(centavos);
}

/** Waits until the part stopped moving: no running animation, figures steady. */
async function settled(page: Page) {
  await expect
    .poll(
      async () => {
        const first = await part(page).evaluate((el) => ({
          running: document
            .getAnimations()
            .filter((a) => a.playState === "running").length,
          text: (el as HTMLElement).innerText,
        }));
        await page.waitForTimeout(150);
        const second = await part(page).evaluate(
          (el) => (el as HTMLElement).innerText,
        );
        return first.running === 0 && first.text === second;
      },
      { timeout: 10_000 },
    )
    .toBe(true);
}

test("abre na primeira parte, com título, e avança com o Próximo até o fim", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openRecap(page);
  await expect(page.locator('[data-slide="intro"]')).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /^Retrospectiva · /, level: 1 }),
  ).toBeAttached();
  await expect(
    page.getByRole("heading", { name: /fechou$/, level: 2 }),
  ).toBeVisible();
  const { total } = await position(page);
  expect(total).toBeGreaterThanOrEqual(4);
  // "Voltar" is hidden on the first part.
  await expect(page.getByRole("button", { name: "Voltar" })).toBeHidden();

  for (let step = 2; step <= total; step++) {
    await page.getByRole("button", { name: "Próximo", exact: true }).click();
    await expect(part(page)).toHaveAttribute(
      "aria-label",
      new RegExp(`^${step} de ${total}: `),
    );
    // The focus follows the title of the new part.
    await expect(page.locator("[data-recap-title]").first()).toBeFocused();
  }
  // The last part has no "Próximo": the closing actions take its place.
  await expect(page.locator('[data-slide="outro"]')).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Próximo", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Ver o fechamento completo" }),
  ).toHaveAttribute("href", /\/relatorios\/fechamento\?mes=\d{4}-\d{2}$/);
});

test("setas, Home e End percorrem as partes, e Esc fecha para o Fechamento", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openRecap(page);
  const { total } = await position(page);
  await page.keyboard.press("ArrowRight");
  await expect(part(page)).toHaveAttribute("aria-label", /^2 de /);
  await page.keyboard.press("ArrowRight");
  await expect(part(page)).toHaveAttribute("aria-label", /^3 de /);
  await page.keyboard.press("ArrowLeft");
  await expect(part(page)).toHaveAttribute("aria-label", /^2 de /);
  await page.keyboard.press("End");
  await expect(part(page)).toHaveAttribute(
    "aria-label",
    new RegExp(`^${total} de `),
  );
  await page.keyboard.press("Home");
  await expect(part(page)).toHaveAttribute("aria-label", /^1 de /);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/relatorios\/fechamento\?mes=\d{4}-\d{2}$/);
});

test("o Ver o fechamento completo leva ao Fechamento do mesmo mês", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openRecap(page);
  const month = new URL(page.url()).searchParams.get("mes");
  await page.keyboard.press("End");
  await page.getByRole("link", { name: "Ver o fechamento completo" }).click();
  await expect(page).toHaveURL(/\/relatorios\/fechamento\?mes=\d{4}-\d{2}$/);
  if (month) expect(page.url()).toContain(`mes=${month}`);
});

test("Guardar a sobra abre a transferência para a caixinha, preenchida", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openRecap(page);
  await page.keyboard.press("End");
  // The month the recap tells is in the link to the full closing.
  const href = await page
    .getByRole("link", { name: "Ver o fechamento completo" })
    .getAttribute("href");
  const ym = new URL(href ?? "", page.url()).searchParams.get("mes") ?? "";
  await page.getByRole("button", { name: "Guardar a sobra" }).click();
  const sheet = page.getByRole("dialog", { name: "Nova transação" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  await expect(
    sheet.getByRole("radio", { name: "Transferência" }),
  ).toBeChecked();
  await expect(
    sheet.locator(`input[value="Sobra de ${monthNamePtBr(ym)}"]`),
  ).toBeVisible();
  // With the sheet open the keys belong to it, not to the player.
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/retrospectiva/);
});

test("com movimento reduzido, o valor que sobrou aparece inteiro de uma vez", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openRecap(page);
  await goToPart(page, "left");
  const left = page.locator('[data-slide="left"]');
  // The spoken amount is the final one; the drawn one must match at once.
  const spoken = (await left.locator(".sr-only").first().textContent()) ?? "";
  expect(spoken).toMatch(/reais/);
  const drawn = left.locator("[data-privacy-value] [aria-hidden]").first();
  await expect(drawn).toContainText(/R\$\s?[0-9.]+,[0-9]{2}/);
  const text = (await drawn.textContent()) ?? "";
  expect(cents(text)).toBe(spokenCents(spoken));
});

test("com movimento normal, a Abertura anima ao abrir", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/retrospectiva");
  const intro = page.locator('[data-slide="intro"]');
  await expect(intro).toBeVisible({ timeout: 30_000 });
  // Right after it shows up the title is still coming in, not at rest.
  const title = intro.getByRole("heading", { level: 2 });
  const opacities: number[] = [];
  for (let i = 0; i < 6; i++) {
    // The opacity lives on the wrapper of the title: multiply up to the part.
    opacities.push(
      await title.evaluate((el) => {
        let opacity = 1;
        for (
          let node: Element | null = el;
          node && !node.hasAttribute("data-slide");
          node = node.parentElement
        ) {
          opacity *= Number(getComputedStyle(node).opacity);
        }
        return opacity;
      }),
    );
    await page.waitForTimeout(60);
  }
  expect(Math.min(...opacities)).toBeLessThan(1);
  await settled(page);
  expect(
    await title.evaluate((el) =>
      Number(getComputedStyle(el.parentElement ?? el).opacity),
    ),
  ).toBe(1);
});

test("com movimento normal, a contagem termina no valor exato", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openRecap(page);
  await goToPart(page, "left");
  const left = page.locator('[data-slide="left"]');
  // The spoken amount outside the drawn (aria-hidden) one is always the final.
  const final_ = left.locator(".sr-only:not([aria-hidden] *) .sr-only").first();
  await expect(final_).toContainText(/reais/);
  const spoken = (await final_.textContent()) ?? "";
  const final = spokenCents(spoken);
  expect(final).toBeGreaterThan(0);
  const drawn = left.locator("[data-privacy-value] [aria-hidden]").first();
  const seen: number[] = [];
  for (let i = 0; i < 25; i++) {
    seen.push(cents((await drawn.textContent()) ?? ""));
    await page.waitForTimeout(100);
  }
  // It started below the end (the count is visible) and never overshot.
  expect(seen[0]).toBeLessThan(final);
  expect(Math.max(...seen)).toBeLessThanOrEqual(final);
  await settled(page);
  expect(cents((await drawn.textContent()) ?? "")).toBe(final);
});

test("com movimento reduzido, nada se move ao abrir nem ao trocar de parte", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openRecap(page);
  const moving = () =>
    page.evaluate(
      () =>
        document.getAnimations().filter((animation) => {
          const effect = animation.effect as KeyframeEffect | null;
          const target = effect?.target as HTMLElement | null;
          if (!target?.closest("[data-slide]")) return false;
          return effect
            ?.getKeyframes()
            .some((frame) =>
              ["transform", "translate", "scale", "width", "height"].some(
                (key) => key in frame,
              ),
            );
        }).length,
    );
  const title = page.locator("[data-slide] [data-recap-title]").first();
  await expect(title).toHaveCSS("opacity", "1");
  expect(await moving()).toBe(0);
  for (let i = 0; i < 3; i++) {
    await next(page);
    expect(await moving()).toBe(0);
  }
});

test("no modo discreto nenhum valor aparece, só a máscara", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openRecap(page);
  await page.getByRole("button", { name: "Ocultar valores" }).click();
  await expect(
    page.getByRole("button", { name: "Ocultar valores" }),
  ).toHaveAttribute("aria-pressed", "true");
  const total = (await position(page)).total;
  for (let step = 1; step <= total; step++) {
    const slide = part(page);
    await expect(slide.locator("[data-privacy-value]:visible")).toHaveCount(0);
    // innerText is what is on screen: no amount, only the masks.
    const shown = await slide.evaluate((el) => (el as HTMLElement).innerText);
    expect(shown).not.toMatch(/R\$\s?\d/);
    if (step < total) {
      await next(page);
    }
  }
  // Back to the default for the next tests.
  await page.getByRole("button", { name: "Ocultar valores" }).click();
});

test("o mês anterior não oferece o que continua nem guardar a sobra", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openRecap(page);
  const mes = new URL(page.url()).searchParams.get("mes") ?? "";
  const [year, month] = mes.split("-").map(Number);
  const before = new Date(Date.UTC(year ?? 2026, (month ?? 1) - 2, 1));
  const earlier = `${before.getUTCFullYear()}-${String(before.getUTCMonth() + 1).padStart(2, "0")}`;
  await page.goto(`/retrospectiva?mes=${earlier}`);
  // The demo may have nothing that early: then an empty state is the answer.
  const empty = page.getByRole("heading", {
    name: /^(Sem registros em|Nada pago em|O primeiro fechamento)/,
  });
  await expect(part(page).or(empty)).toBeVisible({ timeout: 30_000 });
  if (await empty.isVisible()) return;
  await page.keyboard.press("End");
  await expect(page.locator('[data-slide="next"]')).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Guardar a sobra" }),
  ).toHaveCount(0);
});

test("o Fechamento tem o botão Ver a retrospectiva", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/relatorios/fechamento");
  const link = page.getByRole("link", { name: "Ver a retrospectiva" });
  await expect(link).toBeVisible({ timeout: 30_000 });
  await link.click();
  await expect(page).toHaveURL(/\/retrospectiva\?mes=\d{4}-\d{2}$/);
  await expect(part(page)).toBeVisible({ timeout: 30_000 });
});

test("o fechar leva ao Fechamento e uma nova visita começa na primeira parte", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openRecap(page);
  await page.keyboard.press("ArrowRight");
  await page.getByRole("link", { name: "Fechar retrospectiva" }).click();
  await expect(page).toHaveURL(/\/relatorios\/fechamento/);
  await page.getByRole("link", { name: "Ver a retrospectiva" }).click();
  await expect(part(page)).toHaveAttribute("aria-label", /^1 de /, {
    timeout: 30_000,
  });
});

test("sem acessibilidade quebrada em cada parte, nos dois temas e em 360 px", async ({
  page,
}) => {
  test.setTimeout(240_000);
  for (const theme of ["Escuro", "Claro"] as const) {
    await chooseTheme(page, theme);
    await openRecap(page);
    const { total } = await position(page);
    for (let step = 1; step <= total; step++) {
      await settled(page);
      await expectNoA11yViolations(page);
      await expectNoHorizontalScroll(page);
      if (step < total) await next(page);
    }
  }
  await chooseTheme(page, "Escuro");
});

test("o mês antes do primeiro registro mostra o vazio, sem violações", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/retrospectiva?mes=2000-01");
  // An old month clamps to the demo's first records or shows the empty state.
  await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible({
    timeout: 30_000,
  });
  await expectNoA11yViolations(page);
});

// Partes do Assistente (flag assistente_pessoal + autorização): Ana as tem
// (humor, sono, gastos pequenos, hábitos e metas); Bruno, sem a flag, vê a
// retrospectiva de sempre.

const ASSISTANT_PARTS = ["mood", "sleep", "small", "routine"] as const;
const PART_LINKS = {
  mood: ["Ver o humor", "/assistente/humor"],
  sleep: ["Ver o sono", "/assistente/sono"],
  small: ["Ver quando você gasta", "/assistente/gatilhos"],
  routine: ["Ver os hábitos", "/assistente/habitos"],
} as const;
const OLD_LEAD = "Veja em 1 minuto como foi o seu mês.";
const NEW_LEAD = "Veja como foi o seu mês, no dinheiro e no dia a dia.";

/** Day of the month in São Paulo, where the server decides the invite. */
const saoPauloDay = () =>
  Number(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      day: "numeric",
    }).format(new Date()),
  );

/** `YYYY-MM` of the month the recap tells, from the link to its closing. */
async function recappedMonth(page: Page): Promise<string> {
  await page.keyboard.press("End");
  const href = await page
    .getByRole("link", { name: "Ver o fechamento completo" })
    .getAttribute("href");
  await page.keyboard.press("Home");
  await expect(part(page)).toHaveAttribute("aria-label", /^1 de /);
  return new URL(href ?? "", page.url()).searchParams.get("mes") ?? "";
}

/** The index of a part in the sequence (0 = first), from `data-slide` order. */
async function slideOrder(page: Page): Promise<string[]> {
  const { total } = await position(page);
  const ids: string[] = [];
  for (let step = 1; step <= total; step++) {
    ids.push((await part(page).getAttribute("data-slide")) ?? "?");
    if (step < total) await next(page);
  }
  return ids;
}

test.describe("Ana, com o Assistente", () => {
  test.describe.configure({ mode: "serial" });

  test("as 4 partes vêm depois dos orçamentos e antes do fim, com título, sobrelinha e links", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await openRecap(page);
    const month = monthNamePtBr(await recappedMonth(page));
    await expect(page.locator('[data-slide="intro"]')).toContainText(NEW_LEAD);
    const order = await slideOrder(page);
    const at = ASSISTANT_PARTS.map((id) => order.indexOf(id));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(at[1]).toBe(at[0] + 1);
    expect(at[2]).toBe(at[1] + 1);
    expect(at[3]).toBe(at[2] + 1);
    const budgets = order.indexOf("budgets");
    if (budgets >= 0) expect(budgets).toBeLessThan(at[0]);
    for (const id of ["next", "outro"]) {
      const i = order.indexOf(id);
      if (i >= 0) expect(i).toBeGreaterThan(at[3]);
    }

    for (const id of ASSISTANT_PARTS) {
      await page.keyboard.press("Home");
      await expect(part(page)).toHaveAttribute("aria-label", /^1 de /);
      await goToPart(page, id);
      const slide = page.locator(`[data-slide="${id}"]`);
      await expect(slide).toContainText(`Você em ${month}`);
      const [label, href] = PART_LINKS[id];
      const link = slide.getByRole("link", { name: label });
      await expect(link).toHaveAttribute("href", href);
      const box = await link.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });

  test("humor, sono e gastos pequenos dizem a janela de 90 dias do fim do mês", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openRecap(page);
    for (const id of ["mood", "sleep", "small"] as const) {
      await goToPart(page, id);
      const slide = page.locator(`[data-slide="${id}"]`);
      await expect(slide).toContainText(/90 dias até \d{1,2} de \w+/);
      await expect(slide).not.toContainText("últimos 90 dias");
      await expect(slide).toContainText(
        "Mostra o que anda junto, não o que causa o quê.",
      );
    }
  });

  test("Gastos pequenos: o nome da parte e a contagem são lidos uma vez", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openRecap(page);
    await goToPart(page, "small");
    const slide = page.locator('[data-slide="small"]');
    await expect(slide).toHaveAttribute(
      "aria-label",
      /^\d+ de \d+: Gastos pequenos$/,
    );
    await expect(
      slide.getByRole("heading", { name: "Gastos pequenos", level: 2 }),
    ).toHaveCount(1);
    // The animated count is hidden from readers; the final one is read once.
    const spoken = slide.locator(".sr-only").first();
    await expect(spoken).toHaveText(/^\d+$/);
    const count = (await spoken.textContent()) ?? "";
    await settled(page);
    await expect(
      slide
        .locator('[aria-hidden="true"]')
        .filter({ hasText: /^\d+$/ })
        .first(),
    ).toHaveText(count);
    const reading = await slide.evaluate((el) => {
      const walk = (node: Node): string =>
        node.nodeType === Node.TEXT_NODE
          ? (node.textContent ?? "")
          : node instanceof Element &&
              node.getAttribute("aria-hidden") === "true"
            ? ""
            : [...node.childNodes].map(walk).join(" ");
      return walk(el);
    });
    // The title is read once, and the count is not read as "3 3".
    expect(reading.match(/Gastos pequenos/g)?.length ?? 0).toBeLessThanOrEqual(
      1,
    );
    expect(reading).not.toMatch(new RegExp(`\\b${count}\\s+${count}\\b`));
    expect(reading.match(/Gastos pequenos\s+Gastos pequenos/)).toBeNull();
  });

  test("no modo discreto o total some e a contagem fica", async ({ page }) => {
    test.setTimeout(120_000);
    await openRecap(page);
    await page.getByRole("button", { name: "Ocultar valores" }).click();
    await goToPart(page, "small");
    const slide = page.locator('[data-slide="small"]');
    await settled(page);
    await expect(slide.locator("[data-privacy-value]:visible")).toHaveCount(0);
    const shown = await slide.evaluate((el) => (el as HTMLElement).innerText);
    expect(shown).not.toMatch(/R\$\s?\d/);
    expect(shown).toMatch(/\d+\s+gastos? pequenos?/);
    await page.getByRole("button", { name: "Ocultar valores" }).click();
  });

  test("com movimento reduzido, a média do humor já aparece final e nada se move", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openRecap(page);
    await goToPart(page, "mood");
    const slide = page.locator('[data-slide="mood"]');
    const drawn = slide.locator('[aria-hidden="true"]').filter({
      hasText: /^\d,\d$/,
    });
    const final = (await slide.locator(".sr-only").first().textContent()) ?? "";
    expect(final).not.toBe("");
    await expect(drawn.first()).toHaveText(/^\d,\d$/);
    const first = await drawn.first().textContent();
    await page.waitForTimeout(400);
    expect(await drawn.first().textContent()).toBe(first);
    expect(
      await page.evaluate(
        () =>
          document.getAnimations().filter((a) => {
            const effect = a.effect as KeyframeEffect | null;
            const target = effect?.target as HTMLElement | null;
            return (
              !!target?.closest("[data-slide]") &&
              effect
                ?.getKeyframes()
                .some((f) =>
                  ["transform", "scale", "translate"].some((k) => k in f),
                )
            );
          }).length,
      ),
    ).toBe(0);
  });

  test("sem acessibilidade quebrada nas partes novas, nos dois temas, em 360 e 430 px", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    for (const theme of ["Escuro", "Claro"] as const) {
      await chooseTheme(page, theme);
      for (const width of [360, 430]) {
        await page.setViewportSize({ width, height: 800 });
        await openRecap(page);
        for (const id of ASSISTANT_PARTS) {
          await goToPart(page, id);
          await settled(page);
          await expectNoA11yViolations(page);
          await expectNoHorizontalScroll(page);
        }
      }
    }
    await chooseTheme(page, "Escuro");
  });

  test("um mês de 4 meses atrás não tem as partes novas e abre como sempre", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openRecap(page);
    const [year, month] = (await recappedMonth(page)).split("-").map(Number);
    const old = new Date(Date.UTC(year ?? 2026, (month ?? 1) - 1 - 4, 1));
    const ym = `${old.getUTCFullYear()}-${String(old.getUTCMonth() + 1).padStart(2, "0")}`;
    await page.goto(`/retrospectiva?mes=${ym}`);
    const empty = page.getByRole("heading", {
      name: /^(Sem registros em|Nada pago em|O primeiro fechamento)/,
    });
    await expect(part(page).or(empty)).toBeVisible({ timeout: 30_000 });
    if (await empty.isVisible()) return;
    await expect(page.locator('[data-slide="intro"]')).toContainText(OLD_LEAD);
    for (const id of ASSISTANT_PARTS) {
      await expect(page.locator(`[data-slide="${id}"]`)).toHaveCount(0);
    }
    const order = await slideOrder(page);
    expect(order.filter((id) => ASSISTANT_PARTS.includes(id as never))).toEqual(
      [],
    );
  });

  test("o convite do Início leva à retrospectiva com as partes do Assistente", async ({
    page,
  }) => {
    test.skip(saoPauloDay() > 7, "O convite só aparece do dia 1 ao 7 do mês");
    test.setTimeout(120_000);
    await page.goto("/inicio");
    await page.evaluate(async () => {
      const response = await fetch("/api/auth/get-session");
      const { user } = await response.json();
      localStorage.removeItem(`meu-finan:retrospectiva-vista:${user.id}`);
    });
    await page.reload();
    const sheet = page.getByRole("dialog", { name: /fechou$/ });
    await expect(sheet).toBeVisible({ timeout: 30_000 });
    const link = sheet.getByRole("link", { name: "Ver a retrospectiva" });
    await expect(link).toHaveAttribute(
      "href",
      /^\/retrospectiva\?mes=\d{4}-\d{2}$/,
    );
    await link.click();
    await expect(page).toHaveURL(/\/retrospectiva\?mes=\d{4}-\d{2}$/);
    await expect(part(page)).toBeVisible({ timeout: 30_000 });
    await goToPart(page, "mood");
    await page.goto("/inicio");
    await markRecapSeen(page);
  });
});

test.describe("Bruno, sem a flag", () => {
  test.use({ storageState: BRUNO_STATE });

  test("vê a retrospectiva de sempre, sem as partes do Assistente", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openRecap(page);
    await expect(page.locator('[data-slide="intro"]')).toContainText(OLD_LEAD);
    const order = await slideOrder(page);
    expect(order).toContain("outro");
    for (const id of ASSISTANT_PARTS) expect(order).not.toContain(id);
  });
});

// Rafa has the flag but, in the demo, no consent (and no records): her recap
// is the usual one too.
test.describe("Rafa, sem autorização", () => {
  test("vê a retrospectiva de sempre, sem as partes do Assistente", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      ...devices["Pixel 7"],
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      storageState: { cookies: [], origins: [] },
      // The sign-in limit counts per address.
      extraHTTPHeaders: { "x-forwarded-for": "203.0.113.71" },
    });
    try {
      const page = await context.newPage();
      await page.goto("/entrar");
      await page.getByLabel("E-mail").fill(RAFA_EMAIL);
      await page.getByLabel("Senha", { exact: true }).fill(RAFA_PASSWORD);
      await page.getByRole("button", { name: "Entrar com senha" }).click();
      await expect(page).toHaveURL(/\/inicio/, { timeout: 60_000 });
      await waitUntilHydrated(page);
      await openRecap(page);
      await expect(page.locator('[data-slide="intro"]')).toContainText(
        OLD_LEAD,
      );
      const order = await slideOrder(page);
      expect(order).toContain("outro");
      for (const id of ASSISTANT_PARTS) expect(order).not.toContain(id);
    } finally {
      await context.close();
    }
  });
});
