// The facts behind "Primeiros passos" (doc 02 §6.3), one cheap query each, and
// only while the person is new.
import { and, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import {
  buildFirstSteps,
  type FirstSteps,
  firstStepsVisible,
} from "@/lib/home/first-steps";
import { db, type Executor } from "@/server/db/client";
import { budgets, goals, shareMembers, transactions } from "@/server/db/schema";
import type { UserContext } from "./context";
import { accountStartedOn } from "./tips";

/**
 * Invited someone, or is active in a group someone else invited them to. The
 * owner's own row of a new group (invited by themself) does not count.
 */
async function hasShare(userId: string, run: Executor): Promise<boolean> {
  const rows = await run
    .select({ id: shareMembers.id })
    .from(shareMembers)
    .where(
      or(
        and(
          eq(shareMembers.invitedBy, userId),
          or(isNull(shareMembers.userId), ne(shareMembers.userId, userId)),
        ),
        and(
          eq(shareMembers.userId, userId),
          eq(shareMembers.status, "active"),
          isNotNull(shareMembers.invitedBy),
          ne(shareMembers.invitedBy, userId),
        ),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * The card's steps, or null when it does not show: after the first 30 days or
 * with everything done. For a person who already has an account.
 */
export async function firstSteps(
  ctx: UserContext,
  {
    sharing,
    importing,
    createdAt,
    executor = db,
  }: {
    sharing: boolean;
    importing: boolean;
    createdAt?: Date;
    executor?: Executor;
  },
): Promise<FirstSteps | null> {
  const { userId } = ctx;
  const startedOn = await accountStartedOn(userId, {
    createdAt,
    timeZone: ctx.timeZone,
    executor,
  });
  if (!startedOn || !firstStepsVisible({ startedOn, today: ctx.todayIso })) {
    return null;
  }
  const [transaction, budget, goal, share] = await Promise.all([
    executor
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.kind, ["income", "expense"]),
          isNull(transactions.deletedAt),
        ),
      )
      .limit(1),
    executor
      .select({ id: budgets.id })
      .from(budgets)
      .where(eq(budgets.userId, userId))
      .limit(1),
    // Archived ones count too: the person has made one.
    executor
      .select({ id: goals.id })
      .from(goals)
      .where(eq(goals.userId, userId))
      .limit(1),
    sharing ? hasShare(userId, executor) : null,
  ]);
  return buildFirstSteps({
    hasTransaction: transaction.length > 0,
    hasBudget: budget.length > 0,
    hasGoal: goal.length > 0,
    importing,
    hasShare: share,
  });
}
