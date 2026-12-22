"use client";

import { Pencil } from "lucide-react";
import Link from "next/link";
import { useAction } from "next-safe-action/hooks";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { ChartViewSwitch } from "@/components/charts/chart-view-switch";
import { DataTable } from "@/components/charts/data-table";
import {
  axisMoneyLabel,
  formatMoneyShort,
  monthAbbrev,
} from "@/components/charts/format";
import { Masked } from "@/components/charts/masked";
import { Money } from "@/components/money/money";
import {
  actionErrorMessage,
  NETWORK_ERROR,
} from "@/components/transactions/action-result";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";
import { toastWithUndo } from "@/components/ui/toast";
import { monthLabel } from "@/lib/format/date";
import {
  clearReserveAction,
  saveReserveAction,
} from "@/server/actions/savings";
import type { ReserveDetail } from "@/server/domain/reserve";
import type { PersonMonthlyCost } from "@/server/domain/savings";
import { useSheetTarget } from "../form/use-sheet";
import {
  ContributeSheet,
  type ContributionSource,
} from "../goals/contribute-sheet";
import {
  contributionsSummary,
  coveredLabel,
  dayOfMonthLabel,
  etaLabel,
  RESERVE_HREF,
  SAVINGS_HREF,
  sooner,
} from "./model";
import { ReserveMeter } from "./reserve-meter";

type ReserveViewProps = {
  reserve: ReserveDetail;
  cost: PersonMonthlyCost | null;
  /** The total of the opportunities, per month. */
  savingCents: number;
  /** For "Guardar agora": regular accounts other than the goal's. */
  sources: ContributionSource[];
  /** `YYYY-MM-DD`. */
  todayIso: string;
  /** "Lembrar no dia do salário", rendered on the server. */
  reminder?: ReactNode;
};

/** The reserve with a goal behind it: coverage, next step, contributions. */
export function ReserveView({
  reserve,
  cost,
  savingCents,
  sources,
  todayIso,
  reminder,
}: ReserveViewProps) {
  const { goal, nextStep, projections } = reserve;
  const contribute = useSheetTarget<true>();
  const update = useAction(saveReserveAction);
  const clear = useAction(clearReserveAction);
  const plan = goal.monthlyPlanCents;
  const again = {
    goalId: goal.id,
    months: goal.reserveMonths,
    monthlyPlanCents: plan,
    monthlyCostCents: reserve.costCents,
  };

  async function updateTarget() {
    const result = await update.executeAsync(again).catch(() => undefined);
    if (result?.data) toast("Alvo atualizado");
    else toast.error(result ? actionErrorMessage(result) : NETWORK_ERROR);
  }

  async function stop() {
    const result = await clear.executeAsync().catch(() => undefined);
    const message = result ? actionErrorMessage(result) : NETWORK_ERROR;
    if (message) {
      toast.error(message);
      return;
    }
    toastWithUndo(`${goal.name} voltou a ser uma meta comum`, async () => {
      const back = await saveReserveAction(again).catch(() => undefined);
      if (!back?.data) toast.error("Não deu para desfazer.");
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        <Card className="flex flex-col gap-3">
          {reserve.complete ? (
            <>
              <h2 className="text-title-3 text-fg">Reserva completa</h2>
              <p className="text-body text-fg">
                <span data-privacy-value="">
                  Você tem {coveredLabel(reserve.monthsCovered)} cobertos.
                </span>
                <span data-privacy-mask="">Seus meses estão cobertos.</span>
              </p>
            </>
          ) : (
            <p className="text-title-3 text-fg">
              Hoje, sua reserva cobre{" "}
              <strong>
                <span data-privacy-value="">
                  {coveredLabel(reserve.monthsCovered)}
                </span>
                <span data-privacy-mask="">•••• meses</span>
              </strong>
            </p>
          )}
          <ReserveMeter
            savedCents={goal.currentCents}
            targetCents={goal.targetCents}
            months={goal.reserveMonths}
            monthsCovered={reserve.monthsCovered}
            label={null}
          />
          <p className="text-body text-fg">
            <Money cents={goal.currentCents} tone="neutral" /> de{" "}
            <Money cents={goal.targetCents} tone="neutral" />
          </p>
          <p className="text-caption text-fg-3">
            {cost ? (
              <>
                Seu mês custa{" "}
                <Money
                  cents={cost.totalCents}
                  variant="caption"
                  tone="neutral"
                />
                :{" "}
                <Money
                  cents={cost.fixedCents}
                  variant="caption"
                  tone="neutral"
                />{" "}
                de fixas e{" "}
                <Money
                  cents={cost.variableCents}
                  variant="caption"
                  tone="neutral"
                />{" "}
                de variáveis, em média. As parcelas ficam de fora porque acabam.
              </>
            ) : (
              "Ainda não há um mês fechado para calcular o seu custo."
            )}
          </p>
          {reserve.newTargetCents !== null && cost ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-2 p-3">
              <p className="min-w-0 text-callout text-fg">
                O alvo passaria de{" "}
                <Money
                  cents={goal.targetCents}
                  variant="callout"
                  tone="neutral"
                />{" "}
                para{" "}
                <Money
                  cents={reserve.newTargetCents}
                  variant="callout"
                  tone="neutral"
                />
                .
              </p>
              <Button
                size="sm"
                variant="tonal"
                className="max-w-full shrink"
                loading={update.isPending}
                onClick={() => void updateTarget()}
              >
                Atualizar o alvo
              </Button>
            </div>
          ) : null}
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="text-headline text-fg">Próximo passo</h2>
          <p className="text-body text-fg">
            {nextStep ? (
              nextStep.done ? (
                <>
                  Você já guardou{" "}
                  <Money cents={nextStep.savedCents} tone="neutral" /> este mês.
                </>
              ) : (
                <>
                  Guardar <Money cents={nextStep.amountCents} tone="neutral" />{" "}
                  {nextStep.incomeOn
                    ? `em ${dayOfMonthLabel(nextStep.incomeOn)}, quando o salário cair.`
                    : "este mês."}
                </>
              )
            ) : reserve.complete ? (
              "Você chegou ao alvo. O que guardar a mais é folga."
            ) : (
              "Defina quanto guardar por mês para ver quando fica pronta."
            )}
          </p>
          <Button onClick={() => contribute.show(true)}>Guardar agora</Button>
          {reminder}
        </Card>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Contributions reserve={reserve} />
        {!reserve.complete && projections.current.eta ? (
          <Card asChild className="flex flex-col gap-2">
            <dl>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <dt className="text-body text-fg">
                  No ritmo de <Money cents={plan} tone="neutral" />
                  /mês
                </dt>
                <dd className="ml-auto text-headline text-fg">
                  {etaLabel(projections.current.eta)}
                </dd>
              </div>
              {savingCents > 0 && projections.withSavings.eta ? (
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <dt className="text-body text-fg">
                    Economizando mais{" "}
                    <Money cents={savingCents} tone="neutral" />
                  </dt>
                  <dd className="ml-auto text-headline text-fg">
                    {etaLabel(projections.withSavings.eta)}
                    {sooner(projections.monthsSooner)}
                  </dd>
                </div>
              ) : null}
            </dl>
          </Card>
        ) : null}
        <div className="flex flex-col items-stretch gap-2">
          <Button asChild variant="secondary">
            <Link href={`${RESERVE_HREF}?ajustar=1`}>
              <Pencil aria-hidden="true" />
              Ajustar
            </Link>
          </Button>
          {savingCents > 0 ? (
            <Button asChild variant="ghost">
              <Link href={SAVINGS_HREF}>Ver onde economizar</Link>
            </Button>
          ) : null}
          <Button asChild variant="ghost">
            <Link href={`/planejar/metas/${goal.id}`}>Ver a meta</Link>
          </Button>
          <Button
            variant="ghost"
            loading={clear.isPending}
            onClick={() => void stop()}
          >
            Deixar de usar como reserva
          </Button>
        </div>
      </div>

      <Sheet open={contribute.isOpen} onOpenChange={contribute.onOpenChange}>
        {contribute.target ? (
          <ContributeSheet
            key={contribute.key}
            goal={{
              id: goal.id,
              name: goal.name,
              linked: goal.linked,
              accountName: goal.accountName,
              targetCents: goal.targetCents,
              currentCents: goal.currentCents,
              monthlyPlanCents: plan,
            }}
            initialCents={
              nextStep && !nextStep.done
                ? nextStep.amountCents - nextStep.savedCents
                : undefined
            }
            sources={sources}
            today={todayIso}
            onDone={contribute.close}
          />
        ) : null}
      </Sheet>
    </div>
  );
}

/** The last 6 calendar months; a month without money is a neutral stub. */
function Contributions({ reserve }: { reserve: ReserveDetail }) {
  const { contributions, goal } = reserve;
  const max = Math.max(1, ...contributions.map((item) => item.cents));
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="text-headline text-fg">Seus aportes</h2>
        <p className="text-caption text-fg-3">
          {contributionsSummary(contributions)}
        </p>
      </div>
      <ChartViewSwitch
        chart={
          <ul className="flex items-end gap-2">
            {contributions.map((item) => (
              <li
                key={item.month}
                className="flex min-w-0 flex-1 flex-col items-center gap-1"
              >
                <span className="sr-only">
                  {monthLabel(item.month)}:{" "}
                  <span data-privacy-value="">
                    {item.cents > 0 ? formatMoneyShort(item.cents) : "nada"}
                  </span>
                  <span data-privacy-mask="">valor oculto</span>
                </span>
                <span
                  aria-hidden="true"
                  className="text-micro whitespace-nowrap text-fg-2 tabular-nums"
                >
                  {item.cents > 0 ? (
                    <Masked>{axisMoneyLabel(item.cents)}</Masked>
                  ) : (
                    "0"
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className="flex h-20 w-full items-end justify-center"
                >
                  {item.cents > 0 ? (
                    <span
                      data-privacy-value=""
                      className="block w-full max-w-6 rounded-t-[4px] bg-chart-3-rest"
                      style={{
                        height: `${Math.max(4, (item.cents / max) * 100)}%`,
                      }}
                    />
                  ) : null}
                  {item.cents > 0 ? (
                    <span
                      data-privacy-mask=""
                      className="block h-1/2 w-full max-w-6 rounded-t-[4px] bg-chart-3-rest"
                    />
                  ) : (
                    <span className="block h-1 w-full max-w-6 rounded-full bg-border-strong/50" />
                  )}
                </span>
                <span aria-hidden="true" className="text-micro text-fg-3">
                  {monthAbbrev(item.month)}
                </span>
              </li>
            ))}
          </ul>
        }
        table={
          <DataTable
            caption="Seus aportes por mês"
            columns={[
              { key: "month", header: "Mês", align: "start" },
              { key: "amount", header: "Aporte", align: "end" },
            ]}
            rows={contributions.map((item) => ({
              key: item.month,
              header: monthLabel(item.month),
              cells: [
                <Money
                  key="amount"
                  cents={item.cents}
                  variant="caption"
                  tone="neutral"
                />,
              ],
            }))}
          />
        }
      />
      {goal.linked ? null : (
        <p className="text-caption text-fg-3">
          O que foi só somado ao guardado, sem sair de uma conta, não aparece
          aqui.
        </p>
      )}
    </Card>
  );
}
