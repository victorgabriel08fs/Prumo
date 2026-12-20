"use client";

// The form of the Nova transação (doc 02 §6.5), loaded on its own after the
// page (quick-add-sheet.tsx preloads it when idle and on a trigger's touch).
// This picks what to show; the state is `useQuickAddEntry`'s.

import { WalletCards } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SheetContent } from "@/components/ui/sheet";
import { HAPTIC, vibrate } from "./haptics";
import { KindSegmented } from "./kind-segmented";
import { LayoutCompact } from "./layout-compact";
import { LayoutSteps } from "./layout-steps";
import { useQuickAddFuel } from "./quick-add-fuel";
import type { QuickAddSheetData } from "./types";
import { useQuickAddEntry } from "./use-quick-add-entry";

/**
 * 1. "Abastecer" (flag `veiculos`): its own panel. 2. No account: asks for
 * one. 3. A computer (dialog, mouse): always "Tudo numa tela", whatever the
 * preference. 4. A phone: the layout the person chose in Preferências.
 */
export function QuickAddContent({ data }: { data: QuickAddSheetData }) {
  const entry = useQuickAddEntry(data);
  const { fuelChosen, noAccounts, isPhone, openedAt, closeQuickAdd } = entry;

  // Not the entry's draft: whatever was typed there waits for the next opening.
  const fuelPanel = useQuickAddFuel({
    active: fuelChosen,
    openedAt,
    onSaved: () => {
      vibrate(HAPTIC.success);
      closeQuickAdd();
    },
  });

  if (fuelChosen || noAccounts) {
    return (
      <SheetContent
        title="Nova transação"
        fullHeight
        className="h-[calc(var(--sheet-vvh,100dvh)-max(2rem,env(safe-area-inset-top)+0.5rem))] max-h-none md:h-fit md:max-h-[min(92dvh,54rem)] md:max-w-120"
        bodyClassName="flex flex-col gap-4"
        topClassName="pb-2"
        pinTop
        top={<KindSegmented entry={entry} />}
        footer={fuelChosen ? fuelPanel.footer : undefined}
        {...entry.sheetProps}
      >
        {fuelChosen ? fuelPanel.body : <NoAccounts />}
      </SheetContent>
    );
  }
  if (!isPhone || data.entryLayout === "compact") {
    return <LayoutCompact entry={entry} />;
  }
  return <LayoutSteps entry={entry} />;
}

function NoAccounts() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card bg-surface-2 px-5 py-6 text-center">
      <WalletCards aria-hidden="true" className="size-8 text-fg-2" />
      <p className="text-body text-fg-2">
        Crie uma conta primeiro: é nela que os lançamentos entram.
      </p>
      <Button asChild variant="tonal">
        <Link href="/contas/nova">Criar conta</Link>
      </Button>
    </div>
  );
}
