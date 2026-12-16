"use client";

import { CalendarDays, HandCoins, type LucideIcon, Wallet } from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { CategoryIcon } from "@/components/finance/category-icon";
import { Money } from "@/components/money/money";
import { formatMoodAverage } from "@/lib/mood/levels";
import {
  formatCountAverage,
  type PatternPart,
  patternParts,
} from "@/lib/mood/patterns-copy";
import type { MoodPatternItem } from "@/server/domain/mood-patterns";
import {
  EASE_ENTER,
  INSIGHT_ENTER_MS,
  INSIGHT_RISE_PX,
  INSIGHT_STAGGER_MAX,
  INSIGHT_STAGGER_MS,
  POP_SPRING,
  REDUCED_FADE_MS,
  staggerDelay,
} from "./motion";

function Glyph({ pattern }: { pattern: MoodPatternItem }) {
  if (pattern.kind === "category_mood") {
    return (
      <CategoryIcon
        icon={pattern.categoryIcon ?? "circle"}
        color={pattern.categoryColor ?? "neutral"}
      />
    );
  }
  const Icon =
    pattern.kind === "spending_mood"
      ? Wallet
      : pattern.kind === "weekday_mood"
        ? CalendarDays
        : HandCoins;
  return <PatternGlyph icon={Icon} />;
}

/**
 * The parts of a sentence: values in semibold, amounts through <Money> (the
 * discreet mode hides them), mood averages with one decimal. Shared by the
 * patterns and "Dinheiro e humor".
 */
export function PartsText({ id, parts }: { id: string; parts: PatternPart[] }) {
  return parts.map((part, at) => {
    const key = `${id}-${at}`;
    if (typeof part === "string") return part;
    if ("money" in part) {
      return (
        <strong key={key} className="font-semibold text-fg">
          <Money
            cents={part.money}
            variant="callout"
            tone="neutral"
            sign="never"
          />
        </strong>
      );
    }
    if ("strong" in part) {
      return (
        <strong key={key} className="font-semibold text-fg">
          {part.strong}
        </strong>
      );
    }
    return (
      <strong key={key} className="font-semibold text-fg tabular-nums">
        {"mood" in part
          ? formatMoodAverage(part.mood)
          : formatCountAverage(part.count)}
      </strong>
    );
  });
}

/**
 * One pattern row: an icon and the sentence, its values in semibold; amounts
 * go through <Money>, so the discreet mode hides them. Comes in once as it
 * scrolls into view: fade with a 12px rise, staggered, the icon pops.
 * Reduced motion: a quick fade only. Rendered from the server already in
 * place, so nothing pushes anything when it appears. Shared by the mood and
 * the sleep patterns.
 */
export function PatternRow({
  id,
  parts,
  glyph,
  index,
}: {
  id: string;
  parts: PatternPart[];
  glyph: ReactNode;
  index: number;
}) {
  const reduce = useReducedMotion() === true;
  const delay = staggerDelay(index, INSIGHT_STAGGER_MS, INSIGHT_STAGGER_MAX);
  return (
    <m.li
      className="flex items-start gap-3 py-3"
      // The same first frame on the server and the client (no hydration
      // mismatch); with reduced motion the rise and the pop take no time.
      initial={{ opacity: 0, y: INSIGHT_RISE_PX }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={
        reduce
          ? { duration: REDUCED_FADE_MS / 1000, y: { duration: 0 } }
          : { duration: INSIGHT_ENTER_MS / 1000, ease: EASE_ENTER, delay }
      }
    >
      <m.span
        className="flex shrink-0"
        initial={{ scale: 0.8 }}
        whileInView={{ scale: 1 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={reduce ? { duration: 0 } : { ...POP_SPRING, delay }}
      >
        {glyph}
      </m.span>
      <p className="min-w-0 flex-1 text-body text-pretty text-fg-2">
        <PartsText id={id} parts={parts} />
      </p>
    </m.li>
  );
}

/** A neutral round icon of a pattern: no colour judges. */
export function PatternGlyph({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-(--row-icon) shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-2"
    >
      <Icon className="size-5" strokeWidth={1.75} />
    </span>
  );
}

/** One mood pattern: the category's own icon, or a neutral one. */
export function PatternItem({
  pattern,
  index,
}: {
  pattern: MoodPatternItem;
  index: number;
}) {
  return (
    <PatternRow
      id={pattern.id}
      parts={patternParts(pattern, pattern.categoryName)}
      glyph={<Glyph pattern={pattern} />}
      index={index}
    />
  );
}
