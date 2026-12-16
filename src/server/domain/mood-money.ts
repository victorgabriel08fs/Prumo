// "Dinheiro e humor" (Assistente, flag `assistente_pessoal`): the person's
// own moods over MOOD_INSIGHT_DAYS with variable spending (by day and main
// category), income and the spending of the next day, plus the money of each
// day of the mood history. Sensitive data: never logged. Read only; scoped by
// ctx.userId, no id from the client.

import { statementHref } from "@/components/transactions/statement-params";
import {
  addDays,
  type CategoryMoodShift,
  iso,
  type MoodMoney,
  moodMoney,
} from "@/lib/finance";
import { MOOD_INSIGHT_DAYS } from "@/lib/mood/levels";
import { listCategories } from "./categories";
import { periodMonthOf, type UserContext } from "./context";
import { historyFrom, listMoodEntries, type MoodHistoryDay } from "./mood";
import {
  type DayMoney,
  dayMoneySeries,
  paidExpensesByMainCategoryDay,
  paidMoneyByDay,
} from "./reports";

export type MoodMoneyCategory = CategoryMoodShift & {
  name: string;
  icon: string;
  color: string;
};

export type MoodMoneyDay = MoodHistoryDay & {
  money: DayMoney;
  /** The Extrato of that day. */
  statementHref: string;
};

export type MoodMoneyOverview = {
  from: string;
  to: string;
  money: Omit<MoodMoney, "categories"> & { categories: MoodMoneyCategory[] };
  /** MOOD_HISTORY_DAYS days, today first. */
  history: MoodMoneyDay[];
};

const NO_MONEY: DayMoney = {
  variableCents: 0,
  recurringCents: 0,
  incomeCents: 0,
};

export async function moodMoneyOf(
  ctx: UserContext,
): Promise<MoodMoneyOverview> {
  const from = iso(addDays(ctx.today, -(MOOD_INSIGHT_DAYS - 1)));
  const to = ctx.todayIso;
  // The day after today's mood is not over: the next-day spending stops at
  // yesterday.
  const lastNextDay = iso(addDays(ctx.today, -1));
  const [entries, byDay, byCategory, categories] = await Promise.all([
    listMoodEntries(ctx, { from, to }),
    paidMoneyByDay(ctx, from, to),
    paidExpensesByMainCategoryDay(ctx, from, to, { variableOnly: true }),
    listCategories(ctx.userId, "expense"),
  ]);
  const money = moodMoney({
    from,
    to,
    lastNextDay,
    moods: entries.map((entry) => ({ date: entry.day, level: entry.level })),
    spentByDay: dayMoneySeries(byDay, "variableCents"),
    spentByCategoryDay: byCategory,
    incomeByDay: dayMoneySeries(byDay, "incomeCents"),
  });
  const known = new Map(categories.map((category) => [category.id, category]));
  const currentMonth = periodMonthOf(ctx, ctx.todayIso);
  return {
    from,
    to,
    money: {
      ...money,
      // An archived category has no name to show: leave it out.
      categories: money.categories.flatMap((shift): MoodMoneyCategory[] => {
        const category = known.get(shift.categoryId);
        return category
          ? [
              {
                ...shift,
                name: category.name,
                icon: category.icon,
                color: category.color,
              },
            ]
          : [];
      }),
    },
    history: historyFrom(ctx, entries).map((row) => ({
      ...row,
      money: byDay.get(row.day) ?? NO_MONEY,
      statementHref: statementHref(
        {
          month: periodMonthOf(ctx, row.day),
          day: row.day,
          accountId: null,
          categoryId: null,
          tagId: null,
          kind: null,
          status: null,
          q: "",
        },
        currentMonth,
      ),
    })),
  };
}
