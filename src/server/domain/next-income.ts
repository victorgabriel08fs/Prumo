// The next income of the person: the "Próxima receita" notice and the next step
// of the reserve (doc 03 §16). Apart from reminders.ts, which reads them both.
import { addDays, iso, isSpendableAccount } from "@/lib/finance";
import {
  INCOME_HORIZON_DAYS,
  pickNextIncome,
} from "@/lib/notifications/schedule";
import type { UserContext } from "./context";
import { accountsOf, pendingUntil } from "./request-reads";

/**
 * The soonest pending income in an account of the Saldo, from tomorrow up to
 * `horizonDays` ahead (on the same day, the largest); null without one.
 */
export async function nextIncome(
  ctx: UserContext,
  horizonDays: number = INCOME_HORIZON_DAYS,
) {
  const [accounts, pending] = await Promise.all([
    accountsOf(ctx),
    pendingUntil(ctx, iso(addDays(ctx.today, horizonDays))),
  ]);
  const liquidIds = new Set(
    accounts.filter(isSpendableAccount).map((account) => account.id),
  );
  return pickNextIncome(
    pending.filter(
      (entry) => entry.kind === "income" && liquidIds.has(entry.accountId),
    ),
    ctx.todayIso,
    horizonDays,
  );
}
