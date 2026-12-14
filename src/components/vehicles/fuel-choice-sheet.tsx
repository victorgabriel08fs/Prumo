"use client";

import { type ReactNode, useId, useState } from "react";
import { Money } from "@/components/money/money";
import { DecimalField } from "@/components/planning/form/decimal-field";
import { SheetContent } from "@/components/ui/sheet";
import { ethanolOrGasoline } from "@/lib/finance/fuel";
import { formatPercentDelta } from "@/lib/format/fuel";
import { priceToMillis } from "@/lib/vehicles/form";

function PerKm({ centsPerKm }: { centsPerKm: number }) {
  return (
    <>
      <Money
        cents={Math.round(centsPerKm)}
        variant="headline"
        tone="neutral"
        sign="never"
      />
      /km
    </>
  );
}

/** The answer of "Etanol ou gasolina?" for the prices typed. */
export function fuelChoiceSentence(
  input: Parameters<typeof ethanolOrGasoline>[0],
): ReactNode {
  const result = ethanolOrGasoline(input);
  if (result.basis === "measured" && result.costPerKm) {
    const { ethanol, gasoline } = result.costPerKm;
    if (result.better === "tie") {
      return (
        <>
          Tanto faz: os dois custam <PerKm centsPerKm={ethanol} />.
        </>
      );
    }
    return result.better === "ethanol" ? (
      <>
        O etanol compensa: <PerKm centsPerKm={ethanol} /> contra{" "}
        <PerKm centsPerKm={gasoline} /> da gasolina.
      </>
    ) : (
      <>
        A gasolina compensa: <PerKm centsPerKm={gasoline} /> contra{" "}
        <PerKm centsPerKm={ethanol} /> do etanol.
      </>
    );
  }
  const ratio = formatPercentDelta(result.ratio);
  return result.better === "gasoline"
    ? `O etanol custa ${ratio} da gasolina: acima de 70%, a gasolina compensa.`
    : `O etanol custa ${ratio} da gasolina: abaixo de 70%, compensa.`;
}

/**
 * "Etanol ou gasolina?" (doc 02 §6.21, flex only): the prices start at the
 * latest paid; with full tanks of both fuels measured, the car's own
 * consumption decides instead of the 70% rule. Nothing is saved.
 */
export function FuelChoiceSheet({
  ethanolMillis,
  gasolineMillis,
  ethanolKmL,
  gasolineKmL,
}: {
  ethanolMillis: number | null;
  gasolineMillis: number | null;
  ethanolKmL: number | null;
  gasolineKmL: number | null;
}) {
  const id = useId();
  const [ethanol, setEthanol] = useState<number | null>(
    ethanolMillis === null ? null : ethanolMillis / 1000,
  );
  const [gasoline, setGasoline] = useState<number | null>(
    gasolineMillis === null ? null : gasolineMillis / 1000,
  );
  const e = priceToMillis(ethanol);
  const g = priceToMillis(gasoline);
  const measured = ethanolKmL !== null && gasolineKmL !== null;

  return (
    <SheetContent title="Etanol ou gasolina?">
      <div className="flex flex-col gap-6 pb-2">
        <DecimalField
          id={`${id}-ethanol`}
          label="Preço do etanol"
          value={ethanol}
          onValueChange={setEthanol}
          prefix="R$"
          suffix="/l"
          digits={3}
          padDigits
        />
        <DecimalField
          id={`${id}-gasoline`}
          label="Preço da gasolina"
          value={gasoline}
          onValueChange={setGasoline}
          prefix="R$"
          suffix="/l"
          digits={3}
          padDigits
        />
        <output
          aria-live="polite"
          className="rounded-card bg-surface-2 px-4 py-4 text-headline text-fg"
        >
          {e !== null && g !== null
            ? fuelChoiceSentence({
                ethanolMillis: e,
                gasolineMillis: g,
                ethanolKmL,
                gasolineKmL,
              })
            : "Informe os dois preços."}
        </output>
        {measured ? null : (
          <p className="text-caption text-fg-3">
            Quando você tiver tanques cheios dos dois, a conta usa o consumo do
            seu carro.
          </p>
        )}
      </div>
    </SheetContent>
  );
}
