"use client";

import { useId, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { shortDateLabel } from "@/lib/format/date";
import {
  type PaymentChoice,
  type PaymentDateChoices,
  resolvePaymentDate,
} from "@/lib/transactions/payment-date";

type PaymentDateSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The date the entry is registered on. */
  occurredOn: string;
  /** Today, `YYYY-MM-DD`, from the server. */
  today: string;
  choices: PaymentDateChoices;
  /** Paying several entries at once: only the texts change. */
  batch?: PaymentBatch;
  /**
   * The day the payment happened (never after today); null, only in a batch,
   * stands for each entry's own day.
   */
  onConfirm: (paidOn: string | null) => void;
};

export type PaymentBatch = {
  count: number;
  /** Some entry is dated after today. */
  hasFuture: boolean;
  /** Some entry keeps its date whatever is chosen (card, installment…). */
  hasLocked: boolean;
};

/**
 * "Quando foi o pagamento?": asked when an entry that is not dated today is
 * marked as paid. The suggested choice comes from `paymentDateChoices`.
 */
export function PaymentDateSheet({
  open,
  onOpenChange,
  occurredOn,
  today,
  choices,
  batch,
  onConfirm,
}: PaymentDateSheetProps) {
  const id = useId();
  const [choice, setChoice] = useState<PaymentChoice>(choices.suggested);
  const [other, setOther] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const suggestedRef = useRef<HTMLInputElement>(null);

  const labels: Record<PaymentChoice, string> = {
    record: batch
      ? "Dia do registro de cada um"
      : `Dia do registro · ${shortDateLabel(occurredOn)}`,
    today: `Hoje · ${shortDateLabel(today)}`,
    other: "Outra data",
  };

  const description = batch
    ? [
        `A data vale para os ${batch.count} lançamentos selecionados.`,
        batch.hasLocked
          ? "Cartão, parcelas e pagamentos de fatura mantêm a data do registro."
          : null,
      ]
        .filter(Boolean)
        .join(" ")
    : `Esta conta estava marcada para ${shortDateLabel(occurredOn)}.`;

  function confirm() {
    if (choice === "other" && !other) {
      setError("Escolha uma data.");
      return;
    }
    if (choice === "other" && other > today) {
      setError("Escolha uma data até hoje.");
      return;
    }
    if (batch && choice === "record") {
      onConfirm(null);
      return;
    }
    onConfirm(resolvePaymentDate(choice, { occurredOn, today, other }));
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Quando foi o pagamento?"
        description={description}
        flowFooter
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          suggestedRef.current?.focus();
        }}
        footer={
          <>
            <Button size="lg" className="w-full" onClick={confirm}>
              Confirmar pagamento
            </Button>
            <Button
              variant="ghost"
              size="lg"
              className="w-full"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
          </>
        }
      >
        <div
          role="radiogroup"
          aria-label="Quando foi o pagamento?"
          className="flex flex-col gap-2 pb-2"
        >
          {choices.options.map((option) => (
            <label
              key={option}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-control border border-border-strong bg-surface px-4 py-2 text-body text-fg has-checked:border-primary has-checked:bg-primary-soft has-focus-visible:ring-2 has-focus-visible:ring-primary"
            >
              <input
                ref={option === choices.suggested ? suggestedRef : undefined}
                type="radio"
                name={`${id}-choice`}
                value={option}
                checked={choice === option}
                onChange={() => {
                  setChoice(option);
                  setError(null);
                }}
                className="size-5 shrink-0 accent-primary"
              />
              {/* With large text the badge goes below, not squeezing it. */}
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="flex-1">{labels[option]}</span>
                {option === choices.suggested ? (
                  <Badge tone="primary">Sugerido</Badge>
                ) : null}
              </span>
            </label>
          ))}
          {batch?.hasFuture && choice === "record" ? (
            <p className="px-1 text-callout text-fg-2">
              Os que têm data no futuro ficam com a data de hoje.
            </p>
          ) : null}
          {choice === "other" ? (
            <div className="flex flex-col gap-2 pt-1">
              <Label htmlFor={`${id}-date`}>Data do pagamento</Label>
              <Input
                id={`${id}-date`}
                type="date"
                value={other}
                max={today}
                onChange={(event) => {
                  setOther(event.target.value);
                  setError(null);
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                className="tabular-nums"
              />
              <FieldError id={`${id}-error`}>{error}</FieldError>
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
