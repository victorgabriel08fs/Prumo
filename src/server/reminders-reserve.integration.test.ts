// "Dia de guardar para a reserva" (step sendReminders) against a real
// (in-memory) Postgres, with the push service mocked: only the day an income
// is dated, once a calendar month, not when the plan was already saved, off
// by default and off by preference.
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  refresh: vi.fn(),
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
}));
const pushService = vi.hoisted(() => ({
  sent: [] as { endpoint: string; body: Record<string, unknown> }[],
}));
vi.mock("web-push", () => ({
  WebPushError: class extends Error {},
  default: {
    sendNotification: async (target: { endpoint: string }, body: string) => {
      pushService.sent.push({
        endpoint: target.endpoint,
        body: JSON.parse(body),
      });
      return { statusCode: 201, body: "", headers: {} };
    },
  },
}));
process.env.DATABASE_URL = "pglite:memory";
process.env.VAPID_PUBLIC_KEY =
  "BHo9sGkrAC15LBWdZf8DzB4o5Oce3K2Js_UnloBhFgaD_m5GWx-Z79ffAfiwzHG06Gyz2shMI9viJlceytrQniY";
process.env.VAPID_PRIVATE_KEY = "CirzHWrUhgY50jjnZNdG5uw85M89d44Z-b8WFvJzj2I";

type Modules = {
  db: typeof import("./db/client")["db"];
  s: typeof import("./db/schema");
  accounts: typeof import("./domain/accounts");
  context: typeof import("./domain/context");
  defaults: typeof import("./db/seed-defaults");
  preferences: typeof import("./domain/preferences");
  push: typeof import("./domain/push");
  reminders: typeof import("./reminders");
  reserve: typeof import("./domain/reserve");
  transactions: typeof import("./domain/transactions");
};
let m: Modules;

const KEYS = {
  p256dh:
    "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
  auth: "tBHItJI5svbpez7KI4CCXg",
};
const endpointOf = (userId: string) => `https://web.push.apple.com/${userId}`;
/** 06:15 in São Paulo on a day of December 2026 (or January, month 0). */
const morningOf = (day: number, month = 11, year = 2026) =>
  new Date(Date.UTC(year, month, day, 9, 15));
const PAYDAY = morningOf(7);

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const { db } = await import("./db/client");
  await migrate(db as never, { migrationsFolder: "drizzle" });
  m = {
    db,
    s: await import("./db/schema"),
    accounts: await import("./domain/accounts"),
    context: await import("./domain/context"),
    defaults: await import("./db/seed-defaults"),
    preferences: await import("./domain/preferences"),
    push: await import("./domain/push"),
    reminders: await import("./reminders"),
    reserve: await import("./domain/reserve"),
    transactions: await import("./domain/transactions"),
  };
}, 120_000);

let people = 0;
let userId = "";

/**
 * A person with a device, the reminder on, a reserve planned at R$ 500,00 and
 * a salary of R$ 3.000,00 dated 7/dez.
 */
async function arrange({ on = true, showAmounts = true } = {}) {
  people += 1;
  const id = `r${people}`;
  await m.db
    .insert(m.s.user)
    .values({ id, name: id, email: `${id}@exemplo.com` });
  await m.defaults.ensureOwnerDefaults(id);
  await m.db
    .insert(m.s.featureFlagOverrides)
    .values({ userId: id, key: "notificacoes_push", enabled: true });
  await m.push.savePushSubscription(
    id,
    { endpoint: endpointOf(id), keys: KEYS },
    null,
  );
  const account = await m.accounts.createAccount(id, {
    name: "Conta",
    type: "checking",
    initialBalanceCents: 0,
  });
  const ctx = await m.context.getUserContext(id, { now: PAYDAY.getTime() });
  await m.transactions.createTransaction(ctx, {
    kind: "income",
    amountCents: 300_000,
    accountId: account,
    categoryId: null,
    description: "Salário",
    occurredOn: "2026-12-07",
  });
  const { goalId } = await m.reserve.saveReserve(ctx, {
    goalId: null,
    accountId: null,
    savedCents: 0,
    months: 3,
    monthlyPlanCents: 50_000,
    monthlyCostCents: 200_000,
  });
  const current = await m.preferences.getNotificationPreferences(id);
  await m.preferences.setNotificationPreferences(id, {
    ...current,
    events: {
      ...current.events,
      daily_summary: false,
      bills_due: false,
      non_business_due: false,
      weekly_summary: false,
      monthly_summary: false,
      unusual_spending: false,
    },
    showAmounts,
  });
  if (on) await m.preferences.setReserveReminder(id, true);
  userId = id;
  return { ctx, account, goalId };
}

const runAt = (now: Date) =>
  m.reminders.sendDailyReminders({ now, deadline: Date.now() + 60_000 });
const sent = () =>
  pushService.sent
    .filter((push) => push.endpoint === endpointOf(userId))
    .map((push) => push.body as { title: string; body: string; url: string });

beforeEach(async () => {
  pushService.sent = [];
  // Each test has its own person; the others stop being reminded.
  if (userId) {
    await m.db
      .delete(m.s.pushSubscriptions)
      .where(eq(m.s.pushSubscriptions.userId, userId));
  }
});

describe("reserve_payday", () => {
  it("goes out the day the income is dated, with the plan", async () => {
    await arrange();
    await runAt(morningOf(6));
    expect(sent()).toEqual([]);
    const report = await runAt(PAYDAY);
    expect(report.sent.reserve_payday).toBe(1);
    expect(sent()).toEqual([
      expect.objectContaining({
        title: "Dia de guardar para a reserva",
        url: "/planejar/economizar/reserva",
      }),
    ]);
    expect(sent()[0]?.body.replace(/\u00a0/g, " ")).toBe(
      "Salário caiu hoje? Seu plano é guardar R$ 500,00.",
    );
  });

  it("never names an amount when values are hidden", async () => {
    await arrange({ showAmounts: false });
    await runAt(PAYDAY);
    expect(sent()[0]?.body).toBe("Toque para ver o seu plano deste mês.");
  });

  it("goes out once a calendar month, even with a second income", async () => {
    const { ctx, account } = await arrange();
    for (const occurredOn of ["2026-12-21", "2027-01-07"]) {
      await m.transactions.createTransaction(ctx, {
        kind: "income",
        amountCents: 300_000,
        accountId: account,
        categoryId: null,
        description: "Salário",
        occurredOn,
      });
    }
    await runAt(PAYDAY);
    // The row is stamped by the database: put it on the day of the run.
    await m.db
      .update(m.s.notifications)
      .set({ createdAt: PAYDAY })
      .where(eq(m.s.notifications.userId, userId));
    await runAt(morningOf(21));
    expect(sent()).toHaveLength(1);
    await runAt(morningOf(7, 0, 2027));
    expect(sent()).toHaveLength(2);
  });

  it("stays quiet when the month's plan was already saved", async () => {
    const { ctx, account, goalId } = await arrange();
    await m.db.insert(m.s.transactions).values({
      userId: ctx.userId,
      accountId: account,
      goalId,
      kind: "adjustment",
      status: "paid",
      amountCents: -50_000,
      description: "Aporte",
      occurredOn: "2026-12-02",
    });
    await runAt(PAYDAY);
    expect(sent()).toEqual([]);
  });

  it("is off by default and when turned off", async () => {
    await arrange({ on: false });
    expect(
      (await m.preferences.getNotificationPreferences(userId)).events
        .reserve_payday,
    ).toBe(false);
    await runAt(PAYDAY);
    expect(sent()).toEqual([]);
    await m.preferences.setReserveReminder(userId, true);
    await m.preferences.setReserveReminder(userId, false);
    await runAt(PAYDAY);
    expect(sent()).toEqual([]);
  });

  it("changes only its own preference", async () => {
    await arrange({ on: false, showAmounts: true });
    const before = await m.preferences.getNotificationPreferences(userId);
    await m.preferences.setReserveReminder(userId, true);
    expect(await m.preferences.getNotificationPreferences(userId)).toEqual({
      ...before,
      events: { ...before.events, reserve_payday: true },
    });
  });
});
