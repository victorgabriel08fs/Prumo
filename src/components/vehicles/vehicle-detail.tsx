"use client";

import { Calculator, Fuel, Pencil, Route } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/app/page-header";
import { useSheetTarget } from "@/components/planning/form/use-sheet";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import { Sheet } from "@/components/ui/sheet";
import { afterSheetsClose } from "@/components/ui/use-back-to-close";
import type {
  FillUpFormData,
  VehicleDetail as VehicleDetailData,
} from "@/server/domain/vehicles";
import { ConsumptionCard } from "./consumption-card";
import { FillUpList } from "./fill-up-list";
import { FillUpSheet } from "./fill-up-sheet";
import { FuelChoiceSheet } from "./fuel-choice-sheet";
import {
  buildVehicleView,
  type FillUpItem,
  readingPrecisionSeries,
} from "./model";
import { MonthlySpendCard } from "./monthly-spend-card";
import { RangeAccuracyCard } from "./range-accuracy-card";
import { RangeCompareSheet } from "./range-compare-sheet";
import { TripCalculatorSheet } from "./trip-calculator-sheet";
import { VehicleSheet } from "./vehicle-sheet";

type Target =
  | { kind: "vehicle" }
  | { kind: "fill-up"; item: FillUpItem | null }
  | { kind: "trip" }
  | { kind: "fuel" }
  | { kind: "range" };

/**
 * A vehicle (doc 02 §6.21): consumption, the dashboard range's accuracy, the
 * calculators, spending by month and the fill-ups. `startFillUp` (from
 * `?abastecer`) opens a new fill-up right away.
 */
export function VehicleDetail({
  vehicle,
  formData,
  todayIso,
  startFillUp = false,
}: {
  vehicle: VehicleDetailData;
  formData: FillUpFormData;
  todayIso: string;
  startFillUp?: boolean;
}) {
  const router = useRouter();
  const view = useMemo(
    () => buildVehicleView(vehicle, todayIso),
    [vehicle, todayIso],
  );
  const sheet = useSheetTarget<Target>();
  const [cleanUrl, setCleanUrl] = useState(false);

  // Opened from the "+" (?abastecer): the sheet comes up once, and the query
  // goes away when it closes.
  const { show } = sheet;
  useEffect(() => {
    if (startFillUp) {
      show({ kind: "fill-up", item: null });
      setCleanUrl(true);
    }
  }, [startFillUp, show]);
  useEffect(() => {
    if (cleanUrl && !sheet.isOpen) {
      setCleanUrl(false);
      afterSheetsClose(() =>
        router.replace(`/veiculos/${vehicle.id}`, { scroll: false }),
      );
    }
  }, [cleanUrl, sheet.isOpen, router, vehicle.id]);

  const precisionSeries = useMemo(
    () =>
      readingPrecisionSeries({
        fillUps: vehicle.fillUps,
        readings: vehicle.rangeReadings,
        tankMl: vehicle.tankMl,
        kmPerLiter: view.kmPerLiter,
      }),
    [vehicle.fillUps, vehicle.rangeReadings, vehicle.tankMl, view.kmPerLiter],
  );
  const empty = view.items.length === 0;
  const flex = vehicle.fuel === "flex";
  const ethanol = view.perFuel.find((entry) => entry.fuel === "ethanol");
  const gasoline = view.perFuel.find((entry) => entry.fuel === "gasoline");
  const addFillUp = () => sheet.show({ kind: "fill-up", item: null });
  const sheetData: FillUpFormData = useMemo(
    () => ({
      ...formData,
      vehicles: formData.vehicles.map((each) =>
        each.id === vehicle.id ? { ...each, last: view.last } : each,
      ),
    }),
    [formData, vehicle.id, view.last],
  );

  return (
    <>
      <PageHeader
        title={vehicle.name}
        back={{ href: "/veiculos", label: "Veículos" }}
        actions={
          <>
            <IconButton
              label="Editar veículo"
              onClick={() => sheet.show({ kind: "vehicle" })}
            >
              <Pencil aria-hidden="true" />
            </IconButton>
            <Button variant="tonal" size="sm" onClick={addFillUp}>
              <Fuel aria-hidden="true" />
              Abastecer
            </Button>
          </>
        }
      />

      {empty ? null : (
        <>
          <ConsumptionCard view={view} />

          <RangeAccuracyCard
            range={view.range}
            lastReadingLine={view.lastReadingLine}
            precision={precisionSeries}
            onEditVehicle={() => sheet.show({ kind: "vehicle" })}
            onCompare={() => sheet.show({ kind: "range" })}
          />
        </>
      )}

      {empty ? (
        <FillUpList
          items={view.items}
          todayIso={todayIso}
          onEdit={(item) => sheet.show({ kind: "fill-up", item })}
          onAdd={addFillUp}
        />
      ) : null}

      <Card className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-headline text-fg">
          <Calculator aria-hidden="true" className="size-5 text-fg-2" />
          Calcular
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            className="min-w-0 max-w-full shrink"
            onClick={() => sheet.show({ kind: "trip" })}
          >
            <Route aria-hidden="true" />
            Custo de uma viagem
          </Button>
          {flex ? (
            <Button
              variant="secondary"
              size="sm"
              className="min-w-0 max-w-full shrink"
              onClick={() => sheet.show({ kind: "fuel" })}
            >
              <Fuel aria-hidden="true" />
              Etanol ou gasolina?
            </Button>
          ) : null}
        </div>
      </Card>

      {empty ? null : (
        <>
          <MonthlySpendCard months={view.monthSeries} />

          <FillUpList
            items={view.items}
            todayIso={todayIso}
            onEdit={(item) => sheet.show({ kind: "fill-up", item })}
            onAdd={addFillUp}
          />
        </>
      )}

      <Sheet open={sheet.isOpen} onOpenChange={sheet.onOpenChange}>
        {sheet.target?.kind === "vehicle" ? (
          <VehicleSheet
            key={sheet.key}
            vehicle={vehicle}
            onDone={sheet.close}
            onDeleted={() => router.replace("/veiculos")}
          />
        ) : sheet.target?.kind === "fill-up" ? (
          <FillUpSheet
            key={sheet.key}
            data={sheetData}
            vehicleId={vehicle.id}
            fillUp={sheet.target.item ?? undefined}
            onDone={sheet.close}
          />
        ) : sheet.target?.kind === "trip" ? (
          <TripCalculatorSheet
            key={sheet.key}
            kmPerLiter={view.kmPerLiter}
            priceMillis={
              view.items[0]
                ? (view.lastPriceMillis[view.items[0].fuel] ?? null)
                : null
            }
          />
        ) : sheet.target?.kind === "range" ? (
          <RangeCompareSheet
            key={sheet.key}
            vehicleId={vehicle.id}
            fillUps={vehicle.fillUps}
            readings={vehicle.rangeReadings}
            initialOdometerKm={vehicle.initialOdometerKm}
            tankMl={vehicle.tankMl}
            kmPerLiter={view.kmPerLiter}
            onDone={sheet.close}
          />
        ) : sheet.target?.kind === "fuel" ? (
          <FuelChoiceSheet
            key={sheet.key}
            ethanolMillis={view.lastPriceMillis.ethanol ?? null}
            gasolineMillis={view.lastPriceMillis.gasoline ?? null}
            ethanolKmL={ethanol?.kmPerLiter ?? null}
            gasolineKmL={gasoline?.kmPerLiter ?? null}
          />
        ) : null}
      </Sheet>
    </>
  );
}
