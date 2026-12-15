// Sleep and energy of the Assistente (flag `assistente_pessoal`): one entry
// per person and local day (the day the night ended), keyed by
// (ctx.userId, day), so no id from the client reaches a query. Sensitive
// data: never logged.
import { and, between, desc, eq, gte, lt } from "drizzle-orm";
import { addDays, iso } from "@/lib/finance";
import {
  SLEEP_ANALYSIS_DAYS,
  type SleepAnalysis,
  type SleepPeriodStats,
  sleepAnalysis,
} from "@/lib/sleep/analysis";
import {
  isSleepLevel,
  isSleepMinutes,
  SLEEP_DEFAULT_LOOKBACK_DAYS,
  SLEEP_DEFAULT_MINUTES,
  SLEEP_GLANCE_DAYS,
  SLEEP_HISTORY_DAYS,
  SLEEP_PAST_LIMIT_DAYS,
  type SleepLevel,
} from "@/lib/sleep/rules";
import { db, type Executor } from "@/server/db/client";
import { sleepEntries } from "@/server/db/schema";
import type { UserContext } from "./context";
import { DomainError } from "./errors";

export type SleepEntry = {
  day: string;
  minutes: number;
  quality: SleepLevel;
  energy: SleepLevel;
};

export const SLEEP_DAY_FUTURE = "Escolha um dia até hoje.";
export const SLEEP_DAY_TOO_OLD = "Escolha um dia do último ano.";
export const SLEEP_MINUTES_INVALID =
  "Escolha entre 0h e 16h, de meia em meia hora.";
export const SLEEP_QUALITY_INVALID = "Escolha como você dormiu.";
export const SLEEP_ENERGY_INVALID = "Escolha como está a sua energia.";

const columns = {
  day: sleepEntries.day,
  minutes: sleepEntries.sleepMinutes,
  quality: sleepEntries.sleepQuality,
  energy: sleepEntries.energy,
};

function toEntry(row: {
  day: string;
  minutes: number;
  quality: number;
  energy: number;
}): SleepEntry {
  // The check constraints keep quality and energy in 1..5.
  return {
    day: row.day,
    minutes: row.minutes,
    quality: row.quality as SleepLevel,
    energy: row.energy as SleepLevel,
  };
}

/** `days` days before today (negative: after), as `YYYY-MM-DD`. */
function daysAgo(ctx: UserContext, days: number): string {
  return iso(addDays(ctx.today, -days));
}

export async function getSleepEntry(
  ctx: UserContext,
  day: string,
  executor: Executor = db,
): Promise<SleepEntry | null> {
  const [row] = await executor
    .select(columns)
    .from(sleepEntries)
    .where(and(eq(sleepEntries.userId, ctx.userId), eq(sleepEntries.day, day)))
    .limit(1);
  return row ? toEntry(row) : null;
}

/** Entries from `from` to `to` (inclusive), newest first. */
export async function listSleepEntries(
  ctx: UserContext,
  { from, to }: { from: string; to: string },
  executor: Executor = db,
): Promise<SleepEntry[]> {
  const rows = await executor
    .select(columns)
    .from(sleepEntries)
    .where(
      and(
        eq(sleepEntries.userId, ctx.userId),
        between(sleepEntries.day, from, to),
      ),
    )
    .orderBy(desc(sleepEntries.day));
  return rows.map(toEntry);
}

/** Creates or replaces the entry of `day` (up to today, within the last year). */
export async function saveSleepEntry(
  ctx: UserContext,
  input: { day: string; minutes: number; quality: number; energy: number },
): Promise<SleepEntry> {
  if (!isSleepMinutes(input.minutes)) {
    throw new DomainError(SLEEP_MINUTES_INVALID);
  }
  if (!isSleepLevel(input.quality)) {
    throw new DomainError(SLEEP_QUALITY_INVALID);
  }
  if (!isSleepLevel(input.energy)) throw new DomainError(SLEEP_ENERGY_INVALID);
  if (input.day > ctx.todayIso) throw new DomainError(SLEEP_DAY_FUTURE);
  if (input.day < daysAgo(ctx, SLEEP_PAST_LIMIT_DAYS)) {
    throw new DomainError(SLEEP_DAY_TOO_OLD);
  }
  const values = {
    sleepMinutes: input.minutes,
    sleepQuality: input.quality,
    energy: input.energy,
  };
  // One statement: no transaction needed. If this ever grows into several
  // writes, use db.transaction() and only `tx` inside it.
  const [row] = await db
    .insert(sleepEntries)
    .values({ userId: ctx.userId, day: input.day, ...values })
    .onConflictDoUpdate({
      target: [sleepEntries.userId, sleepEntries.day],
      set: { ...values, updatedAt: new Date() },
    })
    .returning(columns);
  return toEntry(row);
}

/** Deletes the entry of `day`; returns it (for Desfazer) or null when none. */
export async function deleteSleepEntry(
  ctx: UserContext,
  day: string,
): Promise<SleepEntry | null> {
  const [row] = await db
    .delete(sleepEntries)
    .where(and(eq(sleepEntries.userId, ctx.userId), eq(sleepEntries.day, day)))
    .returning(columns);
  return row ? toEntry(row) : null;
}

export type SleepHistoryDay = { day: string; entry: SleepEntry | null };

function historyFrom(
  ctx: UserContext,
  entries: readonly SleepEntry[],
): SleepHistoryDay[] {
  const byDay = new Map(entries.map((entry) => [entry.day, entry]));
  return Array.from({ length: SLEEP_HISTORY_DAYS }, (_, offset) => {
    const day = daysAgo(ctx, offset);
    return { day, entry: byDay.get(day) ?? null };
  });
}

/** The last SLEEP_HISTORY_DAYS days, today first, with or without an entry. */
export async function sleepHistory(
  ctx: UserContext,
): Promise<SleepHistoryDay[]> {
  const from = daysAgo(ctx, SLEEP_HISTORY_DAYS - 1);
  const entries = await listSleepEntries(ctx, { from, to: ctx.todayIso });
  return historyFrom(ctx, entries);
}

/**
 * Where the stepper starts: the hours of the last entry before today within
 * SLEEP_DEFAULT_LOOKBACK_DAYS, or SLEEP_DEFAULT_MINUTES.
 */
export async function lastSleepMinutes(ctx: UserContext): Promise<number> {
  const [row] = await db
    .select({ minutes: sleepEntries.sleepMinutes })
    .from(sleepEntries)
    .where(
      and(
        eq(sleepEntries.userId, ctx.userId),
        lt(sleepEntries.day, ctx.todayIso),
        gte(sleepEntries.day, daysAgo(ctx, SLEEP_DEFAULT_LOOKBACK_DAYS)),
      ),
    )
    .orderBy(desc(sleepEntries.day))
    .limit(1);
  return row?.minutes ?? SLEEP_DEFAULT_MINUTES;
}

export type SleepGlance = {
  /** Means of the recorded nights; null without any. */
  averageMinutes: number | null;
  averageQuality: number | null;
  averageEnergy: number | null;
  recorded: number;
  days: number;
};

function glanceFrom(
  ctx: UserContext,
  entries: readonly SleepEntry[],
): SleepGlance {
  const from = daysAgo(ctx, SLEEP_GLANCE_DAYS - 1);
  const recent = entries.filter(
    (entry) => entry.day >= from && entry.day <= ctx.todayIso,
  );
  const count = recent.length;
  const mean = (pick: (entry: SleepEntry) => number) =>
    count === 0
      ? null
      : recent.reduce((total, entry) => total + pick(entry), 0) / count;
  return {
    averageMinutes: mean((entry) => entry.minutes),
    averageQuality: mean((entry) => entry.quality),
    averageEnergy: mean((entry) => entry.energy),
    recorded: count,
    days: SLEEP_GLANCE_DAYS,
  };
}

/** The last SLEEP_GLANCE_DAYS days, today included. */
export async function sleepGlance(ctx: UserContext): Promise<SleepGlance> {
  const entries = await listSleepEntries(ctx, {
    from: daysAgo(ctx, SLEEP_GLANCE_DAYS - 1),
    to: ctx.todayIso,
  });
  return glanceFrom(ctx, entries);
}

export type SleepOverview = {
  /** The last SLEEP_HISTORY_DAYS days, today first. */
  history: SleepHistoryDay[];
  /** The last SLEEP_GLANCE_DAYS days. */
  glance: SleepGlance;
  /** The last 30 days (the chart and the tiles). */
  month: SleepPeriodStats;
  analysis: SleepAnalysis;
};

/**
 * One read of the last SLEEP_ANALYSIS_DAYS days (read-only, scoped by the
 * session user) feeding the history, the 7 days, the chart and the analyses.
 */
export async function sleepOverviewOf(
  ctx: UserContext,
): Promise<SleepOverview> {
  const entries = await listSleepEntries(ctx, {
    from: daysAgo(ctx, SLEEP_ANALYSIS_DAYS - 1),
    to: ctx.todayIso,
  });
  const analysis = sleepAnalysis({
    nights: entries.map((entry) => ({
      date: entry.day,
      minutes: entry.minutes,
      quality: entry.quality,
      energy: entry.energy,
    })),
    todayIso: ctx.todayIso,
  });
  return {
    history: historyFrom(ctx, entries),
    glance: glanceFrom(ctx, entries),
    month: analysis.month,
    analysis,
  };
}
