"use client";

import { CopyPlus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * "Adicionar outra em seguida" as a 52 px icon button beside Salvar (doc 02
 * §6.5): pressed, the sheet stays open after saving, with the amount and the
 * description cleared.
 */
export function KeepAddingToggle({
  pressed,
  onPressedChange,
}: {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label="Adicionar outra em seguida"
      title="Adicionar outra em seguida"
      data-tip="adicionar-outra-botao"
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        "inline-flex size-13 shrink-0 items-center justify-center rounded-control border transition-[background-color,border-color,scale] duration-100 ease-standard active:scale-97",
        pressed
          ? "border-primary bg-primary-soft text-primary"
          : "border-border bg-surface-2 text-fg-2 hover:bg-surface-3",
      )}
    >
      <CopyPlus aria-hidden="true" className="size-5.5" />
    </button>
  );
}
