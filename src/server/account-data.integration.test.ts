// Ajustes › Dados against a real (in-memory) Postgres: exporting all of one's
// data (only one's own rows, no secrets, the same CSV as the ledger export)
// and deleting one's own account (e-mail confirmation, owner and last
// administrator refused, audit entry), plus the recent sign-in the action
// and the route ask for.

import { and, count, eq, type SQL, sql } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("better-auth/next-js", () => ({
  nextCookies: () => ({ id: "next-cookies" }),
}));
const jar = vi.hoisted(() => ({ deleted: [] as string[] }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    delete: (cookie: string | { name: string }) => {
      jar.deleted.push(typeof cookie === "string" ? cookie : cookie.name);
    },
  }),
  headers: async () => new Headers(),
}));
// Who is signed in, and how long ago; normally read from the session cookie.
const signedIn = vi.hoisted(() => ({
  current: null as null | {
    id: string;
    name: string;
    email: string;
    role: "admin" | "user";
  },
  recent: true,
}));
vi.mock("@/server/dal", () => ({
  requireUser: async () => {
    if (!signedIn.current) throw new Error("sem sessão");
    return signedIn.current;
  },
  getAdmin: async () => null,
  getSession: async () => null,
  getSessionState: async () =>
    signedIn.current
      ? { status: "active", lock: null }
      : { status: "signed-out" },
  getRecentSignIn: async () =>
    signedIn.current
      ? { user: signedIn.current, recent: signedIn.recent }
      : null,
}));

process.env.DATABASE_URL = "pglite:memory";
process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef0123456789";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.OWNER_EMAIL = "ana@exemplo.com";

type Modules = {
  db: typeof import("./db/client")["db"];
  schema: typeof import("./db/schema");
  users: typeof import("./domain/users");
  exporter: typeof import("./domain/data-export");
  context: typeof import("./domain/context");
  actions: typeof import("./actions/account");
  route: typeof import("../app/api/export/data/route");
};
let m: Modules;

const person = (id: string, role: "admin" | "user" = "user") => ({
  id,
  name: id.charAt(0).toUpperCase() + id.slice(1),
  email: `${id}@exemplo.com`,
  role,
});
const ANA = person("ana", "admin");
const BIA = person("bia", "admin");
const BRUNO = person("bruno");
const CARLA = person("carla");

const SECRETS = {
  token: "token-secreto-da-sessao-do-bruno",
  password: "hash-secreto-da-senha-do-bruno",
  publicKey: "chave-publica-secreta-do-bruno",
  endpoint: "https://push.exemplo.com/endpoint-secreto-do-bruno",
};
const GROUP = "0190a000-0000-7000-8000-0000000000a1";
const EXPENSE_SHARED = "0190a000-0000-7000-8000-0000000000b1";
const EXPENSE_OTHERS = "0190a000-0000-7000-8000-0000000000b2";

let anaTxnId = "";
let brunoTagId = "";

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const client = await import("./db/client");
  await migrate(client.db as never, { migrationsFolder: "drizzle" });
  const schema = await import("./db/schema");
  const { ensureOwnerDefaults } = await import("./db/seed-defaults");
  // Ana first: without OWNER_EMAIL she would be the first access too.
  for (const row of [ANA, BIA, BRUNO, CARLA]) {
    await client.db.insert(schema.user).values({ ...row, emailVerified: true });
    await ensureOwnerDefaults(row.id);
  }
  m = {
    db: client.db,
    schema,
    users: await import("./domain/users"),
    exporter: await import("./domain/data-export"),
    context: await import("./domain/context"),
    actions: await import("./actions/account"),
    route: await import("../app/api/export/data/route"),
  };

  const accounts = await import("./domain/accounts");
  const transactions = await import("./domain/transactions");
  const s = schema;
  for (const who of [ANA, BRUNO]) {
    const ctx = await m.context.getUserContext(who.id, { now: Date.now() });
    const accountId = await accounts.createAccount(who.id, {
      name: `Conta de ${who.name}`,
      type: "checking",
      initialBalanceCents: 123_45,
    });
    await transactions.createTransaction(ctx, {
      kind: "expense",
      amountCents: 64_50,
      accountId,
      categoryId: null,
      description: who === ANA ? "Segredo da Ana" : "Mercado do Bruno",
      occurredOn: ctx.todayIso,
    });
  }
  const [anaTxn] = await m.db
    .select({ id: s.transactions.id })
    .from(s.transactions)
    .where(eq(s.transactions.userId, ANA.id));
  anaTxnId = anaTxn?.id ?? "";
  const [brunoTxn] = await m.db
    .select({ id: s.transactions.id })
    .from(s.transactions)
    .where(eq(s.transactions.userId, BRUNO.id));
  const [tag] = await m.db
    .insert(s.tags)
    .values({ userId: BRUNO.id, name: "feira" })
    .returning({ id: s.tags.id });
  brunoTagId = tag?.id ?? "";
  await m.db
    .insert(s.transactionTags)
    .values({ transactionId: brunoTxn?.id ?? "", tagId: brunoTagId });

  // A vehicle with a fill-up each (Veículos: exported and deleted with the
  // account, whatever the flag says).
  for (const who of [ANA, BRUNO]) {
    const [vehicle] = await m.db
      .insert(s.vehicles)
      .values({
        userId: who.id,
        name: who === ANA ? "Onix da Ana" : "Moto do Bruno",
        kind: who === ANA ? "car" : "motorcycle",
        fuel: "flex",
        tankMl: 44_000,
        initialOdometerKm: 10_000,
      })
      .returning({ id: s.vehicles.id });
    await m.db.insert(s.fuelFillUps).values({
      userId: who.id,
      vehicleId: vehicle?.id ?? "",
      occurredOn: "2026-10-01",
      odometerKm: 10_100,
      litersMl: 40_000,
      totalCents: 236_00,
      fuel: "gasoline",
    });
  }

  // Bruno's secrets, which must never reach the archive.
  const now = new Date();
  await m.db.insert(s.session).values({
    id: "session-bruno",
    token: SECRETS.token,
    userId: BRUNO.id,
    expiresAt: new Date(now.getTime() + 86_400_000),
    createdAt: now,
    updatedAt: now,
    userAgent: "Firefox",
  });
  await m.db.insert(s.account).values({
    id: "account-bruno",
    accountId: BRUNO.id,
    providerId: "credential",
    userId: BRUNO.id,
    password: SECRETS.password,
    createdAt: now,
    updatedAt: now,
  });
  await m.db.insert(s.passkey).values({
    id: "passkey-bruno",
    name: "iPhone",
    publicKey: SECRETS.publicKey,
    userId: BRUNO.id,
    credentialID: "credencial-bruno",
    counter: 0,
    deviceType: "multiDevice",
    backedUp: true,
  });
  await m.db.insert(s.pushSubscriptions).values({
    userId: BRUNO.id,
    endpoint: SECRETS.endpoint,
    p256dh: "p256dh-secreto",
    auth: "auth-secreto",
  });

  // A group with Ana, Bruno and Carla: Bruno has a part in one expense only.
  await m.db
    .insert(s.shareGroups)
    .values({ id: GROUP, name: "Casa", createdBy: ANA.id });
  const members = await m.db
    .insert(s.shareMembers)
    .values(
      [ANA, BRUNO, CARLA].map((who) => ({
        groupId: GROUP,
        userId: who.id,
        invitedEmail: who.email,
        displayName: who.name,
        role: who === ANA ? ("owner" as const) : ("member" as const),
        status: "active" as const,
      })),
    )
    .returning({ id: s.shareMembers.id, userId: s.shareMembers.userId });
  // An open invite to an e-mail without an account: its name is the e-mail.
  await m.db.insert(s.shareMembers).values({
    groupId: GROUP,
    userId: null,
    invitedEmail: "dora@exemplo.com",
    displayName: "dora@exemplo.com",
    status: "invited",
    invitedBy: ANA.id,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  const memberOf = (id: string) =>
    members.find((row) => row.userId === id)?.id ?? "";
  for (const [id, description, takers] of [
    [EXPENSE_SHARED, "Conta de luz", [ANA.id, BRUNO.id]],
    [EXPENSE_OTHERS, "Presente surpresa", [ANA.id, CARLA.id]],
  ] as const) {
    await m.db.insert(s.sharedExpenses).values({
      id,
      groupId: GROUP,
      createdByMember: memberOf(ANA.id),
      paidByMember: memberOf(ANA.id),
      description,
      amountCents: 200_00,
      occurredOn: "2026-11-10",
      splitMethod: "equal",
    });
    await m.db.insert(s.sharedExpenseShares).values(
      takers.map((userId) => ({
        expenseId: id,
        memberId: memberOf(userId),
        input: 1,
        shareCents: 100_00,
      })),
    );
  }
}, 120_000);

beforeEach(() => {
  signedIn.current = null;
  signedIn.recent = true;
  jar.deleted = [];
});

/** A raw query (catalog lookups); PGlite returns `{ rows }`. */
async function rawRows<T>(statement: SQL): Promise<T[]> {
  const result = (await m.db.execute(statement)) as unknown as { rows: T[] };
  return result.rows;
}

async function userTables(): Promise<string[]> {
  return (
    await rawRows<{ table_name: string }>(sql`
      select table_name from information_schema.columns
      where table_schema = 'public' and column_name = 'user_id'
      order by table_name`)
  ).map((row) => row.table_name);
}

const exportOf = async (userId: string) =>
  m.exporter.collectAccountData(
    await m.context.getUserContext(userId, { now: Date.now() }),
  );

const exportRequest = (headers: Record<string, string> = {}) =>
  new Request("http://localhost:3000/api/export/data", {
    headers: { "X-Requested-With": "fetch", ...headers },
  });

describe("exporting all of one's data", () => {
  it("places every table with a user_id in exactly one list", async () => {
    const exported = new Set<string>(m.exporter.EXPORTED_USER_TABLES);
    const left = new Set(Object.keys(m.exporter.NOT_EXPORTED_USER_TABLES));
    for (const table of await userTables()) {
      expect(exported.has(table) !== left.has(table), table).toBe(true);
    }
    for (const table of exported) expect(left.has(table), table).toBe(false);
  });

  it("leaves the Assistente out while there is no consent and no record", async () => {
    const data = await exportOf(ANA.id);
    expect(data.assistant).toBeNull();
  });

  it("brings every record of the Assistente with the consent, only the person's", async () => {
    const s = m.schema;
    await m.db.insert(s.assistantConsents).values({
      userId: ANA.id,
      version: "2026-12-05",
      grantedAt: new Date("2026-12-05T12:00:00Z"),
    });
    await m.db.insert(s.moodEntries).values([
      { userId: ANA.id, day: "2026-10-01", level: 4, note: "Nota da Ana" },
      { userId: BRUNO.id, day: "2026-10-01", level: 2, note: "Nota do Bruno" },
    ]);
    const [habit] = await m.db
      .insert(s.habits)
      .values({
        userId: ANA.id,
        name: "Beber água",
        icon: "droplet",
        color: "cat-1",
        frequency: "daily",
        startsOn: "2026-10-01",
        reminderHour: 20,
      })
      .returning({ id: s.habits.id });
    await m.db.insert(s.habitChecks).values([
      { userId: ANA.id, habitId: habit.id, day: "2026-10-02" },
      { userId: ANA.id, habitId: habit.id, day: "2026-10-01" },
    ]);
    const [goal] = await m.db
      .insert(s.personalGoals)
      .values({
        userId: ANA.id,
        name: "Correr 5 km",
        area: "health",
        startedOn: "2026-10-01",
      })
      .returning({ id: s.personalGoals.id });
    await m.db
      .insert(s.personalGoalSteps)
      .values({ userId: ANA.id, goalId: goal.id, title: "Comprar tênis" });
    await m.db.insert(s.journalEntries).values({
      userId: ANA.id,
      day: "2026-10-01",
      body: "Página da Ana",
      wentWell: "A corrida",
      worried: "O prazo",
      grateful: "A família",
    });
    await m.db.insert(s.weeklyFocus).values({
      userId: ANA.id,
      weekStart: "2026-09-28",
      focus: "Dormir cedo",
    });
    try {
      expect((await exportOf(ANA.id)).assistant?.reminders).toBeNull();
      await m.db
        .insert(s.assistantReminders)
        .values({ userId: ANA.id, journal: true, journalHour: 22 });
      const data = await exportOf(ANA.id);
      const assistant = data.assistant;
      expect(assistant?.reminders).toEqual({
        weeklyReview: true,
        mood: { on: false, hour: 14 },
        habits: { on: false, hour: 20 },
        journal: { on: true, hour: 22 },
      });
      expect(assistant?.consent).toMatchObject({
        version: "2026-12-05",
        revokedAt: null,
      });
      expect(assistant?.moods).toEqual([
        expect.objectContaining({ day: "2026-10-01", note: "Nota da Ana" }),
      ]);
      expect(assistant?.habits).toEqual([
        expect.objectContaining({
          name: "Beber água",
          reminderHour: 20,
          checkedDays: ["2026-10-01", "2026-10-02"],
        }),
      ]);
      expect(assistant?.personalGoals).toEqual([
        expect.objectContaining({
          name: "Correr 5 km",
          steps: [expect.objectContaining({ title: "Comprar tênis" })],
        }),
      ]);
      expect(assistant?.journal).toEqual([
        expect.objectContaining({
          body: "Página da Ana",
          wentWell: "A corrida",
          worried: "O prazo",
          grateful: "A família",
        }),
      ]);
      expect(assistant?.weeklyFocus).toEqual([
        expect.objectContaining({ focus: "Dormir cedo" }),
      ]);
      const text = JSON.stringify(assistant);
      expect(text).not.toContain("Nota do Bruno");
      expect(text).not.toContain("userId");
      expect(text).not.toContain("goalId");
      expect(text).not.toContain("revision");

      // A consent to an older text is still active: the records go.
      await m.db
        .update(s.assistantConsents)
        .set({ version: "2026-01-01" })
        .where(eq(s.assistantConsents.userId, ANA.id));
      expect((await exportOf(ANA.id)).assistant?.moods).toHaveLength(1);

      const ctx = await m.context.getUserContext(ANA.id, { now: Date.now() });
      const { bytes } = await m.exporter.buildAccountDataArchive(ctx);
      const readme = strFromU8(
        unzipSync(bytes)["LEIA-ME.txt"] ?? new Uint8Array(),
      );
      expect(readme).toContain("“assistant”");
      expect(readme).toContain("os avisos que você ligou");
    } finally {
      await m.db
        .delete(s.assistantConsents)
        .where(eq(s.assistantConsents.userId, ANA.id));
      for (const table of [
        s.assistantReminders,
        s.habitChecks,
        s.habits,
        s.personalGoalSteps,
        s.personalGoals,
        s.moodEntries,
        s.journalEntries,
        s.weeklyFocus,
      ]) {
        await m.db.delete(table);
      }
    }
  });

  it("brings the expenses marked as impulse, only the person's, and the README says so", async () => {
    const s = m.schema;
    const [bruno] = await m.db
      .select({ id: s.transactions.id })
      .from(s.transactions)
      .where(eq(s.transactions.userId, BRUNO.id));
    await m.db.insert(s.impulseMarks).values([
      { userId: ANA.id, transactionId: anaTxnId, impulse: true },
      { userId: BRUNO.id, transactionId: bruno?.id ?? "", impulse: false },
    ]);
    try {
      const data = await exportOf(ANA.id);
      expect(data.assistant?.impulseMarks).toEqual([
        expect.objectContaining({ transactionId: anaTxnId, impulse: true }),
      ]);
      expect(JSON.stringify(data.assistant)).not.toContain(bruno?.id ?? "x");
      expect(m.exporter.EXPORTED_USER_TABLES).toContain("impulse_marks");
      const ctx = await m.context.getUserContext(ANA.id, { now: Date.now() });
      const { bytes } = await m.exporter.buildAccountDataArchive(ctx);
      const readme = strFromU8(
        unzipSync(bytes)["LEIA-ME.txt"] ?? new Uint8Array(),
      );
      expect(readme).toContain("os gastos que você marcou como impulso ou não");
    } finally {
      await m.db.delete(s.impulseMarks);
    }
  });

  it("brings records without a consent (portability) and the revoked consent alone", async () => {
    const s = m.schema;
    await m.db.insert(s.moodEntries).values({
      userId: ANA.id,
      day: "2026-10-01",
      level: 3,
      note: "Antes da autorização",
    });
    try {
      const before = await exportOf(ANA.id);
      expect(before.assistant?.consent).toBeNull();
      expect(before.assistant?.moods).toHaveLength(1);
      await m.db.delete(s.moodEntries);
      await m.db.insert(s.assistantConsents).values({
        userId: ANA.id,
        version: "2026-12-05",
        grantedAt: new Date("2026-12-05T12:00:00Z"),
        revokedAt: new Date("2026-12-06T12:00:00Z"),
      });
      const after = await exportOf(ANA.id);
      expect(after.assistant?.consent?.revokedAt).toEqual(
        new Date("2026-12-06T12:00:00Z"),
      );
      expect(after.assistant?.moods).toEqual([]);
    } finally {
      await m.db.delete(s.moodEntries);
      await m.db
        .delete(s.assistantConsents)
        .where(eq(s.assistantConsents.userId, ANA.id));
    }
  });

  it("brings the dismissed monthly suggestions, only the person's", async () => {
    const s = m.schema;
    await m.db.insert(s.recurrenceDismissals).values([
      { userId: ANA.id, merchantKey: "academia" },
      { userId: BRUNO.id, merchantKey: "jornal" },
    ]);
    try {
      const data = await exportOf(ANA.id);
      expect(data.recurrenceDismissals).toEqual([
        { merchantKey: "academia", createdAt: expect.any(Date) },
      ]);
    } finally {
      await m.db.delete(s.recurrenceDismissals);
    }
  });

  it("holds only the person's rows and, of a group, names and their part", async () => {
    const data = await exportOf(BRUNO.id);
    const text = JSON.stringify(data);
    expect(data.profile).toMatchObject({ id: BRUNO.id, email: BRUNO.email });
    expect(data.transactions.map((row) => row.description)).toEqual([
      "Mercado do Bruno",
    ]);
    expect(text).not.toContain("Segredo da Ana");
    expect(text).not.toContain(anaTxnId);
    expect(text).not.toContain("Conta de Ana");
    expect(text).not.toContain(ANA.email);
    expect(text).not.toContain(CARLA.email);

    type Joined = Extract<
      (typeof data.sharing.groups)[number],
      { expenses: unknown }
    >;
    const group = data.sharing.groups[0] as Joined | undefined;
    expect(group).toMatchObject({ name: "Casa", myStatus: "active" });
    if (!group) throw new Error("grupo");
    expect(group.members.map((row) => row.displayName)).toEqual(
      expect.arrayContaining(["Ana", "Bruno", "Carla", null]),
    );
    expect(group.members).toHaveLength(4);
    expect(text).not.toContain("dora@exemplo.com");
    expect(group.expenses).toEqual([
      expect.objectContaining({
        id: EXPENSE_SHARED,
        amountCents: 200_00,
        myShareCents: 100_00,
      }),
    ]);
    expect(text).not.toContain("Presente surpresa");
  });

  it("brings the vehicles and fill-ups, only the person's, without the user id", async () => {
    const data = await exportOf(ANA.id);
    expect(data.vehicles).toEqual([
      expect.objectContaining({
        name: "Onix da Ana",
        kind: "car",
        tankMl: 44_000,
        fillUps: [
          expect.objectContaining({
            odometerKm: 10_100,
            litersMl: 40_000,
            totalCents: 236_00,
            fuel: "gasoline",
            transactionId: null,
          }),
        ],
      }),
    ]);
    const text = JSON.stringify(data.vehicles);
    expect(text).not.toContain("Moto do Bruno");
    expect(text).not.toContain("userId");
    expect(m.exporter.EXPORTED_USER_TABLES).toEqual(
      expect.arrayContaining(["vehicles", "fuel_fill_ups"]),
    );
    const ctx = await m.context.getUserContext(ANA.id, { now: Date.now() });
    const { bytes } = await m.exporter.buildAccountDataArchive(ctx);
    const readme = strFromU8(
      unzipSync(bytes)["LEIA-ME.txt"] ?? new Uint8Array(),
    );
    expect(readme).toContain(
      "“vehicles” traz seus veículos, abastecimentos e leituras de autonomia.",
    );
  });

  it("brings the Tipo de gasto rules, the reserve and the applied limits, only the person's", async () => {
    const s = m.schema;
    for (const who of [ANA, BRUNO]) {
      const [category] = await m.db
        .select({ id: s.categories.id })
        .from(s.categories)
        .where(
          and(
            eq(s.categories.userId, who.id),
            eq(s.categories.name, "Mercado"),
          ),
        );
      const [goal] = await m.db
        .insert(s.goals)
        .values({
          userId: who.id,
          name: `Reserva de ${who.name}`,
          icon: "piggy-bank",
          color: "cat-3",
          targetCents: 100_000,
          reserveMonths: 3,
        })
        .returning({ id: s.goals.id });
      await m.db.insert(s.expenseTypeRules).values({
        userId: who.id,
        nameKey: `energia de ${who.id}`,
        expenseType: "fixed",
      });
      await m.db.insert(s.savingCommitments).values({
        userId: who.id,
        categoryId: category?.id ?? "",
        month: "2026-11-01",
        baselineCents: 76_000,
        limitCents: 52_000,
        budgetCents: 70_000,
        goalId: goal?.id,
        savingCents: 24_000,
      });
    }
    const data = await exportOf(ANA.id);
    expect(data.expenseTypeRules).toEqual([
      expect.objectContaining({
        nameKey: "energia de ana",
        expenseType: "fixed",
      }),
    ]);
    expect(data.savingCommitments).toEqual([
      expect.objectContaining({ limitCents: 52_000, savingCents: 24_000 }),
    ]);
    expect(data.goals).toEqual([
      expect.objectContaining({ name: "Reserva de Ana", reserveMonths: 3 }),
    ]);
    expect(data.transactions[0]).toHaveProperty("expenseType", null);
    const text = JSON.stringify([
      data.expenseTypeRules,
      data.savingCommitments,
    ]);
    expect(text).not.toContain("userId");
  });

  it("never holds a token, a password hash, a passkey key or a push endpoint", async () => {
    const data = await exportOf(BRUNO.id);
    const text = JSON.stringify(data);
    for (const secret of Object.values(SECRETS)) {
      expect(text).not.toContain(secret);
    }
    expect(text).not.toContain("p256dh-secreto");
    expect(data.access).toMatchObject({
      hasPassword: true,
      passkeys: [{ name: "iPhone", deviceType: "multiDevice", backedUp: true }],
      sessions: [expect.objectContaining({ userAgent: "Firefox" })],
      pushDevices: [expect.objectContaining({ userAgent: null })],
    });
  });

  it("keeps money in integer cents and tags by id", async () => {
    const data = await exportOf(BRUNO.id);
    expect(data.accounts[0]?.initialBalanceCents).toBe(123_45);
    expect(data.transactions[0]?.amountCents).toBe(-64_50);
    expect(data.transactions[0]?.tagIds).toEqual([brunoTagId]);
    expect(Number.isInteger(data.transactions[0]?.amountCents)).toBe(true);
  });

  it("zips the JSON, the ledger CSV and the readme", async () => {
    const ctx = await m.context.getUserContext(BRUNO.id, { now: Date.now() });
    const { bytes, filename } = await m.exporter.buildAccountDataArchive(ctx);
    expect(filename).toBe(`prumo-dados-${ctx.todayIso}.zip`);
    const files = unzipSync(bytes);
    const json = JSON.parse(
      strFromU8(files["prumo-dados.json"] ?? new Uint8Array()),
    );
    expect(json).toMatchObject({ format: "prumo-export", version: 1 });
    const { transactionsCsv } = await import("@/lib/import/export");
    const { listExportRows } = await import("./domain/imports");
    // TextDecoder keeps the BOM the Excel needs only with ignoreBOM.
    const csv = new TextDecoder("utf-8", { ignoreBOM: true }).decode(
      files["lancamentos.csv"],
    );
    expect(csv).toBe(transactionsCsv(await listExportRows(ctx, {})));
    const readme = strFromU8(files["LEIA-ME.txt"] ?? new Uint8Array());
    expect(readme).toContain("Cópia dos seus dados no Prumo");
    // Nothing of the Assistente for someone who never used it.
    expect(json.assistant).toBeNull();
    expect(readme).not.toMatch(/assistente|assistant/i);
  });
});

describe("GET /api/export/data", () => {
  it("answers 401 signed out, 403 without a recent sign-in, 400 without the header", async () => {
    expect((await m.route.GET(exportRequest())).status).toBe(401);
    signedIn.current = CARLA;
    signedIn.recent = false;
    const stale = await m.route.GET(exportRequest());
    expect(stale.status).toBe(403);
    expect(await stale.json()).toMatchObject({
      error: {
        code: "REAUTH_REQUIRED",
        message: "Por segurança, entre de novo para continuar.",
      },
    });
    signedIn.recent = true;
    const bare = await m.route.GET(
      new Request("http://localhost:3000/api/export/data"),
    );
    expect(bare.status).toBe(400);
  });

  it("sends the ZIP, audits it without content, and allows 3 in 10 minutes", async () => {
    signedIn.current = CARLA;
    const response = await m.route.GET(exportRequest());
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/zip");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="prumo-dados-\d{4}-\d{2}-\d{2}\.zip"$/,
    );
    const body = new Uint8Array(await response.arrayBuffer());
    expect(strFromU8(body.subarray(0, 2))).toBe("PK");
    const [entry] = await m.db
      .select()
      .from(m.schema.auditLog)
      .where(
        and(
          eq(m.schema.auditLog.action, "data.exported"),
          eq(m.schema.auditLog.actorId, CARLA.id),
        ),
      );
    expect(entry).toMatchObject({
      actorName: "Carla",
      targetUserId: null,
      metadata: {},
    });

    expect((await m.route.GET(exportRequest())).status).toBe(200);
    expect((await m.route.GET(exportRequest())).status).toBe(200);
    const limited = await m.route.GET(exportRequest());
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});

describe("deleting one's own account", () => {
  it("refuses without a recent sign-in, before anything else", async () => {
    signedIn.current = CARLA;
    signedIn.recent = false;
    const result = await m.actions.deleteOwnAccountAction({
      confirmEmail: CARLA.email,
    });
    expect(result?.serverError).toBe(
      "Por segurança, entre de novo para continuar.",
    );
    expect(jar.deleted).toEqual([]);
  });

  it("explains and refuses the owner's account and the last administrator", async () => {
    expect(await m.users.selfDeleteStatus(ANA.id)).toEqual({
      blocker: "A conta do dono do app não pode ser excluída.",
    });
    await expect(m.users.deleteOwnAccount(ANA.id, ANA.email)).rejects.toThrow(
      "A conta do dono do app não pode ser excluída.",
    );
    expect(await m.users.selfDeleteStatus(BRUNO.id)).toEqual({ blocker: null });
    // Bia may go while Ana is an active administrator…
    expect(await m.users.selfDeleteStatus(BIA.id)).toEqual({ blocker: null });
    // …but not once she is the only one (Ana demoted, without OWNER_EMAIL
    // pointing at Bia).
    await m.db
      .update(m.schema.user)
      .set({ role: "user" })
      .where(eq(m.schema.user.id, ANA.id));
    try {
      const last =
        "Você é o único administrador ativo. Torne outra pessoa administradora antes de excluir a sua conta.";
      expect(await m.users.selfDeleteStatus(BIA.id)).toEqual({ blocker: last });
      await expect(m.users.deleteOwnAccount(BIA.id, BIA.email)).rejects.toThrow(
        last,
      );
    } finally {
      await m.db
        .update(m.schema.user)
        .set({ role: "admin" })
        .where(eq(m.schema.user.id, ANA.id));
    }
  });

  it("refuses an account that does not exist", async () => {
    await expect(
      m.users.deleteOwnAccount("ninguem", "ninguem@exemplo.com"),
    ).rejects.toThrow("Você não tem permissão para fazer isso.");
  });

  it("asks for the e-mail, then removes every row of the person and nothing else", async () => {
    const tables = await userTables();
    const rowsOf = async (userId: string) => {
      const counts: Record<string, number> = {};
      for (const table of tables) {
        const [row] = await rawRows<{ total: number }>(
          sql`select count(*)::int as total from ${sql.identifier(table)} where user_id = ${userId}`,
        );
        counts[table] = row?.total ?? 0;
      }
      return counts;
    };
    // A personal goal tied to Bruno's own financial goal, with a step: the
    // NO ACTION key to goals must not block deleting the account.
    const [financial] = await m.db
      .insert(m.schema.goals)
      .values({
        userId: BRUNO.id,
        name: "Curso do Bruno",
        icon: "graduation-cap",
        color: "cat-7",
        targetCents: 100_000,
      })
      .returning({ id: m.schema.goals.id });
    const [personal] = await m.db
      .insert(m.schema.personalGoals)
      .values({
        userId: BRUNO.id,
        name: "Meta do Bruno",
        area: "studies",
        startedOn: "2026-10-01",
        financialGoalId: financial.id,
      })
      .returning({ id: m.schema.personalGoals.id });
    await m.db.insert(m.schema.personalGoalSteps).values({
      userId: BRUNO.id,
      goalId: personal.id,
      title: "Etapa do Bruno",
    });
    await m.db.insert(m.schema.journalEntries).values({
      userId: BRUNO.id,
      day: "2026-10-01",
      body: "Página do Bruno",
    });
    const anaBefore = await rowsOf(ANA.id);
    signedIn.current = BRUNO;

    const wrong = await m.actions.deleteOwnAccountAction({
      confirmEmail: "outro@exemplo.com",
    });
    expect(wrong?.serverError).toBe(
      "Digite o e-mail da sua conta para confirmar.",
    );
    expect(jar.deleted).toEqual([]);
    expect((await rowsOf(BRUNO.id)).transactions).toBe(1);
    expect(await rowsOf(BRUNO.id)).toMatchObject({
      vehicles: 1,
      fuel_fill_ups: 1,
      expense_type_rules: 1,
      saving_commitments: 1,
    });

    const done = await m.actions.deleteOwnAccountAction({
      confirmEmail: " BRUNO@exemplo.com ",
    });
    expect(done?.data).toEqual({ ok: true });
    // Cookies untouched: changing them would re-render the page and send
    // the person to /entrar before the client's own /entrar?excluida=1.
    expect(jar.deleted).toEqual([]);

    const after = await rowsOf(BRUNO.id);
    for (const table of tables) expect(after[table], table).toBe(0);
    const [left] = await m.db
      .select({ total: count() })
      .from(m.schema.user)
      .where(eq(m.schema.user.id, BRUNO.id));
    expect(left?.total).toBe(0);
    // In the group Bruno stays by name, without the account.
    const [member] = await m.db
      .select()
      .from(m.schema.shareMembers)
      .where(
        and(
          eq(m.schema.shareMembers.groupId, GROUP),
          eq(m.schema.shareMembers.displayName, "Bruno"),
        ),
      );
    expect(member).toMatchObject({ userId: null, status: "left" });
    expect(await rowsOf(ANA.id)).toEqual(anaBefore);

    const [entry] = await m.db
      .select()
      .from(m.schema.auditLog)
      .where(eq(m.schema.auditLog.action, "user.self_deleted"));
    expect(entry).toMatchObject({
      actorId: null,
      actorName: "Bruno",
      targetUserId: null,
      targetName: "Bruno",
      targetEmail: BRUNO.email,
      metadata: { role: "user" },
    });
  });
});
