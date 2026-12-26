import { Check, Landmark, PiggyBank, Wallet } from "lucide-react";
import type { FormEvent, Ref } from "react";
import { CategoryIcon } from "@/components/finance/category-icon";
import { Money } from "@/components/money/money";
import { MoneyField } from "@/components/planning/form/money-field";
import {
  ChoiceChips,
  type ChoiceOption,
} from "@/components/planning/form/pickers";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { accountCountLabel } from "./model";
import { Hung } from "./plumb-line";
import { StepTitle } from "./step-title";

export type AccountType = "checking" | "savings" | "cash";

export type AccountDraft = {
  name: string;
  type: AccountType;
  balanceCents: number;
};

const TYPES = {
  checking: { label: "Corrente", icon: "landmark", color: "cat-1" },
  savings: { label: "Poupança", icon: "piggy-bank", color: "cat-3" },
  cash: { label: "Dinheiro", icon: "wallet", color: "cat-4" },
} as const;

const ACCOUNT_TYPES: ChoiceOption<AccountType>[] = [
  {
    value: "checking",
    label: TYPES.checking.label,
    icon: <Landmark aria-hidden="true" />,
  },
  {
    value: "savings",
    label: TYPES.savings.label,
    icon: <PiggyBank aria-hidden="true" />,
  },
  {
    value: "cash",
    label: TYPES.cash.label,
    icon: <Wallet aria-hidden="true" />,
  },
];

/**
 * The account card that mirrors the fields while the person types. With
 * accounts already there (and none made now) it only confirms them, without
 * values.
 */
export function AccountStage({
  account,
  accountCount,
}: {
  /** Null when the person already had accounts. */
  account: AccountDraft | null;
  accountCount: number;
}) {
  if (!account) {
    return (
      <Hung>
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-on-primary-soft lg:size-20">
            <Check className="size-7 lg:size-10" />
          </span>
          <p className="text-title-3 text-fg lg:text-title-2">Conta pronta</p>
          <p className="text-caption text-fg-3">
            {accountCountLabel(accountCount)}
          </p>
        </div>
      </Hung>
    );
  }
  const type = TYPES[account.type];
  const name = account.name.trim();
  return (
    <Hung>
      <div className="@container flex w-full max-w-[20rem] flex-col gap-3 rounded-card border bg-surface-2 p-4 lg:max-w-[22rem] lg:gap-5 lg:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <CategoryIcon icon={type.icon} color={type.color} shape="square" />
          <div className="min-w-[min(8rem,100%)] flex-1">
            <p
              className={`line-clamp-2 text-headline [overflow-wrap:anywhere] ${name ? "text-fg" : "text-fg-3"}`}
            >
              {name || "Nome da conta"}
            </p>
            <p className="text-caption text-fg-3">{type.label}</p>
          </div>
        </div>
        <div className="@container">
          <p className="text-caption text-fg-3">Saldo atual</p>
          <Money cents={account.balanceCents} variant="title" tone="neutral" />
        </div>
      </div>
    </Hung>
  );
}

export function AccountContent({
  ids,
  formId,
  existing,
  name,
  nameError,
  type,
  balance,
  balanceError,
  onName,
  onType,
  onBalance,
  onSubmit,
  titleRef,
}: {
  ids: { name: string; type: string; balance: string };
  formId: string;
  existing: boolean;
  name: string;
  nameError: string | null;
  type: AccountType;
  balance: number | null;
  balanceError: string | null;
  onName: (name: string) => void;
  onType: (type: AccountType) => void;
  onBalance: (cents: number | null) => void;
  onSubmit: () => void;
  titleRef: Ref<HTMLHeadingElement>;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <>
      <StepTitle
        titleRef={titleRef}
        title="Sua primeira conta"
        text={
          existing
            ? "Você já tem conta cadastrada. Dá para criar outras em Contas."
            : "Onde fica o dinheiro do dia a dia. Cartões entram depois, em Contas."
        }
      />
      {existing ? null : (
        <form
          id={formId}
          noValidate
          onSubmit={submit}
          className="flex flex-col gap-5"
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={ids.name}>Nome</Label>
            <Input
              id={ids.name}
              value={name}
              onChange={(event) => onName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                document.getElementById(ids.balance)?.focus();
              }}
              maxLength={40}
              autoComplete="off"
              enterKeyHint="next"
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? `${ids.name}-error` : undefined}
            />
            <FieldError id={`${ids.name}-error`}>{nameError}</FieldError>
          </div>
          <div className="@container flex flex-col gap-2">
            <span id={ids.type} className="text-callout font-semibold text-fg">
              Tipo
            </span>
            <ChoiceChips
              options={ACCOUNT_TYPES}
              value={type}
              onChange={onType}
              label="Tipo"
              labelledBy={ids.type}
              layout="grid"
              className="@max-tight:grid-flow-row"
            />
          </div>
          <MoneyField
            id={ids.balance}
            label="Saldo atual"
            value={balance}
            onValueChange={onBalance}
            error={balanceError ?? undefined}
            hint="Não precisa ser exato — você ajusta depois."
          />
        </form>
      )}
    </>
  );
}
