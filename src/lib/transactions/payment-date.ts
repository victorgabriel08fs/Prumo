// When a pending entry is marked as paid on a day other than its date, the
// person says when the payment happened. The rule is pure: the screens only
// draw what it returns, and the server re-checks the chosen date.

export type PaymentChoice = "record" | "today" | "other";

/** What the person is offered; `suggested` is the one to preselect. */
export type PaymentDateChoices = {
  options: PaymentChoice[];
  suggested: PaymentChoice;
};

type Dated = { occurredOn: string; today: string };

/**
 * The only place that decides which choice is suggested: a fixed bill (it
 * comes from a recurrence) was most likely paid on its own day, a variable
 * one is being paid now.
 */
export function suggestedPaymentChoice(recurring: boolean): PaymentChoice {
  return recurring ? "record" : "today";
}

/**
 * The choices for marking an entry as paid, or `null` when its date is today
 * (it is paid right away). A date in the future cannot be "the day of the
 * record", since a payment never happens ahead of time.
 */
export function paymentDateChoices(
  input: Dated & { recurring: boolean },
): PaymentDateChoices | null {
  const { occurredOn, today, recurring } = input;
  if (occurredOn === today) return null;
  if (occurredOn > today)
    return { options: ["today", "other"], suggested: "today" };
  return {
    options: ["record", "today", "other"],
    suggested: suggestedPaymentChoice(recurring),
  };
}

/** What decides whether an entry's date may follow the payment. */
export type MovableEntry = {
  invoiceId?: string | null;
  goalId?: string | null;
  installment?: unknown;
  installmentPlanId?: string | null;
  accountType?: string | null;
  /** Already known to be paid on its own day (a flag computed on the server). */
  dateLocked?: boolean;
};

/** Credit-card, goal-contribution and installment entries are paid right away. */
export function canAskPaymentDate(item: MovableEntry): boolean {
  return !(
    item.dateLocked ||
    item.invoiceId ||
    item.goalId ||
    item.installment ||
    item.installmentPlanId ||
    item.accountType === "credit_card"
  );
}

/** The date a choice stands for, never after today. */
export function resolvePaymentDate(
  choice: PaymentChoice,
  input: Dated & { other?: string | null },
): string {
  const { occurredOn, today, other } = input;
  const date =
    choice === "record"
      ? occurredOn
      : choice === "today"
        ? today
        : (other ?? today);
  return date > today ? today : date;
}

/** One entry of a batch marked as paid together. */
export type BatchEntry = MovableEntry & { occurredOn: string };

const asksDate = (item: BatchEntry, today: string) =>
  canAskPaymentDate(item) && item.occurredOn !== today;

/**
 * The choices for paying several entries at once, or `null` when none of them
 * has a date to ask about (all paid right away). "record" stands for each
 * entry's own day and is suggested only when every one of them is a fixed bill.
 */
export function batchPaymentDateChoices(
  items: readonly (BatchEntry & { recurring: boolean })[],
  today: string,
): PaymentDateChoices | null {
  const asked = items.filter((item) => asksDate(item, today));
  if (asked.length === 0) return null;
  if (asked.every((item) => item.occurredOn > today))
    return { options: ["today", "other"], suggested: "today" };
  return {
    options: ["record", "today", "other"],
    suggested: suggestedPaymentChoice(asked.every((item) => item.recurring)),
  };
}

/**
 * The date an entry of a batch takes when paid, or `null` when it keeps its
 * own. A chosen `paidOn` counts for the ones dated today too; null means "each
 * one on its record's day", today at the latest.
 */
export function batchPaidOn(
  item: BatchEntry,
  paidOn: string | null,
  today: string,
): string | null {
  if (!canAskPaymentDate(item)) return null;
  const date = paidOn ?? (item.occurredOn < today ? item.occurredOn : today);
  return date === item.occurredOn ? null : date;
}
