"use client";

import { useAction } from "next-safe-action/hooks";
import type { FormEvent } from "react";
import { toast } from "sonner";
import { ScrollToHash } from "@/components/app/scroll-to-hash";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { saveMoodAction } from "@/server/actions/assistant";
import type { MoodEntry } from "@/server/domain/mood";
import type { SleepEntry } from "@/server/domain/sleep";
import { MoodFields, moodErrorOf, useMoodDraft } from "./mood-form";
import { SaveLabel } from "./sleep-save-label";
import { SleepTodayRow } from "./sleep-today-row";

/**
 * "Como você está hoje?" on the Assistente (doc 02 §6.21), and below it the
 * night that ended today ("Como foi a noite?"), which opens its sheet.
 */
export function MoodTodayCard({
  day,
  entry,
  sleep,
  sleepDefault,
  sleepWeek,
}: {
  day: string;
  entry: MoodEntry | null;
  sleep: SleepEntry | null;
  /** Where the sleep sheet's hours start without an entry. */
  sleepDefault: number;
  /** The last 7 days: the mean of the nights, and how many were recorded. */
  sleepWeek: { averageMinutes: number | null; recorded: number };
}) {
  const draft = useMoodDraft(entry);
  const save = useAction(saveMoodAction, {
    onSuccess: () => toast("Humor de hoje salvo."),
    onError: ({ error }) => {
      const failure = moodErrorOf(error);
      if (failure.field) draft.setError(failure.field);
      else toast(failure.toast);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.level === null || draft.unchanged) return;
    save.execute({ day, level: draft.level, note: draft.note });
  }

  return (
    <Card id="humor-hoje" className="flex scroll-mt-16 flex-col gap-4">
      <ScrollToHash id="humor-hoje" />
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <MoodFields question="Como você está hoje?" draft={draft} />
        <Button
          type="submit"
          className="w-full sm:w-auto sm:min-w-32 sm:self-end"
          disabled={draft.level === null || draft.unchanged}
          loading={save.isPending}
        >
          <SaveLabel saved={draft.unchanged} />
        </Button>
      </form>
      <SleepTodayRow
        day={day}
        entry={sleep}
        defaultMinutes={sleepDefault}
        weekAverage={sleepWeek.recorded > 0 ? sleepWeek.averageMinutes : null}
      />
    </Card>
  );
}
