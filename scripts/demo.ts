// Local demo: recreates the embedded database (PGlite) with 13 months of
// realistic data for "Ana" (the persona of the mockups, the administrator),
// plus a regular account (Bruno), a pending invite (Carla) and an account from
// before the terms of use (Dani, who still has to accept them) for
// Administração, so the app can be explored right after `npm run demo`.
// Never runs against Neon.
//
//   npm run demo      → then npm run dev and sign in with the printed credentials
//   npm run demo -- --sem-dicas
//                     → the same, with the tip balloons off ("Não mostrar mais
//                       dicas"): what the e2e suite runs, so balloons never
//                       sit over the screens it drives
//
// Ana's account predates the history (and every novidade), so the demo shows
// the first-access tips and the novidades alike.
import { randomBytes } from "node:crypto";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvConfig } from "@next/env";
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/pglite/migrator";
import { uuidv7 } from "uuidv7";
import {
  addDays,
  addMonths,
  atDay,
  compare,
  dayOfWeek,
  iso,
  type LocalDate,
  monthEnd,
  parse,
  totalFromPrice,
  toYearMonth,
} from "../src/lib/finance";
import { ASSISTANT_CONSENT_VERSION } from "../src/lib/legal/assistant-consent";
import { LEGAL_VERSION } from "../src/lib/legal/version";
import { ASSISTANT_REMINDER_MESSAGES } from "../src/lib/notifications/assistant";
import { REMINDER_EVENTS } from "../src/lib/notifications/events";
import { unusualSpendingKey } from "../src/lib/notifications/schedule";
import { TIPS } from "../src/lib/tips";
import {
  closeDatabase,
  db,
  resolveDatabaseTarget,
} from "../src/server/db/client";
import {
  accessLinks,
  account,
  accountYield,
  assistantConsents,
  assistantReminders,
  auditLog,
  categories,
  featureFlagOverrides,
  finAccounts,
  goals,
  habitChecks,
  habits,
  impulseMarks,
  journalEntries,
  marketRates,
  moodEntries,
  notifications,
  personalGoalSteps,
  personalGoals,
  session,
  shareMembers,
  sleepEntries,
  transactions,
  user,
  userPin,
  userSettings,
  weeklyFocus,
} from "../src/server/db/schema";
import { ensureOwnerDefaults } from "../src/server/db/seed-defaults";
import { createAccount } from "../src/server/domain/accounts";
import { upsertBudget } from "../src/server/domain/budgets";
import { listInvoices, payInvoice } from "../src/server/domain/cards";
import { createCategory } from "../src/server/domain/categories";
import { setCategoryArchived } from "../src/server/domain/category-admin";
import { getUserContext } from "../src/server/domain/context";
import { setExpenseType } from "../src/server/domain/expense-type";
import { reminderDedupeKey } from "../src/server/domain/notifications";
import { loadUnusualSpending } from "../src/server/domain/reminders";
import { applySavingLimit } from "../src/server/domain/savings";
import {
  contribute,
  createBox,
  setMyPlan,
} from "../src/server/domain/sharing/boxes";
import { addSharedExpenses } from "../src/server/domain/sharing/expenses";
import {
  createGroup,
  getGroup,
  inviteToGroup,
  respondToInvite,
} from "../src/server/domain/sharing/groups";
import { settleUp } from "../src/server/domain/sharing/settlements";
import { ensureTag, setTagArchived } from "../src/server/domain/tags";
import { setTipsOff } from "../src/server/domain/tips";
import {
  createTransaction,
  createTransfer,
} from "../src/server/domain/transactions";
import {
  createFillUp,
  createRangeReading,
  createVehicle,
} from "../src/server/domain/vehicles";
import {
  ACCESS_LINK_TTL_MS,
  accessLinkUrl,
  createAccessToken,
} from "../src/server/security/access-token";
import { hashPin } from "../src/server/security/pin-hash";
import { condominioDate, journalDemoDays, weekDemoStarts } from "./demo-dates";

const ENV_FILE = ".env.local";
const DEMO_EMAIL = "demo@meu-finan.local";
const DEMO_PASSWORD = "meu-finan-demo";
const BRUNO_EMAIL = "bruno@meu-finan.local";
const BRUNO_PASSWORD = "meu-finan-bruno";
const DANI_EMAIL = "dani@meu-finan.local";
const DANI_PASSWORD = "meu-finan-dani";
// An account with the idle lock (bloqueio_inatividade) turned on: only
// e2e/bloqueio-inatividade.spec.ts signs in with it, so its short lock never
// reaches another spec.
const LIA_EMAIL = "lia@meu-finan.local";
const LIA_PASSWORD = "meu-finan-lia";
/** Lia's unlock PIN (e2e/demo.ts has the same). */
const LIA_PIN = "731946";
// The Assistente's flag without its consent: /assistente/autorizar on the
// first visit (e2e/assistente-consentimento.spec.ts).
const RAFA_EMAIL = "rafa@meu-finan.local";
const RAFA_PASSWORD = "meu-finan-rafa";
// The Assistente's flag and a consent to the text of 2026-12-06 (before the
// marks of "Quando você gasta"): the screen of the changed authorization
// (e2e/assistente-gatilhos.spec.ts). No finances.
const TEO_EMAIL = "teo@meu-finan.local";
const TEO_PASSWORD = "meu-finan-teo";

/** Creates .env.local with fresh local secrets the first time. */
function ensureEnvFile(): boolean {
  if (existsSync(ENV_FILE)) return false;
  const secret = () => randomBytes(32).toString("base64url");
  writeFileSync(
    ENV_FILE,
    [
      "# Gerado por npm run demo para o desenvolvimento local (não vai para o git).",
      "# Sem DATABASE_URL o app usa o Postgres embutido em .data/pglite.",
      `BETTER_AUTH_SECRET="${secret()}"`,
      'BETTER_AUTH_URL="http://localhost:3000"',
      `OWNER_EMAIL="${DEMO_EMAIL}"`,
      `SETUP_TOKEN="${secret()}"`,
      `CRON_SECRET="${secret()}"`,
      "",
    ].join("\n"),
  );
  return true;
}

/** Deterministic pseudo-random amounts (mulberry32), so every demo is the same. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function main(): Promise<void> {
  const created = ensureEnvFile();
  loadEnvConfig(process.cwd(), true);
  const target = resolveDatabaseTarget();
  if (target.kind !== "pglite" || !target.dir) {
    throw new Error(
      "O demo só roda no banco local (PGlite). Remova DATABASE_URL do .env.local para usá-lo.",
    );
  }
  const ownerEmail = (process.env.OWNER_EMAIL ?? DEMO_EMAIL)
    .trim()
    .toLowerCase();

  rmSync(resolve(target.dir), { recursive: true, force: true });
  await migrate(db as never, { migrationsFolder: resolve("drizzle") });

  // Owner (as /primeiro-acesso would create it: the administrator) -----------
  const userId = randomBytes(16).toString("hex");
  // The account dates from the start of the history (13 months ago).
  const since = new Date(Date.now() - 395 * 24 * 60 * 60 * 1000);
  await db.insert(user).values({
    id: userId,
    name: "Ana",
    email: ownerEmail,
    emailVerified: true,
    role: "admin",
    createdAt: since,
    updatedAt: since,
    legalVersion: LEGAL_VERSION,
    legalAcceptedAt: new Date(),
  });
  await db.insert(account).values({
    id: randomBytes(16).toString("hex"),
    accountId: userId,
    providerId: "credential",
    userId,
    password: await hashPassword(DEMO_PASSWORD),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await ensureOwnerDefaults(userId);
  await db
    .update(userSettings)
    .set({ onboardingDoneAt: new Date() })
    .where(eq(userSettings.userId, userId));
  const ctx = await getUserContext(userId);

  const categoryIds = new Map(
    (
      await db
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(eq(categories.userId, userId))
    ).map((row) => [row.name, row.id]),
  );
  const cat = (name: string) => {
    const id = categoryIds.get(name);
    if (!id) throw new Error(`Categoria padrão ausente: ${name}`);
    return id;
  };
  // Subcategories of Mercado: Feira (the Hortifruti entries) and Padaria
  // (archived once the history is in, so the statement shows how an
  // archived subcategory still counts under its parent).
  for (const [name, icon] of [
    ["Feira", "sprout"],
    ["Padaria", "store"],
  ] as const) {
    categoryIds.set(
      name,
      await createCategory(userId, {
        kind: "expense",
        name,
        icon,
        color: "cat-2",
        parentId: cat("Mercado"),
      }),
    );
  }

  // Accounts -------------------------------------------------------------------
  const today = ctx.today;
  const start = atDay(
    addMonths(toYearMonth(today), -12).year,
    addMonths(toYearMonth(today), -12).month,
    1,
  );
  // The account dates from the start of the history, or from before the
  // first novidade if that is earlier: novidades reach only older accounts.
  const firstNews = TIPS.filter((tip) => tip.kind === "novidade")
    .map((tip) => iso(addDays(parse(tip.since), -1)))
    .sort()[0];
  const createdOn =
    firstNews && firstNews < iso(start) ? firstNews : iso(start);
  await db
    .update(user)
    .set({ createdAt: new Date(`${createdOn}T12:00:00-03:00`) })
    .where(eq(user.id, userId));

  const checking = await createAccount(userId, {
    name: "Conta principal",
    type: "checking",
    initialBalanceCents: 350_000,
    color: "cat-1",
  });
  const reserve = await createAccount(userId, {
    name: "Reserva",
    type: "investment",
    initialBalanceCents: 150_000,
    color: "cat-3",
  });
  await db.insert(accountYield).values({
    accountId: reserve,
    index: "cdi",
    pctOfIndex: "1.0200",
    taxMode: "regressive",
  });
  const wallet = await createAccount(userId, {
    name: "Carteira",
    type: "cash",
    initialBalanceCents: 15_000,
    color: "cat-4",
  });
  // A vale-refeição: out of the total and the net worth, its own line in
  // Quanto dá para gastar por dia.
  await createAccount(userId, {
    name: "Vale-refeição",
    type: "benefit",
    initialBalanceCents: 48_000,
    color: "cat-5",
    includeInNetWorth: false,
  });
  const card = await createAccount(userId, {
    name: "Cartão Principal",
    type: "credit_card",
    initialBalanceCents: 0,
    color: "cat-7",
    // The checking account pays the invoice (it opens there in "Pagar fatura").
    card: {
      limitCents: 550_000,
      closingDay: 17,
      dueDay: 25,
      paymentAccountId: checking,
    },
  });

  // History ----------------------------------------------------------------------
  const expense = (
    description: string,
    category: string,
    amountCents: number,
    date: LocalDate,
    accountId = checking,
    extra: Partial<Parameters<typeof createTransaction>[1]> = {},
  ) =>
    compare(date, start) >= 0
      ? createTransaction(ctx, {
          kind: "expense",
          amountCents,
          accountId,
          categoryId: cat(category),
          description,
          occurredOn: iso(date),
          ...extra,
        })
      : Promise.resolve({ ids: [] });
  const income = (
    description: string,
    category: string,
    amountCents: number,
    date: LocalDate,
    accountId = checking,
  ) =>
    createTransaction(ctx, {
      kind: "income",
      amountCents,
      accountId,
      categoryId: cat(category),
      description,
      occurredOn: iso(date),
    });

  // Fixed monthly bills as real recurrences, started 12 months ago.
  await expense(
    "Aluguel",
    "Moradia",
    210_000,
    atDay(start.year, start.month, 15),
    checking,
    {
      recurrence: { freq: "monthly" },
    },
  );
  await expense(
    "Internet",
    "Contas da casa",
    11_990,
    atDay(start.year, start.month, 20),
    checking,
    {
      recurrence: { freq: "monthly" },
    },
  );
  await expense(
    "Curso de inglês",
    "Educação",
    45_000,
    atDay(start.year, start.month, 10),
    checking,
    { recurrence: { freq: "monthly" } },
  );
  await expense(
    "Academia",
    "Saúde",
    11_990,
    atDay(start.year, start.month, 5),
    card,
    { recurrence: { freq: "monthly" } },
  );
  await expense(
    "Streaming",
    "Assinaturas",
    4_490,
    atDay(start.year, start.month, 16),
    card,
    {
      recurrence: { freq: "monthly" },
    },
  );

  const next = random(2026);
  const between = (min: number, max: number) =>
    Math.round((min + (max - min) * next()) / 10) * 10;

  for (let k = 0; k <= 12; k++) {
    const month = addMonths(toYearMonth(start), k);
    const day = (d: number) => atDay(month.year, month.month, d);
    const due = (d: LocalDate) => compare(d, today) <= 0;
    const add = async (date: LocalDate, task: () => Promise<unknown>) => {
      if (due(date)) await task();
    };

    await add(day(1), () =>
      income(
        "Rendimentos da reserva",
        "Rendimentos",
        between(14_000, 18_000),
        day(1),
        reserve,
      ),
    );
    await add(day(7), () => income("Salário", "Salário", 720_000, day(7)));
    await add(day(1), () =>
      createTransfer(ctx, {
        fromAccountId: checking,
        toAccountId: wallet,
        amountCents: 3_000,
        occurredOn: iso(day(1)),
        description: "Saque",
      }),
    );
    await add(day(8), () =>
      createTransfer(ctx, {
        fromAccountId: checking,
        toAccountId: reserve,
        amountCents: 120_000,
        occurredOn: iso(day(8)),
      }),
    );
    if (k % 3 === 2)
      await add(day(28), () =>
        income("Freelance", "Freelance", 65_000, day(28)),
      );
    if (month.month === 12)
      await add(day(18), () =>
        income("13º salário", "Salário", 720_000, day(18)),
      );

    // Energia: typed by hand, a different amount every month, and marked as
    // fixed by its name below.
    await add(day(12), () =>
      expense("Energia", "Contas da casa", between(14_000, 24_000), day(12)),
    );
    await add(day(2), () =>
      expense("Supermercado", "Mercado", between(26_000, 32_000), day(2)),
    );
    await add(day(9), () =>
      expense("Hortifruti", "Feira", between(7_000, 11_000), day(9)),
    );
    await add(day(16), () =>
      expense("Supermercado", "Mercado", between(18_000, 26_000), day(16)),
    );
    await add(day(24), () =>
      expense("Atacado", "Mercado", between(9_000, 20_000), day(24)),
    );
    const isCurrentMonth = k === 12;
    if (!isCurrentMonth)
      await add(day(5), () =>
        expense(
          "Posto de combustível",
          "Transporte",
          between(14_000, 18_000),
          day(5),
          card,
        ),
      );
    for (const d of [3, 11, 19, 27]) {
      await add(day(d), () =>
        expense(
          "Corrida por app",
          "Transporte",
          between(1_800, 3_800),
          day(d),
          card,
        ),
      );
    }
    for (const d of [4, 11, 18, 25]) {
      const name = d === 18 ? "Delivery" : "Restaurante";
      await add(day(d), () =>
        expense(name, "Restaurantes", between(4_500, 14_000), day(d), card),
      );
    }
    await add(day(6), () =>
      expense("Farmácia", "Saúde", between(2_500, 7_000), day(6), card),
    );
    await add(day(12), () =>
      expense("Pet shop", "Pets", between(9_000, 16_000), day(12), card),
    );
    await add(day(22), () =>
      expense(
        "Salão",
        "Cuidados pessoais",
        between(6_000, 9_000),
        day(22),
        card,
      ),
    );
    await add(day(10), () =>
      expense("Cinema", "Lazer", between(6_000, 12_000), day(10)),
    );
    await add(day(21), () =>
      expense("Padaria", "Padaria", between(1_500, 4_000), day(21), wallet),
    );
    if (month.month === 7) {
      await add(day(14), () =>
        expense("Passagens e hotel", "Viagem", 495_000, day(14), card, {
          installments: 5,
        }),
      );
    }
    if (month.month === 12)
      await add(day(20), () =>
        expense(
          "Presentes de Natal",
          "Presentes e doações",
          62_000,
          day(20),
          card,
        ),
      );
    if (month.month === 1)
      await add(day(15), () =>
        expense("IPVA", "Impostos e taxas", 128_000, day(15)),
      );
    if (k % 4 === 1)
      await add(day(13), () =>
        expense("Roupas", "Compras", between(15_000, 35_000), day(13), card),
      );
  }

  // Tênis em 6x, comprado há ~40 dias.
  const purchase = addDays(today, -41);
  await expense("Tênis de corrida", "Compras", 59_988, purchase, card, {
    installments: 6,
  });

  // Etiquetas: a trip last month across categories (and its monthly travel
  // insurance), a work lunch and an archived tag still on an old entry.
  const viagem = await ensureTag(userId, "viagem");
  const trabalho = await ensureTag(userId, "trabalho");
  const antiga = await ensureTag(userId, "antiga");
  const lastMonth = addMonths(toYearMonth(today), -1);
  const lastMonthDay = (d: number) => atDay(lastMonth.year, lastMonth.month, d);
  const trip = { tagIds: [viagem.id] };
  await expense(
    "Restaurante na praia",
    "Restaurantes",
    18_900,
    lastMonthDay(12),
    card,
    trip,
  );
  await expense(
    "Transfer do aeroporto",
    "Transporte",
    9_500,
    lastMonthDay(12),
    card,
    trip,
  );
  await expense(
    "Passeio de barco",
    "Lazer",
    24_000,
    lastMonthDay(13),
    card,
    trip,
  );
  await expense("Pousada", "Viagem", 86_000, lastMonthDay(14), card, trip);
  await expense("Seguro viagem", "Viagem", 3_990, lastMonthDay(10), checking, {
    ...trip,
    recurrence: { freq: "monthly" },
  });
  await expense(
    "Almoço com cliente",
    "Restaurantes",
    12_400,
    lastMonthDay(20),
    card,
    {
      tagIds: [trabalho.id],
    },
  );
  const twoMonthsAgo = addMonths(toYearMonth(today), -2);
  await expense(
    "Livro",
    "Educação",
    6_990,
    atDay(twoMonthsAgo.year, twoMonthsAgo.month, 8),
    checking,
    { tagIds: [antiga.id] },
  );
  await setTagArchived(userId, antiga.id, true);

  // A bill due next Saturday (1 to 7 days ahead): the non-business day note
  // of the Início, the Extrato and the detail (the flag is on for Ana).
  // (condominioDate: e2e/demo.ts finds the Extrato month of it again.)
  await expense("Condomínio", "Moradia", 68_000, condominioDate(today));

  // Card invoices paid on their due date (the current one stays open).
  for (const invoice of await listInvoices(ctx, card)) {
    if (invoice.dueDate <= ctx.todayIso && invoice.outstandingCents > 0) {
      await payInvoice(ctx, {
        invoiceId: invoice.id,
        fromAccountId: checking,
        amountCents: invoice.outstandingCents,
        occurredOn: invoice.dueDate,
      });
    }
  }
  // A freelance payment still to come this month.
  const endOfMonth = monthEnd(toYearMonth(today));
  const freelanceDay = addDays(today, 10);
  if (compare(freelanceDay, endOfMonth) <= 0) {
    await income("Freelance", "Freelance", 65_000, freelanceDay);
  }

  // A bonus on the last day of the previous month: its leftover is well above
  // what the demo (and the caixinha specs) move to caixinhas, so "Guardar a
  // sobra" of the Fechamento always has something left to offer.
  await income(
    "Bônus",
    "Salário",
    500_000,
    addDays(atDay(today.year, today.month, 1), -1),
  );

  await setCategoryArchived(userId, cat("Padaria"), true);

  // Budgets for this month and the previous one ---------------------------------
  const budgets: [string, number][] = [
    ["Moradia", 210_000],
    ["Mercado", 90_000],
    ["Restaurantes", 40_000],
    ["Transporte", 45_000],
    ["Lazer", 35_000],
    ["Saúde", 30_000],
  ];
  for (const offset of [-1, 0]) {
    const month = addMonths(toYearMonth(today), offset);
    const label = `${month.year}-${String(month.month).padStart(2, "0")}`;
    for (const [name, cents] of budgets) {
      await upsertBudget(ctx, {
        categoryId: cat(name),
        month: label,
        amountCents: cents,
      });
    }
  }

  // Goals -------------------------------------------------------------------------
  const inMonths = (count: number) => {
    const month = addMonths(toYearMonth(today), count);
    return iso(monthEnd(month));
  };
  await db.insert(goals).values([
    {
      userId,
      name: "Reserva de emergência",
      icon: "shield-check",
      color: "cat-3",
      targetCents: 3_000_000,
      targetDate: null,
      accountId: reserve,
      initialCents: 0,
      monthlyPlanCents: 100_000,
      expectedRate: { index: "cdi", pct: 1.02 },
      // Ana's emergency reserve: six months of what her month costs.
      reserveMonths: 6,
    },
    {
      userId,
      name: "Viagem ao Japão",
      icon: "plane",
      color: "cat-1",
      targetCents: 2_500_000,
      targetDate: inMonths(14),
      accountId: null,
      initialCents: 950_000,
      monthlyPlanCents: 80_000,
      expectedRate: { index: "cdi", pct: 1 },
    },
    {
      userId,
      name: "Troca do carro",
      icon: "car",
      color: "cat-4",
      targetCents: 4_000_000,
      targetDate: inMonths(38),
      accountId: null,
      initialCents: 420_000,
      monthlyPlanCents: 90_000,
      expectedRate: { index: "ipca", spread: 0.06 },
    },
  ]);
  // The financial side of Ana's "Fazer o curso de inglês" (a personal goal).
  const [courseGoal] = await db
    .insert(goals)
    .values({
      userId,
      name: "Curso de inglês",
      icon: "graduation-cap",
      color: "cat-7",
      targetCents: 300_000,
      targetDate: inMonths(8),
      accountId: null,
      initialCents: 120_000,
      monthlyPlanCents: 22_500,
      expectedRate: null,
    })
    .returning({ id: goals.id });

  // Economizar (doc 02 §6.22) -----------------------------------------------------
  // "Todos com o nome Energia" are fixed.
  const [energy] = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.description, "Energia"),
      ),
    )
    .limit(1);
  if (energy) {
    await setExpenseType(ctx, energy.id, { type: "fixed", scope: "name" });
  }
  // Last month's trip leaves Restaurantes and Lazer well over Ana's average:
  // two clear opportunities. Lazer already has its limit applied, to this
  // month (after the 10th the app would aim at the next one, so it is applied
  // as of the 10th); Restaurantes stays to be tried.
  const applyDay = atDay(today.year, today.month, Math.min(today.day, 10));
  await applySavingLimit(
    { ...ctx, today: applyDay, todayIso: iso(applyDay) },
    { categoryId: cat("Lazer"), limitCents: 20_000 },
  );

  // Market rates (as the daily cron would sync them) ------------------------------
  const rates = [];
  for (let k = 0; k < 12; k++) {
    const month = addMonths(toYearMonth(today), -k - 1);
    rates.push({
      index: "ipca" as const,
      refDate: iso(atDay(month.year, month.month, 1)),
      value: "0.36700000",
    });
  }
  rates.push({
    index: "cdi" as const,
    refDate: ctx.todayIso,
    value: "13.65000000",
  });
  rates.push({
    index: "selic" as const,
    refDate: ctx.todayIso,
    value: "13.75000000",
  });
  await db.insert(marketRates).values(rates).onConflictDoNothing();

  const origin = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000")
    .origin;
  const inviteUrl = await seedPeople({ id: userId, name: "Ana" }, origin);
  // Ana authorized the current text of the Assistente (LGPD art. 11, I).
  await db.insert(assistantConsents).values({
    userId,
    version: ASSISTANT_CONSENT_VERSION,
    grantedAt: new Date(),
  });
  // Her Assistente's notices: the weekly review, the mood at 14h and the
  // Diário at 21h; not the habits.
  await db.insert(assistantReminders).values({
    userId,
    weeklyReview: true,
    mood: true,
    moodHour: 14,
    habits: false,
    journal: true,
    journalHour: 21,
  });
  await seedMood(ctx);
  await seedSleep(ctx);
  await seedImpulse(ctx, {
    accounts: [card, checking],
    categoryId: cat("Restaurantes"),
  });
  await seedHabits(ctx);
  await seedPersonalGoals(ctx, { courseGoalId: courseGoal.id });
  await seedJournal(ctx);
  await seedWeeklyFocus(ctx);
  await seedVehicles(ctx, { card, categoryId: cat("Transporte") });

  // Tips -----------------------------------------------------------------------
  // Off for every account of the demo (and the pending invite) with --sem-dicas.
  const tipsOff = process.argv.includes("--sem-dicas");
  if (tipsOff) {
    const people = await db.select({ id: user.id }).from(user);
    for (const person of people) await setTipsOff(person.id, true);
  }

  await closeDatabase();

  console.log("");
  console.log("Demo pronta! Agora rode: npm run dev");
  console.log(`  Endereço: ${origin}`);
  console.log(
    tipsOff
      ? "  Dicas:    desligadas (religue em Ajustes › Preferências)"
      : "  Dicas:    ligadas, como num primeiro acesso",
  );
  console.log("");
  console.log("  Ana · administradora");
  console.log(`    E-mail: ${ownerEmail}`);
  console.log(`    Senha:  ${DEMO_PASSWORD}`);
  console.log("  Bruno · usuário comum, com as próprias finanças");
  console.log(`    E-mail: ${BRUNO_EMAIL}`);
  console.log(`    Senha:  ${BRUNO_PASSWORD}`);
  console.log("  Dani · usuária comum, ainda sem aceitar os termos de uso");
  console.log(`    E-mail: ${DANI_EMAIL}`);
  console.log(`    Senha:  ${DANI_PASSWORD}`);
  console.log(
    `  Lia · usuária comum com o bloqueio por inatividade ligado e PIN ${LIA_PIN}`,
  );
  console.log(`    E-mail: ${LIA_EMAIL}`);
  console.log(`    Senha:  ${LIA_PASSWORD}`);
  console.log(
    "  Rafa · usuária comum com o Assistente (ainda sem autorizá-lo) e as notificações",
  );
  console.log(`    E-mail: ${RAFA_EMAIL}`);
  console.log(`    Senha:  ${RAFA_PASSWORD}`);
  console.log(
    "  Teo · usuário comum com o Assistente e a autorização de um texto anterior",
  );
  console.log(`    E-mail: ${TEO_EMAIL}`);
  console.log(`    Senha:  ${TEO_PASSWORD}`);
  console.log("  Carla · convite pendente (vale 72 horas, uma vez só)");
  console.log(`    ${inviteUrl}`);
  if (created) {
    console.log("");
    console.log(`  (${ENV_FILE} criado com segredos locais novos)`);
  }
  console.log("");
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * What the bell lists for Ana: today's "Contas a vencer" (unread, naming the
 * pending Condomínio, so "Marcar como pago" shows), the Assistente's weekly
 * review of the last Saturday (unread), yesterday's weekly summary (read), a
 * monthly summary from 10 days ago (read) and a dismissed notice (kept in the
 * table, off the list).
 */
async function seedNotifications(
  userId: string,
  ago: (days: number, hours?: number) => Date,
): Promise<void> {
  const ctx = await getUserContext(userId);
  const [bill] = await db
    .select({ id: transactions.id, dueOn: transactions.occurredOn })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.description, "Condomínio"),
        eq(transactions.status, "pending"),
      ),
    )
    .limit(1);
  const [market] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.userId, userId), eq(categories.name, "Mercado")))
    .limit(1);
  // What the reminders job would flag today is already announced by the demo's
  // notice, so running the job does not add a second one.
  const unusual = await loadUnusualSpending(ctx);
  const day = (offset: number) => iso(addDays(ctx.today, offset));
  const rows: (typeof notifications.$inferInsert)[] = [];
  if (bill) {
    rows.push({
      userId,
      type: "bills_due",
      dedupeKey: `bills_due:${ctx.todayIso}`,
      payload: {
        type: "bills_due",
        date: ctx.todayIso,
        title: "Condomínio vence em dia não útil",
        body: "Condomínio (R$ 680,00): o pagamento costuma passar para segunda.",
        url: "/extrato?status=pendente",
        itemKeys: [`t:${bill.id}:${bill.dueOn}`],
        amounts: true,
      },
      createdAt: ago(0),
    });
  }
  // The Assistente's weekly review of the last Saturday (today, on one).
  const sinceSaturday = (dayOfWeek(ctx.today) + 1) % 7;
  const saturday = day(-sinceSaturday);
  rows.push({
    userId,
    type: "assistant_weekly_review",
    dedupeKey: reminderDedupeKey("assistant_weekly_review", saturday),
    payload: {
      type: "assistant_weekly_review",
      date: saturday,
      ...ASSISTANT_REMINDER_MESSAGES.assistant_weekly_review,
      url: "/assistente/semana",
      amounts: false,
    },
    createdAt: new Date(
      Math.min(Date.now(), Date.parse(`${saturday}T17:00:00-03:00`)),
    ),
  });
  rows.push(
    {
      userId,
      type: "weekly_summary",
      dedupeKey: `weekly_summary:${day(-1)}`,
      payload: {
        type: "weekly_summary",
        date: day(-1),
        title: "Sua semana",
        body: "Você gastou 8% menos que na semana anterior.",
        url: "/relatorios/calendario",
        amounts: false,
      },
      readAt: ago(1),
      createdAt: ago(1),
    },
    {
      userId,
      type: "unusual_spending",
      dedupeKey: `unusual_spending:${day(-2)}`,
      payload: {
        type: "unusual_spending",
        date: day(-2),
        title: "Mercado está 42% acima da média",
        body: "Comparado aos 3 meses anteriores no mesmo ponto do mês. Toque para ver os lançamentos.",
        url: market
          ? `/extrato?categoria=${market.id}&tipo=despesa`
          : "/extrato?tipo=despesa",
        itemKeys: unusual.items.map((item) =>
          unusualSpendingKey(item.categoryId, unusual.month),
        ),
        amounts: false,
      },
      readAt: ago(2),
      createdAt: ago(2),
    },
    {
      userId,
      type: "monthly_summary",
      dedupeKey: `monthly_summary:${day(-10)}`,
      payload: {
        type: "monthly_summary",
        date: day(-10),
        title: "Resumo do mês",
        body: "O mês fechou com sobra de R$ 1.240,00.",
        url: "/relatorios/visao-geral",
        amounts: true,
      },
      readAt: ago(10),
      createdAt: ago(10),
    },
    {
      userId,
      type: "daily_summary",
      dedupeKey: `daily_summary:${day(-3)}`,
      payload: {
        type: "daily_summary",
        date: day(-3),
        title: "Resumo do dia",
        body: "Tudo em dia por aqui.",
        url: "/inicio",
        amounts: false,
      },
      readAt: ago(3),
      dismissedAt: ago(3),
      createdAt: ago(3),
    },
  );
  // The suite runs the reminders job (Rotina diária) as Ana, and what it sends
  // lands in her bell: on the eve of a weekend a "vence no fim de semana"
  // notice, on Mondays the weekly summary, on the first day of the period the
  // monthly one. Today's notice of every event is already there, read and
  // dismissed (invisible in the list; the dedupe key keeps the job out), so
  // the bell's count does not depend on the day the suite runs. The bills_due
  // of today is the demo's visible one.
  const given = new Set(rows.map((row) => row.dedupeKey));
  for (const event of REMINDER_EVENTS) {
    const dedupeKey = reminderDedupeKey(event, ctx.todayIso);
    if (given.has(dedupeKey)) continue;
    rows.push({
      userId,
      type: event,
      dedupeKey,
      payload: {
        type: event,
        date: ctx.todayIso,
        title: "Aviso já dado",
        body: "Aviso já dado.",
        url: "/inicio",
        itemKeys: [],
        amounts: false,
      },
      readAt: ago(0),
      dismissedAt: ago(0),
      createdAt: ago(0),
    });
  }
  await db.insert(notifications).values(rows);
}

/**
 * Moods of the Assistente for Ana (doc 02 §6.21), none for today (so the
 * Início shows the check-in): about 60 of the last 75 days. Shaped so the
 * patterns have something to show with the ledger above: good days around
 * income (the 1st, the salary on the 7th, the freelance on the 28th, and the
 * 2 days after each), bad days on the restaurant days (4, 11, 18 and 25).
 */
async function seedMood(ctx: Awaited<ReturnType<typeof getUserContext>>) {
  const notes = new Map([
    [3, "Reunião difícil no trabalho"],
    [10, "Caminhada no parque"],
    [19, "Dormi mal"],
  ]);
  const good = new Set([1, 2, 3, 7, 8, 9, 28, 29, 30]);
  const bad = new Set([4, 11, 18, 25]);
  const rest = [3, 4, 3, 2, 3];
  const rows = [];
  for (let offset = 1; offset <= 75; offset++) {
    const date = addDays(ctx.today, -offset);
    const special = good.has(date.day) || bad.has(date.day);
    if (!special && offset % 6 === 5) continue;
    const level = good.has(date.day)
      ? offset % 2 === 0
        ? 5
        : 4
      : bad.has(date.day)
        ? offset % 3 === 0
          ? 1
          : 2
        : rest[offset % rest.length];
    rows.push({
      userId: ctx.userId,
      day: iso(date),
      level,
      note: notes.get(offset) ?? null,
    });
  }
  await db.insert(moodEntries).values(rows);
}

/**
 * Sleep and energy of the Assistente for Ana, none for today (so the Início
 * asks about the night): about 60 of the last 75 nights, shaped with the
 * moods and the ledger above so the patterns have something to show. Short
 * nights (5h–5h30, slept badly, low energy) on the restaurant days (4, 11, 18
 * and 25) and the day before them; long ones (7h30–8h, slept well, high
 * energy) on the good days; the rest 6h30–7h, so-so.
 */
async function seedSleep(ctx: Awaited<ReturnType<typeof getUserContext>>) {
  const good = new Set([1, 2, 3, 7, 8, 9, 28, 29, 30]);
  const short = new Set([3, 4, 10, 11, 17, 18, 24, 25]);
  const rows = [];
  for (let offset = 1; offset <= 75; offset++) {
    const date = addDays(ctx.today, -offset);
    const isGood = good.has(date.day);
    const isShort = short.has(date.day) && !isGood;
    if (!isGood && !isShort && offset % 5 === 2) continue;
    const [sleepMinutes, sleepQuality, energy] = isShort
      ? [
          offset % 2 === 0 ? 300 : 330,
          offset % 3 === 0 ? 1 : 2,
          1 + (offset % 2),
        ]
      : isGood
        ? [
            offset % 2 === 0 ? 480 : 450,
            4 + (offset % 2),
            4 + ((offset + 1) % 2),
          ]
        : [offset % 3 === 0 ? 420 : 390, 3, 3];
    rows.push({
      userId: ctx.userId,
      day: iso(date),
      sleepMinutes,
      sleepQuality,
      energy,
    });
  }
  await db.insert(sleepEntries).values(rows);
}

/**
 * Small expenses late at night for Ana's "Quando você gasta": entered one by
 * one at night (their created_at moved to 22h–23h50 of their own day, the
 * only expenses of the demo with a time of their own), on her bad-mood days
 * (4, 11, 18, 25) and low-energy days (10, 24) of the last 75, plus 3 nights
 * of this week and 1 of the last (the weekly review's highlight). Four of
 * them are streaks (3 within 1h30). One expense marked "Foi impulso", one
 * "Não foi" (on a night that still counts).
 */
async function seedImpulse(
  ctx: Awaited<ReturnType<typeof getUserContext>>,
  { accounts, categoryId }: { accounts: string[]; categoryId: string },
) {
  const { current, previous } = weekDemoStarts(ctx.today);
  const thisWeek: string[] = [];
  for (let day = parse(current); compare(day, ctx.today) < 0; ) {
    thisWeek.push(iso(day));
    day = addDays(day, 1);
  }
  const lastWeekNight = iso(addDays(parse(previous), 2));
  const older: string[] = [];
  for (let offset = 14; offset <= 75; offset++) {
    const date = addDays(ctx.today, -offset);
    if (iso(date) >= previous) continue;
    if ([4, 10, 11, 18, 24, 25].includes(date.day)) older.push(iso(date));
  }
  const nights = [...older.reverse(), lastWeekNight, ...thisWeek.slice(-3)];
  const streaks = new Set([
    older[1],
    older[Math.floor(older.length / 2)],
    older[older.length - 2],
    thisWeek.at(-1),
  ]);
  const descriptions = ["Delivery", "Lanche", "Doces", "Açaí"];
  const times = ["22:10", "22:50", "23:40"];
  const ids: string[][] = [];
  let n = 0;
  for (const night of nights) {
    const count = streaks.has(night)
      ? 3
      : night === lastWeekNight
        ? 1
        : 1 + (n % 2);
    const created: string[] = [];
    for (let i = 0; i < count; i++) {
      n += 1;
      const {
        ids: [id],
      } = await createTransaction(ctx, {
        kind: "expense",
        amountCents: 1_800 + ((n * 700) % 2_700),
        accountId: accounts[n % accounts.length] as string,
        categoryId,
        description: descriptions[n % descriptions.length] as string,
        occurredOn: night,
      });
      const time = count === 1 ? "23:20" : (times[i] as string);
      await db
        .update(transactions)
        .set({ createdAt: new Date(`${night}T${time}:00-03:00`) })
        .where(eq(transactions.id, id as string));
      created.push(id as string);
    }
    ids.push(created);
  }
  const latest = ids.at(-1)?.[0];
  const twoOfThisWeek = ids.slice(-3).find((list) => list.length >= 2)?.[1];
  const marks = [
    ...(latest ? [{ transactionId: latest, impulse: true }] : []),
    ...(twoOfThisWeek
      ? [{ transactionId: twoOfThisWeek, impulse: false }]
      : []),
  ];
  if (marks.length > 0) {
    await db
      .insert(impulseMarks)
      .values(marks.map((mark) => ({ userId: ctx.userId, ...mark })));
  }
}

/**
 * Habits of the Assistente for Ana, started 40 days ago: "Beber água" every
 * day (done today), "Treinar" 3 times a week on her good days (not today, the
 * week still open), "Ler" on weekdays (pending today on a weekday) and an
 * archived "Meditar antigo" with a few marks.
 */
async function seedHabits(ctx: Awaited<ReturnType<typeof getUserContext>>) {
  const startsOn = iso(addDays(ctx.today, -40));
  const moods = await db
    .select({ day: moodEntries.day, level: moodEntries.level })
    .from(moodEntries)
    .where(eq(moodEntries.userId, ctx.userId));
  const goodDays = new Set(
    moods.filter((mood) => mood.level >= 4).map((mood) => mood.day),
  );
  const created = await db
    .insert(habits)
    .values(
      [
        {
          name: "Beber água",
          icon: "droplet",
          color: "cat-1" as const,
          frequency: "daily" as const,
          weekdays: null,
          timesPerWeek: null,
          sortOrder: 0,
          archivedAt: null,
          // The habit with a reminder of its own (habit-times.ts).
          reminderHour: 20,
        },
        {
          name: "Treinar",
          icon: "dumbbell",
          color: "cat-6" as const,
          frequency: "weekly" as const,
          weekdays: null,
          timesPerWeek: 3,
          sortOrder: 1,
          archivedAt: null,
        },
        {
          name: "Ler",
          icon: "book-open",
          color: "cat-7" as const,
          frequency: "weekdays" as const,
          weekdays: 0b0111110,
          timesPerWeek: null,
          sortOrder: 2,
          archivedAt: null,
        },
        {
          name: "Meditar antigo",
          icon: "wind",
          color: "cat-3" as const,
          frequency: "daily" as const,
          weekdays: null,
          timesPerWeek: null,
          sortOrder: 3,
          archivedAt: addDays(ctx.today, -15),
        },
      ].map(({ archivedAt, ...habit }) => ({
        ...habit,
        userId: ctx.userId,
        startsOn,
        archivedAt: archivedAt
          ? new Date(`${iso(archivedAt)}T12:00:00Z`)
          : null,
      })),
    )
    .returning({ id: habits.id, name: habits.name });
  const idOf = (name: string) =>
    created.find((habit) => habit.name === name)?.id ?? "";
  const checks: { userId: string; habitId: string; day: string }[] = [];
  const mark = (name: string, offset: number) =>
    checks.push({
      userId: ctx.userId,
      habitId: idOf(name),
      day: iso(addDays(ctx.today, -offset)),
    });
  const mondayOffset = (dayOfWeek(ctx.today) + 6) % 7;
  const weekMarks = new Map<number, number>();
  for (let offset = 0; offset <= 40; offset++) {
    const date = addDays(ctx.today, -offset);
    // About 6 of every 7 days, today and yesterday included (the Diário's
    // context shows it); the other days of this week stay open, so the weekly
    // review has no "habits_most" highlight and leaves a place for the late
    // nights of seedImpulse.
    if (offset % 7 !== 3 && (offset <= 1 || offset > mondayOffset)) {
      mark("Beber água", offset);
    }
    // Treinar: up to 3 good days a week; at most 1 so far this week.
    const week = Math.floor((offset - mondayOffset + 6) / 7);
    const done = weekMarks.get(week) ?? 0;
    const limit = offset <= mondayOffset ? 1 : 3;
    if (offset > 0 && done < limit && goodDays.has(iso(date))) {
      mark("Treinar", offset);
      weekMarks.set(week, done + 1);
    }
    // Ler: the last weekdays in a row, a few gaps before.
    const weekday = dayOfWeek(date);
    if (
      offset > 0 &&
      weekday >= 1 &&
      weekday <= 5 &&
      (offset < 9 || offset % 4 !== 0)
    ) {
      mark("Ler", offset);
    }
    if (offset >= 20 && offset <= 30 && offset % 2 === 0) {
      mark("Meditar antigo", offset);
    }
  }
  await db.insert(habitChecks).values(checks);
}

/**
 * Personal goals of the Assistente for Ana, started 30 days ago: a
 * certification due in 10 days and behind its pace, the English course
 * linked to her financial goal, a book with every step done (ready for
 * "Concluir meta"), a run done 12 days ago and archived photos. Inserted with
 * `db` outside any transaction, as the habits.
 */
async function seedPersonalGoals(
  ctx: Awaited<ReturnType<typeof getUserContext>>,
  { courseGoalId }: { courseGoalId: string },
) {
  const day = (offset: number) => iso(addDays(ctx.today, offset));
  // Last week's Wednesday: no step is done in the current week, so its
  // "steps_done" highlight leaves the weekly review a place for the late
  // nights of seedImpulse (budget, mood and late nights fill the three).
  const doneAt = new Date(
    `${iso(addDays(parse(weekDemoStarts(ctx.today).previous), 2))}T12:00:00Z`,
  );
  const plan: {
    name: string;
    area: "personal" | "professional" | "health" | "studies" | "leisure";
    deadline: string | null;
    financialGoalId?: string;
    completedOn?: string;
    archivedAt?: Date;
    steps: [string, boolean][];
  }[] = [
    {
      name: "Tirar a certificação de nuvem",
      area: "professional",
      deadline: day(10),
      steps: [
        ["Escolher a certificação", true],
        ["Montar um plano de estudo", true],
        ["Fazer um simulado", false],
        ["Marcar a prova", false],
        ["Fazer a prova", false],
      ],
    },
    {
      name: "Fazer o curso de inglês",
      area: "studies",
      deadline: day(120),
      financialGoalId: courseGoalId,
      steps: [
        ["Pesquisar escolas", true],
        ["Fazer a inscrição", false],
        ["Concluir o nível 1", false],
      ],
    },
    {
      name: "Ler “O Hobbit”",
      area: "personal",
      deadline: null,
      steps: [
        ["Ler a primeira metade", true],
        ["Terminar o livro", true],
      ],
    },
    {
      name: "Correr 5 km",
      area: "health",
      deadline: null,
      completedOn: day(-12),
      steps: [
        ["Correr 2 km sem parar", true],
        ["Correr 3 km", true],
        ["Correr 5 km", true],
      ],
    },
    {
      name: "Organizar as fotos",
      area: "leisure",
      deadline: null,
      archivedAt: new Date(`${day(-5)}T12:00:00Z`),
      steps: [
        ["Juntar as fotos do celular", true],
        ["Separar por ano", false],
        ["Fazer um álbum", false],
      ],
    },
  ];
  const created = await db
    .insert(personalGoals)
    .values(
      plan.map((goal, sortOrder) => ({
        userId: ctx.userId,
        name: goal.name,
        area: goal.area,
        deadline: goal.deadline,
        financialGoalId: goal.financialGoalId ?? null,
        startedOn: day(-30),
        sortOrder,
        completedOn: goal.completedOn ?? null,
        archivedAt: goal.archivedAt ?? null,
      })),
    )
    .returning({ id: personalGoals.id, name: personalGoals.name });
  const idOf = (name: string) =>
    created.find((goal) => goal.name === name)?.id ?? "";
  await db.insert(personalGoalSteps).values(
    plan.flatMap((goal) =>
      goal.steps.map(([title, done], sortOrder) => ({
        userId: ctx.userId,
        goalId: idOf(goal.name),
        title,
        sortOrder,
        doneAt: done ? doneAt : null,
      })),
    ),
  );
}

/**
 * Paid income and expenses of the month before the current one, so an account
 * without the Assistente has a closed month for the Retrospectiva to tell.
 */
async function seedClosedMonth(
  ctx: Awaited<ReturnType<typeof getUserContext>>,
  accountId: string,
  categoryIds: ReadonlyMap<string, string>,
): Promise<void> {
  const month = addMonths(ctx.today, -1);
  for (const [kind, description, category, cents, day] of [
    ["income", "Salário", "Salário", 450_000, 5],
    ["expense", "Aluguel", "Moradia", 140_000, 6],
    ["expense", "Supermercado", "Mercado", 28_900, 9],
    ["expense", "Restaurante", "Restaurantes", 7_450, 12],
    ["expense", "Farmácia", "Saúde", 3_980, 14],
  ] as const) {
    await createTransaction(ctx, {
      kind,
      amountCents: cents,
      accountId,
      categoryId: categoryIds.get(category) ?? null,
      description,
      occurredOn: iso(atDay(month.year, month.month, day)),
    });
  }
}

/**
 * Administração (doc 01 §11.9): besides Ana, the administrator, a regular
 * account with a little data of its own (Bruno, who accepted his invite a
 * while ago) and a pending invite (Carla), plus the activity that led there.
 * Returns Carla's invite link, the only time its token exists.
 */
async function seedPeople(
  admin: { id: string; name: string },
  origin: string,
): Promise<string> {
  const now = Date.now();
  const ago = (days: number, hours = 0) =>
    new Date(now - days * DAY_MS - hours * 60 * 60 * 1000);

  // Bruno: invited 12 days ago, accepted the next day ----------------------
  const brunoId = randomBytes(16).toString("hex");
  await db.insert(user).values({
    id: brunoId,
    name: "Bruno Lima",
    email: BRUNO_EMAIL,
    emailVerified: false,
    role: "user",
    createdAt: ago(12, 3),
    updatedAt: ago(11),
    legalVersion: LEGAL_VERSION,
    legalAcceptedAt: new Date(),
  });
  await db.insert(account).values({
    id: randomBytes(16).toString("hex"),
    accountId: brunoId,
    providerId: "credential",
    userId: brunoId,
    password: await hashPassword(BRUNO_PASSWORD),
    createdAt: ago(11),
    updatedAt: ago(11),
  });
  const brunoInvite = createAccessToken();
  await db.insert(accessLinks).values({
    userId: brunoId,
    purpose: "invite",
    selector: brunoInvite.selector,
    verifierHash: brunoInvite.verifierHash,
    createdBy: admin.id,
    createdAt: ago(12, 3),
    expiresAt: new Date(ago(12, 3).getTime() + ACCESS_LINK_TTL_MS),
    usedAt: ago(11),
  });
  await ensureOwnerDefaults(brunoId);
  await db
    .update(userSettings)
    .set({ onboardingDoneAt: ago(11) })
    .where(eq(userSettings.userId, brunoId));
  // Last seen two days ago on his phone.
  await db.insert(session).values({
    id: randomBytes(16).toString("hex"),
    token: randomBytes(32).toString("base64url"),
    userId: brunoId,
    createdAt: ago(11),
    updatedAt: ago(2, 5),
    expiresAt: new Date(ago(2, 5).getTime() + 30 * DAY_MS),
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36",
  });

  const brunoCtx = await getUserContext(brunoId);
  const brunoCategories = new Map(
    (
      await db
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(eq(categories.userId, brunoId))
    ).map((row) => [row.name, row.id]),
  );
  const checking = await createAccount(brunoId, {
    name: "Conta corrente",
    type: "checking",
    initialBalanceCents: 120_000,
    color: "cat-6",
  });
  const today = brunoCtx.today;
  const thisMonth = (day: number) => {
    const date = atDay(today.year, today.month, Math.min(day, today.day));
    return iso(date);
  };
  for (const [kind, description, category, cents, day] of [
    ["income", "Salário", "Salário", 450_000, 5],
    ["expense", "Aluguel", "Moradia", 140_000, 6],
    ["expense", "Supermercado", "Mercado", 32_050, 9],
    ["expense", "Restaurante", "Restaurantes", 8_690, 12],
    ["expense", "Farmácia", "Saúde", 4_250, 14],
  ] as const) {
    await createTransaction(brunoCtx, {
      kind,
      amountCents: cents,
      accountId: checking,
      categoryId: brunoCategories.get(category) ?? null,
      description,
      occurredOn: thisMonth(day),
    });
  }
  await seedClosedMonth(brunoCtx, checking, brunoCategories);
  // Importar extrato turned off for Bruno only (a per-person flag), and the
  // notifications, the customizable Início and the non-business day alert
  // (off by default) on for Ana, so the demo shows them (and the text entry). The notification
  // center (the bell) is on for Ana and Bruno.
  await db.insert(featureFlagOverrides).values([
    {
      userId: brunoId,
      key: "importar_extrato",
      enabled: false,
      updatedBy: admin.id,
      updatedAt: ago(6),
    },
    {
      userId: admin.id,
      key: "notificacoes_push",
      enabled: true,
      updatedBy: admin.id,
      updatedAt: ago(6),
    },
    {
      userId: admin.id,
      key: "inicio_personalizavel",
      enabled: true,
      updatedBy: admin.id,
      updatedAt: ago(0),
    },
    {
      userId: admin.id,
      key: "alerta_dia_nao_util",
      enabled: true,
      updatedBy: admin.id,
      updatedAt: ago(0),
    },
    {
      userId: admin.id,
      key: "lancamento_por_texto",
      enabled: true,
      updatedBy: admin.id,
      updatedAt: ago(0),
    },
    {
      userId: admin.id,
      key: "central_notificacoes",
      enabled: true,
      updatedBy: admin.id,
      updatedAt: ago(0),
    },
    {
      userId: brunoId,
      key: "central_notificacoes",
      enabled: true,
      updatedBy: admin.id,
      updatedAt: ago(0),
    },
    // Assistente, early access for Ana only (not Bruno).
    {
      userId: admin.id,
      key: "assistente_pessoal",
      enabled: true,
      updatedBy: admin.id,
      updatedAt: ago(0),
    },
    // Veículos, for Ana only (not Bruno).
    {
      userId: admin.id,
      key: "veiculos",
      enabled: true,
      updatedBy: admin.id,
      updatedAt: ago(0),
    },
    // Finanças compartilhadas, for the two of them (the group "Casa").
    {
      userId: admin.id,
      key: "financas_compartilhadas",
      enabled: true,
      updatedBy: admin.id,
      updatedAt: ago(0),
    },
    {
      userId: brunoId,
      key: "financas_compartilhadas",
      enabled: true,
      updatedBy: admin.id,
      updatedAt: ago(0),
    },
  ]);
  await seedNotifications(admin.id, ago);

  // Carla: invited yesterday, still pending -------------------------------------
  const carlaId = randomBytes(16).toString("hex");
  await db.insert(user).values({
    id: carlaId,
    name: "Carla Mendes",
    email: "carla@meu-finan.local",
    emailVerified: false,
    role: "user",
    createdAt: ago(1),
    updatedAt: ago(1),
  });
  const carlaInvite = createAccessToken();
  await db.insert(accessLinks).values({
    userId: carlaId,
    purpose: "invite",
    selector: carlaInvite.selector,
    verifierHash: carlaInvite.verifierHash,
    createdBy: admin.id,
    createdAt: ago(1),
    expiresAt: new Date(ago(1).getTime() + ACCESS_LINK_TTL_MS),
  });

  // Dani: joined before the terms existed, so she still has to accept them
  // (/aceitar-termos); no finances yet, onboarding done ---------------------------
  const daniId = randomBytes(16).toString("hex");
  await db.insert(user).values({
    id: daniId,
    name: "Dani Souza",
    email: DANI_EMAIL,
    emailVerified: false,
    role: "user",
    createdAt: ago(20),
    updatedAt: ago(19),
  });
  await db.insert(account).values({
    id: randomBytes(16).toString("hex"),
    accountId: daniId,
    providerId: "credential",
    userId: daniId,
    password: await hashPassword(DANI_PASSWORD),
    createdAt: ago(19),
    updatedAt: ago(19),
  });
  await ensureOwnerDefaults(daniId);
  await db
    .update(userSettings)
    .set({ onboardingDoneAt: ago(19) })
    .where(eq(userSettings.userId, daniId));

  // Lia: a regular account with the idle lock on, onboarding done, no finances.
  const liaId = randomBytes(16).toString("hex");
  await db.insert(user).values({
    id: liaId,
    name: "Lia Prado",
    email: LIA_EMAIL,
    emailVerified: false,
    role: "user",
    createdAt: ago(20),
    updatedAt: ago(19),
    legalVersion: LEGAL_VERSION,
    legalAcceptedAt: new Date(),
  });
  await db.insert(account).values({
    id: randomBytes(16).toString("hex"),
    accountId: liaId,
    providerId: "credential",
    userId: liaId,
    password: await hashPassword(LIA_PASSWORD),
    createdAt: ago(19),
    updatedAt: ago(19),
  });
  await ensureOwnerDefaults(liaId);
  await db
    .update(userSettings)
    .set({ onboardingDoneAt: ago(19) })
    .where(eq(userSettings.userId, liaId));
  await db.insert(featureFlagOverrides).values({
    userId: liaId,
    key: "bloqueio_inatividade",
    enabled: true,
    updatedBy: admin.id,
    updatedAt: ago(0),
  });
  // The PIN's pepper comes from BETTER_AUTH_SECRET (loaded above from
  // .env.local), the same one the app uses.
  const authSecret = process.env.BETTER_AUTH_SECRET?.trim();
  if (authSecret) {
    await db.insert(userPin).values({
      userId: liaId,
      pinHash: await hashPin(liaId, LIA_PIN, authSecret),
    });
  }

  // Rafa: a regular account with the Assistente's flag but no consent yet,
  // onboarding done, no finances.
  const rafaId = randomBytes(16).toString("hex");
  await db.insert(user).values({
    id: rafaId,
    name: "Rafa Nunes",
    email: RAFA_EMAIL,
    emailVerified: false,
    role: "user",
    createdAt: ago(18),
    updatedAt: ago(17),
    legalVersion: LEGAL_VERSION,
    legalAcceptedAt: new Date(),
  });
  await db.insert(account).values({
    id: randomBytes(16).toString("hex"),
    accountId: rafaId,
    providerId: "credential",
    userId: rafaId,
    password: await hashPassword(RAFA_PASSWORD),
    createdAt: ago(17),
    updatedAt: ago(17),
  });
  await ensureOwnerDefaults(rafaId);
  await db
    .update(userSettings)
    .set({ onboardingDoneAt: ago(17) })
    .where(eq(userSettings.userId, rafaId));
  // And the notifications, so Ajustes › Notificações shows her (no device).
  await db.insert(featureFlagOverrides).values(
    ["assistente_pessoal", "notificacoes_push"].map((key) => ({
      userId: rafaId,
      key,
      enabled: true,
      updatedBy: admin.id,
      updatedAt: ago(0),
    })),
  );

  // A closed month too, so her Retrospectiva can be opened (no consent: the
  // recap is the one of anyone without the Assistente).
  const rafaCtx = await getUserContext(rafaId);
  await seedClosedMonth(
    rafaCtx,
    await createAccount(rafaId, {
      name: "Conta corrente",
      type: "checking",
      initialBalanceCents: 80_000,
      color: "cat-3",
    }),
    new Map(
      (
        await db
          .select({ id: categories.id, name: categories.name })
          .from(categories)
          .where(eq(categories.userId, rafaId))
      ).map((row) => [row.name, row.id]),
    ),
  );

  // Teo: the Assistente's flag and a consent to an older text, onboarding
  // done, no finances.
  const teoId = randomBytes(16).toString("hex");
  await db.insert(user).values({
    id: teoId,
    name: "Teo Alves",
    email: TEO_EMAIL,
    emailVerified: false,
    role: "user",
    createdAt: ago(18),
    updatedAt: ago(17),
    legalVersion: LEGAL_VERSION,
    legalAcceptedAt: new Date(),
  });
  await db.insert(account).values({
    id: randomBytes(16).toString("hex"),
    accountId: teoId,
    providerId: "credential",
    userId: teoId,
    password: await hashPassword(TEO_PASSWORD),
    createdAt: ago(17),
    updatedAt: ago(17),
  });
  await ensureOwnerDefaults(teoId);
  await db
    .update(userSettings)
    .set({ onboardingDoneAt: ago(17) })
    .where(eq(userSettings.userId, teoId));
  await db.insert(featureFlagOverrides).values({
    userId: teoId,
    key: "assistente_pessoal",
    enabled: true,
    updatedBy: admin.id,
    updatedAt: ago(0),
  });
  await db.insert(assistantConsents).values({
    userId: teoId,
    version: "2026-12-06",
    grantedAt: new Date("2026-12-06T12:00:00Z"),
  });

  // Activity, oldest first (ids are time-ordered) --------------------------------
  const bruno = { id: brunoId, name: "Bruno Lima", email: BRUNO_EMAIL };
  const carla = {
    id: carlaId,
    name: "Carla Mendes",
    email: "carla@meu-finan.local",
  };
  const dani = { id: daniId, name: "Dani Souza", email: DANI_EMAIL };
  const entries: (typeof auditLog.$inferInsert)[] = [
    {
      action: "setup.completed",
      actorId: admin.id,
      actorName: admin.name,
      metadata: { role: "admin" },
      createdAt: ago(395),
    },
    {
      action: "user.created",
      actorId: admin.id,
      actorName: admin.name,
      targetUserId: dani.id,
      targetName: dani.name,
      targetEmail: dani.email,
      metadata: { role: "user" },
      createdAt: ago(20),
    },
    {
      action: "access_link.accepted",
      actorId: dani.id,
      actorName: dani.name,
      targetUserId: dani.id,
      targetName: dani.name,
      targetEmail: dani.email,
      metadata: { purpose: "invite" },
      createdAt: ago(19),
    },
    {
      action: "user.created",
      actorId: admin.id,
      actorName: admin.name,
      targetUserId: bruno.id,
      targetName: bruno.name,
      targetEmail: bruno.email,
      metadata: { role: "user" },
      createdAt: ago(12, 3),
    },
    {
      action: "access_link.accepted",
      actorId: bruno.id,
      actorName: bruno.name,
      targetUserId: bruno.id,
      targetName: bruno.name,
      targetEmail: bruno.email,
      metadata: { purpose: "invite" },
      createdAt: ago(11),
    },
    {
      action: "flag.user_set",
      actorId: admin.id,
      actorName: admin.name,
      targetUserId: bruno.id,
      targetName: bruno.name,
      targetEmail: bruno.email,
      metadata: { flag: "importar_extrato", value: false },
      createdAt: ago(6),
    },
    {
      action: "user.created",
      actorId: admin.id,
      actorName: admin.name,
      targetUserId: carla.id,
      targetName: carla.name,
      targetEmail: carla.email,
      metadata: { role: "user" },
      createdAt: ago(1),
    },
  ];
  for (const entry of entries) await db.insert(auditLog).values(entry);

  await seedSharing(admin.id, brunoId, carla.email);

  return accessLinkUrl(origin, carlaInvite.token);
}

/**
 * Finanças compartilhadas (ADR-13), through the domain as the screens would:
 * "Casa" (Ana owns it, Bruno accepted) with 8 expenses over this month and
 * the last, one in each way to divide, and a settlement last month; an
 * invite from Ana to Carla still open; "Viagem", Bruno's, inviting Ana
 * (her "Convites para você"); and in "Casa" the shared box "Viagem para
 * Salvador" (see seedSharedBox).
 */
async function seedSharing(
  anaId: string,
  brunoId: string,
  carlaEmail: string,
): Promise<void> {
  const ana = await getUserContext(anaId);
  const bruno = await getUserContext(brunoId);
  const casa = uuidv7();
  await createGroup(ana, { id: casa, name: "Casa", emails: [BRUNO_EMAIL] });
  const [brunoMember] = await db
    .select({ id: shareMembers.id })
    .from(shareMembers)
    .where(
      and(eq(shareMembers.groupId, casa), eq(shareMembers.userId, brunoId)),
    );
  if (!brunoMember) throw new Error("Convite do Bruno ausente.");
  await respondToInvite(bruno, brunoMember.id, "accept");
  const group = await getGroup(ana, casa);
  const a = group.me.id;
  const b = brunoMember.id;

  const today = ana.today;
  const month = toYearMonth(today);
  const last = addMonths(month, -1);
  const on = (ym: { year: number; month: number }, day: number) =>
    iso(atDay(ym.year, ym.month, Math.min(day, ym === month ? today.day : 28)));
  const expensesOf = (ym: { year: number; month: number }) => [
    {
      id: uuidv7(),
      description: "Aluguel",
      amountCents: 250_000,
      occurredOn: on(ym, 5),
      paidByMemberId: a,
      method: "percent" as const,
      inputs: [
        { memberId: a, value: 6_000 },
        { memberId: b, value: 4_000 },
      ],
    },
    {
      id: uuidv7(),
      description: "Mercado do mês",
      amountCents: 61_840,
      occurredOn: on(ym, 8),
      paidByMemberId: b,
      method: "equal" as const,
      inputs: [
        { memberId: a, value: 1 },
        { memberId: b, value: 1 },
      ],
    },
    {
      id: uuidv7(),
      description: "Internet",
      amountCents: 12_000,
      occurredOn: on(ym, 10),
      paidByMemberId: b,
      method: "amounts" as const,
      inputs: [
        { memberId: a, value: 8_000 },
        { memberId: b, value: 4_000 },
      ],
    },
    {
      id: uuidv7(),
      description: "Luz",
      amountCents: 21_330,
      occurredOn: on(ym, 2),
      paidByMemberId: a,
      method: "shares" as const,
      inputs: [
        { memberId: a, value: 2 },
        { memberId: b, value: 1 },
      ],
    },
  ];
  await addSharedExpenses(ana, casa, expensesOf(last));
  // Bruno settled what he owed last month.
  const owed = (await getGroup(bruno, casa)).transfers[0];
  if (owed && owed.amountCents < 0) {
    await settleUp(bruno, casa, {
      id: uuidv7(),
      withMemberId: a,
      amountCents: -owed.amountCents,
      expectedCents: owed.amountCents,
      occurredOn: iso(atDay(last.year, last.month, 28)),
    });
  }
  await addSharedExpenses(ana, casa, expensesOf(month));

  await seedSharedBox(ana, bruno, casa);
  await inviteToGroup(ana, casa, [carlaEmail]);
  await createGroup(bruno, {
    id: uuidv7(),
    name: "Viagem",
    emails: [
      (
        await db
          .select({ email: user.email })
          .from(user)
          .where(eq(user.id, anaId))
      )[0]?.email ?? "",
    ],
  });
  // Ana's bell keeps only the 3 notices of seedNotifications (the specs of
  // the bell count them): what the group wrote to her is dismissed, and so
  // is what the shared box wrote to Bruno. The invite itself still shows in
  // Compartilhado.
  const now = new Date();
  const mine = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      userId: notifications.userId,
    })
    .from(notifications);
  for (const row of mine) {
    const fromGroup =
      row.userId === anaId &&
      (row.type.startsWith("share") || row.type.startsWith("box_"));
    const fromBox = row.userId === brunoId && row.type.startsWith("box_");
    if (!fromGroup && !fromBox) continue;
    await db
      .update(notifications)
      .set({ readAt: now, dismissedAt: now })
      .where(eq(notifications.id, row.id));
  }
}

/**
 * "Viagem para Salvador" in "Casa": R$ 8.000 until jun/2027; Ana saved
 * R$ 1.800 (R$ 400/mês), each time also moving it from her checking account
 * to a caixinha of her own; Bruno R$ 1.100 (R$ 300/mês), only in the group.
 */
async function seedSharedBox(
  ana: Awaited<ReturnType<typeof getUserContext>>,
  bruno: Awaited<ReturnType<typeof getUserContext>>,
  groupId: string,
): Promise<void> {
  const [checking] = await db
    .select({ id: finAccounts.id })
    .from(finAccounts)
    .where(
      and(eq(finAccounts.userId, ana.userId), eq(finAccounts.type, "checking")),
    )
    .limit(1);
  if (!checking) throw new Error("Conta corrente da Ana ausente.");
  const anaBox = await createAccount(ana.userId, {
    name: "Caixinha Viagem",
    type: "savings_box",
    initialBalanceCents: 0,
  });
  const boxId = uuidv7();
  await createBox(ana, groupId, {
    id: boxId,
    name: "Viagem para Salvador",
    icon: "plane",
    color: "cat-6",
    targetCents: 800_000,
    targetDate: `${ana.today.year + 1}-06-30`,
    expectedRate: null,
  });
  const month = toYearMonth(ana.today);
  const dayIn = (offset: number, day: number) => {
    const ym = addMonths(month, offset);
    const date = atDay(ym.year, ym.month, day);
    return iso(compare(date, ana.today) > 0 ? ana.today : date);
  };
  for (const offset of [-2, -1, 0]) {
    await contribute(ana, boxId, {
      id: uuidv7(),
      amountCents: 60_000,
      occurredOn: dayIn(offset, 5),
      fromAccountId: checking.id,
      toBoxAccountId: anaBox,
    });
  }
  for (const [offset, cents] of [
    [-1, 50_000],
    [0, 60_000],
  ] as const) {
    await contribute(bruno, boxId, {
      id: uuidv7(),
      amountCents: cents,
      occurredOn: dayIn(offset, 10),
    });
  }
  await setMyPlan(ana, boxId, 40_000);
  await setMyPlan(bruno, boxId, 30_000);
}

main().catch(async (error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  await closeDatabase().catch(() => {});
  process.exit(1);
});

/**
 * Ana's Diário: seven pages over the last four weeks, none today (so the
 * Resumo invites writing and the e2e writes today). Plain inserts through
 * `db`, outside any transaction, as the habits.
 */
async function seedJournal(ctx: Awaited<ReturnType<typeof getUserContext>>) {
  const days = journalDemoDays(ctx.today);
  const dayAgo = (offset: number) => iso(addDays(ctx.today, -offset));
  const beach = [
    "Fim de semana na praia com a Carla e o Léo. Saímos cedo no sábado, pegamos a estrada sem trânsito e chegamos a tempo de ver o sol ainda baixo. A casa que alugamos era simples, mas tinha uma varanda com rede e dava para ouvir o mar a noite inteira.",
    "No sábado ficamos quase o dia todo na areia. Li metade do livro que estava parado havia meses, entrei no mar umas cinco vezes e almoçamos peixe frito num quiosque que o Léo conhecia. À tarde caminhamos até o farol e voltamos com o céu já alaranjado. Fazia tempo que eu não passava um dia inteiro sem olhar o celular.",
    "No domingo choveu de manhã, então ficamos jogando cartas e cozinhando juntos. Voltei para casa cansada, com a pele ardendo um pouco e a sensação boa de ter descansado de verdade. Quero repetir antes do fim do ano, talvez num feriado, e desta vez reservar a casa com mais antecedência para não pagar tão caro.",
  ].join("\n\n");
  await db.insert(journalEntries).values(
    [
      {
        day: days.yesterday,
        body: "Dia corrido, mas terminei o relatório antes do prazo. À noite fiz uma sopa e liguei para a minha mãe.",
        wentWell: "Entreguei o relatório.",
        worried: "A conta do cartão deste mês.",
        grateful: "A conversa com a minha mãe.",
      },
      {
        day: days.meeting,
        body: "A reunião de planejamento foi difícil. Senti que não consegui explicar a proposta. Amanhã vou reescrever os slides com calma.",
        worried: "Se a proposta vai ser aprovada.",
      },
      { day: dayAgo(6), grateful: "Café da manhã sem pressa." },
      {
        day: days.walk,
        body: "Caminhada no parque depois do almoço. Voltei com a cabeça mais leve e resolvi o problema do orçamento da viagem.",
        wentWell: "A caminhada.",
      },
      {
        day: dayAgo(14),
        body: "Fui ao mercado com lista e gastei menos do que esperava.",
      },
      {
        day: days.badNight,
        body: "Dormi mal de novo. Muita coisa na cabeça. Vou tentar desligar o celular mais cedo.",
        worried: "O sono.",
      },
      { day: dayAgo(27), body: beach },
    ].map((entry) => ({ userId: ctx.userId, revision: 1, ...entry })),
  );
}

/**
 * Veículos: Ana's flex "Onix" (44 l, from 30.000 km) with ten fill-ups over
 * the last four months: partials, one after a missed record, gasoline and
 * ethanol, the dashboard range on five full tanks (four open a measured
 * stretch), and the last two launched
 * on her card; then two range readings after the last full tank.
 */
async function seedVehicles(
  ctx: Awaited<ReturnType<typeof getUserContext>>,
  { card, categoryId }: { card: string; categoryId: string },
) {
  const onix = await createVehicle(ctx, {
    name: "Onix",
    kind: "car",
    fuel: "flex",
    tankMl: 44_000,
    initialOdometerKm: 30_000,
  });
  const fillUps: {
    daysAgo: number;
    odometerKm: number;
    liters: number;
    priceMillis: number;
    fuel: "gasoline" | "ethanol";
    fullTank?: boolean;
    missedPrevious?: boolean;
    rangeKm?: number;
    launch?: boolean;
  }[] = [
    {
      daysAgo: 115,
      odometerKm: 30_180,
      liters: 40,
      priceMillis: 5790,
      fuel: "gasoline",
      rangeKm: 520,
    },
    {
      daysAgo: 102,
      odometerKm: 30_420,
      liters: 20,
      priceMillis: 5790,
      fuel: "gasoline",
      fullTank: false,
    },
    {
      daysAgo: 90,
      odometerKm: 30_700,
      liters: 25,
      priceMillis: 5850,
      fuel: "gasoline",
      rangeKm: 370,
    },
    {
      daysAgo: 76,
      odometerKm: 31_020,
      liters: 40,
      priceMillis: 3990,
      fuel: "ethanol",
      rangeKm: 380,
    },
    {
      daysAgo: 62,
      odometerKm: 31_360,
      liters: 41,
      priceMillis: 3950,
      fuel: "ethanol",
    },
    {
      daysAgo: 50,
      odometerKm: 32_100,
      liters: 38,
      priceMillis: 5890,
      fuel: "gasoline",
      missedPrevious: true,
    },
    {
      daysAgo: 36,
      odometerKm: 32_560,
      liters: 39,
      priceMillis: 5920,
      fuel: "gasoline",
      rangeKm: 500,
    },
    {
      daysAgo: 22,
      odometerKm: 32_800,
      liters: 20,
      priceMillis: 4050,
      fuel: "ethanol",
      fullTank: false,
    },
    {
      daysAgo: 10,
      odometerKm: 33_050,
      liters: 22,
      priceMillis: 5950,
      fuel: "gasoline",
      launch: true,
    },
    {
      daysAgo: 3,
      odometerKm: 33_520,
      liters: 40,
      priceMillis: 5990,
      fuel: "gasoline",
      rangeKm: 515,
      launch: true,
    },
  ];
  for (const fill of fillUps) {
    const litersMl = fill.liters * 1000;
    await createFillUp(ctx, {
      id: uuidv7(),
      vehicleId: onix.id,
      occurredOn: iso(addDays(ctx.today, -fill.daysAgo)),
      odometerKm: fill.odometerKm,
      litersMl,
      totalCents: totalFromPrice(litersMl, fill.priceMillis),
      fuel: fill.fuel,
      fullTank: fill.fullTank ?? true,
      missedPrevious: fill.missedPrevious ?? false,
      dashboardRangeKm: fill.rangeKm ?? null,
      link: fill.launch
        ? { mode: "create", accountId: card, categoryId }
        : { mode: "none" },
    });
  }
  const readings = [
    { daysAgo: 2, odometerKm: 33_580, rangeKm: 450 },
    { daysAgo: 1, odometerKm: 33_640, rangeKm: 384 },
  ];
  for (const reading of readings) {
    await createRangeReading(ctx, {
      id: uuidv7(),
      vehicleId: onix.id,
      odometerKm: reading.odometerKm,
      rangeKm: reading.rangeKm,
      createdAt: new Date(Date.now() - reading.daysAgo * 86_400_000),
    });
  }
}

// Ana's focus of last week and of this one; the next one is left for the e2e
// to choose. Plain inserts through db, outside a transaction (as seedHabits).
async function seedWeeklyFocus(
  ctx: Awaited<ReturnType<typeof getUserContext>>,
) {
  const weeks = weekDemoStarts(ctx.today);
  await db.insert(weeklyFocus).values([
    {
      userId: ctx.userId,
      weekStart: weeks.previous,
      focus: "Dormir antes da meia-noite",
    },
    {
      userId: ctx.userId,
      weekStart: weeks.current,
      focus: "Cozinhar em casa pelo menos 4 vezes",
    },
  ]);
}
