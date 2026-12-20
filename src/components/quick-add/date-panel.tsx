"use client";

import { DateChips } from "./entry-chips";

/**
 * The date choice of the Nova transação: Hoje, Ontem and "Outra data" (the
 * system picker). Picking one reports it, and the caller closes the panel.
 */
export function DatePanel({
  date,
  today,
  yesterday,
  onChange,
  max,
}: {
  date: string;
  today: string;
  yesterday: string;
  /** null = today. */
  onChange: (date: string | null) => void;
  max?: string;
}) {
  return (
    <DateChips
      date={date}
      today={today}
      yesterday={yesterday}
      onChange={onChange}
      max={max}
    />
  );
}
