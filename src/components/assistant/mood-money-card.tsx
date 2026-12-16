import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CategoryIcon } from "@/components/finance/category-icon";
import { Money } from "@/components/money/money";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import type { MoodMoneyStrength } from "@/lib/finance/mood-money";
import { MOOD_LABELS, MOOD_LEVELS } from "@/lib/mood/levels";
import {
  afterIncomeParts,
  categoryCaption,
  categoryParts,
  MOOD_MONEY_CATEGORIES_TITLE,
  MOOD_MONEY_FOOTNOTE,
  MOOD_MONEY_INCOME_CAPTION,
  MOOD_MONEY_INCOME_TITLE,
  MOOD_MONEY_LEVELS_CAPTION,
  MOOD_MONEY_NEXT_DAY_CAPTION,
  MOOD_MONEY_NEXT_DAY_TITLE,
  MOOD_MONEY_PRELIMINARY,
  MOOD_MONEY_SPENDING_TITLE,
  MOOD_MONEY_TITLE,
  nextDayParts,
  spendingCaption,
  spendingParts,
} from "@/lib/mood/money-copy";
import type { MoodSpendingInsight } from "@/server/domain/mood";
import type { MoodMoneyOverview } from "@/server/domain/mood-money";
import { MoodBar } from "./mood-bar";
import { MOOD_ICONS } from "./mood-levels-ui";
import { PartsText } from "./pattern-item";

type Spending = MoodSpendingInsight | MoodMoneyOverview["money"]["spending"];

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** One section of the full card: an h3, the "Primeiros sinais" seal, its body. */
function Section({
  id,
  title,
  strength,
  children,
}: {
  id: string;
  title: string;
  strength: MoodMoneyStrength | null;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-2 border-t border-border pt-4"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 id={id} className="text-headline text-fg">
          {title}
        </h3>
        {strength === "preliminary" ? (
          <Badge tone="neutral">{MOOD_MONEY_PRELIMINARY}</Badge>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** The verdict of the same-day comparison and its caption (doc 02 §10.2). */
function SpendingVerdict({ id, spending }: { id: string; spending: Spending }) {
  return (
    <>
      <p className="text-body text-pretty text-fg">
        <PartsText id={id} parts={spendingParts(spending)} />
      </p>
      <p className="text-callout text-pretty text-fg-2">
        {spendingCaption(spending)}
      </p>
    </>
  );
}

/** Average variable spending per day for each level. */
function LevelList({ spending }: { spending: Spending }) {
  const highest = Math.max(
    0,
    ...spending.levels.map((row) => row.averageCents ?? 0),
  );
  return (
    <ul className="flex flex-col [&>li+li]:border-t [&>li+li]:border-border">
      {MOOD_LEVELS.map((level) => {
        const row = spending.levels[level - 1];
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
              <span className="text-body text-fg">{MOOD_LABELS[level]}</span>
              <span className="text-caption text-fg-3">
                {plural(row.days, "dia", "dias")}
              </span>
              <span className="mt-1.5 block">
                <MoodBar
                  share={highest > 0 ? (row.averageCents ?? 0) / highest : 0}
                  index={level - 1}
                />
              </span>
            </span>
            <span className="ml-auto w-24 shrink-0 text-right tabular-nums">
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
  );
}

/**
 * "Dinheiro e humor" (Assistente): compact in the Resumo (the same-day
 * verdict and "Ver detalhes"); full in Humor, with four sections: variable
 * spending, by category, after money comes in and on the next day. A
 * section with 3 or 4 days on its smaller side carries "Primeiros sinais".
 * Amounts go through Money, so the discreet mode hides them.
 */
export function MoodMoneyCard(
  props:
    | { full: true; overview: MoodMoneyOverview }
    | { full?: false; insight: MoodSpendingInsight },
) {
  if (!props.full) {
    const { insight } = props;
    return (
      <Card
        role="region"
        aria-labelledby="assistente-dinheiro"
        className="flex flex-col gap-2"
      >
        <CardHeader className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <CardTitle id="assistente-dinheiro">{MOOD_MONEY_TITLE}</CardTitle>
          {insight.strength === "preliminary" ? (
            <Badge tone="neutral">{MOOD_MONEY_PRELIMINARY}</Badge>
          ) : null}
        </CardHeader>
        <SpendingVerdict id="assistente-dinheiro-gasto" spending={insight} />
        <Link
          href="/assistente/humor"
          className="-mx-1 mt-1 inline-flex min-h-11 items-center gap-1 self-start rounded-control px-1 text-headline text-primary"
        >
          Ver detalhes
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      </Card>
    );
  }

  const { spending, categories, afterIncome, nextDay } = props.overview.money;
  return (
    <Card
      role="region"
      aria-labelledby="humor-dinheiro"
      className="flex flex-col gap-4"
    >
      <CardHeader className="mb-0">
        <CardTitle id="humor-dinheiro">{MOOD_MONEY_TITLE}</CardTitle>
      </CardHeader>

      <Section
        id="humor-dinheiro-gasto"
        title={MOOD_MONEY_SPENDING_TITLE}
        strength={spending.strength}
      >
        <SpendingVerdict id="humor-dinheiro-gasto-frase" spending={spending} />
        <LevelList spending={spending} />
        <p className="text-caption text-fg-3">{MOOD_MONEY_LEVELS_CAPTION}</p>
      </Section>

      {categories.length > 0 ? (
        <Section
          id="humor-dinheiro-categorias"
          title={MOOD_MONEY_CATEGORIES_TITLE}
          strength={spending.strength}
        >
          <ul className="flex flex-col [&>li+li]:border-t [&>li+li]:border-border">
            {categories.map((category) => (
              <li
                key={category.categoryId}
                className="flex items-start gap-3 py-2"
              >
                <CategoryIcon icon={category.icon} color={category.color} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-body text-pretty text-fg-2">
                    <PartsText
                      id={`categoria-${category.categoryId}`}
                      parts={categoryParts(
                        category,
                        category.name,
                        spending.strength,
                      )}
                    />
                  </span>
                  <span className="text-caption text-fg-3">
                    {categoryCaption(category).map((part, at) =>
                      typeof part === "string" ? (
                        part
                      ) : "money" in part ? (
                        <Money
                          // biome-ignore lint/suspicious/noArrayIndexKey: fixed parts
                          key={at}
                          cents={part.money}
                          variant="caption"
                          tone="neutral"
                          sign="never"
                        />
                      ) : null,
                    )}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section
        id="humor-dinheiro-receitas"
        title={MOOD_MONEY_INCOME_TITLE}
        strength={afterIncome.strength}
      >
        <p className="text-body text-pretty text-fg">
          <PartsText
            id="humor-dinheiro-receitas-frase"
            parts={afterIncomeParts(afterIncome)}
          />
        </p>
        <p className="text-caption text-pretty text-fg-3">
          {MOOD_MONEY_INCOME_CAPTION}
        </p>
      </Section>

      <Section
        id="humor-dinheiro-seguinte"
        title={MOOD_MONEY_NEXT_DAY_TITLE}
        strength={nextDay.strength}
      >
        <p className="text-body text-pretty text-fg">
          <PartsText
            id="humor-dinheiro-seguinte-frase"
            parts={nextDayParts(nextDay)}
          />
        </p>
        <p className="text-caption text-pretty text-fg-3">
          {MOOD_MONEY_NEXT_DAY_CAPTION}
        </p>
      </Section>

      <p className="text-caption text-pretty text-fg-3">
        {MOOD_MONEY_FOOTNOTE}
      </p>
    </Card>
  );
}
