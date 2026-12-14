"use client";

import { Trash2 } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import { DecimalField } from "@/components/planning/form/decimal-field";
import {
  type ActionResultLike,
  actionErrorMessage,
  NETWORK_ERROR,
} from "@/components/transactions/action-result";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  TANK_MAX_ML,
  TANK_MIN_ML,
  VEHICLE_FUEL_LABEL,
  VEHICLE_FUEL_VALUES,
  VEHICLE_KIND_LABEL,
  VEHICLE_KIND_VALUES,
  VEHICLE_NAME_MAX,
  type VehicleFuel,
  type VehicleKind,
} from "@/lib/vehicles/rules";
import {
  createVehicleAction,
  deleteVehicleAction,
  updateVehicleAction,
} from "@/server/actions/vehicles";
import type { Vehicle } from "@/server/domain/vehicles";

type Errors = Partial<
  Record<"name" | "tank" | "odometer" | "form", string | undefined>
>;

const KIND_OPTIONS = VEHICLE_KIND_VALUES.map((value) => ({
  value,
  label: VEHICLE_KIND_LABEL[value],
}));
const FUEL_OPTIONS = VEHICLE_FUEL_VALUES.map((value) => ({
  value,
  label: VEHICLE_FUEL_LABEL[value],
}));

function fieldErrors(result: ActionResultLike) {
  return (
    (
      result?.validationErrors as
        | { fieldErrors?: Record<string, string[] | undefined> }
        | undefined
    )?.fieldErrors ?? {}
  );
}

/**
 * "Novo veículo" / "Editar veículo" (doc 02 §6.21): name, type, fuel and the
 * optional tank and initial odometer. Editing also deletes, after a
 * confirmation that replaces the form in place.
 */
export function VehicleSheet({
  vehicle,
  onDone,
  onDeleted,
}: {
  vehicle: Vehicle | null;
  onDone: (saved?: { id: string }) => void;
  onDeleted?: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (vehicle && confirmDelete) {
    return (
      <DeleteContent
        vehicle={vehicle}
        onCancel={() => setConfirmDelete(false)}
        onDeleted={onDeleted ?? (() => onDone())}
      />
    );
  }
  return (
    <FormContent
      vehicle={vehicle}
      swap={false}
      onDone={onDone}
      onDelete={() => setConfirmDelete(true)}
    />
  );
}

function FormContent({
  vehicle,
  swap,
  onDone,
  onDelete,
}: {
  vehicle: Vehicle | null;
  swap: boolean;
  onDone: (saved?: { id: string }) => void;
  onDelete: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState(vehicle?.name ?? "");
  const [kind, setKind] = useState<VehicleKind>(vehicle?.kind ?? "car");
  const [fuel, setFuel] = useState<VehicleFuel>(vehicle?.fuel ?? "flex");
  const [tankLiters, setTankLiters] = useState<number | null>(
    vehicle?.tankMl ? vehicle.tankMl / 1000 : null,
  );
  const [odometer, setOdometer] = useState<number | null>(
    vehicle?.initialOdometerKm ?? null,
  );
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: Errors = {};
    const trimmed = name.trim();
    if (trimmed === "") found.name = "Dê um nome ao veículo.";
    const tankMl = tankLiters === null ? null : Math.round(tankLiters * 1000);
    if (tankMl !== null && (tankMl < TANK_MIN_ML || tankMl > TANK_MAX_ML)) {
      found.tank = "Use entre 1 e 500 litros.";
    }
    const initialOdometerKm = odometer === null ? null : Math.round(odometer);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(
            `[data-vehicle-form="${formId}"] [aria-invalid="true"]`,
          )
          ?.focus();
      });
      return;
    }
    const input = { name: trimmed, kind, fuel, tankMl, initialOdometerKm };
    setPending(true);
    try {
      const result = vehicle
        ? await updateVehicleAction({ id: vehicle.id, ...input })
        : await createVehicleAction(input);
      const failure = actionErrorMessage(result);
      if (failure) {
        const fields = fieldErrors(result);
        const fieldError =
          fields.name?.[0] ??
          fields.tankMl?.[0] ??
          fields.initialOdometerKm?.[0];
        setErrors({
          name: fields.name?.[0],
          tank: fields.tankMl?.[0],
          odometer: fields.initialOdometerKm?.[0],
          form: fieldError ? undefined : failure,
        });
        return;
      }
      toast(vehicle ? "Alterações salvas." : `Veículo ${trimmed} salvo.`);
      const id = vehicle?.id ?? result?.data?.id;
      onDone(id ? { id } : undefined);
    } catch {
      setErrors({ form: NETWORK_ERROR });
    } finally {
      setPending(false);
    }
  }

  const near = name.length >= VEHICLE_NAME_MAX - 10;

  return (
    <SheetContent
      swap={swap}
      title={vehicle ? "Editar veículo" : "Novo veículo"}
      footer={
        <>
          <FieldError id={`${formId}-form-error`}>{errors.form}</FieldError>
          <Button
            type="submit"
            form={formId}
            size="lg"
            className="w-full"
            loading={pending}
          >
            {vehicle ? "Salvar alterações" : "Salvar veículo"}
          </Button>
          {vehicle ? (
            <Button
              variant="ghost"
              size="lg"
              className="w-full text-danger hover:bg-danger-soft/60 active:bg-danger-soft"
              disabled={pending}
              onClick={onDelete}
            >
              <Trash2 aria-hidden="true" />
              Excluir veículo
            </Button>
          ) : null}
        </>
      }
    >
      <form
        id={formId}
        data-vehicle-form={formId}
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-6 pb-2"
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${formId}-name`}>Nome</Label>
          <Input
            id={`${formId}-name`}
            value={name}
            maxLength={VEHICLE_NAME_MAX}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="Ex.: Onix"
            onChange={(event) => {
              setName(event.target.value);
              setErrors((current) => ({ ...current, name: undefined }));
            }}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={
              cn(
                errors.name && `${formId}-name-error`,
                near && `${formId}-name-count`,
              ) || undefined
            }
          />
          <FieldError id={`${formId}-name-error`}>{errors.name}</FieldError>
          {near ? (
            <p
              id={`${formId}-name-count`}
              className="text-caption text-fg-3 tabular-nums"
            >
              {`${name.length} de ${VEHICLE_NAME_MAX} caracteres`}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-callout font-semibold text-fg">Tipo</span>
          <SegmentedControl
            options={KIND_OPTIONS}
            value={kind}
            onValueChange={(value) => setKind(value as VehicleKind)}
            ariaLabel="Tipo"
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-callout font-semibold text-fg">
            Combustível
          </span>
          <SegmentedControl
            options={FUEL_OPTIONS}
            value={fuel}
            onValueChange={(value) => setFuel(value as VehicleFuel)}
            ariaLabel="Combustível"
          />
        </div>
        <DecimalField
          id={`${formId}-tank`}
          label="Capacidade do tanque (opcional)"
          value={tankLiters}
          onValueChange={(value) => {
            setTankLiters(value);
            setErrors((current) => ({ ...current, tank: undefined }));
          }}
          suffix="l"
          digits={1}
          hint="Serve para medir a precisão da autonomia do painel."
          error={errors.tank}
        />
        <DecimalField
          id={`${formId}-odometer`}
          label="Odômetro inicial (opcional)"
          value={odometer}
          onValueChange={(value) => {
            setOdometer(value);
            setErrors((current) => ({ ...current, odometer: undefined }));
          }}
          suffix="km"
          digits={0}
          inputMode="numeric"
          error={errors.odometer}
        />
      </form>
    </SheetContent>
  );
}

function DeleteContent({
  vehicle,
  onCancel,
  onDeleted,
}: {
  vehicle: Vehicle;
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
      const failure = actionErrorMessage(
        await deleteVehicleAction({ id: vehicle.id }),
      );
      if (failure) {
        setError(failure);
        return;
      }
      toast(`Veículo ${vehicle.name} excluído.`);
      onDeleted();
    } catch {
      setError(NETWORK_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <SheetContent
      swap
      title={`Excluir ${vehicle.name}?`}
      description="Os abastecimentos dele também são excluídos. Os lançamentos no extrato continuam."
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
            Excluir veículo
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
