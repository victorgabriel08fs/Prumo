"use client";

import { PenLine } from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import { Money } from "@/components/money/money";
import { dayOfWeek, parse } from "@/lib/finance/dates";
import { WEEKDAY_SHORT } from "@/lib/habits/labels";
import type { MoodLevel } from "@/lib/mood/levels";
import { cn } from "@/lib/utils";
import { dayStripLabel } from "@/lib/weekly-review/labels";
import { MOOD_ICONS } from "./mood-levels-ui";
import {
  EASE_ENTER,
  LIST_RISE_PX,
  POP_SPRING,
  REDUCED_FADE_MS,
  STRIP_BAR_GROW_MS,
  STRIP_COLUMN_STAGGER_MS,
  STRIP_ICON_DELAY_MS,
  staggerDelay,
} from "./motion";

export type StripDay = {
  day: string;
  cents: number;
  mood: MoodLevel | null;
  habitsDone: number;
  habitsScheduled: number;
  wrote: boolean;
};

/**
 * "Dia a dia": seven equal columns, Monday first: the day, the mood, a bar of
 * the spending (against the highest day), the habits done and a pen when the
 * Diário was written. Days still to come are muted (a token with measured
 * contrast, never opacity) and empty. Each column is
 * one sentence for screen readers; the amount goes in a Money that privacy
 * mode masks.
 */
export function WeekStrip({
  days,
  today,
}: {
  days: readonly StripDay[];
  today: string;
}) {
  const reduce = useReducedMotion() === true;
  const highest = Math.max(0, ...days.map((d) => d.cents));
  return (
    <section aria-labelledby="dia-a-dia" className="flex flex-col gap-2">
      <h2 id="dia-a-dia" className="text-caption font-semibold text-fg-2">
        Dia a dia
      </h2>
      <ol
        aria-label="Dia a dia"
        className="grid grid-cols-7 gap-1 rounded-card bg-surface px-2 py-3 shadow-card"
      >
        {days.map((entry, index) => {
          const future = entry.day > today;
          const isToday = entry.day === today;
          const delay = staggerDelay(index, STRIP_COLUMN_STAGGER_MS, 7);
          const Icon = entry.mood ? MOOD_ICONS[entry.mood] : null;
          const share = highest > 0 ? entry.cents / highest : 0;
          return (
            <m.li
              key={entry.day}
              className="flex min-w-0 flex-col items-center gap-1.5"
              initial={{ opacity: 0, y: reduce ? 0 : LIST_RISE_PX }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                reduce
                  ? { duration: REDUCED_FADE_MS / 1000 }
                  : { duration: 0.24, ease: EASE_ENTER, delay }
              }
            >
              <span
                aria-hidden="true"
                className="flex flex-col items-center leading-tight"
              >
                <span
                  className={cn(
                    "text-caption",
                    isToday
                      ? "font-semibold text-primary"
                      : future
                        ? "text-fg-3"
                        : "text-fg-2",
                  )}
                >
                  {WEEKDAY_SHORT[dayOfWeek(parse(entry.day))]}
                </span>
                <span
                  className={cn(
                    "text-callout tabular-nums",
                    isToday
                      ? "font-semibold text-primary"
                      : future
                        ? "text-fg-3"
                        : "text-fg",
                  )}
                >
                  {parse(entry.day).day}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="flex size-6 items-center justify-center text-fg-2"
              >
                {future ? null : Icon ? (
                  <m.span
                    className="flex"
                    initial={reduce ? false : { scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{
                      ...POP_SPRING,
                      delay:
                        delay +
                        (STRIP_BAR_GROW_MS + STRIP_ICON_DELAY_MS) / 1000,
                    }}
                  >
                    <Icon className="size-5" strokeWidth={1.75} />
                  </m.span>
                ) : (
                  <span className="size-1.5 rounded-full bg-border" />
                )}
              </span>
              <span
                aria-hidden="true"
                className="flex h-16 w-full items-end justify-center"
              >
                {future ? null : entry.cents > 0 ? (
                  <m.span
                    className="block w-3 origin-bottom rounded-t-sm bg-chart-1"
                    style={{ height: `${Math.max(6, share * 100)}%` }}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={
                      reduce
                        ? { duration: 0 }
                        : {
                            duration: STRIP_BAR_GROW_MS / 1000,
                            ease: EASE_ENTER,
                            delay,
                          }
                    }
                  />
                ) : (
                  <span className="block h-0.5 w-3 rounded-full bg-border" />
                )}
              </span>
              <span
                aria-hidden="true"
                className="text-center text-caption break-all text-fg-2 tabular-nums"
              >
                {future
                  ? " "
                  : entry.habitsScheduled > 0
                    ? `${entry.habitsDone}/${entry.habitsScheduled}`
                    : "–"}
              </span>
              <span
                aria-hidden="true"
                className="flex h-3.5 items-center text-primary"
              >
                {!future && entry.wrote ? (
                  <PenLine className="size-3.5" />
                ) : null}
              </span>
              <span className="sr-only">
                {dayStripLabel({
                  day: entry.day,
                  mood: entry.mood,
                  habitsDone: entry.habitsDone,
                  habitsScheduled: entry.habitsScheduled,
                  wrote: entry.wrote,
                  future,
                })}
                {!future && entry.cents > 0 ? (
                  <>
                    {"; "}
                    <Money
                      cents={entry.cents}
                      variant="caption"
                      sign="never"
                      tone="neutral"
                    />
                    {" em gastos"}
                  </>
                ) : null}
              </span>
            </m.li>
          );
        })}
      </ol>
      <p className="text-caption text-fg-3">
        Barras: gasto do dia · números: hábitos feitos
      </p>
    </section>
  );
}
