// Quando você gasta (Assistente, flag `assistente_pessoal`): reads the
// person's own small expenses with the time they were entered, the "Foi
// impulso" marks, moods and energy, then hands them to the pure engine. The
// only write is a mark, keyed by (ctx.userId, transaction id) with the
// transaction's owner checked inside the transaction. Sensitive: never log a
// description, an amount or a mark.
import {
  and,
  between,
  eq,
  inArray,
  isNull,
  lt,
  type SQL,
  sql,
} from "drizzle-orm";
import {
  addDays,
  classifyExpenses,
  type Daypart,
  IMPULSE_MIN_EXPENSES,
  type ImpulseExpense,
  type ImpulsePattern,
  impulsePatterns,
  iso,
  lateNights,
  localDateIn,
  parse,
  type SmallExpensesSummary,
  smallExpenseLimit,
  smallExpensesByDaypart,
  smallExpensesSummary,
} from "@/lib/finance";
import { clockLabel } from "@/lib/format/datetime";
import {
  IMPULSE_NOT_FOUND,
  IMPULSE_RECENT_DAYS,
  IMPULSE_RECENT_MAX,
  type ImpulseReason,
} from "@/lib/impulse/copy";
import { MOOD_INSIGHT_DAYS } from "@/lib/mood/levels";
import { localHourIn } from "@/lib/notifications/assistant";
import type { WeekRange } from "@/lib/weekly-review/week";
import { db, type Executor } from "@/server/db/client";
import { categories, impulseMarks, transactions } from "@/server/db/schema";
import { listCategories } from "./categories";
import type { PeriodRange, UserContext } from "./context";
import { DomainError } from "./errors";
import { listMoodEntries } from "./mood";
import { listSleepEntries } from "./sleep";

export { IMPULSE_NOT_FOUND } from "@/lib/impulse/copy";

export type ImpulseExpenseRow = ImpulseExpense & {
  description: string;
  createdAt: Date;
  categoryIcon: string | null;
  categoryColor: string | null;
};

/**
 * Paid expenses from `from` to `to` (inclusive) that can tell when the
 * person spends: entered one by one (no recurrence, installment plan or
 * transfer). The time counts only when entered by hand on the expense's own
 * local day.
 */
export async function impulseExpenses(
  ctx: UserContext,
  { from, to }: { from: string; to: string },
  executor: Executor = db,
): Promise<ImpulseExpenseRow[]> {
  const rows = await executor
    .select({
      id: transactions.id,
      occurredOn: transactions.occurredOn,
      amountCents: transactions.amountCents,
      description: transactions.description,
      createdAt: transactions.createdAt,
      importId: transactions.importId,
      mainCategoryId: sql<
        string | null
      >`coalesce(${categories.parentId}, ${categories.id})`,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
    })
    .from(transactions)
    .leftJoin(
      categories,
      and(
        eq(categories.id, transactions.categoryId),
        eq(categories.userId, ctx.userId),
      ),
    )
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        isNull(transactions.deletedAt),
        eq(transactions.kind, "expense"),
        eq(transactions.status, "paid"),
        between(transactions.occurredOn, from, to),
        isNull(transactions.recurrenceId),
        isNull(transactions.installmentPlanId),
        isNull(transactions.transferId),
        lt(transactions.amountCents, 0),
      ),
    );
  return rows.map((row) => {
    const ms = row.createdAt.getTime();
    const sameDay =
      row.importId === null &&
      iso(localDateIn(ms, ctx.timeZone)) === row.occurredOn;
    return {
      id: row.id,
      date: row.occurredOn,
      cents: -row.amountCents,
      categoryId: row.mainCategoryId,
      createdAtMs: sameDay ? ms : null,
      localHour: sameDay ? localHourIn(ms, ctx.timeZone) : null,
      description: row.description,
      createdAt: row.createdAt,
      categoryIcon: row.categoryIcon,
      categoryColor: row.categoryColor,
    };
  });
}

/** The person's marks (transaction id → "Foi impulso"), all or of `ids`. */
export async function impulseMarksOf(
  ctx: UserContext,
  ids?: readonly string[],
  executor: Executor = db,
): Promise<Map<string, boolean>> {
  if (ids && ids.length === 0) return new Map();
  const filters: SQL[] = [eq(impulseMarks.userId, ctx.userId)];
  if (ids) filters.push(inArray(impulseMarks.transactionId, [...ids]));
  const rows = await executor
    .select({
      transactionId: impulseMarks.transactionId,
      impulse: impulseMarks.impulse,
    })
    .from(impulseMarks)
    .where(and(...filters));
  return new Map(rows.map((row) => [row.transactionId, row.impulse]));
}

export type ImpulsePatternItem = ImpulsePattern & {
  categoryName?: string;
  categoryIcon?: string;
  categoryColor?: string;
};

export type ImpulsePatternsView = {
  from: string;
  to: string;
  limitCents: number;
  enough: boolean;
  patterns: ImpulsePatternItem[];
  /** Expenses of the window marked "Foi impulso". */
  markedImpulse: number;
};

export type ImpulseRecentItem = {
  id: string;
  day: string;
  /** "23h14", the time of the entry. */
  time: string;
  description: string;
  cents: number;
  categoryIcon: string | null;
  categoryColor: string | null;
  reasons: ImpulseReason[];
  /** true "Foi impulso", false "Não foi", null not marked. */
  mark: boolean | null;
};

export type ImpulseOverview = ImpulsePatternsView & {
  /** Small expenses by band of the day (reliable times only). */
  dayparts: { daypart: Daypart; count: number }[];
  recent: ImpulseRecentItem[];
};

/** Names the category of each "category_timing" pattern, leaving out the archived ones. */
function namedPatterns(
  patterns: readonly ImpulsePattern[],
  expenseCategories: readonly {
    id: string;
    name: string;
    icon: string;
    color: string;
  }[],
): ImpulsePatternItem[] {
  const known = new Map(expenseCategories.map((c) => [c.id, c]));
  return patterns.flatMap((pattern): ImpulsePatternItem[] => {
    if (pattern.kind !== "category_timing") return [pattern];
    const category = known.get(pattern.categoryId);
    // An archived category has no name to show: leave it out.
    if (!category) return [];
    return [
      {
        ...pattern,
        categoryName: category.name,
        categoryIcon: category.icon,
        categoryColor: category.color,
      },
    ];
  });
}

function windowOf(ctx: UserContext): { from: string; to: string } {
  return {
    from: iso(addDays(ctx.today, -(MOOD_INSIGHT_DAYS - 1))),
    to: ctx.todayIso,
  };
}

/**
 * The patterns of the last MOOD_INSIGHT_DAYS and the small expenses of the
 * last IMPULSE_RECENT_DAYS that were late at night or in a streak (newest
 * first, those marked "Não foi" included so they can be unmarked), read
 * once.
 */
export async function impulseOverview(
  ctx: UserContext,
): Promise<ImpulseOverview> {
  const { from, to } = windowOf(ctx);
  const [expenses, marks, moods, nights, expenseCategories] = await Promise.all(
    [
      impulseExpenses(ctx, { from, to }),
      impulseMarksOf(ctx),
      listMoodEntries(ctx, { from, to }),
      listSleepEntries(ctx, { from, to }),
      listCategories(ctx.userId, "expense"),
    ],
  );
  const excluded = new Set(
    [...marks].filter(([, impulse]) => !impulse).map(([id]) => id),
  );
  const result = impulsePatterns({
    from,
    to,
    expenses,
    excluded,
    moods: moods.map((mood) => ({ date: mood.day, level: mood.level })),
    energy: nights.map((night) => ({ date: night.day, level: night.energy })),
  });
  const patterns = namedPatterns(result.patterns, expenseCategories);
  const inWindow = new Set(expenses.map((expense) => expense.id));
  const markedImpulse = [...marks].filter(
    ([id, impulse]) => impulse && inWindow.has(id),
  ).length;

  // The window's limit, without leaving out the "Não foi" (they stay listed).
  const recentFrom = iso(addDays(ctx.today, -(IMPULSE_RECENT_DAYS - 1)));
  const flags = classifyExpenses(expenses, result.limitCents);
  const recent = expenses
    .filter((expense) => expense.date >= recentFrom)
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.createdAt.getTime() - a.createdAt.getTime() ||
        b.id.localeCompare(a.id),
    )
    .flatMap((expense): ImpulseRecentItem[] => {
      const flag = flags.get(expense.id);
      const reasons: ImpulseReason[] = [];
      if (flag?.late) reasons.push("late");
      if (flag?.streak) reasons.push("streak");
      if (reasons.length === 0) return [];
      return [
        {
          id: expense.id,
          day: expense.date,
          time: clockLabel(expense.createdAt, ctx.timeZone).replace(":", "h"),
          description: expense.description,
          cents: expense.cents,
          categoryIcon: expense.categoryIcon,
          categoryColor: expense.categoryColor,
          reasons,
          mark: marks.get(expense.id) ?? null,
        },
      ];
    })
    .slice(0, IMPULSE_RECENT_MAX);

  const dayparts = smallExpensesByDaypart(
    expenses,
    result.limitCents,
    excluded,
  );

  return { from, to, ...result, patterns, markedImpulse, dayparts, recent };
}

/** The patterns only (the Humor tab's card). */
export async function impulsePatternsOf(
  ctx: UserContext,
): Promise<ImpulsePatternsView> {
  const {
    recent: _recent,
    dayparts: _dayparts,
    ...view
  } = await impulseOverview(ctx);
  return view;
}

/**
 * Marks an expense of the person as "Foi impulso" (true) or "Não foi"
 * (false), or clears the mark (null).
 */
export async function setImpulseMark(
  ctx: UserContext,
  input: { transactionId: string; impulse: boolean | null },
): Promise<{ transactionId: string; impulse: boolean | null }> {
  const { transactionId, impulse } = input;
  await db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.id, transactionId),
          eq(transactions.userId, ctx.userId),
          eq(transactions.kind, "expense"),
          isNull(transactions.deletedAt),
        ),
      )
      .limit(1);
    if (!owned) throw new DomainError(IMPULSE_NOT_FOUND);
    const key = and(
      eq(impulseMarks.userId, ctx.userId),
      eq(impulseMarks.transactionId, transactionId),
    );
    if (impulse === null) {
      await tx.delete(impulseMarks).where(key);
      return;
    }
    await tx
      .insert(impulseMarks)
      .values({ userId: ctx.userId, transactionId, impulse })
      .onConflictDoUpdate({
        target: [impulseMarks.userId, impulseMarks.transactionId],
        set: { impulse, updatedAt: new Date() },
      });
  });
  return { transactionId, impulse };
}

/**
 * Nights with a small expense late at night in a week and the one before
 * (the weekly review), with the limit of the 90 days up to the week's end;
 * nulls without enough small expenses for patterns.
 */
export async function impulseWeekNights(
  ctx: UserContext,
  week: WeekRange,
  previous: WeekRange,
): Promise<{ week: number | null; previous: number | null }> {
  const to = week.end < ctx.todayIso ? week.end : ctx.todayIso;
  const from = iso(addDays(parse(to), -(MOOD_INSIGHT_DAYS - 1)));
  const [expenses, marks] = await Promise.all([
    impulseExpenses(ctx, { from, to }),
    impulseMarksOf(ctx),
  ]);
  const excluded = new Set(
    [...marks].filter(([, impulse]) => !impulse).map(([id]) => id),
  );
  const eligible = expenses.filter((expense) => !excluded.has(expense.id));
  const flags = classifyExpenses(eligible, smallExpenseLimit(eligible));
  // The same "enough" as the patterns.
  const small = [...flags.values()].filter((flag) => flag.small).length;
  if (small < IMPULSE_MIN_EXPENSES) return { week: null, previous: null };
  return {
    week: lateNights(eligible, flags, week.start, to),
    previous: lateNights(eligible, flags, previous.start, previous.end),
  };
}

export type ImpulseMonth = {
  /** The window has enough small expenses for patterns (and for this summary). */
  enough: boolean;
  limitCents: number;
  month: SmallExpensesSummary;
  previous: SmallExpensesSummary;
  /** Expenses dated in the month marked "Foi impulso". */
  markedImpulse: number;
  pattern: ImpulsePatternItem | null;
};

/**
 * The small expenses of a closed month (the monthly recap): the window is
 * the MOOD_INSIGHT_DAYS up to `range.end` (and the previous month, when it
 * starts earlier), so the limit and "enough" are the patterns' without the
 * "Não foi". The previous month is summed with the same limit (its own
 * median would make the two counts incomparable). The first pattern of the
 * window, if any.
 */
export async function impulseMonth(
  ctx: UserContext,
  range: PeriodRange,
  previous: PeriodRange,
): Promise<ImpulseMonth> {
  const windowFrom = iso(addDays(parse(range.end), -(MOOD_INSIGHT_DAYS - 1)));
  const from = previous.start < windowFrom ? previous.start : windowFrom;
  const to = range.end;
  const [expenses, marks, moods, nights, expenseCategories] = await Promise.all(
    [
      impulseExpenses(ctx, { from, to }),
      impulseMarksOf(ctx),
      listMoodEntries(ctx, { from: windowFrom, to }),
      listSleepEntries(ctx, { from: windowFrom, to }),
      listCategories(ctx.userId, "expense"),
    ],
  );
  const excluded = new Set(
    [...marks].filter(([, impulse]) => !impulse).map(([id]) => id),
  );
  const inWindow = expenses.filter((expense) => expense.date >= windowFrom);
  const result = impulsePatterns({
    from: windowFrom,
    to,
    expenses: inWindow,
    excluded,
    moods: moods.map((mood) => ({ date: mood.day, level: mood.level })),
    energy: nights.map((night) => ({ date: night.day, level: night.energy })),
  });
  const eligible = expenses.filter((expense) => !excluded.has(expense.id));
  const flags = classifyExpenses(eligible, result.limitCents);
  const markedImpulse = expenses.filter(
    (expense) =>
      expense.date >= range.start &&
      expense.date <= range.end &&
      marks.get(expense.id) === true,
  ).length;
  return {
    enough: result.enough,
    limitCents: result.limitCents,
    month: smallExpensesSummary(eligible, flags, range.start, range.end),
    previous: smallExpensesSummary(
      eligible,
      flags,
      previous.start,
      previous.end,
    ),
    markedImpulse,
    pattern: namedPatterns(result.patterns, expenseCategories)[0] ?? null,
  };
}
