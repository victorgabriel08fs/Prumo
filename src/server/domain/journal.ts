// Diário of the Assistente (flag `assistente_pessoal`): one page per person and
// local day, keyed by (ctx.userId, day), so no id from the client reaches a
// query. The most sensitive data of the app: never log the text, a search
// term or a preview, not even while debugging.
import { and, between, count, desc, eq, lt, type SQL, sql } from "drizzle-orm";
import { statementHref } from "@/components/transactions/statement-params";
import { addDays, iso } from "@/lib/finance";
import {
  JOURNAL_CONFLICT,
  JOURNAL_DAY_FUTURE,
  JOURNAL_DAY_TOO_OLD,
} from "@/lib/journal/messages";
import {
  answeredPrompts,
  isEmptyJournal,
  JOURNAL_LIST_PAGE,
  JOURNAL_PAST_LIMIT_DAYS,
  JOURNAL_SEARCH_LIMIT,
  type JournalFields,
  type JournalPromptId,
  journalPreview,
  normalizeJournalFields,
  wordCount,
} from "@/lib/journal/rules";
import {
  bestSnippet,
  type JournalSnippetField,
  type Range,
  searchTerms,
} from "@/lib/journal/search";
import type { MoodLevel } from "@/lib/mood/levels";
import { escapeLike } from "@/lib/text/like";
import { db, type Executor } from "@/server/db/client";
import { journalEntries } from "@/server/db/schema";
import { periodMonthOf, type UserContext } from "./context";
import { DomainError } from "./errors";
import { type HabitDone, habitsDoneOn } from "./habits";
import { getMoodEntry, listMoodEntries, type MoodEntry } from "./mood";
import { paidExpensesByDay } from "./reports";
import { getSleepEntry, type SleepEntry } from "./sleep";

export {
  JOURNAL_ANSWER_LONG,
  JOURNAL_BODY_LONG,
  JOURNAL_CONFLICT,
  JOURNAL_DAY_FUTURE,
  JOURNAL_DAY_TOO_OLD,
  JOURNAL_SEARCH_LONG,
} from "@/lib/journal/messages";

export type JournalEntry = JournalFields & {
  day: string;
  revision: number;
  updatedAt: Date;
};

export type JournalListItem = {
  day: string;
  preview: string;
  answered: JournalPromptId[];
  mood: MoodLevel | null;
};

export type JournalSearchHit = {
  day: string;
  field: JournalSnippetField;
  text: string;
  ranges: Range[];
  cutStart: boolean;
  cutEnd: boolean;
  mood: MoodLevel | null;
};

export type JournalDayContext = {
  mood: MoodEntry | null;
  /** The night that ended on the day. */
  sleep: SleepEntry | null;
  habits: HabitDone[];
  spentCents: number;
  statementHref: string;
};

const columns = {
  day: journalEntries.day,
  body: journalEntries.body,
  wentWell: journalEntries.wentWell,
  worried: journalEntries.worried,
  grateful: journalEntries.grateful,
  revision: journalEntries.revision,
  updatedAt: journalEntries.updatedAt,
};

function ofPerson(ctx: UserContext, day: string): SQL | undefined {
  return and(
    eq(journalEntries.userId, ctx.userId),
    eq(journalEntries.day, day),
  );
}

export async function getJournalEntry(
  ctx: UserContext,
  day: string,
  executor: Executor = db,
): Promise<JournalEntry | null> {
  const [row] = await executor
    .select(columns)
    .from(journalEntries)
    .where(ofPerson(ctx, day))
    .limit(1);
  return row ?? null;
}

export type JournalSaveInput = Partial<
  Record<keyof JournalFields, string | null>
> & {
  day: string;
  /** The revision the editor holds; 0 = it holds no saved page. */
  revision: number;
};

export type JournalSaveResult = {
  revision: number;
  deleted: boolean;
  updatedAt: Date | null;
};

/**
 * Saves the page of `day` if nobody changed it since `revision` (0 = a new
 * page); everything empty deletes it. A stale revision is JOURNAL_CONFLICT,
 * never a silent overwrite. A new page starts up to a year back; an existing
 * one can be edited at any age.
 */
export async function saveJournalEntry(
  ctx: UserContext,
  input: JournalSaveInput,
): Promise<JournalSaveResult> {
  if (input.day > ctx.todayIso) throw new DomainError(JOURNAL_DAY_FUTURE);
  if (
    input.revision === 0 &&
    input.day < iso(addDays(ctx.today, -JOURNAL_PAST_LIMIT_DAYS))
  ) {
    throw new DomainError(JOURNAL_DAY_TOO_OLD);
  }
  const fields = normalizeJournalFields(input);
  // Single statements: no transaction needed. If this ever grows into several
  // writes, use db.transaction() and only `tx` inside it.
  if (isEmptyJournal(fields)) {
    if (input.revision === 0) {
      return { revision: 0, deleted: true, updatedAt: null };
    }
    const deleted = await db
      .delete(journalEntries)
      .where(
        and(
          ofPerson(ctx, input.day),
          eq(journalEntries.revision, input.revision),
        ),
      )
      .returning({ day: journalEntries.day });
    if (deleted.length === 0 && (await getJournalEntry(ctx, input.day))) {
      throw new DomainError(JOURNAL_CONFLICT);
    }
    return { revision: 0, deleted: true, updatedAt: null };
  }
  const now = new Date();
  // A page deleted elsewhere is created again (revision 1): no text is lost.
  const [row] = await db
    .insert(journalEntries)
    .values({ userId: ctx.userId, day: input.day, ...fields, revision: 1 })
    .onConflictDoUpdate({
      target: [journalEntries.userId, journalEntries.day],
      set: {
        ...fields,
        revision: sql`${journalEntries.revision} + 1`,
        updatedAt: now,
      },
      setWhere: sql`${journalEntries.revision} = ${input.revision}`,
    })
    .returning({
      revision: journalEntries.revision,
      updatedAt: journalEntries.updatedAt,
    });
  if (!row) throw new DomainError(JOURNAL_CONFLICT);
  return { revision: row.revision, deleted: false, updatedAt: row.updatedAt };
}

/** Deletes the page of `day`; returns it (for Desfazer) or null when none. */
export async function deleteJournalEntry(
  ctx: UserContext,
  day: string,
): Promise<JournalEntry | null> {
  const [row] = await db
    .delete(journalEntries)
    .where(ofPerson(ctx, day))
    .returning(columns);
  return row ?? null;
}

/** Characters of each field the list reads (never the whole text). */
const LIST_CUT = 400;

async function moodsBetween(
  ctx: UserContext,
  days: readonly string[],
): Promise<Map<string, MoodLevel>> {
  if (days.length === 0) return new Map();
  const sorted = [...days].sort();
  const entries = await listMoodEntries(ctx, {
    from: sorted[0],
    to: sorted[sorted.length - 1],
  });
  return new Map(entries.map((entry) => [entry.day, entry.level]));
}

/** The pages before `before` (all, without it), newest first, in batches. */
export async function listJournalEntries(
  ctx: UserContext,
  {
    before,
    limit = JOURNAL_LIST_PAGE,
  }: { before?: string; limit?: number } = {},
): Promise<{ items: JournalListItem[]; hasMore: boolean }> {
  const rows = await db
    .select({
      day: journalEntries.day,
      body: sql<string | null>`left(${journalEntries.body}, ${LIST_CUT})`,
      wentWell: sql<
        string | null
      >`left(${journalEntries.wentWell}, ${LIST_CUT})`,
      worried: sql<string | null>`left(${journalEntries.worried}, ${LIST_CUT})`,
      grateful: sql<
        string | null
      >`left(${journalEntries.grateful}, ${LIST_CUT})`,
    })
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.userId, ctx.userId),
        before ? lt(journalEntries.day, before) : undefined,
      ),
    )
    .orderBy(desc(journalEntries.day))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const moods = await moodsBetween(
    ctx,
    page.map((row) => row.day),
  );
  return {
    items: page.map((row) => ({
      day: row.day,
      preview: journalPreview(row),
      answered: answeredPrompts(row),
      mood: moods.get(row.day) ?? null,
    })),
    hasMore: rows.length > limit,
  };
}

/**
 * Pages with every term of `query` (case and accents ignored), newest first,
 * up to JOURNAL_SEARCH_LIMIT. Only the excerpt around the match leaves the
 * server, never the whole text.
 */
export async function searchJournal(
  ctx: UserContext,
  query: string,
): Promise<{ hits: JournalSearchHit[]; capped: boolean }> {
  const terms = searchTerms(query);
  if (terms.length === 0) return { hits: [], capped: false };
  const haystack = sql`f_unaccent(lower(concat_ws(chr(10), ${journalEntries.body}, ${journalEntries.wentWell}, ${journalEntries.worried}, ${journalEntries.grateful})))`;
  const rows = await db
    .select({
      day: journalEntries.day,
      body: journalEntries.body,
      wentWell: journalEntries.wentWell,
      worried: journalEntries.worried,
      grateful: journalEntries.grateful,
    })
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.userId, ctx.userId),
        ...terms.map(
          (term) =>
            sql`${haystack} like f_unaccent(${`%${escapeLike(term.toLowerCase())}%`})`,
        ),
      ),
    )
    .orderBy(desc(journalEntries.day))
    .limit(JOURNAL_SEARCH_LIMIT + 1);
  const page = rows.slice(0, JOURNAL_SEARCH_LIMIT);
  const moods = await moodsBetween(
    ctx,
    page.map((row) => row.day),
  );
  return {
    hits: page.map((row): JournalSearchHit => {
      const mood = moods.get(row.day) ?? null;
      const snippet = bestSnippet(row, terms);
      if (snippet) return { day: row.day, ...snippet, mood };
      return {
        day: row.day,
        field: "body",
        text: journalPreview(row),
        ranges: [],
        cutStart: false,
        cutEnd: false,
        mood,
      };
    }),
    capped: rows.length > JOURNAL_SEARCH_LIMIT,
  };
}

export type JournalHub = {
  today: { words: number; answered: number } | null;
  total: number;
};

/** The Resumo's card: whether today has a page and how many there are. No text. */
export async function journalHub(ctx: UserContext): Promise<JournalHub> {
  const [today, [totals]] = await Promise.all([
    getJournalEntry(ctx, ctx.todayIso),
    db
      .select({ total: count() })
      .from(journalEntries)
      .where(eq(journalEntries.userId, ctx.userId)),
  ]);
  return {
    today: today
      ? { words: wordCount(today), answered: answeredPrompts(today).length }
      : null,
    total: totals?.total ?? 0,
  };
}

/** "Neste dia": the mood, the sleep, the habits done and the paid spending of `day`. */
export async function journalDayContext(
  ctx: UserContext,
  day: string,
): Promise<JournalDayContext> {
  const [mood, sleep, habits, spent] = await Promise.all([
    getMoodEntry(ctx, day),
    getSleepEntry(ctx, day),
    habitsDoneOn(ctx, day),
    paidExpensesByDay(ctx, day, day),
  ]);
  return {
    mood,
    sleep,
    habits,
    spentCents: spent.get(day) ?? 0,
    statementHref: statementHref(
      {
        month: periodMonthOf(ctx, day),
        day,
        accountId: null,
        categoryId: null,
        tagId: null,
        kind: "expense",
        status: "paid",
        q: "",
      },
      periodMonthOf(ctx, ctx.todayIso),
    ),
  };
}

/**
 * The days from `from` to `to` (inclusive) that have a page, oldest first.
 * Only the day column: never any text.
 */
export async function journalDaysBetween(
  ctx: UserContext,
  from: string,
  to: string,
): Promise<string[]> {
  const rows = await db
    .select({ day: journalEntries.day })
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.userId, ctx.userId),
        between(journalEntries.day, from, to),
      ),
    )
    .orderBy(journalEntries.day);
  return rows.map((row) => row.day);
}
