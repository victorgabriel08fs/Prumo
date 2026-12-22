"use client";

import { Minus, Plus } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
  axisMoneyLabel,
  monthAbbrev,
  monthName,
  spokenMoney,
} from "@/components/charts/format";
import { GroupedColumnChart } from "@/components/charts/grouped-column-chart";
import { Masked } from "@/components/charts/masked";
import { RankBar } from "@/components/charts/rank-bar";
import { niceTicks } from "@/components/charts/scale";
import { Money } from "@/components/money/money";
import {
  actionErrorMessage,
  NETWORK_ERROR,
} from "@/components/transactions/action-result";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field-error";
import { toastWithUndo } from "@/components/ui/toast";
import { type GoalInput, limitPlan } from "@/lib/finance";
import { monthLabel } from "@/lib/format/date";
import {
  applySavingLimitAction,
  undoSavingLimitAction,
} from "@/server/actions/savings";
import type {
  SavingLimitUndo,
  SavingOpportunityDetail,
} from "@/server/domain/savings";
import { usePrivacyStore } from "@/stores/privacy";
import { etaLabel, missingMonthsText, reserveEta } from "./model";

type OpportunityViewProps = {
  detail: SavingOpportunityDetail;
  /** The reserve's projection inputs, for the preview; null without one. */
  reserveGoal: GoalInput | null;
};

/** One category of Economizar: the months, what weighed and the limit. */
export function OpportunityView({ detail, reserveGoal }: OpportunityViewProps) {
  const { comparison, category, status } = detail;
  const last = detail.months.at(-1);
  const lastName = last ? monthName(last.month) : "";
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        {status === "history" ? (
          <Card className="flex flex-col gap-1">
            <h2 className="text-headline text-fg">
              Ainda estamos conhecendo seus gastos
            </h2>
            <p className="text-body text-fg-2">
              {missingMonthsText(detail.missingMonths)}
            </p>
          </Card>
        ) : null}
        <MonthsCard detail={detail} lastName={lastName}>
          {status === "within" ? (
            <p className="text-body text-fg">
              {category.name} está dentro da sua média.
            </p>
          ) : status === "opportunity" ? (
            <p className="text-body text-fg">
              <Money cents={comparison.excessCents} tone="neutral" /> a mais do
              que a sua média de 3 meses.
            </p>
          ) : null}
        </MonthsCard>
        <TopDescriptions detail={detail} />
      </div>
      {detail.range ? (
        <LimitCard
          detail={detail}
          range={detail.range}
          reserveGoal={reserveGoal}
        />
      ) : null}
    </div>
  );
}

function MonthsCard({
  detail,
  lastName,
  children,
}: {
  detail: SavingOpportunityDetail;
  lastName: string;
  children: React.ReactNode;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const { months, comparison, category } = detail;
  const showAverage = detail.status !== "history";
  const ticks = niceTicks(
    0,
    Math.max(1, comparison.averageCents, ...months.map((item) => item.cents)),
    3,
  );
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <p className="text-caption text-fg-2">
          {lastName.charAt(0).toUpperCase() + lastName.slice(1)}
        </p>
        <p>
          <Money
            cents={comparison.lastCents}
            variant="display"
            tone="neutral"
          />
        </p>
      </div>
      {children}
      <GroupedColumnChart
        label={`Gasto variável em ${category.name} por mês`}
        series={[
          { key: "spent", label: category.name, color: "var(--chart-2)" },
        ]}
        groups={months.map((item) => ({
          key: item.month,
          label: monthAbbrev(item.month),
          values: [item.cents],
        }))}
        selected={selected}
        onSelect={setSelected}
        ticks={ticks}
        formatTick={(value) => <Masked>{axisMoneyLabel(value)}</Masked>}
        describeGroup={(index, hideValues) => {
          const item = months[index];
          return item
            ? `${monthLabel(item.month)}: ${spokenMoney(item.cents, { hideValues })}`
            : "";
        }}
        reference={showAverage ? comparison.averageCents : undefined}
      />
      {selected !== null && months[selected] ? (
        <p className="text-caption text-fg-2">
          {monthLabel(months[selected].month)}:{" "}
          <Money
            cents={months[selected].cents}
            variant="caption"
            tone="neutral"
          />
        </p>
      ) : null}
      {showAverage ? (
        <p className="text-caption text-fg-3">
          Linha: média de{" "}
          <Money
            cents={comparison.averageCents}
            variant="caption"
            tone="neutral"
          />
        </p>
      ) : null}
    </Card>
  );
}

function TopDescriptions({ detail }: { detail: SavingOpportunityDetail }) {
  const items = detail.topDescriptions;
  if (items.length === 0) return null;
  const max = Math.max(...items.map((item) => item.cents));
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-headline text-fg">O que mais pesou</h2>
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <li key={item.description} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="min-w-0 break-words text-body text-fg">
                {item.description}
                <span className="ml-2 text-caption text-fg-3">
                  {item.count === 1 ? "1 vez" : `${item.count} vezes`}
                </span>
              </span>
              <Money cents={item.cents} tone="neutral" className="ml-auto" />
            </div>
            <div className="flex">
              <RankBar value={item.cents} max={max} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function LimitCard({
  detail,
  range,
  reserveGoal,
}: {
  detail: SavingOpportunityDetail;
  range: NonNullable<SavingOpportunityDetail["range"]>;
  reserveGoal: GoalInput | null;
}) {
  const id = useId();
  const hidden = usePrivacyStore((state) => state.hidden);
  const { category, reserve, applied, targetMonth } = detail;
  const month = monthName(targetMonth);
  const clamp = (cents: number) =>
    Math.min(range.maxCents, Math.max(range.minCents, cents));
  const [limit, setLimit] = useState(() =>
    clamp(applied?.limitCents ?? detail.comparison.suggestedLimitCents),
  );
  const [error, setError] = useState<string>();
  // Nothing to apply: the control sits on the limit already in that month.
  const { executeAsync, isPending } = useAction(applySavingLimitAction);
  const limitCents = clamp(limit);
  const isApplied =
    applied?.month === targetMonth && applied.limitCents === limitCents;
  const plan = limitPlan({ ...detail.plan, limitCents });
  const eta =
    reserveGoal && plan.monthlyPlanCents !== null
      ? reserveEta({ ...reserveGoal, monthlyCents: plan.monthlyPlanCents })
      : null;

  async function undo(data: SavingLimitUndo) {
    const response = await undoSavingLimitAction(data).catch(() => undefined);
    const message = response ? actionErrorMessage(response) : NETWORK_ERROR;
    if (message) toast.error(message);
    else toast("Limite desfeito");
  }

  async function apply() {
    setError(undefined);
    const result = await executeAsync({
      categoryId: category.categoryId,
      limitCents,
    }).catch(() => undefined);
    const data = result?.data;
    if (!data) {
      setError(
        result ? (actionErrorMessage(result) ?? undefined) : NETWORK_ERROR,
      );
      return;
    }
    toastWithUndo(
      `Limite de ${category.name} aplicado em ${monthName(data.month)}`,
      () => void undo(data.undo),
    );
  }

  return (
    <Card className="flex flex-col gap-4">
      <h2 id={`${id}-title`} className="text-headline text-fg">
        Quanto você quer gastar em {month}?
      </h2>
      {applied ? (
        <p className="text-caption text-fg-2">
          Limite aplicado:{" "}
          <Money cents={applied.limitCents} variant="caption" tone="neutral" />{" "}
          em {monthName(applied.month)}.
        </p>
      ) : null}
      <p>
        <Money cents={limitCents} variant="display" tone="neutral" />
      </p>
      <div className="@container">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="secondary"
            className="size-11 px-0"
            aria-label="Diminuir o limite"
            disabled={limitCents <= range.minCents}
            onClick={() => setLimit(clamp(limitCents - range.stepCents))}
          >
            <Minus aria-hidden="true" />
          </Button>
          <input
            type="range"
            min={range.minCents}
            max={range.maxCents}
            step={range.stepCents}
            value={limitCents}
            onChange={(event) => setLimit(Number(event.target.value))}
            aria-label={`Limite de ${category.name} em ${month}`}
            aria-valuetext={spokenMoney(limitCents, { hideValues: hidden })}
            className="h-11 min-w-0 flex-1 accent-primary @max-tight:order-first @max-tight:basis-full"
          />
          <Button
            variant="secondary"
            className="size-11 px-0"
            aria-label="Aumentar o limite"
            disabled={limitCents >= range.maxCents}
            onClick={() => setLimit(clamp(limitCents + range.stepCents))}
          >
            <Plus aria-hidden="true" />
          </Button>
        </div>
      </div>
      <dl className="flex flex-col gap-2 border-t border-border pt-3">
        {reserve ? (
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <dt className="text-body text-fg">Vai para a reserva</dt>
            <dd className="ml-auto text-headline text-fg">
              <Money cents={plan.savingCents} tone="neutral" />
              /mês
            </dd>
          </div>
        ) : null}
        {eta ? (
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <dt className="text-body text-fg">Reserva pronta em</dt>
            <dd className="ml-auto text-headline text-fg">{etaLabel(eta)}</dd>
          </div>
        ) : null}
      </dl>
      <div className="flex flex-col gap-1 text-caption text-fg-3">
        {detail.committedCents > 0 ? (
          <p>
            Orçamento em {month}:{" "}
            <Money cents={plan.budgetCents} variant="caption" tone="neutral" />{" "}
            (limite de{" "}
            <Money cents={limitCents} variant="caption" tone="neutral" /> +{" "}
            <Money
              cents={detail.committedCents}
              variant="caption"
              tone="neutral"
            />{" "}
            de fixas e parcelas)
          </p>
        ) : null}
        {detail.currentBudgetCents !== null ? (
          <p>
            Orçamento atual:{" "}
            <Money
              cents={detail.currentBudgetCents}
              variant="caption"
              tone="neutral"
            />
          </p>
        ) : null}
        {detail.targetVariableCents > 0 ? (
          <p>
            Já gasto em {month}, fora fixas e parcelas:{" "}
            <Money
              cents={detail.targetVariableCents}
              variant="caption"
              tone="neutral"
            />
          </p>
        ) : null}
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
      <Button
        size="lg"
        className="w-full"
        loading={isPending}
        disabled={isApplied}
        onClick={() => void apply()}
        aria-describedby={`${id}-help`}
      >
        {isApplied ? "Limite aplicado" : `Aplicar em ${month}`}
      </Button>
      <p id={`${id}-help`} className="text-caption text-fg-3">
        {reserve
          ? `Define o orçamento de ${category.name} e aumenta o aporte planejado. Dá para desfazer.`
          : `Define o orçamento de ${category.name}. Dá para desfazer.`}
      </p>
    </Card>
  );
}
