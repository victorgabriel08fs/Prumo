import Link from "next/link";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { dayOfWeek, parse } from "@/lib/finance/dates";
import { weekdayDateLabel } from "@/lib/format/date";
import { WEEKDAY_SHORT } from "@/lib/habits/labels";
import { cn } from "@/lib/utils";
import { daysWrittenLabel } from "@/lib/weekly-review/labels";
import { journalDayHref } from "./journal-prompts-ui";

/**
 * "Diário" of the week: how many days have a page and the seven days, each
 * written one a 44px link to its page. Never any text of a page.
 */
export function WeekJournalCard({
  days,
  written,
  today,
}: {
  days: readonly string[];
  written: readonly string[];
  today: string;
}) {
  const wrote = new Set(written);
  return (
    <Card
      role="region"
      aria-labelledby="semana-diario"
      className="flex flex-col gap-3"
    >
      <CardHeader className="mb-0">
        <CardTitle id="semana-diario">Diário</CardTitle>
        <span className="text-caption text-fg-2">
          {daysWrittenLabel(written.length)}
        </span>
      </CardHeader>
      <ul className="grid grid-cols-7 justify-items-center gap-1">
        {days.map((day) => {
          const letter = WEEKDAY_SHORT[dayOfWeek(parse(day))];
          const future = day > today;
          const has = wrote.has(day);
          const dot = (
            <span
              aria-hidden="true"
              className={cn(
                "flex size-8 items-center justify-center rounded-full text-caption",
                has
                  ? "bg-primary font-semibold text-on-primary"
                  : future
                    ? "border border-border text-fg-3"
                    : "border border-border-strong font-semibold text-fg-2",
              )}
            >
              {letter}
            </span>
          );
          return (
            <li key={day}>
              {has ? (
                <Link
                  href={journalDayHref(day)}
                  aria-label={`Página de ${weekdayDateLabel(day)}`}
                  className="flex size-11 items-center justify-center rounded-full transition-colors hover:bg-surface-2"
                >
                  {dot}
                </Link>
              ) : (
                <span className="flex size-11 items-center justify-center">
                  {dot}
                  <span className="sr-only">
                    {`${weekdayDateLabel(day)}: sem página`}
                  </span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
