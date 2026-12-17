import { addDays, iso, parse } from "@/lib/finance/dates";
import { formatMoodAverage } from "./levels";

/** Days of the Assistente hub's mood line. */
export const MOOD_LINE_DAYS = 14;
/** Days with a mood the line needs to be worth drawing. */
export const MOOD_LINE_MIN_DAYS = 3;

/**
 * The mood level of each of the last `days` days up to `today`, oldest
 * first (the last item is today); null for a day without an entry. Entries
 * outside the window are ignored; on a repeated day the last one wins.
 */
export function moodDaySeries(
  entries: readonly { day: string; level: number }[],
  today: string,
  days: number = MOOD_LINE_DAYS,
): (number | null)[] {
  const byDay = new Map<string, number>();
  for (const entry of entries) byDay.set(entry.day, entry.level);
  const end = parse(today);
  return Array.from({ length: days }, (_, index) => {
    const date = iso(addDays(end, index - (days - 1)));
    return byDay.get(date) ?? null;
  });
}

/** "Humor médio de 3,8 nos últimos 14 dias; 9 dias registrados." */
export function moodLineSummary(series: readonly (number | null)[]): string {
  const levels = series.filter((level): level is number => level !== null);
  if (levels.length === 0) {
    return `Nenhum humor registrado nos últimos ${series.length} dias.`;
  }
  const average = levels.reduce((sum, level) => sum + level, 0) / levels.length;
  return `Humor médio de ${formatMoodAverage(average)} nos últimos ${series.length} dias; ${levels.length} ${levels.length === 1 ? "dia registrado" : "dias registrados"}.`;
}
