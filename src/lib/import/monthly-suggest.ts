/**
 * "Isso parece mensal": expenses that came at the same rhythm in the last
 * three months and whose latest one just arrived in an import. Pure: the
 * caller reads the entries and the recurrences, this only decides.
 */
import { daysBetween, daysInMonth, parse } from "@/lib/finance/dates";
import { learnablePattern, merchantKey } from "./suggest";
import { MAX_DESCRIPTION_LENGTH } from "./text";

/** Occurrences in a row that make a monthly expense. */
const OCCURRENCES = 3;
/** Days between two of them, and how old the last one may be. */
const MIN_GAP_DAYS = 26;
const MAX_GAP_DAYS = 35;
/** How far the day of an existing recurrence may be from the usual one. */
const SAME_DAY_WINDOW = 3;
/** Days of history that can hold a match (the last one and two gaps back). */
export const MONTHLY_LOOKBACK_DAYS = 130;
export const MAX_MONTHLY_SUGGESTIONS = 3;

/**
 * A paid expense of the ledger that nothing schedules yet: no recurrence,
 * installment, transfer or goal.
 */
export type MonthlyEntry = {
  id: string;
  accountId: string;
  occurredOn: string;
  /** Signed cents (negative = money out). */
  amountCents: number;
  description: string;
};

/** An expense recurrence of the person, whatever its state. */
export type MonthlyRule = {
  accountId: string;
  description: string;
  amountCents: number;
  freq: string;
  interval: number;
  byMonthDay: number | null;
  startOn: string;
  endOn: string | null;
  paused: boolean;
};

export type MonthlyMatch<T extends MonthlyEntry = MonthlyEntry> = {
  /** The latest occurrence, the one the import brought. */
  entry: T;
  /** Usual day of the month; 31 is the last day of any month. */
  day: number;
};

/**
 * What identifies the merchant of a monthly expense (and of a dismissal), or
 * null when the description only says how the money moved.
 */
export function monthlyKey(description: string): string | null {
  if (!learnablePattern(description)) return null;
  const key = merchantKey(description).slice(0, MAX_DESCRIPTION_LENGTH).trim();
  return key === "" ? null : key;
}

/** Up to 10% apart, measured on the latest amount. */
const closeAmount = (amount: number, latest: number) =>
  Math.abs(amount - latest) * 10 <= Math.abs(latest);

/** The most common day; a tie goes to the latest among the tied ones. */
function usualDay(dates: readonly string[]): number {
  const parsed = dates.map(parse);
  if (parsed.every((d) => d.day === daysInMonth(d.year, d.month))) return 31;
  const uses = new Map<number, number>();
  for (const { day } of parsed) uses.set(day, (uses.get(day) ?? 0) + 1);
  let best = 0;
  for (const { day } of parsed) {
    if ((uses.get(day) ?? 0) >= (uses.get(best) ?? 0)) best = day;
  }
  return best;
}

/** Days apart in the month, with the 31st next to the 1st. */
function dayDistance(a: number, b: number): number {
  const apart = Math.abs(a - b);
  return Math.min(apart, 31 - apart);
}

const oldestFirst = (a: MonthlyEntry, b: MonthlyEntry) =>
  a.occurredOn === b.occurredOn
    ? a.id < b.id
      ? -1
      : 1
    : a.occurredOn < b.occurredOn
      ? -1
      : 1;

export function detectMonthly<T extends MonthlyEntry>(input: {
  entries: readonly T[];
  importedIds: ReadonlySet<string>;
  recurrences: readonly MonthlyRule[];
  /** Keys the person does not want suggested again. */
  dismissed: ReadonlySet<string>;
  today: string;
  limit?: number;
}): MonthlyMatch<T>[] {
  const today = parse(input.today);
  const groups = new Map<string, T[]>();
  for (const entry of input.entries) {
    const key = monthlyKey(entry.description);
    if (!key || input.dismissed.has(key)) continue;
    const group = `${entry.accountId}|${key}`;
    groups.set(group, [...(groups.get(group) ?? []), entry]);
  }
  // Paused ones do not count: that is what "Desfazer" leaves behind.
  const rules = input.recurrences.filter((rule) => !rule.paused);
  const scheduled = new Set(rules.map((rule) => monthlyKey(rule.description)));
  const active = rules.filter(
    (rule) =>
      rule.freq === "monthly" &&
      rule.interval === 1 &&
      (rule.endOn === null || rule.endOn >= input.today),
  );

  const matches: MonthlyMatch<T>[] = [];
  for (const [group, entries] of groups) {
    if (scheduled.has(group.slice(group.indexOf("|") + 1))) continue;
    // Neighbours in the group: another one in between breaks the rhythm.
    const last = entries.sort(oldestFirst).slice(-OCCURRENCES);
    const latest = last[last.length - 1];
    if (!latest || last.length < OCCURRENCES) continue;
    if (!input.importedIds.has(latest.id)) continue;
    if (daysBetween(parse(latest.occurredOn), today) > MAX_GAP_DAYS) continue;
    const steady = last.every((entry, index) => {
      if (!closeAmount(entry.amountCents, latest.amountCents)) return false;
      const previous = last[index - 1];
      if (!previous) return true;
      const gap = daysBetween(
        parse(previous.occurredOn),
        parse(entry.occurredOn),
      );
      return gap >= MIN_GAP_DAYS && gap <= MAX_GAP_DAYS;
    });
    if (!steady) continue;
    const day = usualDay(last.map((entry) => entry.occurredOn));
    // The same bill under another name.
    const covered = active.some(
      (rule) =>
        rule.accountId === latest.accountId &&
        closeAmount(rule.amountCents, latest.amountCents) &&
        dayDistance(rule.byMonthDay ?? parse(rule.startOn).day, day) <=
          SAME_DAY_WINDOW,
    );
    if (!covered) matches.push({ entry: latest, day });
  }
  return matches
    .sort(
      (a, b) =>
        Math.abs(b.entry.amountCents) - Math.abs(a.entry.amountCents) ||
        oldestFirst(a.entry, b.entry),
    )
    .slice(0, input.limit ?? MAX_MONTHLY_SUGGESTIONS);
}
