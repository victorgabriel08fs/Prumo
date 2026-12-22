"use client";

import { CreditCard, Repeat, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ChartViewSwitch } from "@/components/charts/chart-view-switch";
import { DataTable } from "@/components/charts/data-table";
import {
  axisMoneyLabel,
  monthAbbrev,
  monthName,
} from "@/components/charts/format";
import { GroupedColumnChart } from "@/components/charts/grouped-column-chart";
import { ChartLegend, LegendSwatch } from "@/components/charts/legend";
import { Masked } from "@/components/charts/masked";
import { niceTicks } from "@/components/charts/scale";
import { SplitBar } from "@/components/charts/split-bar";
import { Money } from "@/components/money/money";
import type { ExpenseTypeEntry } from "@/components/transactions/expense-type-model";
import { ExpenseTypeSheet } from "@/components/transactions/expense-type-sheet";
import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ExpenseType } from "@/server/domain/expense-type";
import type {
  ExpenseTypeItem,
  ExpenseTypeReport,
} from "@/server/domain/expense-type-report";
import {
  changeSentence,
  EXPENSE_TYPE_SERIES,
  itemNote,
  itemStatementHref,
  mixCents,
  mixMonthLabel,
  mixPercent,
  mixSegments,
} from "./expense-type-model";

/** "Despesas de {mês}": the total, the bar and one line per type. */
export function ExpenseMixCard({
  month,
  mix,
}: {
  month: string;
  mix: ExpenseTypeReport["mix"];
}) {
  return (
    <Card asChild className="flex flex-col gap-3">
      <section aria-labelledby="relatorio-composicao">
        <div className="@container">
          <h2 id="relatorio-composicao" className="text-callout text-fg-2">
            Despesas de {monthName(month)}
          </h2>
          <Money cents={mix.totalCents} variant="display" tone="neutral" />
        </div>
        <SplitBar className="h-3.5" segments={mixSegments(mix)} />
        <ul className="flex flex-col gap-2">
          {EXPENSE_TYPE_SERIES.map((series) => (
            <li
              key={series.key}
              className="flex flex-wrap items-center gap-x-2 gap-y-0.5"
            >
              <LegendSwatch color={series.color} />
              <span className="min-w-0 flex-1 text-body text-fg">
                {series.label}
              </span>
              <Money
                cents={mixCents(mix, series.key)}
                variant="headline"
                tone="neutral"
              />
              <span className="min-w-10 text-right text-caption text-fg-2 tabular-nums">
                {mixPercent(mix, series.key)}%
              </span>
            </li>
          ))}
        </ul>
      </section>
    </Card>
  );
}

/** "Mês a mês": three columns per month, their table and what moved. */
export function ExpenseMonthsCard({
  months,
}: {
  months: ExpenseTypeReport["months"];
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const max = Math.max(
    0,
    ...months.flatMap((item) =>
      EXPENSE_TYPE_SERIES.map((series) => mixCents(item, series.key)),
    ),
  );
  const ticks = niceTicks(0, max, 4);
  const last = months.at(-1);
  const previous = months.at(-2);
  const point = selected === null ? undefined : months[selected];
  const sentence = last ? changeSentence(last.month, last, previous) : null;

  return (
    <Card asChild className="flex flex-col gap-3">
      <section aria-labelledby="relatorio-mes-a-mes">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 id="relatorio-mes-a-mes" className="text-headline text-fg">
            Mês a mês
          </h2>
          <ChartLegend entries={[...EXPENSE_TYPE_SERIES]} />
        </div>
        {point ? (
          <div
            aria-live="polite"
            className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-chip bg-surface-2/70 px-3 py-2.5 text-caption font-semibold text-fg-2"
          >
            <span className="text-callout font-bold text-fg">
              {monthName(point.month)}
            </span>
            {EXPENSE_TYPE_SERIES.map((series) => (
              <span key={series.key}>
                {series.label}{" "}
                <Money
                  cents={mixCents(point, series.key)}
                  variant="caption"
                  tone="neutral"
                  className="font-bold"
                />
              </span>
            ))}
          </div>
        ) : null}
        <ChartViewSwitch
          chart={
            // Large text: the bars keep their width and the months scroll.
            <div className="@container overflow-x-auto">
              <GroupedColumnChart
                className="@max-tight:min-w-[360px]"
                label="Fixas, parcelas e variáveis por mês; escolha um mês para ver os valores"
                series={EXPENSE_TYPE_SERIES}
                groups={months.map((item) => ({
                  key: item.month,
                  label: monthAbbrev(item.month),
                  values: EXPENSE_TYPE_SERIES.map((series) =>
                    mixCents(item, series.key),
                  ),
                }))}
                selected={selected}
                onSelect={setSelected}
                ticks={ticks}
                formatTick={(value) => <Masked>{axisMoneyLabel(value)}</Masked>}
                describeGroup={(index, hideValues) => {
                  const item = months[index];
                  return item ? mixMonthLabel(item, { hideValues }) : "";
                }}
              />
            </div>
          }
          table={
            <DataTable
              compact
              caption="Fixas, parcelas e variáveis por mês"
              columns={[
                { key: "month", header: "Mês", align: "start" },
                ...EXPENSE_TYPE_SERIES.map((series) => ({
                  key: series.key,
                  header: series.label,
                  align: "end" as const,
                })),
              ]}
              rows={months.map((item) => ({
                key: item.month,
                header: `${monthAbbrev(item.month)}/${item.month.slice(2, 4)}`,
                cells: EXPENSE_TYPE_SERIES.map((series) => (
                  <Money
                    key={series.key}
                    cents={mixCents(item, series.key)}
                    variant="caption"
                    tone="neutral"
                  />
                )),
              }))}
            />
          }
        />
        {sentence && last ? (
          <p className="text-callout text-fg-2">
            <span data-privacy-value="">{sentence}</span>
            <span data-privacy-mask="">
              {changeSentence(last.month, last, previous, { hideValues: true })}
            </span>
          </p>
        ) : null}
      </section>
    </Card>
  );
}

const ICONS = {
  fixed: Repeat,
  installment: CreditCard,
  variable: ShoppingBag,
} as const;

const EMPTY: Record<ExpenseType, string> = {
  fixed: "Nenhuma despesa fixa",
  installment: "Nenhuma parcela",
  variable: "Nenhuma despesa variável",
};

/**
 * What is in each type. A line opens "Tipo de gasto" on its latest entry; an
 * installment cannot be corrected, so it goes to the statement.
 */
export function ExpenseItemsCard({
  month,
  currentMonth,
  items,
}: {
  month: string;
  currentMonth: string;
  items: ExpenseTypeReport["items"];
}) {
  const [type, setType] = useState<ExpenseType>("fixed");
  // Kept while the sheet animates out.
  const [picked, setPicked] = useState<ExpenseTypeEntry | null>(null);
  const [open, setOpen] = useState(false);
  const list = items[type];

  return (
    <Card asChild className="flex flex-col gap-2">
      <section aria-labelledby="relatorio-itens">
        <h2 id="relatorio-itens" className="sr-only">
          O que há em cada tipo
        </h2>
        <SegmentedControl
          ariaLabel="Tipo de gasto"
          options={EXPENSE_TYPE_SERIES.map((series) => ({
            value: series.key,
            label: series.label,
          }))}
          value={type}
          onValueChange={(value) => setType(value as ExpenseType)}
        />
        {list.length === 0 ? (
          <p className="py-4 text-center text-callout text-fg-2">
            {EMPTY[type]} em {monthName(month)}.
          </p>
        ) : (
          <ul className="[&>li+li]:border-t [&>li+li]:border-border">
            {list.map((item) => (
              <li key={item.key}>
                <ItemRow
                  item={item}
                  href={itemStatementHref(
                    item.description,
                    month,
                    currentMonth,
                  )}
                  onPick={(entry) => {
                    setPicked(entry);
                    setOpen(true);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        <ExpenseTypeSheet
          entry={picked}
          open={open}
          onOpenChange={setOpen}
          statementHref={
            picked
              ? itemStatementHref(picked.description, month, currentMonth)
              : undefined
          }
        />
      </section>
    </Card>
  );
}

const rowClass =
  "flex min-h-14 w-full items-center gap-3 rounded-control py-2.5 text-left transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2";

export function ItemRow({
  item,
  href,
  onPick,
}: {
  item: ExpenseTypeItem;
  href: string;
  onPick: (entry: ExpenseTypeEntry) => void;
}) {
  const Icon = ICONS[item.type];
  const note = itemNote(item);
  const content = (
    <>
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg-2 @max-tight:hidden"
      >
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
        <span className="min-w-0 flex-[1_1_8rem]">
          <span className="block wrap-break-word text-body font-semibold text-fg">
            {item.description}
          </span>
          {note ? (
            <span className="block text-caption text-fg-2">
              {"text" in note ? (
                note.text
              ) : (
                <>
                  {note.changeCents > 0 ? "Subiu " : "Caiu "}
                  <Money
                    cents={note.changeCents}
                    variant="caption"
                    sign="never"
                    tone="neutral"
                    className="text-fg-2"
                  />
                </>
              )}
            </span>
          ) : null}
        </span>
        <Money
          cents={item.cents}
          variant="headline"
          tone="neutral"
          sign="auto"
          className="ml-auto"
        />
      </span>
    </>
  );

  if (item.type === "installment") {
    return (
      <Link href={href} className={rowClass}>
        {content}
      </Link>
    );
  }
  const type = item.type;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className={rowClass}
      onClick={() =>
        onPick({
          transactionId: item.transactionId,
          description: item.description,
          type,
          source: item.source,
          recurring: item.recurrence !== null,
        })
      }
    >
      {content}
    </button>
  );
}
