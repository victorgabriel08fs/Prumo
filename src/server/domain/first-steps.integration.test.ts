// "Primeiros passos" (doc 02 §6.3) against a real (in-memory) Postgres, on
// 14/out/2026.
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.DATABASE_URL = "pglite:memory";

type Domain = {
  accounts: typeof import("./accounts");
  context: typeof import("./context");
  firstSteps: typeof import("./first-steps");
  transactions: typeof import("./transactions");
  groups: typeof import("./sharing/groups");
};

let d: Domain;
let db: typeof import("../db/client").db;
let schema: typeof import("../db/schema");

// 14/out/2026, 12:00 in São Paulo.
const NOW = Date.UTC(2026, 9, 14, 15, 0, 0);
const NEW = new Date("2026-10-10T12:00:00Z");
const OLD = new Date("2026-08-01T12:00:00Z");

async function person(id: string, createdAt = NEW) {
  await db
    .insert(schema.user)
    .values({ id, name: id, email: `${id}@exemplo.com`, createdAt });
  const { ensureOwnerDefaults } = await import("../db/seed-defaults");
  await ensureOwnerDefaults(id);
}

const ctxOf = (userId: string) =>
  d.context.getUserContext(userId, { now: NOW });

const stepsOf = async (userId: string, sharing = true) =>
  d.firstSteps.firstSteps(await ctxOf(userId), {
    sharing,
    importing: true,
  });

const doneOf = async (userId: string) =>
  (await stepsOf(userId))?.steps
    .filter((step) => step.done)
    .map((step) => step.id);

const account = (userId: string) =>
  d.accounts.createAccount(userId, {
    name: "Conta",
    type: "checking",
    initialBalanceCents: 100_000,
  });

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  ({ db } = await import("../db/client"));
  await migrate(db as never, { migrationsFolder: "drizzle" });
  schema = await import("../db/schema");
  d = {
    accounts: await import("./accounts"),
    context: await import("./context"),
    firstSteps: await import("./first-steps"),
    transactions: await import("./transactions"),
    groups: await import("./sharing/groups"),
  };
}, 120_000);

describe("first steps", () => {
  it("starts with only the account, and nothing after 30 days", async () => {
    await person("ana");
    await person("velha", OLD);
    expect(await doneOf("ana")).toEqual(["account"]);
    expect(await stepsOf("velha")).toBeNull();
  });

  it("counts from the accepted invite, not from the account's creation", async () => {
    await person("convidada", OLD);
    await db.insert(schema.accessLinks).values({
      userId: "convidada",
      purpose: "invite",
      selector: "s".repeat(16),
      verifierHash: "h".repeat(64),
      createdBy: "ana",
      expiresAt: NEW,
      usedAt: NEW,
    });
    expect(await stepsOf("convidada")).not.toBeNull();
  });

  it("takes a transaction that was not deleted and an archived goal, per person", async () => {
    await person("bia");
    await person("caio");
    const accountId = await account("bia");
    await d.transactions.createTransaction(await ctxOf("bia"), {
      kind: "expense",
      accountId,
      categoryId: null,
      amountCents: 1_000,
      occurredOn: "2026-10-12",
      description: "Padaria",
    });
    expect(await doneOf("bia")).toEqual(["account", "transaction"]);
    await db
      .update(schema.transactions)
      .set({ deletedAt: new Date() })
      .where(eq(schema.transactions.userId, "bia"));
    await db.insert(schema.goals).values({
      userId: "bia",
      name: "Viagem",
      icon: "plane",
      color: "cat-1",
      targetCents: 100_000,
      archivedAt: new Date(),
    });
    expect(await doneOf("bia")).toEqual(["account", "goal"]);
    expect(await doneOf("caio")).toEqual(["account"]);
  });

  it("counts inviting someone or accepting an invite, not an own empty group", async () => {
    await person("dona");
    await person("eva");
    await d.groups.createGroup(
      await ctxOf("dona"),
      { id: crypto.randomUUID(), name: "Só eu", emails: [] },
      { now: new Date(NOW) },
    );
    expect(await doneOf("dona")).toEqual(["account"]);

    const { groupId } = await d.groups.createGroup(
      await ctxOf("dona"),
      { id: crypto.randomUUID(), name: "Casa", emails: ["eva@exemplo.com"] },
      { now: new Date(NOW) },
    );
    expect(await doneOf("dona")).toEqual(["account", "share"]);
    // Pending invite: not yet for the invited person.
    expect(await doneOf("eva")).toEqual(["account"]);

    const invite = (
      await db
        .select()
        .from(schema.shareMembers)
        .where(eq(schema.shareMembers.groupId, groupId))
    ).find((row) => row.userId === "eva");
    await d.groups.respondToInvite(
      await ctxOf("eva"),
      invite?.id ?? "",
      "accept",
      { now: new Date(NOW) },
    );
    expect(await doneOf("eva")).toEqual(["account", "share"]);
    expect((await stepsOf("eva", false))?.total).toBe(4);
  });
});
