"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { toastWithUndo } from "@/components/ui/toast";
import { updateTransactionAction } from "@/server/actions/transactions";
import { actionErrorMessage, NETWORK_ERROR } from "./action-result";
import {
  type EditField,
  type FieldValue,
  fieldPatch,
  restorePatch,
  type TransactionPatch,
} from "./field-patch";
import {
  type EditScope,
  editScopeLock,
  type StatementItem,
} from "./statement-data";

const DONE: Record<EditField, string> = {
  amount: "Valor alterado",
  description: "Descrição alterada",
  category: "Categoria alterada",
  account: "Conta alterada",
  date: "Data alterada",
  tags: "Etiquetas alteradas",
  notes: "Nota salva",
};

const UNDO_FAILED = "Não deu para desfazer. Verifique a conexão.";

/**
 * Saves one field of an entry from its mini-sheet (doc 02 §6.6): builds the
 * patch (no change closes without a call), asks the scope of a series when
 * it is up to the person, and offers Desfazer after "Só este".
 */
export function useTransactionFieldEdit({
  item,
  onDone,
}: {
  item: StatementItem;
  onDone: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The edit waiting for the scope of a series.
  const [asking, setAsking] = useState<{
    field: EditField;
    patch: TransactionPatch;
  } | null>(null);
  const busy = useRef(false);
  // What the editor held when it asked the scope (see `useKept`).
  const kept = useRef(new Map<string, unknown>()).current;

  /** Why a series edit can only apply to this entry, for the editor's hint. */
  function lockFor(field: EditField, changed: boolean): string | null {
    return editScopeLock(item, {
      date: field === "date" && changed,
      amount: field === "amount" && changed,
    });
  }

  /** Returns the error shown, or null when it saved or closed. */
  async function submit<F extends EditField>(
    field: F,
    value: FieldValue[F],
  ): Promise<string | null> {
    const patch = fieldPatch(item, field, value);
    if (!patch) {
      onDone();
      return null;
    }
    const series = item.installment !== null || item.recurring;
    if (series && !lockFor(field, true)) {
      setError(null);
      setAsking({ field, patch });
      return null;
    }
    return run(field, patch, "this");
  }

  async function run(
    field: EditField,
    patch: TransactionPatch,
    scope: EditScope,
  ): Promise<string | null> {
    if (busy.current) return null;
    busy.current = true;
    setPending(true);
    setError(null);
    const undo = restorePatch(item, field);
    try {
      const result = await updateTransactionAction({
        id: item.id,
        patch,
        scope,
      });
      const message = actionErrorMessage(result);
      if (message) {
        setError(message);
        setAsking(null);
        return message;
      }
      const copy =
        field === "notes" && "notes" in patch && patch.notes === null
          ? "Nota removida"
          : DONE[field];
      if (scope === "this") {
        toastWithUndo(copy, () => void undoEdit(item.id, undo));
      } else {
        toast(
          item.installment ? "Parcelas atualizadas" : "Lançamentos atualizados",
        );
      }
      setAsking(null);
      onDone();
      return null;
    } catch {
      setError(NETWORK_ERROR);
      setAsking(null);
      return NETWORK_ERROR;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function undoEdit(id: string, patch: TransactionPatch) {
    try {
      const result = await updateTransactionAction({
        id,
        patch,
        scope: "this",
      });
      if (actionErrorMessage(result)) toast.error(UNDO_FAILED);
      else toast("Alteração desfeita");
    } catch {
      toast.error(UNDO_FAILED);
    }
  }

  return {
    kept,
    pending,
    error,
    clearError: () => setError(null),
    asking: asking !== null,
    lockFor,
    submit,
    answerScope: (scope: EditScope) => {
      if (asking) void run(asking.field, asking.patch, scope);
    },
    cancelScope: () => setAsking(null),
  };
}
