import { MOOD_LABELS, type MoodLevel } from "@/lib/mood/levels";
import { MOOD_ICONS } from "./mood-levels-ui";

/**
 * The mood of a day next to its header in the Extrato (Assistente, flag
 * `assistente_pessoal` with its consent, checked on the server): the line
 * icon, no colour judging it; screen readers hear ", humor: Bem".
 */
export function DayMood({ level }: { level: MoodLevel }) {
  const Icon = MOOD_ICONS[level];
  return (
    <>
      <span className="ml-1.5 inline-flex align-[-3px] text-fg-3">
        <Icon aria-hidden="true" className="size-4" strokeWidth={1.75} />
      </span>
      <span className="sr-only">, humor: {MOOD_LABELS[level]}</span>
    </>
  );
}
