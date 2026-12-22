import { expectNoA11yViolations } from "./axe";
import { expect, type Page, test } from "./test";

// Importar extrato no dia a dia (doc 02 §6.13), como Ana: categorias de
// estabelecimentos brasileiros, transferência entre contas próprias (confirmada
// e desfeita com a importação) e "Isso parece mensal" (criar, dispensar e
// desfazer). Usa duas contas próprias, desfaz o que importou e arquiva as duas:
// os outros testes dependem dos itens da demo.

test.describe.configure({ mode: "serial" });

const RUN = Date.now().toString(36);
const SOURCE = `Origem ${RUN}`;
const TARGET = `Destino ${RUN}`;

/** `YYYY-MM-DD` of today (São Paulo) minus `back` days. */
function day(back: number) {
  const base = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  const date = new Date(`${base}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - back);
  return date.toISOString().slice(0, 10);
}

/** An OFX 1.x statement made in memory: [days ago, cents, memo]. */
function ofx(prefix: string, rows: [number, number, string][]) {
  const text = [
    "OFXHEADER:100",
    "DATA:OFXSGML",
    "VERSION:102",
    "SECURITY:NONE",
    "ENCODING:USASCII",
    "CHARSET:1252",
    "COMPRESSION:NONE",
    "OLDFILEUID:NONE",
    "NEWFILEUID:NONE",
    "",
    "<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL",
    "<BANKTRANLIST>",
    ...rows.map(
      ([back, cents, memo], index) =>
        `<STMTTRN><TRNTYPE>${cents < 0 ? "DEBIT" : "CREDIT"}<DTPOSTED>${day(back).replaceAll("-", "")}<TRNAMT>${(cents / 100).toFixed(2)}<FITID>${prefix}-${RUN}-${index}<MEMO>${memo}</STMTTRN>`,
    ),
    "</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>",
  ].join("\r\n");
  return {
    name: `${prefix}.ofx`,
    mimeType: "application/x-ofx",
    buffer: Buffer.from(text, "latin1"),
  };
}

const toast = (page: Page, text: string) =>
  page.locator("[data-sonner-toast]").filter({ hasText: text });

/** Creates a checking account and returns its id. */
async function createAccount(page: Page, name: string): Promise<string> {
  await page.goto("/contas/nova");
  await page.getByLabel("Nome", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/contas\/(?!nova)[^/?]+$/, {
    timeout: 30_000,
  });
  return new URL(page.url()).pathname.split("/").pop() as string;
}

async function upload(
  page: Page,
  account: string,
  file: ReturnType<typeof ofx>,
) {
  await page.goto("/importar");
  await page.getByLabel("Conta ou cartão").selectOption({ label: account });
  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(
    page.getByRole("heading", { name: "Revise os lançamentos" }),
  ).toBeVisible({ timeout: 30_000 });
}

let source = "";
let target = "";

test("cria as contas e traz a saída da primeira", async ({ page }) => {
  test.setTimeout(180_000);
  source = await createAccount(page, SOURCE);
  target = await createAccount(page, TARGET);
  await upload(page, SOURCE, ofx("saida", [[3, -81_234, "PIX ENVIADO"]]));
  await page.getByRole("button", { name: "Importar 1 lançamento" }).click();
  await expect(
    page.getByRole("heading", { name: "1 lançamento importado" }),
  ).toBeVisible({ timeout: 30_000 });
});

test("categorias, transferência e sugestão mensal, depois desfaz tudo", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await upload(
    page,
    TARGET,
    ofx("entrada", [
      [2, 81_234, "PIX RECEBIDO"],
      [1, -4_190, "IFOOD CANTINA"],
      [1, -1_870, "99 POP SP"],
      [60, -5_590, "NETFLIX.COM"],
      [31, -5_590, "NETFLIX.COM"],
      [2, -5_590, "NETFLIX.COM"],
    ]),
  );

  // Brazilian merchants come with a category.
  for (const [memo, category] of [
    [/^Categoria de ifood cantina$/i, "Restaurantes"],
    [/^Categoria de 99 pop sp$/i, "Transporte"],
    [/^Categoria de netflix/i, "Assinaturas"],
  ] as const) {
    await expect(
      page.getByLabel(memo).first().locator("option:checked"),
    ).toHaveText(category);
  }

  // The transfer is only asked about; nothing comes confirmed.
  const transfer = page.getByRole("group", {
    name: /^Transferência em pix recebido$/i,
  });
  await expect(transfer).toContainText(
    `Parece transferência: saiu de ${SOURCE}`,
  );
  await expectNoA11yViolations(page);
  await transfer.getByRole("button", { name: "É transferência" }).click();
  await expect(transfer).toContainText("Não conta como receita nem despesa.");
  await expect(page.getByText(`Transferência de ${SOURCE}`)).toBeVisible();

  await page.getByRole("button", { name: "Importar 6 lançamentos" }).click();
  await expect(
    page.getByRole("heading", { name: "6 lançamentos importados" }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("1 entrou como transferência.")).toBeVisible();

  // The entry already in the other account became the other side.
  const other = await page.context().newPage();
  const sent = `/extrato?conta=${source}&mes=${day(3).slice(0, 7)}`;
  await other.goto(sent);
  await expect(
    other.getByRole("button", { name: /^pix enviado, transferência de /i }),
  ).toBeVisible({ timeout: 30_000 });

  // "Isso parece mensal": schedule, undo, dismiss, undo, schedule.
  const monthly = page.getByRole("region", { name: "Isso parece mensal" });
  await expect(monthly).toContainText(TARGET);
  await expectNoA11yViolations(page);
  const repeat = monthly.getByRole("button", { name: /^Repetir todo mês: / });
  const dismiss = monthly.getByRole("button", { name: /^Dispensar: / });

  await repeat.click();
  const created = toast(page, "Agendado todo mês");
  await expect(created).toBeVisible({ timeout: 15_000 });
  await expect(repeat).toHaveCount(0);
  await created.getByRole("button", { name: "Desfazer" }).click();
  await expect(repeat).toBeVisible({ timeout: 15_000 });

  await dismiss.click();
  const dismissed = toast(page, "Não vamos sugerir de novo");
  await expect(dismissed).toBeVisible({ timeout: 15_000 });
  await expect(monthly).toHaveCount(0);
  // The section went away with the focus: it goes to the summary, and back.
  await expect(
    page.getByRole("heading", { name: "6 lançamentos importados" }),
  ).toBeFocused();
  await dismissed.getByRole("button", { name: "Desfazer" }).click();
  await expect(repeat).toBeVisible({ timeout: 15_000 });
  await expect(
    monthly.getByRole("heading", { name: "Isso parece mensal" }),
  ).toBeFocused();

  await repeat.click();
  await expect(repeat).toHaveCount(0, { timeout: 15_000 });

  // What was scheduled is ahead of today and pending.
  const next = new Date(`${day(0).slice(0, 7)}-15T12:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const upcoming = `/extrato?conta=${target}&mes=${next.toISOString().slice(0, 7)}`;
  const netflix = other.getByRole("button", { name: /^netflix/i });
  await other.goto(upcoming);
  await expect(netflix).toHaveCount(1, { timeout: 30_000 });
  await expect(netflix).not.toHaveAccessibleName(/, pago/);

  // Undoing the import takes the transfer apart and the schedule with it.
  await page
    .getByRole("button", { name: "Desfazer importação", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Importação desfeita" }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText(
      "1 lançamento de outra conta voltou a ser receita ou despesa.",
    ),
  ).toBeVisible();
  await expect(monthly).toHaveCount(0);
  await other.goto(sent);
  await expect(
    other.getByRole("button", { name: /^pix enviado, despesa de /i }),
  ).toBeVisible({ timeout: 30_000 });
  await other.goto(upcoming);
  await expect(
    other.getByRole("searchbox").or(other.getByRole("textbox")).first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(netflix).toHaveCount(0);
});

test("desfaz o que sobrou e arquiva as contas criadas", async ({ page }) => {
  test.setTimeout(120_000);
  // Other specs expect no import left to undo.
  await page.goto("/importar");
  const undo = page.getByRole("button", {
    name: new RegExp(`^Desfazer importação em ${SOURCE},`),
  });
  await undo.click();
  await expect(undo).toHaveCount(0, { timeout: 30_000 });
  for (const [id, name] of [
    [source, SOURCE],
    [target, TARGET],
  ]) {
    await page.goto(`/contas/${id}`);
    await page.getByRole("button", { name: "Arquivar" }).click();
    const sheet = page.getByRole("dialog", { name: `Arquivar ${name}?` });
    await sheet.getByRole("button", { name: "Arquivar conta" }).click();
    await expect(toast(page, "Conta arquivada")).toBeVisible({
      timeout: 15_000,
    });
  }
});
