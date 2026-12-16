import { ChevronRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import type { MoodPatternKind } from "@/lib/finance/mood-patterns";
import {
  PATTERNS_EMPTY_TEXT,
  PATTERNS_EMPTY_TITLE,
  PATTERNS_FOOTNOTE,
} from "@/lib/mood/patterns-copy";
import type { MoodPatternItem } from "@/server/domain/mood-patterns";
import { PatternItem } from "./pattern-item";

/**
 * "Padrões": what tends to go together in the mood, spending and income of
 * the last 90 days, strongest first. The hub shows the top 3 with "Ver
 * todos"; the Humor page all of them, or the empty state. `hideKinds` leaves
 * out what another card on the page already says ("Dinheiro e humor"); when
 * that leaves nothing of what was found, the card is not shown at all.
 */
export function PatternsCard({
  patterns: found,
  limit,
  full = false,
  hideKinds,
}: {
  patterns: MoodPatternItem[];
  limit?: number;
  full?: boolean;
  hideKinds?: readonly MoodPatternKind[];
}) {
  const patterns = hideKinds
    ? found.filter((pattern) => !hideKinds.includes(pattern.kind))
    : found;
  if (full && patterns.length === 0 && found.length > 0) return null;
  const titleId = full ? "humor-padroes" : "assistente-padroes";
  const shown = limit === undefined ? patterns : patterns.slice(0, limit);
  return (
    <Card role="region" aria-labelledby={titleId} className="flex flex-col">
      <CardHeader className="mb-0">
        <CardTitle id={titleId}>Padrões</CardTitle>
        {!full && patterns.length > shown.length ? (
          <Link
            href="/assistente/humor#padroes"
            className="-mr-1 inline-flex min-h-11 items-center gap-1 rounded-control px-1 text-callout font-semibold text-primary"
          >
            Ver todos
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        ) : null}
      </CardHeader>
      {shown.length === 0 ? (
        <div className="flex items-start gap-3 py-3">
          <span
            aria-hidden="true"
            className="flex size-(--row-icon) shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-2"
          >
            <Sparkles className="size-5" strokeWidth={1.75} />
          </span>
          <div className="flex min-w-0 flex-col">
            <p className="text-body font-semibold text-fg">
              {PATTERNS_EMPTY_TITLE}
            </p>
            <p className="text-callout text-pretty text-fg-2">
              {PATTERNS_EMPTY_TEXT}
            </p>
          </div>
        </div>
      ) : (
        <>
          <ul className="flex flex-col [&>li+li]:border-t [&>li+li]:border-border">
            {shown.map((pattern, index) => (
              <PatternItem key={pattern.id} pattern={pattern} index={index} />
            ))}
          </ul>
          <p className="mt-1 text-caption text-pretty text-fg-3">
            {PATTERNS_FOOTNOTE}
          </p>
        </>
      )}
    </Card>
  );
}
