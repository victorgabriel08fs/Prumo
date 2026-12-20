"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import type { EntryKind } from "@/stores/quick-add";
import type { QuickAddEntry } from "./use-quick-add-entry";

const KIND_OPTIONS = [
  { value: "expense", label: "Despesa" },
  { value: "income", label: "Receita" },
  { value: "transfer", label: "Transferência" },
] satisfies { value: EntryKind; label: string }[];

/** Not an `EntryKind`: only chosen in the control, never saved in the draft. */
const FUEL = "fuel";
const FUEL_OPTION = { value: FUEL, label: "Abastecer" };

function isEntryKind(value: string): value is EntryKind {
  return value === "expense" || value === "income" || value === "transfer";
}

/** Despesa / Receita / Transferência (and Abastecer with `veiculos`). */
export function KindSegmented({ entry }: { entry: QuickAddEntry }) {
  const { vehiclesOn, fuelChosen, kind, setFuel, edit } = entry;
  return (
    <SegmentedControl
      options={vehiclesOn ? [...KIND_OPTIONS, FUEL_OPTION] : KIND_OPTIONS}
      value={fuelChosen ? FUEL : kind}
      fit={vehiclesOn ? "content" : "equal"}
      ariaLabel="Tipo de lançamento"
      onValueChange={(value) => {
        if (value === FUEL) {
          setFuel(true);
        } else if (isEntryKind(value)) {
          setFuel(false);
          edit({ kind: value });
        }
      }}
    />
  );
}
