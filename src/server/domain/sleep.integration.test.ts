// Sleep and energy of the Assistente against a real (in-memory) Postgres: one
// entry per person and day, the limits, the database checks, isolation
// between accounts, the history, where the stepper starts, the 7 days and
// the patterns (paid expenses of the person only).
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.DATABASE_URL = "pglite:memory";

type Domain = {
  context: typeof import("./context");
  mood: typeof import("./mood");
  sleep: typeof import("./sleep");
  patterns: typeof import("./sleep-patterns");
};

let d: Domain;
let ana: import("./context").UserContext;
let bruno: import("./context").UserContext;
let db: typeof import("../db/client")["db"];
let schema: typeof import("../db/schema");

// 14/out/2026, 12:00 in São Paulo.
const NOW = Date.UTC(2026, 9, 14, 15, 0, 0);

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const client = await import("../db/client");
  db = client.db;
  await migrate(db as never, { migrationsFolder: "drizzle" });
  schema = await import("../db/schema");
  const { ensureOwnerDefaults } = await import("../db/seed-defaults");
  await db.insert(schema.user).values([
    { id: "ana", name: "Ana", email: "ana@exemplo.com" },
    { id: "bruno", name: "Bruno", email: "bruno@exemplo.com" },
  ]);
  await ensureOwnerDefaults("ana");
  await ensureOwnerDefaults("bruno");
  d = {
    context: await import("./context"),
    mood: await import("./mood"),
    sleep: await import("./sleep"),
    patterns: await import("./sleep-patterns"),
  };
  ana = await d.context.getUserContext("ana", { now: NOW });
  bruno = await d.context.getUserContext("bruno", { now: NOW });
}, 120_000);

const night = (day: string, minutes = 420, quality = 4, energy = 3) => ({
  day,
  minutes,
  quality,
  energy,
});

describe("saveSleepEntry", () => {
  it("keeps one entry per day: a second save replaces it", async () => {
    await d.sleep.saveSleepEntry(ana, night("2026-10-10", 300, 1, 1));
    const saved = await d.sleep.saveSleepEntry(
      ana,
      night("2026-10-10", 450, 5, 4),
    );
    expect(saved).toEqual({
      day: "2026-10-10",
      minutes: 450,
      quality: 5,
      energy: 4,
    });
    expect(
      await d.sleep.listSleepEntries(ana, {
        from: "2026-10-10",
        to: "2026-10-10",
      }),
    ).toHaveLength(1);
  });

  it("refuses a future day, a day older than a year and bad values", async () => {
    await expect(
      d.sleep.saveSleepEntry(ana, night("2026-10-15")),
    ).rejects.toThrow(d.sleep.SLEEP_DAY_FUTURE);
    await expect(
      d.sleep.saveSleepEntry(ana, night("2025-10-13")),
    ).rejects.toThrow(d.sleep.SLEEP_DAY_TOO_OLD);
    await expect(
      d.sleep.saveSleepEntry(ana, night("2026-10-12", 45)),
    ).rejects.toThrow(d.sleep.SLEEP_MINUTES_INVALID);
    await expect(
      d.sleep.saveSleepEntry(ana, night("2026-10-12", 990)),
    ).rejects.toThrow(d.sleep.SLEEP_MINUTES_INVALID);
    await expect(
      d.sleep.saveSleepEntry(ana, night("2026-10-12", 420, 0)),
    ).rejects.toThrow(d.sleep.SLEEP_QUALITY_INVALID);
    await expect(
      d.sleep.saveSleepEntry(ana, night("2026-10-12", 420, 3, 6)),
    ).rejects.toThrow(d.sleep.SLEEP_ENERGY_INVALID);
  });

  it("the database checks refuse a quality out of 1..5", async () => {
    await expect(
      db.insert(schema.sleepEntries).values({
        userId: "ana",
        day: "2026-09-01",
        sleepMinutes: 420,
        sleepQuality: 6,
        energy: 3,
      }),
    ).rejects.toThrow();
  });
});

describe("isolation", () => {
  it("Bruno neither sees nor deletes Ana's day", async () => {
    await d.sleep.saveSleepEntry(ana, night("2026-10-09"));
    expect(await d.sleep.getSleepEntry(bruno, "2026-10-09")).toBeNull();
    expect(await d.sleep.deleteSleepEntry(bruno, "2026-10-09")).toBeNull();
    expect(await d.sleep.getSleepEntry(ana, "2026-10-09")).not.toBeNull();
  });

  it("deletes and returns the entry, for Desfazer", async () => {
    await d.sleep.saveSleepEntry(ana, night("2026-10-08", 390, 3, 2));
    expect(await d.sleep.deleteSleepEntry(ana, "2026-10-08")).toEqual(
      night("2026-10-08", 390, 3, 2),
    );
    expect(await d.sleep.getSleepEntry(ana, "2026-10-08")).toBeNull();
  });
});

describe("history, defaults and glance", () => {
  it("lists 30 days, today first, with or without an entry", async () => {
    const days = await d.sleep.sleepHistory(ana);
    expect(days).toHaveLength(30);
    expect(days[0]?.day).toBe("2026-10-14");
    expect(days[29]?.day).toBe("2026-09-15");
    expect(days.find((x) => x.day === "2026-10-10")?.entry?.minutes).toBe(450);
  });

  it("starts the stepper at the last night before today within 14 days", async () => {
    expect(await d.sleep.lastSleepMinutes(bruno)).toBe(420);
    await d.sleep.saveSleepEntry(bruno, night("2026-09-20", 300));
    // 24 days ago: too old.
    expect(await d.sleep.lastSleepMinutes(bruno)).toBe(420);
    await d.sleep.saveSleepEntry(bruno, night("2026-10-14", 600));
    // Today does not count.
    expect(await d.sleep.lastSleepMinutes(bruno)).toBe(420);
    await d.sleep.saveSleepEntry(bruno, night("2026-10-05", 510));
    expect(await d.sleep.lastSleepMinutes(bruno)).toBe(510);
  });

  it("sums up the last 7 days", async () => {
    const glance = await d.sleep.sleepGlance(ana);
    // 2026-10-09 (420) and 2026-10-10 (450) are within the 7 days.
    expect(glance.recorded).toBe(2);
    expect(glance.averageMinutes).toBe(435);
    expect(glance.days).toBe(7);
  });
});

describe("sleepPatternsOf", () => {
  it("is empty without nights", async () => {
    const other = await d.context.getUserContext("bruno", {
      now: Date.UTC(2027, 6, 1, 15),
    });
    expect(await d.patterns.sleepPatternsOf(other)).toMatchObject({
      nights: 0,
      patterns: [],
    });
  });

  it("finds the mood after short nights from the person's own records", async () => {
    for (let i = 1; i <= 16; i += 1) {
      const day = `2026-08-${String(i).padStart(2, "0")}`;
      const short = i % 2 === 0;
      await d.sleep.saveSleepEntry(
        ana,
        night(day, short ? 300 : 480, short ? 1 : 5, short ? 1 : 5),
      );
      await d.mood.saveMoodEntry(ana, { day, level: short ? 2 : 4 });
    }
    const result = await d.patterns.sleepPatternsOf(ana);
    expect(result.nights).toBeGreaterThanOrEqual(16);
    expect(result.patterns.map((p) => p.id)).toContain("short_sleep:mood");
  });
});

describe("sleepOverviewOf", () => {
  it("gives the same history and 7 days as the separate reads", async () => {
    const overview = await d.sleep.sleepOverviewOf(ana);
    expect(overview.history).toEqual(await d.sleep.sleepHistory(ana));
    expect(overview.glance).toEqual(await d.sleep.sleepGlance(ana));
  });

  it("counts the month from the person's own nights only", async () => {
    const overview = await d.sleep.sleepOverviewOf(ana);
    const own = await d.sleep.listSleepEntries(ana, {
      from: "2026-09-15",
      to: "2026-10-14",
    });
    expect(overview.month.nights).toBe(own.length);
    expect(overview.analysis.month.nights).toBe(own.length);
    // Bruno's 10h night of today never reaches Ana.
    expect(overview.history[0]?.entry).toBeNull();
    expect(overview.month.nights).toBeGreaterThan(0);
  });

  it("reads 90 days back, today included: the 89th day enters, the 90th not", async () => {
    await db.insert(schema.user).values([
      { id: "carla", name: "Carla", email: "carla@exemplo.com" },
      { id: "dani", name: "Dani", email: "dani@exemplo.com" },
    ]);
    const carla = await d.context.getUserContext("carla", { now: NOW });
    const dani = await d.context.getUserContext("dani", { now: NOW });
    // 2026-07-17 is 89 days before 2026-10-14.
    const days = (from: number) =>
      Array.from({ length: 5 }, (_, i) => `2026-07-${from + i}`);
    for (const day of days(17)) {
      await d.sleep.saveSleepEntry(carla, night(day, 480, 5, 5));
    }
    for (const day of days(22)) {
      await d.sleep.saveSleepEntry(carla, night(day, 300, 1, 1));
    }
    // Dani's 7h nights end on the 90th day and before: out of the window.
    for (const day of days(12)) {
      await d.sleep.saveSleepEntry(dani, night(day, 480, 5, 5));
    }
    for (const day of days(22)) {
      await d.sleep.saveSleepEntry(dani, night(day, 300, 1, 1));
    }
    expect(
      (await d.sleep.sleepOverviewOf(carla)).analysis.energy,
    ).toMatchObject({ enoughNights: 5, shortNights: 5 });
    expect((await d.sleep.sleepOverviewOf(dani)).analysis.energy).toBeNull();
  });
});
