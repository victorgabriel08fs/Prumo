// Patterns of the mood with spending and income (Assistente, flag
// `assistente_pessoal`): reads the person's own moods, variable spending (by
// day and main category; no recurrences nor installments, as "Dinheiro e
// humor") and paid income over MOOD_INSIGHT_DAYS, then hands them to the pure
// engine. Read only; scoped by ctx.userId.
import { addDays, iso, type MoodPattern, moodPatterns } from "@/lib/finance";
import { MOOD_INSIGHT_DAYS } from "@/lib/mood/levels";
import { listCategories } from "./categories";
import type { UserContext } from "./context";
import { listMoodEntries } from "./mood";
import {
  dayMoneySeries,
  paidExpensesByMainCategoryDay,
  paidMoneyByDay,
} from "./reports";

export type MoodPatternItem = MoodPattern & {
  categoryName?: string;
  categoryIcon?: string;
  categoryColor?: string;
};

export type MoodPatterns = {
  from: string;
  to: string;
  patterns: MoodPatternItem[];
};

export async function moodPatternsOf(ctx: UserContext): Promise<MoodPatterns> {
  return moodPatternsBetween(
    ctx,
    iso(addDays(ctx.today, -(MOOD_INSIGHT_DAYS - 1))),
    ctx.todayIso,
  );
}

/** The patterns of the window [from, to] (a month that is over ends it earlier). */
export async function moodPatternsBetween(
  ctx: UserContext,
  from: string,
  to: string,
): Promise<MoodPatterns> {
  const [entries, money, byCategory, categories] = await Promise.all([
    listMoodEntries(ctx, { from, to }),
    paidMoneyByDay(ctx, from, to),
    paidExpensesByMainCategoryDay(ctx, from, to, { variableOnly: true }),
    listCategories(ctx.userId, "expense"),
  ]);
  if (entries.length === 0) return { from, to, patterns: [] };
  const known = new Map(categories.map((category) => [category.id, category]));
  const patterns = moodPatterns({
    from,
    to,
    moods: entries.map((entry) => ({ date: entry.day, level: entry.level })),
    spentByDay: dayMoneySeries(money, "variableCents"),
    spentByCategoryDay: byCategory,
    incomeByDay: dayMoneySeries(money, "incomeCents"),
  });
  return {
    from,
    to,
    patterns: patterns.flatMap((pattern): MoodPatternItem[] => {
      if (pattern.kind !== "category_mood") return [pattern];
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
    }),
  };
}
