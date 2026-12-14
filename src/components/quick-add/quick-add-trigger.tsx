"use client";

import { Plus } from "lucide-react";
import { Suspense, useRef } from "react";
import { AddFab } from "@/components/app/add-fab";
import { useFlag } from "@/components/flags/flags-provider";
import { Button, type ButtonProps } from "@/components/ui/button";
import { type EntryKind, useQuickAddStore } from "@/stores/quick-add";
import { preloadQuickAddForm } from "./preload";
import { QuickAddMenu } from "./quick-add-menu";

/**
 * Triggers of the global "Nova transação" sheet. They only flip the store, so
 * they work from the first paint, before the sheet's data has streamed in.
 * Touching or focusing one starts fetching the form's code (if the idle
 * preload has not yet), ahead of the click.
 */

const preload = {
  onPointerDown: () => void preloadQuickAddForm(),
  onFocus: () => void preloadQuickAddForm(),
};

/**
 * The "+" of the tab bar (doc 02 §4.2). Anchor of the quick-add tip. With
 * `assistente_pessoal` or `veiculos`, holding it (or right click, Shift+F10)
 * opens a menu; a short tap still opens the sheet. The flag arrives after the static shell,
 * so the plain button (identical to the menu's trigger) shows until then.
 */
export function QuickAddFab() {
  return (
    <Suspense fallback={<PlainFab />}>
      <FabWithMenu />
    </Suspense>
  );
}

function FabWithMenu() {
  const assistant = useFlag("assistente_pessoal");
  const vehicles = useFlag("veiculos");
  return assistant || vehicles ? (
    <MenuFab assistant={assistant} vehicles={vehicles} />
  ) : (
    <PlainFab />
  );
}

function PlainFab() {
  const openQuickAdd = useQuickAddStore((state) => state.openQuickAdd);
  return (
    <AddFab
      aria-haspopup="dialog"
      data-tip="quick-add"
      {...preload}
      onClick={() => openQuickAdd()}
    />
  );
}

/** Ignored right after the menu opens: the release of a long press can click. */
const GHOST_CLICK_MS = 600;

function MenuFab({
  assistant,
  vehicles,
}: {
  assistant: boolean;
  vehicles: boolean;
}) {
  const openQuickAdd = useQuickAddStore((state) => state.openQuickAdd);
  const openedAt = useRef(Number.NEGATIVE_INFINITY);
  return (
    <QuickAddMenu
      assistant={assistant}
      vehicles={vehicles}
      onOpenChange={(open) => {
        if (open) openedAt.current = performance.now();
      }}
    >
      <AddFab
        aria-haspopup="menu"
        data-tip="quick-add"
        className="select-none [-webkit-touch-callout:none]"
        {...preload}
        onClick={() => {
          if (performance.now() - openedAt.current < GHOST_CLICK_MS) return;
          openQuickAdd();
        }}
      />
    </QuickAddMenu>
  );
}

/** "Nova transação" at the top of the desktop sidebar (§4.5). */
export function QuickAddSidebarButton() {
  const openQuickAdd = useQuickAddStore((state) => state.openQuickAdd);
  return (
    <Button
      className="w-full"
      aria-haspopup="dialog"
      data-tip="quick-add"
      {...preload}
      onClick={() => openQuickAdd()}
    >
      <Plus aria-hidden="true" />
      Nova transação
    </Button>
  );
}

type QuickAddButtonProps = Omit<ButtonProps, "onClick" | "asChild"> & {
  /** Type the sheet opens in. */
  kind?: EntryKind;
};

/** Any other entry point, e.g. "Adicionar despesa" in an empty state. */
export function QuickAddButton({
  kind = "expense",
  ...props
}: QuickAddButtonProps) {
  const openQuickAdd = useQuickAddStore((state) => state.openQuickAdd);
  return (
    <Button
      aria-haspopup="dialog"
      {...preload}
      {...props}
      onClick={() => openQuickAdd(kind)}
    />
  );
}
