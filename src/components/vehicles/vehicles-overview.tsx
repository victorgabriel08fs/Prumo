"use client";

import { Bike, Car, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Money } from "@/components/money/money";
import { useSheetTarget } from "@/components/planning/form/use-sheet";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Sheet } from "@/components/ui/sheet";
import { afterSheetsClose } from "@/components/ui/use-back-to-close";
import type { FillUpFormData, VehicleSummary } from "@/server/domain/vehicles";
import { FillUpSheet } from "./fill-up-sheet";
import { monthShortLabel, vehicleSummaryLine } from "./model";
import { VehicleSheet } from "./vehicle-sheet";

type Target = { kind: "vehicle" } | { kind: "fill-up" };

/**
 * Veículos (doc 02 §6.21): one row per vehicle with its consumption and the
 * month's spending, and "Novo veículo". From the "+" (`?abastecer`, with
 * `formData` loaded) the new fill-up opens over the list.
 */
export function VehiclesOverview({
  vehicles,
  todayIso,
  formData,
}: {
  vehicles: VehicleSummary[];
  todayIso: string;
  formData: FillUpFormData | null;
}) {
  const router = useRouter();
  const sheet = useSheetTarget<Target>();
  const [goTo, setGoTo] = useState<string | null>(null);
  const [cleanUrl, setCleanUrl] = useState(false);
  const { show } = sheet;
  const startFillUp = formData !== null && vehicles.length > 0;

  useEffect(() => {
    if (startFillUp) {
      show({ kind: "fill-up" });
      setCleanUrl(true);
    }
  }, [startFillUp, show]);
  useEffect(() => {
    if (sheet.isOpen) return;
    if (goTo) {
      setGoTo(null);
      setCleanUrl(false);
      afterSheetsClose(() => router.push(goTo));
    } else if (cleanUrl) {
      setCleanUrl(false);
      afterSheetsClose(() => router.replace("/veiculos", { scroll: false }));
    }
  }, [goTo, cleanUrl, sheet.isOpen, router]);

  const create = () => sheet.show({ kind: "vehicle" });

  return (
    <>
      <PageHeader
        title="Veículos"
        actions={
          vehicles.length > 0 ? (
            <>
              <IconButton
                label="Novo veículo"
                onClick={create}
                className="sm:hidden"
              >
                <Plus aria-hidden="true" />
              </IconButton>
              <Button
                variant="tonal"
                size="sm"
                onClick={create}
                className="max-sm:hidden"
              >
                <Plus aria-hidden="true" />
                Novo veículo
              </Button>
            </>
          ) : undefined
        }
      />

      {vehicles.length > 0 ? (
        <ul className="@container overflow-hidden rounded-2xl bg-surface shadow-card [&>li+li]:border-t [&>li+li]:border-border">
          {vehicles.map((vehicle) => {
            const Icon = vehicle.kind === "motorcycle" ? Bike : Car;
            return (
              <li key={vehicle.id}>
                <Link
                  href={`/veiculos/${vehicle.id}`}
                  className="flex min-h-18 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 -outline-offset-2 transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-2 [&_svg]:size-5"
                  >
                    <Icon />
                  </span>
                  <span className="flex min-w-0 flex-[1_1_10rem] flex-col">
                    <span className="truncate text-headline text-fg">
                      {vehicle.name}
                    </span>
                    <span className="text-caption text-fg-3 tabular-nums">
                      {vehicleSummaryLine(vehicle)}
                    </span>
                  </span>
                  {vehicle.monthSpendCents > 0 ? (
                    <span className="ml-auto flex shrink-0 items-baseline gap-1 text-caption text-fg-3">
                      <Money
                        cents={vehicle.monthSpendCents}
                        variant="callout"
                        tone="neutral"
                        sign="never"
                      />
                      {monthShortLabel(todayIso)}
                    </span>
                  ) : null}
                  <ChevronRight
                    aria-hidden="true"
                    className="size-5 shrink-0 text-fg-3"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={<Car />}
          title="Acompanhe o consumo do seu carro"
          description="Cadastre um veículo e registre os abastecimentos para ver quantos km ele faz por litro e quanto custa cada km."
          action={
            <Button onClick={create}>
              <Plus aria-hidden="true" />
              Cadastrar veículo
            </Button>
          }
        />
      )}

      <Sheet open={sheet.isOpen} onOpenChange={sheet.onOpenChange}>
        {sheet.target?.kind === "vehicle" ? (
          <VehicleSheet
            key={sheet.key}
            vehicle={null}
            onDone={(saved) => {
              if (saved) setGoTo(`/veiculos/${saved.id}`);
              sheet.close();
            }}
          />
        ) : sheet.target?.kind === "fill-up" && formData ? (
          <FillUpSheet
            key={sheet.key}
            data={formData}
            vehicleId={
              formData.vehicles.length === 1
                ? (formData.vehicles[0]?.id ?? null)
                : null
            }
            onDone={sheet.close}
          />
        ) : null}
      </Sheet>
    </>
  );
}
