import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Money } from "@/components/money/money";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { MOOD_LABELS, MOOD_LEVELS } from "@/lib/mood/levels";
import type { MoodSpendingInsight } from "@/server/domain/mood";
import { MoodBar } from "./mood-bar";
import { MOOD_ICONS } from "./mood-levels-ui";

function Amount({ cents }: { cents: number }) {
  return (
    <strong className="font-semibold text-fg">
      <Money cents={cents} variant="callout" tone="neutral" sign="never" />
    </strong>
  );
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** The verdict sentence (doc 02 §6.21, §10.2): no blame, no alert tone. */
function Verdict({ insight }: { insight: MoodSpendingInsight }) {
  const { verdict, low, high, levels } = insight;
  if (verdict === "insufficient") {
    const missing = [
      insight.missingLow > 0
        ? plural(insight.missingLow, "dia ruim", "dias ruins")
        : null,
      insight.missingHigh > 0
        ? plural(insight.missingHigh, "dia bom", "dias bons")
        : null,
    ].filter(Boolean);
    return (
      <>
        <p className="text-body text-fg">Ainda não dá para comparar.</p>
        <p className="text-callout text-fg-2">
          {`Faltam ${missing.join(" e ")} registrados.`}
        </p>
      </>
    );
  }
  const lowAverage = low.averageCents ?? 0;
  const highAverage = high.averageCents ?? 0;
  let sentence: ReactNode;
  if (verdict === "similar") {
    const groups = levels.filter((row) => row.level !== 3);
    const total = groups.reduce((sum, row) => sum + row.totalCents, 0);
    const days = groups.reduce((sum, row) => sum + row.days, 0);
    sentence = (
      <>
        Seu gasto quase não muda com o humor: cerca de{" "}
        <Amount cents={Math.round(total / days)} /> por dia.
      </>
    );
  } else if (verdict === "more_on_low" && highAverage === 0) {
    sentence = (
      <>
        Nos dias ruins você gasta <Amount cents={lowAverage} /> por dia; nos
        dias bons, quase nada.
      </>
    );
  } else if (verdict === "more_on_low") {
    sentence = (
      <>
        Nos dias ruins você gasta <Amount cents={lowAverage} /> por dia,{" "}
        <Amount cents={lowAverage - highAverage} /> a mais que nos dias bons.
      </>
    );
  } else {
    sentence = (
      <>
        Nos dias bons você gasta <Amount cents={highAverage} /> por dia,{" "}
        <Amount cents={highAverage - lowAverage} /> a mais que nos dias ruins.
      </>
    );
  }
  return <p className="text-body text-pretty text-fg">{sentence}</p>;
}

/**
 * "Seus gastos e o humor" (doc 02 §6.21): the verdict, and in full the
 * average per level. Amounts go through Money, so the discreet mode hides
 * them.
 */
export function MoodSpendingCard({
  insight,
  full = false,
}: {
  insight: MoodSpendingInsight;
  full?: boolean;
}) {
  const titleId = full ? "humor-gastos" : "assistente-gastos";
  const highest = Math.max(
    0,
    ...insight.levels.map((row) => row.averageCents ?? 0),
  );
  return (
    <Card
      role="region"
      aria-labelledby={titleId}
      className="flex flex-col gap-2"
    >
      <CardHeader className="mb-1">
        <CardTitle id={titleId}>Seus gastos e o humor</CardTitle>
      </CardHeader>
      <Verdict insight={insight} />
      {full ? (
        <>
          <p className="text-caption text-fg-3">
            Despesas pagas por dia, nos últimos 90 dias.
          </p>
          <ul className="mt-2 flex flex-col [&>li+li]:border-t [&>li+li]:border-border">
            {MOOD_LEVELS.map((level) => {
              const row = insight.levels[level - 1];
              const Icon = MOOD_ICONS[level];
              return (
                <li
                  key={level}
                  className="flex min-h-13 flex-wrap items-center gap-x-3 gap-y-1 py-2"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-2"
                  >
                    <Icon className="size-5" strokeWidth={1.75} />
                  </span>
                  <span className="flex min-w-0 flex-[1_1_8rem] flex-col">
                    <span className="text-body text-fg">
                      {MOOD_LABELS[level]}
                    </span>
                    <span className="text-caption text-fg-3">
                      {plural(row.days, "dia", "dias")}
                    </span>
                    <span className="mt-1.5 block">
                      <MoodBar
                        share={
                          highest > 0 ? (row.averageCents ?? 0) / highest : 0
                        }
                        index={level - 1}
                      />
                    </span>
                  </span>
                  <span className="ml-auto">
                    {row.averageCents === null ? (
                      <span className="text-callout text-fg-3">
                        <span aria-hidden="true">—</span>
                        <span className="sr-only">sem dias</span>
                      </span>
                    ) : (
                      <Money
                        cents={row.averageCents}
                        variant="callout"
                        tone="neutral"
                        sign="never"
                      />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="text-caption text-fg-3">
            Dias ruins são os de Mal ou Muito mal; dias bons, os de Bem ou Muito
            bem.
          </p>
        </>
      ) : (
        <Link
          href="/assistente/humor"
          className="-mx-1 mt-1 inline-flex min-h-11 items-center gap-1 self-start rounded-control px-1 text-headline text-primary"
        >
          Ver detalhes
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      )}
    </Card>
  );
}
