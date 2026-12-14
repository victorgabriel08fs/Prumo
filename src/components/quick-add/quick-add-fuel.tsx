"use client";

// "Abastecer" in the Nova transação (doc 02 §6.5, flag `veiculos`): the
// fill-up form of §6.21 inside the sheet. Its data (vehicles, accounts,
// categories, defaults) is not in the sheet's: it loads on the first choice
// of each opening.

import { Car } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useState } from "react";
import {
  actionErrorMessage,
  NETWORK_ERROR,
} from "@/components/transactions/action-result";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { FillUpForm } from "@/components/vehicles/fill-up-form";
import { fillUpFormDataAction } from "@/server/actions/vehicles";
import type { FillUpFormData } from "@/server/domain/vehicles";

const SAVE_LABEL = "Salvar abastecimento";

type Load =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "ready"; data: FillUpFormData };

/**
 * The body and footer of "Abastecer". `active` while it is the chosen option;
 * `openedAt` starts each opening afresh (data loaded again, form empty).
 */
export function useQuickAddFuel({
  active,
  openedAt,
  onSaved,
}: {
  active: boolean;
  openedAt: number | null;
  onSaved: () => void;
}): { body: ReactNode; footer: ReactNode } {
  const formId = useId();
  const [load, setLoad] = useState<Load>({ status: "idle" });
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string>();

  // Each opening loads again: a vehicle or fill-up may have come since.
  useEffect(() => {
    if (openedAt === null) return;
    setLoad({ status: "idle" });
    setPending(false);
    setFormError(undefined);
  }, [openedAt]);

  const needsLoad = active && load.status === "idle";
  useEffect(() => {
    if (!needsLoad) return;
    let cancelled = false;
    fillUpFormDataAction()
      .then((result) => {
        if (cancelled) return;
        const failure = actionErrorMessage(result);
        setLoad(
          failure || !result?.data
            ? { status: "error", message: failure ?? NETWORK_ERROR }
            : { status: "ready", data: result.data },
        );
      })
      .catch(() => {
        if (!cancelled) setLoad({ status: "error", message: NETWORK_ERROR });
      });
    return () => {
      cancelled = true;
    };
  }, [needsLoad]);

  if (!active) return { body: null, footer: null };

  if (load.status === "idle") {
    return {
      body: <FuelSkeleton />,
      footer: (
        <Button size="lg" className="w-full" disabled>
          {SAVE_LABEL}
        </Button>
      ),
    };
  }

  if (load.status === "error") {
    return {
      body: (
        <div className="flex flex-col items-center gap-3 rounded-card bg-surface-2 px-5 py-6 text-center">
          <p role="alert" className="text-body text-fg-2">
            {load.message}
          </p>
          <Button variant="tonal" onClick={() => setLoad({ status: "idle" })}>
            Tentar de novo
          </Button>
        </div>
      ),
      footer: null,
    };
  }

  if (load.data.vehicles.length === 0) {
    return { body: <NoVehicles />, footer: null };
  }

  return {
    body: (
      <FillUpForm
        formId={formId}
        data={load.data}
        vehicleId={null}
        onDone={onSaved}
        onPendingChange={setPending}
        onFormErrorChange={setFormError}
      />
    ),
    footer: (
      <>
        <FieldError id={`${formId}-form-error`}>{formError}</FieldError>
        <Button
          type="submit"
          form={formId}
          size="lg"
          className="w-full"
          loading={pending}
        >
          {SAVE_LABEL}
        </Button>
      </>
    ),
  };
}

/** Date, odometer and the three amounts (§5.17). */
function FuelSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-6">
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-5 w-28 rounded-chip" />
          <Skeleton className="h-12" />
        </div>
      ))}
    </LoadingRegion>
  );
}

function NoVehicles() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card bg-surface-2 px-5 py-6 text-center">
      <Car aria-hidden="true" className="size-8 text-fg-2" />
      <p className="text-body text-fg-2">
        Cadastre um veículo para registrar abastecimentos.
      </p>
      <Button asChild variant="tonal">
        <Link href="/veiculos">Cadastrar veículo</Link>
      </Button>
    </div>
  );
}
