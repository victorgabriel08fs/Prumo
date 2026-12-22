// The emergency reserve (doc 03 §16): one of the person's goals, marked with
// how many months of their cost it covers. Its money, contributions and
// projection are the goal's; here are the target, the coverage and the steps.
import { and, between, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { cache } from "react";
import { uuidv7 } from "uuidv7";
import {
  addMonths,
  isBenefitType,
  iso,
  isoMonth,
  monthStart,
  monthsCovered,
  type ReserveProjections,
  reserveProjections,
  reserveTarget,
  targetIsStale,
  toYearMonth,
} from "@/lib/finance";
import { db } from "@/server/db/client";
import {
  finAccounts,
  goals,
  type ReserveMonths,
  transactions,
} from "@/server/db/schema";
import { requireAccount } from "./accounts";
import type { UserContext } from "./context";
import { DomainError, notFound } from "./errors";
import { type GoalDetail, getGoal, goalContributions } from "./goals";
import { nextIncome } from "./next-income";
import { lockPerson } from "./person-lock";
import {
  monthlyCostReader,
  type PersonMonthlyCost,
  savingsOverview,
} from "./savings";

/** Months of contributions on screen, the current one included. */
export const RESERVE_CONTRIBUTION_MONTHS = 6;
/** How far ahead the reserve looks for the next income. */
export const RESERVE_INCOME_HORIZON_DAYS = 45;

export type ReserveContribution = {
  /** Calendar month, `YYYY-MM`, as in the goal's detail. */
  month: string;
  cents: number;
};

/**
 * What went into the reserve in each of the last 6 months, oldest first; the
 * last one is the current month, up to today. With a linked account, what
 * came into it; without one, the contributions that left another account.
 * An amount only added to the saved value has no date and is not here.
 */
export async function reserveContributions(
  ctx: UserContext,
  goal: Pick<GoalDetail, "id" | "accountId" | "linked">,
): Promise<ReserveContribution[]> {
  if (goal.linked) {
    return (await goalContributions(ctx, goal))
      .slice(-RESERVE_CONTRIBUTION_MONTHS)
      .map((item) => ({ month: item.month, cents: item.contributionCents }));
  }
  const first = addMonths(
    toYearMonth(ctx.today),
    1 - RESERVE_CONTRIBUTION_MONTHS,
  );
  const rows = await db
    .select({
      month: sql<string>`to_char(${transactions.occurredOn}, 'YYYY-MM')`,
      cents: sql<number>`-sum(${transactions.amountCents})`.mapWith(Number),
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, ctx.userId),
        eq(transactions.goalId, goal.id),
        eq(transactions.kind, "adjustment"),
        eq(transactions.status, "paid"),
        isNull(transactions.deletedAt),
        between(transactions.occurredOn, iso(monthStart(first)), ctx.todayIso),
      ),
    )
    .groupBy(sql`1`);
  const byMonth = new Map(rows.map((row) => [row.month, row.cents]));
  return Array.from({ length: RESERVE_CONTRIBUTION_MONTHS }, (_, index) => {
    const month = isoMonth(addMonths(first, index));
    return { month, cents: Math.max(0, byMonth.get(month) ?? 0) };
  });
}

export type ReserveDetail = {
  goal: GoalDetail & { reserveMonths: ReserveMonths };
  /** Reached: "Reserva completa". */
  complete: boolean;
  /**
   * What a month costs behind `monthsCovered`: the person's own when there is
   * history, otherwise the one the target was made from.
   */
  costCents: number;
  /** Months of cost the saved amount covers, cut to one decimal. */
  monthsCovered: number;
  /** The target at today's cost, when it moved by 10% or more; null: up to date. */
  newTargetCents: number | null;
  /** Oldest first, 6 months. */
  contributions: ReserveContribution[];
  /** "Próximo passo". Null when complete or without a planned contribution. */
  nextStep: {
    amountCents: number;
    /** Contributed this month (the last of `contributions`). */
    savedCents: number;
    /** The month's plan is met. */
    done: boolean;
    /** Day of the next expected income (`YYYY-MM-DD`), up to 45 days ahead. */
    incomeOn: string | null;
  } | null;
  /** At the plan, and with the total of the opportunities on top. */
  projections: ReserveProjections;
};

export type ReserveOverview = {
  /** Null without a reserve: the invitation or the form. */
  reserve: ReserveDetail | null;
  /** What the person's month costs; null without a whole closed month. */
  cost: PersonMonthlyCost | null;
  /** The total of the opportunities, per month ("com a economia"). */
  savingCents: number;
};

/**
 * The reserve's page, the highlight of Economizar and the Início's block.
 * Once per request, while rendering: never after a write in the same action.
 */
export const reserveOverview = cache(
  async (ctx: UserContext): Promise<ReserveOverview> => {
    const [{ cost, totalCents }, [row]] = await Promise.all([
      savingsOverview(ctx),
      db
        .select({ id: goals.id })
        .from(goals)
        .where(
          and(
            eq(goals.userId, ctx.userId),
            isNotNull(goals.reserveMonths),
            isNull(goals.archivedAt),
          ),
        ),
    ]);
    const goal = row ? await getGoal(ctx, row.id) : null;
    if (!goal?.reserveMonths) {
      return { reserve: null, cost, savingCents: totalCents };
    }
    const { reserveMonths } = goal;
    const [contributions, income] = await Promise.all([
      reserveContributions(ctx, goal),
      nextIncome(ctx, RESERVE_INCOME_HORIZON_DAYS),
    ]);
    const complete = goal.currentCents >= goal.targetCents;
    const costCents =
      cost?.totalCents ??
      Math.max(1, Math.round(goal.targetCents / reserveMonths));
    const target = cost ? reserveTarget(cost.totalCents, reserveMonths) : null;
    const savedCents = contributions.at(-1)?.cents ?? 0;
    return {
      reserve: {
        goal: { ...goal, reserveMonths },
        complete,
        costCents,
        monthsCovered: monthsCovered(goal.currentCents, costCents),
        newTargetCents:
          target !== null && targetIsStale(goal.targetCents, target)
            ? target
            : null,
        contributions,
        nextStep:
          complete || goal.monthlyPlanCents === 0
            ? null
            : {
                amountCents: goal.monthlyPlanCents,
                savedCents,
                done: savedCents >= goal.monthlyPlanCents,
                incomeOn: income?.occurredOn ?? null,
              },
        projections: reserveProjections(
          {
            currentCents: goal.currentCents,
            targetCents: goal.targetCents,
            monthlyCents: goal.monthlyPlanCents,
            monthlyRate: goal.monthlyRate,
            today: toYearMonth(ctx.today),
          },
          totalCents,
        ),
      },
      cost,
      savingCents: totalCents,
    };
  },
);

// Writes ----------------------------------------------------------------------

export type SaveReserveInput = {
  months: ReserveMonths;
  /** Planned contribution; 0: none. */
  monthlyPlanCents: number;
  /**
   * "Quanto custa o seu mês?": used only without a whole closed month, when
   * there is nothing to calculate from.
   */
  monthlyCostCents?: number;
} & (
  | { goalId: string }
  | {
      /** A new goal. */
      goalId: null;
      accountId: string | null;
      /** Saved already; ignored with a linked account (its balance counts). */
      savedCents: number;
    }
);

/** Name, icon and color of a reserve made here. */
const NEW_RESERVE = {
  name: "Reserva de emergência",
  icon: "piggy-bank",
  color: "cat-3",
} as const;

/** The reserve is money kept: never a card's limit nor a benefit. */
function assertReserveAccount(type: string) {
  if (type === "credit_card") {
    throw new DomainError("A reserva fica numa conta, não num cartão.");
  }
  if (isBenefitType(type)) {
    throw new DomainError("A reserva fica numa conta, não num benefício.");
  }
}

/**
 * Creates the reserve, turns a goal into it or adjusts the one there is. The
 * target is always calculated here. In an existing goal only the target, the
 * contribution and the mark change. The reserve before it goes back to being
 * a common goal.
 */
export async function saveReserve(
  ctx: UserContext,
  input: SaveReserveInput,
): Promise<{ goalId: string; targetCents: number }> {
  const readCost = await monthlyCostReader(ctx);
  return db.transaction(async (tx) => {
    await lockPerson(ctx, tx);
    if (input.goalId === null) {
      if (input.accountId) {
        assertReserveAccount(
          (await requireAccount(tx, ctx.userId, input.accountId)).type,
        );
      }
    } else {
      const [goal] = await tx
        .select({ accountId: goals.accountId })
        .from(goals)
        .where(
          and(
            eq(goals.id, input.goalId),
            eq(goals.userId, ctx.userId),
            isNull(goals.archivedAt),
          ),
        )
        .for("update");
      if (!goal) throw notFound("Meta");
      // An archived account no longer counts as linked (goals.ts).
      const [linked] = goal.accountId
        ? await tx
            .select({ type: finAccounts.type })
            .from(finAccounts)
            .where(
              and(
                eq(finAccounts.id, goal.accountId),
                eq(finAccounts.userId, ctx.userId),
                isNull(finAccounts.archivedAt),
              ),
            )
        : [];
      if (linked) assertReserveAccount(linked.type);
    }

    const costCents =
      (await readCost(tx))?.totalCents ?? input.monthlyCostCents ?? 0;
    if (costCents <= 0) {
      throw new DomainError(
        "Ainda não dá para calcular. Informe quanto custa o seu mês.",
      );
    }
    const targetCents = reserveTarget(costCents, input.months);
    // The mark is unique per person: the one before goes first.
    await tx
      .update(goals)
      .set({ reserveMonths: null })
      .where(
        and(
          eq(goals.userId, ctx.userId),
          isNotNull(goals.reserveMonths),
          input.goalId === null ? undefined : ne(goals.id, input.goalId),
        ),
      );
    const values = {
      targetCents,
      monthlyPlanCents: input.monthlyPlanCents || null,
      reserveMonths: input.months,
    };
    if (input.goalId !== null) {
      await tx
        .update(goals)
        .set(values)
        .where(and(eq(goals.id, input.goalId), eq(goals.userId, ctx.userId)));
      return { goalId: input.goalId, targetCents };
    }
    const goalId = uuidv7();
    await tx.insert(goals).values({
      id: goalId,
      userId: ctx.userId,
      ...NEW_RESERVE,
      ...values,
      accountId: input.accountId,
      initialCents: input.accountId ? 0 : Math.max(0, input.savedCents),
    });
    return { goalId, targetCents };
  });
}

/** "Deixar de usar como reserva": it stays, as a common goal. */
export async function clearReserve(ctx: UserContext): Promise<void> {
  const cleared = await db
    .update(goals)
    .set({ reserveMonths: null })
    .where(
      and(
        eq(goals.userId, ctx.userId),
        isNotNull(goals.reserveMonths),
        isNull(goals.archivedAt),
      ),
    )
    .returning({ id: goals.id });
  if (cleared.length === 0) throw notFound("Reserva");
}
