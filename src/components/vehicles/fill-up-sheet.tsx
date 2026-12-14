"use client";

import { Info, Trash2 } from "lucide-react";
import { type FormEvent, useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { uuidv7 } from "uuidv7";
import { DecimalField } from "@/components/planning/form/decimal-field";
import { MoneyField } from "@/components/planning/form/money-field";
import { NativeSelect } from "@/components/planning/form/native-select";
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
import { Switch } from "@/components/ui/switch";
import { toastWithUndo } from "@/components/ui/toast";
import type { FuelKind } from "@/lib/finance/fuel";
import { shortDateLabel } from "@/lib/format/date";
import { formatLiters, formatPricePerLiter } from "@/lib/format/fuel";
import { formatBRL } from "@/lib/format/money";
import {
  type FillUpField,
  litersToMl,
  priceToMillis,
  solveFillUpFields,
} from "@/lib/vehicles/form";
import { FUEL_LABEL, fuelsFor } from "@/lib/vehicles/rules";
import {
  createFillUpAction,
  deleteFillUpAction,
  restoreFillUpAction,
  updateFillUpAction,
} from "@/server/actions/vehicles";
import type { FillUpFormData, FillUpSnapshot } from "@/server/domain/vehicles";
import { FillUpLinkField, type LinkState } from "./fill-up-link-field";
import { type FillUpItem, odometerHint } from "./model";

type Errors = Partial<
  Record<
    | "vehicle"
    | "date"
    | "odometer"
    | "liters"
    | "total"
    | "range"
    | "account"
    | "transaction"
    | "form",
    string | undefined
  >
>;

function fieldErrors(result: ActionResultLike) {
  return (
    (
      result?.validationErrors as
        | { fieldErrors?: Record<string, string[] | undefined> }
        | undefined
    )?.fieldErrors ?? {}
  );
}

/** Puts a deleted fill-up back (the toast's "Desfazer"). */
async function restore(snapshot: FillUpSnapshot) {
  try {
    const failure = actionErrorMessage(await restoreFillUpAction(snapshot));
    if (failure) toast(failure);
  } catch {
    toast(NETWORK_ERROR);
  }
}

/** Discards a fill-up just created, and the expense launched with it. */
async function discard(id: string) {
  try {
    const failure = actionErrorMessage(
      await deleteFillUpAction({ id, discardTransaction: true }),
    );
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
  vehicleId: initialVehicleId,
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
  const chooseVehicle = !fillUp && data.vehicles.length > 1;
  const [vehicleId, setVehicleId] = useState(
    initialVehicleId ??
      (data.vehicles.length === 1 ? (data.vehicles[0]?.id ?? "") : ""),
  );
  const vehicle = data.vehicles.find((each) => each.id === vehicleId) ?? null;
  const fuels: FuelKind[] = vehicle ? fuelsFor(vehicle.fuel) : [];
  const [date, setDate] = useState(fillUp?.occurredOn ?? data.todayIso);
  const [odometer, setOdometer] = useState<number | null>(
    fillUp?.odometerKm ?? null,
  );
  const [fuel, setFuel] = useState<FuelKind | null>(fillUp?.fuel ?? null);
  const [values, setValues] = useState({
    litersMl: fillUp?.litersMl ?? null,
    priceMillis:
      fillUp && fillUp.litersMl > 0
        ? Math.round((fillUp.totalCents * 10_000) / fillUp.litersMl)
        : null,
    totalCents: fillUp?.totalCents ?? null,
  } as {
    litersMl: number | null;
    priceMillis: number | null;
    totalCents: number | null;
  });
  const [edited, setEdited] = useState<FillUpField[]>(
    fillUp ? ["liters", "total"] : [],
  );
  const [derived, setDerived] = useState<FillUpField | null>(null);
  const [fullTank, setFullTank] = useState(fillUp?.fullTank ?? true);
  const [range, setRange] = useState<number | null>(
    fillUp?.dashboardRangeKm ?? null,
  );
  const [missed, setMissed] = useState(fillUp?.missedPrevious ?? false);
  const linkFor = (id: string): LinkState => {
    const target = data.vehicles.find((each) => each.id === id);
    const defaults = target?.defaults;
    return {
      mode: defaults?.mode ?? "create",
      accountId: defaults?.accountId ?? data.lastAccountId ?? "",
      categoryId: defaults?.categoryId ?? "",
      transactionId: null,
    };
  };
  const [link, setLink] = useState<LinkState>(() => linkFor(vehicleId));
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [requestId] = useState(() => uuidv7());

  const chosenFuel = fuel && fuels.includes(fuel) ? fuel : (fuels[0] ?? null);
  const hint = useMemo(
    () => odometerHint(fillUp ? null : (vehicle?.last ?? null), shortDateLabel),
    [fillUp, vehicle],
  );

  function change(field: FillUpField, value: number | null) {
    const next = {
      ...values,
      ...(field === "liters"
        ? { litersMl: litersToMl(value) }
        : field === "price"
          ? { priceMillis: priceToMillis(value) }
          : { totalCents: value }),
    };
    const order = [...edited.filter((each) => each !== field), field];
    const solved = solveFillUpFields(next, order);
    setEdited(order);
    setDerived(solved.derived);
    setValues({
      litersMl: solved.litersMl,
      priceMillis: solved.priceMillis,
      totalCents: solved.totalCents,
    });
    setErrors((current) => ({
      ...current,
      liters: undefined,
      total: undefined,
    }));
  }

  const derivedText =
    derived === "total" && values.totalCents
      ? `Valor total calculado: ${formatBRL(values.totalCents)}.`
      : derived === "price" && values.priceMillis
        ? `Preço por litro calculado: ${formatPricePerLiter(values.priceMillis)}.`
        : derived === "liters" && values.litersMl
          ? `Litros calculados: ${formatLiters(values.litersMl)}.`
          : "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: Errors = {};
    if (!vehicle) found.vehicle = "Escolha o veículo.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) found.date = "Informe a data.";
    else if (date > data.todayIso) {
      found.date = "A data não pode ser depois de hoje.";
    }
    if (odometer === null) found.odometer = "Informe o odômetro.";
    if (!values.litersMl) found.liters = "Informe os litros.";
    if (!values.totalCents) found.total = "Informe o valor.";
    if (fullTank && range !== null && (range < 1 || range > 3000)) {
      found.range = "Use um número entre 1 e 3.000 km.";
    }
    if (!fillUp && link.mode === "create" && !link.accountId) {
      found.account = "Escolha a conta ou o cartão.";
    }
    if (!fillUp && link.mode === "attach" && !link.transactionId) {
      found.transaction = "Escolha o lançamento.";
    }
    setErrors(found);
    if (Object.keys(found).length > 0 || !vehicle || !chosenFuel) {
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(
            `[data-fill-up-form="${formId}"] [aria-invalid="true"]`,
          )
          ?.focus();
      });
      return;
    }
    const fields = {
      occurredOn: date,
      odometerKm: Math.round(odometer ?? 0),
      litersMl: values.litersMl ?? 0,
      totalCents: values.totalCents ?? 0,
      fuel: chosenFuel,
      fullTank,
      missedPrevious: missed,
      dashboardRangeKm: fullTank && range !== null ? Math.round(range) : null,
    };
    setPending(true);
    try {
      if (fillUp) {
        const result = await updateFillUpAction({ id: fillUp.id, ...fields });
        const failure = actionErrorMessage(result);
        if (failure) {
          showFailure(result, failure);
          return;
        }
        toast("Alterações salvas.");
        onDone();
        return;
      }
      const result = await createFillUpAction({
        id: requestId,
        vehicleId: vehicle.id,
        ...fields,
        link:
          link.mode === "create"
            ? {
                mode: "create",
                accountId: link.accountId,
                categoryId: link.categoryId || null,
              }
            : link.mode === "attach" && link.transactionId
              ? { mode: "attach", transactionId: link.transactionId }
              : { mode: "none" },
      });
      const failure = actionErrorMessage(result);
      if (failure) {
        showFailure(result, failure);
        return;
      }
      onDone();
      const launched = (result?.data?.createdTransactionIds.length ?? 0) > 0;
      toastWithUndo(
        launched
          ? "Abastecimento salvo e lançado no extrato."
          : "Abastecimento salvo.",
        () => void discard(requestId),
      );
    } catch {
      setErrors({ form: NETWORK_ERROR });
    } finally {
      setPending(false);
    }
  }

  function showFailure(result: ActionResultLike, failure: string) {
    const fields = fieldErrors(result);
    const odometerError =
      fields.odometerKm?.[0] ??
      (failure.startsWith("O odômetro") || failure.startsWith("Já há")
        ? failure
        : undefined);
    const dateError =
      fields.occurredOn?.[0] ??
      (failure.startsWith("A data") ? failure : undefined);
    const next: Errors = {
      odometer: odometerError,
      date: dateError,
      liters: fields.litersMl?.[0],
      total: fields.totalCents?.[0],
      range: fields.dashboardRangeKm?.[0],
      account: fields["link.accountId"]?.[0],
    };
    const shown = Object.values(next).some(Boolean);
    setErrors({ ...next, form: shown ? undefined : failure });
  }

  return (
    <SheetContent
      title={fillUp ? "Editar abastecimento" : "Novo abastecimento"}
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
      <form
        id={formId}
        data-fill-up-form={formId}
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-6 pb-2"
      >
        {chooseVehicle ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${formId}-vehicle`}>Veículo</Label>
            <NativeSelect
              id={`${formId}-vehicle`}
              value={vehicleId}
              onChange={(event) => {
                setVehicleId(event.target.value);
                setLink(linkFor(event.target.value));
                setErrors((current) => ({ ...current, vehicle: undefined }));
              }}
              aria-invalid={errors.vehicle ? true : undefined}
              aria-describedby={
                errors.vehicle ? `${formId}-vehicle-error` : undefined
              }
            >
              <option value="">Escolha o veículo</option>
              {data.vehicles.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.name}
                </option>
              ))}
            </NativeSelect>
            <FieldError id={`${formId}-vehicle-error`}>
              {errors.vehicle}
            </FieldError>
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${formId}-date`}>Data</Label>
          <Input
            id={`${formId}-date`}
            type="date"
            value={date}
            max={data.todayIso}
            onChange={(event) => {
              setDate(event.target.value);
              setErrors((current) => ({ ...current, date: undefined }));
            }}
            aria-invalid={errors.date ? true : undefined}
            aria-describedby={errors.date ? `${formId}-date-error` : undefined}
            className="tabular-nums"
          />
          <FieldError id={`${formId}-date-error`}>{errors.date}</FieldError>
        </div>

        <DecimalField
          id={`${formId}-odometer`}
          label="Odômetro"
          value={odometer}
          onValueChange={(value) => {
            setOdometer(value);
            setErrors((current) => ({ ...current, odometer: undefined }));
          }}
          suffix="km"
          digits={0}
          inputMode="numeric"
          hint={hint ?? undefined}
          error={errors.odometer}
        />

        {fuels.length > 1 ? (
          <div className="flex flex-col gap-2">
            <span className="text-callout font-semibold text-fg">
              Combustível
            </span>
            <SegmentedControl
              options={fuels.map((value) => ({
                value,
                label: FUEL_LABEL[value],
              }))}
              value={chosenFuel ?? undefined}
              onValueChange={(value) => setFuel(value as FuelKind)}
              ariaLabel="Combustível"
            />
          </div>
        ) : null}

        <div className="flex flex-col gap-4">
          <p id={`${formId}-trio-hint`} className="text-caption text-fg-3">
            Preencha dois dos três; o outro a gente calcula.
          </p>
          <DecimalField
            id={`${formId}-liters`}
            label="Litros"
            value={values.litersMl === null ? null : values.litersMl / 1000}
            onValueChange={(value) => change("liters", value)}
            suffix="l"
            digits={2}
            error={errors.liters}
          />
          <DecimalField
            id={`${formId}-price`}
            label="Preço por litro"
            value={
              values.priceMillis === null ? null : values.priceMillis / 1000
            }
            onValueChange={(value) => change("price", value)}
            prefix="R$"
            suffix="/l"
            digits={3}
            padDigits
          />
          <MoneyField
            id={`${formId}-total`}
            label="Valor total"
            value={values.totalCents}
            onValueChange={(value) => change("total", value)}
            error={errors.total}
          />
          <span aria-live="polite" className="sr-only">
            {derivedText}
          </span>
        </div>

        <ToggleRow
          id={`${formId}-full`}
          label="Tanque cheio"
          description="O consumo é medido entre dois tanques cheios."
          checked={fullTank}
          onCheckedChange={setFullTank}
        />
        {fullTank ? (
          <DecimalField
            id={`${formId}-range`}
            label="Autonomia no painel (opcional)"
            value={range}
            onValueChange={(value) => {
              setRange(value);
              setErrors((current) => ({ ...current, range: undefined }));
            }}
            suffix="km"
            digits={0}
            inputMode="numeric"
            hint="Quanto o painel mostrou logo depois de encher."
            error={errors.range}
          />
        ) : null}
        <ToggleRow
          id={`${formId}-missed`}
          label="Faltou registrar o abastecimento anterior"
          description="Assim o trecho sem registro fica fora do consumo."
          checked={missed}
          onCheckedChange={setMissed}
        />

        {fillUp ? (
          fillUp.transaction ? (
            <p className="flex items-start gap-3 rounded-control bg-surface-2 px-4 py-3 text-callout text-fg-2">
              <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              Mudanças aqui não alteram o lançamento do extrato.
            </p>
          ) : null
        ) : vehicle ? (
          <FillUpLinkField
            value={link}
            onChange={(next) => {
              setLink(next);
              setErrors((current) => ({
                ...current,
                account: undefined,
                transaction: undefined,
              }));
            }}
            data={data}
            vehicleName={vehicle.name}
            date={date}
            totalCents={values.totalCents}
            errors={{
              account: errors.account,
              transaction: errors.transaction,
            }}
          />
        ) : null}
      </form>
    </SheetContent>
  );
}

function ToggleRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span id={`${id}-label`} className="text-callout font-semibold text-fg">
          {label}
        </span>
        <span id={`${id}-description`} className="text-caption text-fg-2">
          {description}
        </span>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        labelledBy={`${id}-label`}
        describedBy={`${id}-description`}
      />
    </div>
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
