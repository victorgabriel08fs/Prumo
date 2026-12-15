"use client";

import { Moon } from "lucide-react";
import { useSheetTarget } from "@/components/planning/form/use-sheet";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import {
  ENERGY_LABELS,
  formatSleepAverage,
  formatSleepDuration,
  SLEEP_QUALITY_PHRASES,
} from "@/lib/sleep/rules";
import type { SleepEntry } from "@/server/domain/sleep";
import { SleepEntrySheet } from "./sleep-entry-sheet";

/**
 * The night that ended today, inside the Resumo's mood card: "Noite: 7h30 ·
 * dormiu bem" and "Energia alta · média de 7 dias: 7h05" with "Editar", or
 * "Como foi a noite?" and "Média de 7 dias: 7h05" with "Registrar" (the mean
 * only with a recorded night in the last 7 days); both open the sheet of
 * today.
 */
export function SleepTodayRow({
  day,
  entry,
  defaultMinutes,
  weekAverage,
}: {
  day: string;
  entry: SleepEntry | null;
  defaultMinutes: number;
  /** Mean of the last 7 days; null without any recorded night. */
  weekAverage: number | null;
}) {
  const sheet = useSheetTarget<{ day: string }>();
  const average =
    weekAverage === null
      ? null
      : `Média de 7 dias: ${formatSleepAverage(weekAverage)}`;
  return (
    <div className="flex items-center gap-3 border-t border-border pt-4">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-2"
      >
        <Moon className="size-5" strokeWidth={1.75} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        {entry ? (
          <>
            <span className="text-body text-fg">
              Noite: {formatSleepDuration(entry.minutes)} ·{" "}
              {SLEEP_QUALITY_PHRASES[entry.quality].toLowerCase()}
            </span>
            <span className="text-caption text-fg-2">
              Energia {ENERGY_LABELS[entry.energy].toLowerCase()}
              {average ? ` · ${average.toLowerCase()}` : ""}
            </span>
          </>
        ) : (
          <>
            <span className="text-body text-fg">Como foi a noite?</span>
            {average ? (
              <span className="text-caption text-fg-2">{average}</span>
            ) : null}
          </>
        )}
      </div>
      <Button variant="secondary" size="sm" onClick={() => sheet.show({ day })}>
        {entry ? "Editar" : "Registrar"}
      </Button>
      <Sheet open={sheet.isOpen} onOpenChange={sheet.onOpenChange}>
        {sheet.target ? (
          <SleepEntrySheet
            key={sheet.key}
            day={day}
            dayLabel="Hoje"
            entry={entry}
            defaultMinutes={defaultMinutes}
            onDone={sheet.close}
            savedToast="Sono de hoje salvo."
          />
        ) : null}
      </Sheet>
    </div>
  );
}
