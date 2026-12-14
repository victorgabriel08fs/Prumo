"use client";

import { useId, useState } from "react";
import { Money } from "@/components/money/money";
import { DecimalField } from "@/components/planning/form/decimal-field";
import { SheetContent } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { tripCost } from "@/lib/finance/fuel";
import { formatLiters } from "@/lib/format/fuel";
import { priceToMillis } from "@/lib/vehicles/form";

/**
 * "Custo de uma viagem" (doc 02 §6.21): distance, consumption (the vehicle's
 * average) and price per litre (the latest paid). Only on this screen: nothing
 * is saved.
 */
export function TripCalculatorSheet({
  kmPerLiter,
  priceMillis,
}: {
  kmPerLiter: number | null;
  priceMillis: number | null;
}) {
  const id = useId();
  const [distance, setDistance] = useState<number | null>(null);
  const [consumption, setConsumption] = useState<number | null>(
    kmPerLiter === null ? null : Math.round(kmPerLiter * 10) / 10,
  );
  const [price, setPrice] = useState<number | null>(
    priceMillis === null ? null : priceMillis / 1000,
  );
  const [roundTrip, setRoundTrip] = useState(false);
  const millis = priceToMillis(price);
  const result =
    distance !== null &&
    distance > 0 &&
    consumption !== null &&
    consumption > 0 &&
    millis !== null
      ? tripCost({
          distanceKm: distance,
          kmPerLiter: consumption,
          priceMillis: millis,
          roundTrip,
        })
      : null;

  return (
    <SheetContent title="Custo de uma viagem">
      <div className="flex flex-col gap-6 pb-2">
        <DecimalField
          id={`${id}-distance`}
          label="Distância"
          value={distance}
          onValueChange={setDistance}
          suffix="km"
          digits={0}
          inputMode="numeric"
        />
        <DecimalField
          id={`${id}-consumption`}
          label="Consumo"
          value={consumption}
          onValueChange={setConsumption}
          suffix="km/l"
          digits={1}
        />
        <DecimalField
          id={`${id}-price`}
          label="Preço por litro"
          value={price}
          onValueChange={setPrice}
          prefix="R$"
          suffix="/l"
          digits={3}
          padDigits
        />
        <div className="flex items-center justify-between gap-3">
          <span
            id={`${id}-round-label`}
            className="text-callout font-semibold text-fg"
          >
            Ida e volta
          </span>
          <Switch
            checked={roundTrip}
            onCheckedChange={setRoundTrip}
            labelledBy={`${id}-round-label`}
          />
        </div>
        <output
          aria-live="polite"
          className="rounded-card bg-surface-2 px-4 py-4 text-headline text-fg"
        >
          {result ? (
            <>
              Cerca de {formatLiters(result.litersMl, 1)}:{" "}
              <Money
                cents={result.totalCents}
                variant="headline"
                tone="neutral"
                sign="never"
              />
              .
            </>
          ) : (
            "Informe a distância, o consumo e o preço."
          )}
        </output>
      </div>
    </SheetContent>
  );
}
