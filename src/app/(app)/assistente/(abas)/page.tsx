import type { Metadata } from "next";
import { Suspense } from "react";
import { HabitsTodayCard } from "@/components/assistant/habits-today-card";
import { JournalHubCard } from "@/components/assistant/journal-hub-card";
import { MoodMoneyCard } from "@/components/assistant/mood-money-card";
import { MoodTodayCard } from "@/components/assistant/mood-today-card";
import { NextStepsCard } from "@/components/assistant/next-steps-card";
import { PatternsCard } from "@/components/assistant/patterns-card";
import { WeeklyReviewCard } from "@/components/assistant/weekly-review-card";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { pickHabitMoodHighlight } from "@/lib/habits/mood-cross";
import { moodDaySeries } from "@/lib/mood/series";
import { weekMood } from "@/lib/weekly-review/mood";
import { currentWeekStart, weekRange } from "@/lib/weekly-review/week";
import { requireAssistant } from "@/server/assistant-gate";
import { getUserContext } from "@/server/domain/context";
import { listGoalOptions } from "@/server/domain/goals";
import {
  habitMoodEntries,
  habitsDueToday,
  habitsOverview,
  habitsWithMood,
} from "@/server/domain/habits";
import { journalHub } from "@/server/domain/journal";
import { getMoodEntry, moodSpendingInsight } from "@/server/domain/mood";
import { moodPatternsOf } from "@/server/domain/mood-patterns";
import { personalGoalsHub } from "@/server/domain/personal-goals";
import {
  getSleepEntry,
  lastSleepMinutes,
  sleepGlance,
} from "@/server/domain/sleep";
import { weeklyFocusHub } from "@/server/domain/weekly-review";
import { habitReminderAccess } from "@/server/habit-reminders";

export const metadata: Metadata = { title: "Assistente" };

/**
 * Assistente (doc 02 §6.21), early access behind assistente_pessoal: the
 * week's focus and the way into its review, today's mood (and night) and habits, the next steps of the personal goals, the way into today's page of the
 * Diário (never its text), the patterns of the mood with money (or, while there is
 * none, "Dinheiro e humor") and the way to the habits, the goals and
 * the history (the tabs above).
 * With the flag off the page does not exist.
 */
export default function AssistentePage() {
  return (
    <div className="flex flex-col gap-7">
      <Suspense fallback={<AssistantSkeleton />}>
        <Assistant />
      </Suspense>
    </div>
  );
}

async function Assistant() {
  const user = await requireAssistant();
  const ctx = await getUserContext(user.id);
  const [
    today,
    insight,
    overview,
    moods,
    patterns,
    goalsHub,
    financialOptions,
    journal,
    weekFocus,
    sleep,
    sleepDefault,
    sleepWeek,
    reminders,
  ] = await Promise.all([
    getMoodEntry(ctx, ctx.todayIso),
    moodSpendingInsight(ctx),
    habitsOverview(ctx),
    habitMoodEntries(ctx),
    moodPatternsOf(ctx),
    personalGoalsHub(ctx),
    listGoalOptions(ctx),
    journalHub(ctx),
    weeklyFocusHub(ctx),
    getSleepEntry(ctx, ctx.todayIso),
    lastSleepMinutes(ctx),
    sleepGlance(ctx),
    habitReminderAccess(user.id),
  ]);
  const due = habitsDueToday(overview.active);
  const highlight = pickHabitMoodHighlight(
    habitsWithMood(ctx, overview.active, moods),
  );
  // "Sua semana" from what is loaded already: no query of its own.
  const glance = {
    habitsDone: overview.active.reduce(
      (sum, habit) =>
        sum + Math.min(habit.stats.week.done, habit.stats.week.target),
      0,
    ),
    habitsTarget: overview.active.reduce(
      (sum, habit) => sum + habit.stats.week.target,
      0,
    ),
    moodAverage: weekMood(
      moods,
      weekRange(currentWeekStart(ctx.todayIso)),
      ctx.todayIso,
    ).average,
  };
  return (
    <>
      <h2 className="sr-only">Resumo</h2>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <WeeklyReviewCard
          today={ctx.todayIso}
          focus={weekFocus.current}
          nextFocus={weekFocus.next}
          glance={glance}
          moodSeries={moodDaySeries(moods, ctx.todayIso)}
        />
        <MoodTodayCard
          day={ctx.todayIso}
          entry={today}
          sleep={sleep}
          sleepDefault={sleepDefault}
          sleepWeek={{
            averageMinutes: sleepWeek.averageMinutes,
            recorded: sleepWeek.recorded,
          }}
        />
        <HabitsTodayCard
          today={ctx.todayIso}
          habits={due.habits}
          total={overview.active.length}
          highlight={
            highlight
              ? {
                  habitId: highlight.habit.id,
                  name: highlight.habit.name,
                  mood: highlight.mood,
                }
              : null
          }
          reminders={reminders}
        />
        <NextStepsCard
          today={ctx.todayIso}
          goals={goalsHub.goals}
          activeCount={goalsHub.activeCount}
          doneCount={goalsHub.doneCount}
          total={goalsHub.total}
          financialOptions={financialOptions}
        />
        <JournalHubCard today={ctx.todayIso} hub={journal} />
        {patterns.patterns.length > 0 ? (
          <PatternsCard patterns={patterns.patterns} limit={3} />
        ) : (
          <MoodMoneyCard insight={insight} />
        )}
      </div>
    </>
  );
}

/** Today's cards, the next steps and the patterns (§5.17). */
function AssistantSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-7">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Skeleton className="h-78 rounded-card lg:col-span-2" />
        <Skeleton className="h-62 rounded-card" />
        <Skeleton className="h-48 rounded-card" />
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
        <Skeleton className="h-24 rounded-card" />
      </div>
    </LoadingRegion>
  );
}
