"use client";

import { Trash2 } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import { uuidv7 } from "uuidv7";
import { DecimalField } from "@/components/planning/form/decimal-field";
import {
  type ActionResultLike,
  actionErrorMessage,
  NETWORK_ERROR,
} from "@/components/transactions/action-result";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { SheetContent } from "@/components/ui/sheet";
import { toastWithUndo } from "@/components/ui/toast";
import type { FillUpPoint, SavedRangeReading } from "@/lib/finance/fuel";
import { formatKm } from "@/lib/format/fuel";
import {
  createRangeReadingAction,
  deleteRangeReadingAction,
  restoreRangeReadingAction,
} from "@/server/actions/vehicles";
import type { RangeReadingSnapshot } from "@/server/domain/vehicles";
import { RANGE_READINGS_SHOWN, rangeCompareView, readingLine } from "./model";

function fieldErrors(result: ActionResultLike) {
  return (
    (
      result?.validationErrors as
        | { fieldErrors?: Record<string, string[] | undefined> }
        | undefined
    )?.fieldErrors ?? {}
  );
}

/** Runs an action from a toast's "Desfazer"; a failure becomes a toast. */
async function quietly(run: () => Promise<ActionResultLike>) {
  try {
    const failure = actionErrorMessage(await run());
    if (failure) toast(failure);
  } catch {
    toast(NETWORK_ERROR);
  }
}

/**
 * "Comparar autonomia" (doc 02 §6.21): the odometer and the dashboard's range
 * now against the previous reading, live while typing and without saving.
 * "Salvar leitura" keeps it for the next comparison; the latest saved ones
 * are listed below, each with its delete.
 */
export function RangeCompareSheet({
  vehicleId,
  fillUps,
  readings,
  initialOdometerKm,
  tankMl,
  kmPerLiter,
  onDone,
}: {
  vehicleId: string;
  fillUps: readonly FillUpPoint[];
  readings: readonly SavedRangeReading[];
  initialOdometerKm: number | null;
  tankMl: number | null;
  kmPerLiter: number | null;
  onDone: () => void;
}) {
  const formId = useId();
  const [odometer, setOdometer] = useState<number | null>(null);
  const [range, setRange] = useState<number | null>(null);
  const [serverErrors, setServerErrors] = useState<{
    odometer?: string;
    range?: string;
    form?: string;
  }>({});
  // Submitting focuses the field with the error, so its message shows even with
  // the focus there, until the person types again.
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [requestId] = useState(() => uuidv7());
  const view = rangeCompareView({
    fillUps,
    readings,
    initialOdometerKm,
    tankMl,
    kmPerLiter,
    odometerKm: odometer,
    rangeKm: range,
  });
  const odometerError = view.errors.odometer ?? serverErrors.odometer;
  const rangeError = view.errors.range ?? serverErrors.range;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (!view.canSave || odometer === null || range === null) {
      setServerErrors({
        odometer: odometer === null ? "Informe o odômetro." : undefined,
        range: range === null ? "Informe a autonomia do painel." : undefined,
      });
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(
            `[data-range-form="${formId}"] [aria-invalid="true"]`,
          )
          ?.focus();
      });
      return;
    }
    setPending(true);
    try {
      const result = await createRangeReadingAction({
        id: requestId,
        vehicleId,
        odometerKm: Math.round(odometer),
        rangeKm: Math.round(range),
      });
      const failure = actionErrorMessage(result);
      if (failure) {
        const fields = fieldErrors(result);
        const next = {
          odometer:
            fields.odometerKm?.[0] ??
            (failure.startsWith("O odômetro") || failure.startsWith("Já há")
              ? failure
              : undefined),
          range: fields.rangeKm?.[0],
        };
        setServerErrors({
          ...next,
          form: next.odometer || next.range ? undefined : failure,
        });
        return;
      }
      onDone();
      toastWithUndo(
        "Leitura salva.",
        () => void quietly(() => deleteRangeReadingAction({ id: requestId })),
      );
    } catch {
      setServerErrors({ form: NETWORK_ERROR });
    } finally {
      setPending(false);
    }
  }

  return (
    <SheetContent
      title="Comparar autonomia"
      footer={
        <>
          <FieldError id={`${formId}-form-error`}>
            {serverErrors.form}
          </FieldError>
          <Button
            type="submit"
            form={formId}
            size="lg"
            className="w-full"
            loading={pending}
          >
            Salvar leitura
          </Button>
        </>
      }
    >
      <form
        id={formId}
        data-range-form={formId}
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-6 pb-2"
      >
        <DecimalField
          id={`${formId}-odometer`}
          label="Odômetro agora"
          value={odometer}
          onValueChange={(value) => {
            setOdometer(value);
            setSubmitted(false);
            setServerErrors((current) => ({ ...current, odometer: undefined }));
          }}
          suffix="km"
          digits={0}
          inputMode="numeric"
          hint={view.hint ?? undefined}
          error={odometerError}
          quietWhileTyping={!submitted}
        />
        <DecimalField
          id={`${formId}-range`}
          label="Autonomia no painel"
          value={range}
          onValueChange={(value) => {
            setRange(value);
            setSubmitted(false);
            setServerErrors((current) => ({ ...current, range: undefined }));
          }}
          suffix="km"
          digits={0}
          inputMode="numeric"
          error={rangeError}
          quietWhileTyping={!submitted}
        />
        <output
          aria-live="polite"
          className="flex flex-col gap-2 rounded-card bg-surface-2 px-4 py-4 text-body text-fg empty:hidden"
        >
          {view.headline ? (
            <span className="text-headline tabular-nums">{view.headline}</span>
          ) : null}
          {view.lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </output>
      </form>

      {readings.length > 0 ? (
        <section
          aria-labelledby={`${formId}-saved`}
          className="flex flex-col gap-2 pt-4"
        >
          <h3
            id={`${formId}-saved`}
            className="text-overline uppercase text-fg-3"
          >
            Leituras salvas
          </h3>
          <ul className="overflow-hidden rounded-2xl bg-surface-2 [&>li+li]:border-t [&>li+li]:border-border">
            {readings.slice(0, RANGE_READINGS_SHOWN).map((reading) => (
              <SavedReading key={reading.id} reading={reading} />
            ))}
          </ul>
        </section>
      ) : null}
    </SheetContent>
  );
}

function SavedReading({ reading }: { reading: SavedRangeReading }) {
  const [pending, setPending] = useState(false);

  async function remove() {
    setPending(true);
    try {
      const result = await deleteRangeReadingAction({ id: reading.id });
      const failure = actionErrorMessage(result);
      const snapshot: RangeReadingSnapshot | undefined = result?.data;
      if (failure || !snapshot) {
        toast(failure ?? NETWORK_ERROR);
        return;
      }
      toastWithUndo(
        "Leitura excluída.",
        () => void quietly(() => restoreRangeReadingAction(snapshot)),
      );
    } catch {
      toast(NETWORK_ERROR);
    } finally {
      setPending(false);
    }
  }

  const line = readingLine(reading);
  return (
    <li className="flex min-h-14 items-center gap-2 py-1 pr-1 pl-4">
      <span className="min-w-0 flex-1 text-body text-fg tabular-nums">
        {line}
      </span>
      <IconButton
        label={`Excluir a leitura de ${formatKm(reading.odometerKm)}`}
        disabled={pending}
        onClick={() => void remove()}
      >
        <Trash2 aria-hidden="true" />
      </IconButton>
    </li>
  );
}
