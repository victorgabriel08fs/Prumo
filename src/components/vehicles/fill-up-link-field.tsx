"use client";

import { Info } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Money } from "@/components/money/money";
import { NativeSelect } from "@/components/planning/form/native-select";
import { actionErrorMessage } from "@/components/transactions/action-result";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { shortDateLabel } from "@/lib/format/date";
import { cn } from "@/lib/utils";
import { fillUpCandidatesAction } from "@/server/actions/vehicles";
import type {
  FillUpCandidate,
  FillUpFormData,
  FillUpLinkMode,
} from "@/server/domain/vehicles";

export type LinkState = {
  mode: FillUpLinkMode;
  accountId: string;
  categoryId: string;
  transactionId: string | null;
};

const MODE_OPTIONS = [
  { value: "create", label: "Lançar agora" },
  { value: "attach", label: "Já está no extrato" },
  { value: "none", label: "Não lançar" },
];

/**
 * "No extrato" of a new fill-up (doc 02 §6.21): launch the expense now (the
 * account or card and the category), pick the one already in the ledger
 * among the expenses near the date, or leave the ledger alone.
 */
export function FillUpLinkField({
  value,
  onChange,
  data,
  vehicleName,
  date,
  totalCents,
  errors,
}: {
  value: LinkState;
  onChange: (next: LinkState) => void;
  data: FillUpFormData;
  vehicleName: string;
  date: string;
  totalCents: number | null;
  errors: { account?: string; transaction?: string };
}) {
  const id = useId();
  const [candidates, setCandidates] = useState<{
    key: string;
    list: FillUpCandidate[] | null;
    error: string | null;
  }>({ key: "", list: null, error: null });
  const key = `${date}:${totalCents ?? ""}`;
  const wantsCandidates =
    value.mode === "attach" &&
    totalCents !== null &&
    totalCents > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(date);

  useEffect(() => {
    if (!wantsCandidates || totalCents === null) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fillUpCandidatesAction({ date, totalCents })
        .then((result) => {
          if (cancelled) return;
          const failure = actionErrorMessage(result);
          setCandidates({
            key,
            list: failure ? [] : (result?.data ?? []),
            error: failure,
          });
        })
        .catch(() => {
          if (!cancelled) {
            setCandidates({
              key,
              list: [],
              error:
                "Não conseguimos buscar os lançamentos. Verifique a conexão.",
            });
          }
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [wantsCandidates, date, totalCents, key]);

  const current = candidates.key === key ? candidates : null;

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
      <legend className="mb-2 text-callout font-semibold text-fg">
        No extrato
      </legend>
      <SegmentedControl
        options={MODE_OPTIONS}
        value={value.mode}
        onValueChange={(mode) =>
          onChange({ ...value, mode: mode as FillUpLinkMode })
        }
        ariaLabel="No extrato"
      />
      {value.mode === "create" ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-account`}>Pago com</Label>
            <NativeSelect
              id={`${id}-account`}
              value={value.accountId}
              onChange={(event) =>
                onChange({ ...value, accountId: event.target.value })
              }
              aria-invalid={errors.account ? true : undefined}
              aria-describedby={
                errors.account ? `${id}-account-error` : undefined
              }
            >
              <option value="">Escolha a conta ou o cartão</option>
              {data.accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} · {account.typeLabel}
                </option>
              ))}
            </NativeSelect>
            <FieldError id={`${id}-account-error`}>{errors.account}</FieldError>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-category`}>Categoria</Label>
            <NativeSelect
              id={`${id}-category`}
              value={value.categoryId}
              onChange={(event) =>
                onChange({ ...value, categoryId: event.target.value })
              }
            >
              <option value="">Sem categoria</option>
              {data.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <p className="flex items-start gap-3 rounded-control bg-surface-2 px-4 py-3 text-callout text-fg-2">
            <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            {`Entra no extrato como “Combustível · ${vehicleName}”.`}
          </p>
        </div>
      ) : null}
      {value.mode === "attach" ? (
        <div className="flex flex-col gap-2">
          {!wantsCandidates ? (
            <p className="text-callout text-fg-2">
              Informe a data e o valor para ver as despesas perto dela.
            </p>
          ) : !current?.list ? (
            <p aria-live="polite" className="text-callout text-fg-3">
              Buscando despesas…
            </p>
          ) : current.list.length === 0 ? (
            <p aria-live="polite" className="text-callout text-fg-2">
              {current.error ??
                "Nenhuma despesa perto dessa data. Lance agora ou escolha Não lançar."}
            </p>
          ) : (
            <div
              role="radiogroup"
              aria-label="Lançamento do abastecimento"
              aria-describedby={
                errors.transaction ? `${id}-transaction-error` : undefined
              }
              className="@container flex flex-col overflow-hidden rounded-2xl bg-surface shadow-card [&>label+label]:border-t [&>label+label]:border-border"
            >
              {current.list.map((candidate) => {
                const checked = value.transactionId === candidate.id;
                return (
                  <label
                    key={candidate.id}
                    className={cn(
                      "flex min-h-14 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2",
                      checked && "bg-primary-soft/50",
                    )}
                  >
                    <input
                      type="radio"
                      name={`${id}-transaction`}
                      value={candidate.id}
                      checked={checked}
                      onChange={() =>
                        onChange({ ...value, transactionId: candidate.id })
                      }
                      className="size-5 shrink-0 accent-primary"
                    />
                    <span className="flex min-w-0 flex-[1_1_9rem] flex-col">
                      <span className="truncate text-body text-fg">
                        {candidate.description}
                      </span>
                      <span className="truncate text-caption text-fg-3">
                        {`${shortDateLabel(candidate.occurredOn)} · ${candidate.accountName}`}
                      </span>
                    </span>
                    <Money
                      cents={candidate.amountCents}
                      variant="callout"
                      sign="never"
                      tone="neutral"
                      className="ml-auto shrink-0"
                    />
                  </label>
                );
              })}
            </div>
          )}
          <FieldError id={`${id}-transaction-error`}>
            {errors.transaction}
          </FieldError>
        </div>
      ) : null}
    </fieldset>
  );
}
