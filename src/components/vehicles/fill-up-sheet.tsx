"use client";

import { Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
  actionErrorMessage,
  NETWORK_ERROR,
} from "@/components/transactions/action-result";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { SheetContent } from "@/components/ui/sheet";
import { toastWithUndo } from "@/components/ui/toast";
import {
  deleteFillUpAction,
  restoreFillUpAction,
} from "@/server/actions/vehicles";
import type { FillUpFormData, FillUpSnapshot } from "@/server/domain/vehicles";
import { FillUpForm } from "./fill-up-form";
import type { FillUpItem } from "./model";

/** Puts a deleted fill-up back (the toast's "Desfazer"). */
async function restore(snapshot: FillUpSnapshot) {
  try {
    const failure = actionErrorMessage(await restoreFillUpAction(snapshot));
    if (failure) toast(failure);
  } catch {
    toast(NETWORK_ERROR);
  }
}

/**
 * "Novo abastecimento" / "Editar abastecimento" (doc 02 §6.21). From the "+"
 * with several vehicles, a "Veículo" field comes first. Editing also deletes,
 * after a confirmation that replaces the form in place.
 */
export function FillUpSheet({
  data,
  vehicleId,
  fillUp,
  onDone,
}: {
  data: FillUpFormData;
  /** The vehicle it starts on; null lets the person choose. */
  vehicleId: string | null;
  /** The fill-up being edited. */
  fillUp?: FillUpItem;
  onDone: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (fillUp && confirmDelete) {
    return (
      <DeleteContent
        fillUp={fillUp}
        onCancel={() => setConfirmDelete(false)}
        onDeleted={onDone}
      />
    );
  }
  return (
    <FormContent
      data={data}
      vehicleId={vehicleId}
      fillUp={fillUp}
      onDone={onDone}
      onDelete={() => setConfirmDelete(true)}
    />
  );
}

function FormContent({
  data,
  vehicleId,
  fillUp,
  onDone,
  onDelete,
}: {
  data: FillUpFormData;
  vehicleId: string | null;
  fillUp?: FillUpItem;
  onDone: () => void;
  onDelete: () => void;
}) {
  const formId = useId();
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string>();

  return (
    <SheetContent
      title={fillUp ? "Editar abastecimento" : "Novo abastecimento"}
      footer={
        <>
          <FieldError id={`${formId}-form-error`}>{formError}</FieldError>
          <Button
            type="submit"
            form={formId}
            size="lg"
            className="w-full"
            loading={pending}
          >
            {fillUp ? "Salvar alterações" : "Salvar abastecimento"}
          </Button>
          {fillUp ? (
            <Button
              variant="ghost"
              size="lg"
              className="w-full text-danger hover:bg-danger-soft/60 active:bg-danger-soft"
              disabled={pending}
              onClick={onDelete}
            >
              <Trash2 aria-hidden="true" />
              Excluir abastecimento
            </Button>
          ) : null}
        </>
      }
    >
      <FillUpForm
        formId={formId}
        data={data}
        vehicleId={vehicleId}
        fillUp={fillUp}
        onDone={onDone}
        onPendingChange={setPending}
        onFormErrorChange={setFormError}
      />
    </SheetContent>
  );
}

function DeleteContent({
  fillUp,
  onCancel,
  onDeleted,
}: {
  fillUp: FillUpItem;
  onCancel: () => void;
  onDeleted: () => void;
}) {
  const id = useId();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function remove() {
    setPending(true);
    setError(undefined);
    try {
      const result = await deleteFillUpAction({ id: fillUp.id });
      const failure = actionErrorMessage(result);
      const snapshot = result?.data;
      if (failure || !snapshot) {
        setError(failure ?? NETWORK_ERROR);
        return;
      }
      onDeleted();
      toastWithUndo("Abastecimento excluído.", () => void restore(snapshot));
    } catch {
      setError(NETWORK_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <SheetContent
      swap
      title="Excluir este abastecimento?"
      description="O consumo é recalculado sem ele. O lançamento no extrato continua."
      footer={
        <>
          <FieldError id={`${id}-error`}>{error}</FieldError>
          <Button
            variant="destructive"
            size="lg"
            className="w-full"
            loading={pending}
            onClick={() => void remove()}
          >
            <Trash2 aria-hidden="true" />
            Excluir abastecimento
          </Button>
          <Button
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={onCancel}
          >
            Cancelar
          </Button>
        </>
      }
    />
  );
}
