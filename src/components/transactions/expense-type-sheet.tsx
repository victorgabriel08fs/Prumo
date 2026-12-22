"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { toastWithUndo } from "@/components/ui/toast";
import {
  restoreExpenseTypeAction,
  setExpenseTypeAction,
} from "@/server/actions/savings";
import type { ExpenseTypeChoice } from "@/server/db/schema";
import type {
  ExpenseTypeScope,
  ExpenseTypeUndo,
} from "@/server/domain/expense-type";
import { actionErrorMessage, NETWORK_ERROR } from "./action-result";
import {
  EXPENSE_TYPE_LABEL,
  type ExpenseTypeEntry,
  expenseTypeDone,
  initialScope,
  scopeOptions,
} from "./expense-type-model";

const UNDO_FAILED = "Não deu para desfazer. Verifique a conexão.";

const TYPE_OPTIONS = (["fixed", "variable"] as const).map((value) => ({
  value,
  label: EXPENSE_TYPE_LABEL[value],
}));

type ExpenseTypeSheetProps = {
  /** Null while nothing was picked yet. */
  entry: ExpenseTypeEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "Ver no extrato", on the report. */
  statementHref?: string;
};

/**
 * "Tipo de gasto" (doc 02 §6.6): fixed or variable, how far the choice
 * reaches, "Voltar ao automático" when the person had marked it, and a toast
 * that undoes it.
 */
export function ExpenseTypeSheet({
  entry,
  open,
  onOpenChange,
  statementHref,
}: ExpenseTypeSheetProps) {
  return (
    <Sheet open={open && entry !== null} onOpenChange={onOpenChange}>
      {entry ? (
        <ExpenseTypeForm
          key={entry.transactionId}
          entry={entry}
          onClose={() => onOpenChange(false)}
          statementHref={statementHref}
        />
      ) : null}
    </Sheet>
  );
}

function ExpenseTypeForm({
  entry,
  onClose,
  statementHref,
}: {
  entry: ExpenseTypeEntry;
  onClose: () => void;
  statementHref?: string;
}) {
  const id = useId();
  const [type, setType] = useState<ExpenseTypeChoice>(entry.type);
  const [scope, setScope] = useState<ExpenseTypeScope>(() =>
    initialScope(entry),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = scopeOptions(entry);

  async function save(next: ExpenseTypeChoice | null, reach: ExpenseTypeScope) {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await setExpenseTypeAction({
        transactionId: entry.transactionId,
        type: next,
        scope: reach,
      });
      const message = actionErrorMessage(result);
      const data = result?.data;
      if (message || !data) {
        setError(message ?? NETWORK_ERROR);
        return;
      }
      toastWithUndo(
        expenseTypeDone(entry.description, next),
        () => void undo(data.undo),
      );
      onClose();
    } catch {
      setError(NETWORK_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <SheetContent
      title="Tipo de gasto"
      description={entry.description}
      footer={
        <>
          <FieldError id={`${id}-error`}>{error}</FieldError>
          <Button
            size="lg"
            className="w-full"
            loading={pending}
            onClick={() => void save(type, scope)}
          >
            Salvar
          </Button>
          {entry.source ? (
            <Button
              variant="ghost"
              className="w-full"
              disabled={pending}
              // The scope that marked it is the one that clears it.
              onClick={() => void save(null, entry.source ?? scope)}
            >
              Voltar ao automático
            </Button>
          ) : null}
          {statementHref ? (
            <Button asChild variant="ghost" className="w-full">
              <Link href={statementHref}>Ver no extrato</Link>
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        <SegmentedControl
          ariaLabel="Tipo de gasto"
          options={TYPE_OPTIONS}
          value={type}
          onValueChange={(value) => setType(value as ExpenseTypeChoice)}
        />
        {options.length > 1 ? (
          <div
            role="radiogroup"
            aria-label="Vale para"
            className="flex flex-col gap-2"
          >
            {options.map((option) => (
              <label
                key={option.value}
                className="flex min-h-12 cursor-pointer items-center gap-3 rounded-control border border-border-strong bg-surface px-4 py-2 text-body text-fg has-checked:border-primary has-checked:bg-primary-soft has-focus-visible:ring-2 has-focus-visible:ring-primary"
              >
                <input
                  type="radio"
                  name={`${id}-scope`}
                  value={option.value}
                  checked={scope === option.value}
                  onChange={() => setScope(option.value)}
                  className="size-5 shrink-0 accent-primary"
                />
                <span className="min-w-0 flex-1">
                  <span className="block wrap-break-word">{option.label}</span>
                  {option.hint ? (
                    <span className="block text-caption text-fg-2">
                      {option.hint}
                    </span>
                  ) : null}
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="text-callout text-fg-2">
            Vale para todos desta repetição.
          </p>
        )}
      </div>
    </SheetContent>
  );
}

async function undo(previous: ExpenseTypeUndo) {
  try {
    const result = await restoreExpenseTypeAction(previous);
    if (actionErrorMessage(result)) toast.error(UNDO_FAILED);
    else toast("Alteração desfeita");
  } catch {
    toast.error(UNDO_FAILED);
  }
}
