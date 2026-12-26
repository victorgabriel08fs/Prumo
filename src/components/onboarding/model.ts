/**
 * Pure logic of the onboarding (doc 02 §6.2): what to save for the categories,
 * the labels of the stages and the geometry of the month strip.
 */
import {
  addMonths,
  atDay,
  daysBetween,
  iso,
  parseMonth,
  periodDays,
  periodForMonth,
} from "@/lib/finance";
import { monthLabel, monthNameLabel, periodLabel } from "@/lib/format/date";

export type CategoryChange = { id: string; archived: boolean };

/**
 * What to send so the server matches the switches: `off` is what the person
 * turned off, `archived` what the server already has archived. Archiving comes
 * before restoring.
 */
export function categoryChanges(
  off: ReadonlySet<string>,
  archived: ReadonlySet<string>,
): CategoryChange[] {
  return [
    ...[...off]
      .filter((id) => !archived.has(id))
      .map((id) => ({ id, archived: true })),
    ...[...archived]
      .filter((id) => !off.has(id))
      .map((id) => ({ id, archived: false })),
  ];
}

/** The server's archived set after one change went through. */
export function applyChange(
  archived: ReadonlySet<string>,
  change: CategoryChange,
): Set<string> {
  const next = new Set(archived);
  if (change.archived) next.add(change.id);
  else next.delete(change.id);
  return next;
}

/** "16 de 18 ligadas" · "1 de 18 ligada" · "Nenhuma ligada". */
export function categoryCountLabel(on: number, total: number): string {
  if (on === 0) return "Nenhuma ligada";
  return `${on} de ${total} ${on === 1 ? "ligada" : "ligadas"}`;
}

/** "16 categorias ligadas" · "1 categoria ligada" (the final summary). */
export function categorySummaryLabel(on: number): string {
  if (on === 0) return "Nenhuma categoria ligada";
  return `${on} ${on === 1 ? "categoria ligada" : "categorias ligadas"}`;
}

/** "1 conta cadastrada" · "3 contas cadastradas". */
export function accountCountLabel(count: number): string {
  return count === 1 ? "1 conta cadastrada" : `${count} contas cadastradas`;
}

export function startDaySummary(startDay: number): string {
  return `Seu mês começa no dia ${startDay}`;
}

function capitalize(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/** "5/out a 4/nov": the financial month that starts on `startDay` of `month`. */
export function periodRange(month: string, startDay: number): string {
  const period = periodForMonth(parseMonth(month), startDay);
  return periodLabel(iso(period.start), iso(period.end)).replace(" – ", " a ");
}

/** "Outubro vai de 5/out a 4/nov." for the current month and a start day. */
export function periodExample(month: string, startDay: number): string {
  const name = monthLabel(month).split(" de ")[0] ?? month;
  return `${capitalize(name)} vai de ${periodRange(month, startDay)}.`;
}

export type MonthStrip = {
  firstLabel: string;
  secondLabel: string;
  /** Share of the strip taken by the first month. */
  firstDays: number;
  /** Where the financial month starts, as a share of the strip. */
  offset: number;
  /** How long it is, as a share of the strip. */
  length: number;
};

/**
 * The strip of the "Seu mês" stage: two calendar months side by side, with the
 * financial month of the first one (which may run into the second) over them.
 */
export function monthStrip(month: string, startDay: number): MonthStrip {
  const first = parseMonth(month);
  const second = addMonths(first, 1);
  const third = addMonths(first, 2);
  const firstStart = atDay(first.year, first.month, 1);
  const firstDays = daysBetween(
    firstStart,
    atDay(second.year, second.month, 1),
  );
  const total = daysBetween(firstStart, atDay(third.year, third.month, 1));
  const period = periodForMonth(first, startDay);
  const secondName = `${second.year}-${String(second.month).padStart(2, "0")}`;
  return {
    firstLabel: capitalize(monthNameLabel(month)),
    secondLabel: capitalize(monthNameLabel(secondName)),
    firstDays: firstDays / total,
    offset: (startDay - 1) / total,
    length: periodDays(period) / total,
  };
}
