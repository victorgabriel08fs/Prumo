"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import { Money } from "@/components/money/money";
import {
  actionErrorMessage,
  NETWORK_ERROR,
} from "@/components/transactions/action-result";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { reserveTarget, type YearMonth } from "@/lib/finance";
import { saveReserveAction } from "@/server/actions/savings";
import type { ReserveMonths } from "@/server/db/schema";
import type { PersonMonthlyCost } from "@/server/domain/savings";
import { MoneyField } from "../form/money-field";
import { NativeSelect } from "../form/native-select";
import {
  etaLabel,
  monthRangeText,
  monthsLabel,
  RESERVE_HREF,
  reserveEta,
} from "./model";

export type ReserveFormGoal = {
  id: string;
  name: string;
  targetCents: number;
  currentCents: number;
  monthlyPlanCents: number;
  monthlyRate: number;
};

type ReserveFormProps = {
  cost: PersonMonthlyCost | null;
  savingCents: number;
  goals: ReserveFormGoal[];
  /** Where a new reserve may sit: no card, no benefit. */
  accounts: { id: string; name: string }[];
  /** The reserve being adjusted; null when creating. */
  current: { goalId: string; months: ReserveMonths } | null;
  today: YearMonth;
};

const NEW = "";
const MONTH_OPTIONS = [1, 3, 6].map((months) => ({
  value: String(months),
  label: monthsLabel(months),
}));

/** Creates the reserve, marks a goal as it or adjusts the one there is. */
export function ReserveForm({
  cost,
  savingCents,
  goals,
  accounts,
  current,
  today,
}: ReserveFormProps) {
  const id = useId();
  const router = useRouter();
  const [goalId, setGoalId] = useState(current?.goalId ?? NEW);
  const goal = goals.find((item) => item.id === goalId);
  const [months, setMonths] = useState<ReserveMonths>(current?.months ?? 3);
  const [plan, setPlan] = useState<number | null>(
    goal?.monthlyPlanCents || null,
  );
  const [accountId, setAccountId] = useState(NEW);
  const [saved, setSaved] = useState<number | null>(null);
  const [typedCost, setTypedCost] = useState<number | null>(null);
  const [errors, setErrors] = useState<{ cost?: string; form?: string }>({});
  const { executeAsync, isPending } = useAction(saveReserveAction);

  const costCents = cost?.totalCents ?? typedCost ?? 0;
  const targetCents = costCents > 0 ? reserveTarget(costCents, months) : null;
  const eta =
    targetCents === null
      ? null
      : reserveEta({
          targetCents,
          currentCents: goal?.currentCents ?? saved ?? 0,
          monthlyCents: plan ?? 0,
          monthlyRate: goal?.monthlyRate ?? 0,
          today,
        });
  const pace = goal?.monthlyPlanCents ?? 0;
  const shortcuts = [
    { label: "Seu ritmo hoje", cents: pace },
    {
      label: "Com a economia",
      cents: savingCents > 0 ? pace + savingCents : 0,
    },
  ].filter((item) => item.cents > 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (targetCents === null) {
      setErrors({ cost: "Informe quanto custa o seu mês." });
      document.getElementById(`${id}-cost`)?.focus();
      return;
    }
    setErrors({});
    const base = {
      months,
      monthlyPlanCents: plan ?? 0,
      ...(cost ? {} : { monthlyCostCents: costCents }),
    };
    const result = await executeAsync(
      goal
        ? { ...base, goalId: goal.id }
        : {
            ...base,
            goalId: null,
            accountId: accountId || null,
            savedCents: saved ?? 0,
          },
    ).catch(() => undefined);
    if (!result?.data) {
      setErrors({
        form: result
          ? (actionErrorMessage(result) ?? undefined)
          : NETWORK_ERROR,
      });
      return;
    }
    toast("Reserva salva");
    router.push(RESERVE_HREF);
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex w-full max-w-2xl flex-col gap-4"
    >
      <Card className="flex flex-col gap-3">
        {cost ? (
          <>
            <h2 className="text-headline text-fg">
              Seu mês custa cerca de{" "}
              <Money cents={cost.totalCents} tone="neutral" />
            </h2>
            <dl className="flex flex-wrap gap-x-6 gap-y-1">
              <div>
                <dt className="text-caption text-fg-3">Fixas</dt>
                <dd>
                  <Money cents={cost.fixedCents} tone="neutral" />
                </dd>
              </div>
              <div>
                <dt className="text-caption text-fg-3">Variáveis, em média</dt>
                <dd>
                  <Money cents={cost.variableCents} tone="neutral" />
                </dd>
              </div>
            </dl>
            <p className="text-caption text-fg-3">
              Fixas de hoje e a média das variáveis{" "}
              {monthRangeText(cost.months)}. As parcelas ficam de fora porque
              acabam.
            </p>
          </>
        ) : (
          <>
            <p className="text-body text-fg">Ainda não dá para calcular.</p>
            <MoneyField
              id={`${id}-cost`}
              label="Quanto custa o seu mês?"
              value={typedCost}
              onValueChange={(cents) => {
                setTypedCost(cents);
                setErrors({});
              }}
              error={errors.cost}
            />
          </>
        )}
      </Card>

      <Card className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <p className="text-callout font-semibold text-fg">
            Quantos meses você quer cobrir?
          </p>
          <SegmentedControl
            ariaLabel="Meses que a reserva cobre"
            options={MONTH_OPTIONS}
            value={String(months)}
            onValueChange={(value) => setMonths(Number(value) as ReserveMonths)}
          />
          {targetCents !== null ? (
            <p className="text-body text-fg-2" aria-live="polite">
              Alvo: <Money cents={targetCents} tone="neutral" />
              {eta ? `, pronta em ${etaLabel(eta)}` : null}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <MoneyField
            id={`${id}-plan`}
            label="Quanto guardar por mês?"
            value={plan}
            onValueChange={setPlan}
          />
          {shortcuts.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {shortcuts.map((item) => (
                <Button
                  key={item.label}
                  variant="secondary"
                  size="sm"
                  className="max-w-full shrink flex-wrap"
                  aria-pressed={plan === item.cents}
                  onClick={() => setPlan(item.cents)}
                >
                  <Money cents={item.cents} variant="callout" tone="neutral" />
                  <span className="font-normal text-fg-2">{item.label}</span>
                </Button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-goal`}>Onde fica</Label>
          <NativeSelect
            className="min-w-0 max-w-full"
            id={`${id}-goal`}
            value={goalId}
            onChange={(event) => {
              const next = event.target.value;
              setGoalId(next);
              setPlan(
                goals.find((item) => item.id === next)?.monthlyPlanCents ||
                  null,
              );
            }}
          >
            <option value={NEW}>Nova reserva</option>
            {goals.map((item) => (
              <option key={item.id} value={item.id}>
                Meta: {item.name}
              </option>
            ))}
          </NativeSelect>
          {goal && targetCents !== null && goal.targetCents !== targetCents ? (
            <p className="text-caption text-fg-2">
              O alvo passa de{" "}
              <Money
                cents={goal.targetCents}
                variant="caption"
                tone="neutral"
              />{" "}
              para{" "}
              <Money cents={targetCents} variant="caption" tone="neutral" />.
            </p>
          ) : null}
        </div>

        {goal ? null : (
          <>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-account`}>Conta (opcional)</Label>
              <NativeSelect
                className="min-w-0 max-w-full"
                id={`${id}-account`}
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
              >
                <option value={NEW}>Sem conta vinculada</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </NativeSelect>
              {accountId ? (
                <p className="text-caption text-fg-3">
                  Todo o saldo desta conta conta como reserva.
                </p>
              ) : null}
            </div>
            {accountId ? null : (
              <MoneyField
                id={`${id}-saved`}
                label="Quanto já está guardado?"
                value={saved}
                onValueChange={setSaved}
              />
            )}
          </>
        )}
      </Card>

      <FieldError id={`${id}-error`}>{errors.form}</FieldError>
      <Button type="submit" size="lg" className="w-full" loading={isPending}>
        {current ? "Salvar" : "Criar reserva"}
      </Button>
    </form>
  );
}
