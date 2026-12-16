// Mood of the Assistente (flag `assistente_pessoal`, doc 02 §6.21): one entry
// per person and local day, keyed by (ctx.userId, day), so no id from the
// client reaches a query. Sensitive data: never logged.
import { and, between, desc, eq } from "drizzle-orm";
import {
  addDays,
  iso,
  type MoodMoneyStrength,
  type MoodSpending,
  moodMoneyStrength,
  spendingByMood,
} from "@/lib/finance";
import {
  isMoodLevel,
  MOOD_HISTORY_DAYS,
  MOOD_INSIGHT_DAYS,
  MOOD_PAST_LIMIT_DAYS,
  type MoodLevel,
  normalizeMoodNote,
} from "@/lib/mood/levels";
import { db, type Executor } from "@/server/db/client";
import { moodEntries } from "@/server/db/schema";
import type { UserContext } from "./context";
import { DomainError } from "./errors";
import { dayMoneySeries, paidMoneyByDay } from "./reports";

export type MoodEntry = { day: string; level: MoodLevel; note: string | null };

export const MOOD_DAY_FUTURE = "Escolha um dia até hoje.";
export const MOOD_DAY_TOO_OLD = "Escolha um dia do último ano.";
export const MOOD_LEVEL_INVALID = "Escolha como você está.";

const columns = {
  day: moodEntries.day,
  level: moodEntries.level,
  note: moodEntries.note,
};

function toEntry(row: {
  day: string;
  level: number;
  note: string | null;
}): MoodEntry {
  // The check constraint keeps the level in 1..5.
  return { day: row.day, level: row.level as MoodLevel, note: row.note };
}

/** `days` days before today (negative: after), as `YYYY-MM-DD`. */
function daysAgo(ctx: UserContext, days: number): string {
  return iso(addDays(ctx.today, -days));
}

export async function getMoodEntry(
  ctx: UserContext,
  day: string,
  executor: Executor = db,
): Promise<MoodEntry | null> {
  const [row] = await executor
    .select(columns)
    .from(moodEntries)
    .where(and(eq(moodEntries.userId, ctx.userId), eq(moodEntries.day, day)))
    .limit(1);
  return row ? toEntry(row) : null;
}

/** Entries from `from` to `to` (inclusive), newest first. */
export async function listMoodEntries(
  ctx: UserContext,
  { from, to }: { from: string; to: string },
  executor: Executor = db,
): Promise<MoodEntry[]> {
  const rows = await executor
    .select(columns)
    .from(moodEntries)
    .where(
      and(
        eq(moodEntries.userId, ctx.userId),
        between(moodEntries.day, from, to),
      ),
    )
    .orderBy(desc(moodEntries.day));
  return rows.map(toEntry);
}

/** Creates or replaces the entry of `day` (up to today, within the last year). */
export async function saveMoodEntry(
  ctx: UserContext,
  input: { day: string; level: number; note?: string | null },
): Promise<MoodEntry> {
  if (!isMoodLevel(input.level)) throw new DomainError(MOOD_LEVEL_INVALID);
  if (input.day > ctx.todayIso) throw new DomainError(MOOD_DAY_FUTURE);
  if (input.day < daysAgo(ctx, MOOD_PAST_LIMIT_DAYS)) {
    throw new DomainError(MOOD_DAY_TOO_OLD);
  }
  const note = normalizeMoodNote(input.note);
  // One statement: no transaction needed. If this ever grows into several
  // writes, use db.transaction() and only `tx` inside it.
  const [row] = await db
    .insert(moodEntries)
    .values({ userId: ctx.userId, day: input.day, level: input.level, note })
    .onConflictDoUpdate({
      target: [moodEntries.userId, moodEntries.day],
      set: { level: input.level, note, updatedAt: new Date() },
    })
    .returning(columns);
  return toEntry(row);
}

/** Deletes the entry of `day`; returns it (for Desfazer) or null when none. */
export async function deleteMoodEntry(
  ctx: UserContext,
  day: string,
): Promise<MoodEntry | null> {
  const [row] = await db
    .delete(moodEntries)
    .where(and(eq(moodEntries.userId, ctx.userId), eq(moodEntries.day, day)))
    .returning(columns);
  return row ? toEntry(row) : null;
}

export type MoodHistoryDay = { day: string; entry: MoodEntry | null };

/**
 * The last MOOD_HISTORY_DAYS days, today first, with or without an entry,
 * from `entries` (any window that covers them).
 */
export function historyFrom(
  ctx: UserContext,
  entries: readonly MoodEntry[],
): MoodHistoryDay[] {
  const byDay = new Map(entries.map((entry) => [entry.day, entry]));
  return Array.from({ length: MOOD_HISTORY_DAYS }, (_, offset) => {
    const day = daysAgo(ctx, offset);
    return { day, entry: byDay.get(day) ?? null };
  });
}

/** The last MOOD_HISTORY_DAYS days, today first, with or without an entry. */
export async function moodHistory(ctx: UserContext): Promise<MoodHistoryDay[]> {
  const from = daysAgo(ctx, MOOD_HISTORY_DAYS - 1);
  const entries = await listMoodEntries(ctx, { from, to: ctx.todayIso });
  return historyFrom(ctx, entries);
}

/**
 * The level of each recorded day from `from` to `to` (inclusive), never the
 * note: the mood icon of the Extrato's day headers.
 */
export async function moodLevelsBetween(
  ctx: UserContext,
  from: string,
  to: string,
): Promise<Map<string, MoodLevel>> {
  const rows = await db
    .select({ day: moodEntries.day, level: moodEntries.level })
    .from(moodEntries)
    .where(
      and(
        eq(moodEntries.userId, ctx.userId),
        between(moodEntries.day, from, to),
      ),
    );
  return new Map(rows.map((row) => [row.day, row.level as MoodLevel]));
}

export type MoodSpendingInsight = MoodSpending & {
  strength: MoodMoneyStrength | null;
  from: string;
  to: string;
};

/**
 * "Você gasta mais em dias ruins?" over the last MOOD_INSIGHT_DAYS days, with
 * variable spending (no recurrences nor installments).
 */
export async function moodSpendingInsight(
  ctx: UserContext,
): Promise<MoodSpendingInsight> {
  const from = daysAgo(ctx, MOOD_INSIGHT_DAYS - 1);
  const to = ctx.todayIso;
  const [entries, money] = await Promise.all([
    listMoodEntries(ctx, { from, to }),
    paidMoneyByDay(ctx, from, to),
  ]);
  const spending = spendingByMood(
    entries.map((entry) => ({ date: entry.day, level: entry.level })),
    dayMoneySeries(money, "variableCents"),
  );
  return {
    ...spending,
    strength:
      spending.verdict === "insufficient"
        ? null
        : moodMoneyStrength(spending.low.days, spending.high.days),
    from,
    to,
  };
}
