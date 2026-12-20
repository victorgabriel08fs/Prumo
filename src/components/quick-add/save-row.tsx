"use client";

import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KeepAddingToggle } from "./keep-adding-toggle";

type SaveRowProps = {
  /** "Salvar despesa", "Continuar"… */
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  /** Id of the text that says why it is disabled ("Digite um valor"). */
  describedBy?: string;
  /** Message above the row (`role="alert"`). */
  error?: string | null;
  keepAdding: boolean;
  onKeepAddingChange: (keepAdding: boolean) => void;
};

/**
 * The foot of the Nova transação: `[+][Salvar]`, with the error of the save
 * right above (doc 02 §6.5).
 */
export function SaveRow({
  label,
  onPress,
  loading,
  disabled,
  describedBy,
  error,
  keepAdding,
  onKeepAddingChange,
}: SaveRowProps) {
  return (
    <>
      {error ? (
        <p
          role="alert"
          className="flex items-start gap-1.5 text-caption font-semibold text-danger"
        >
          <CircleAlert aria-hidden="true" className="mt-px size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <KeepAddingToggle
          pressed={keepAdding}
          onPressedChange={onKeepAddingChange}
        />
        <Button
          size="lg"
          className="min-w-0 flex-1"
          loading={loading}
          disabled={disabled}
          aria-describedby={disabled ? describedBy : undefined}
          onClick={onPress}
        >
          {label}
        </Button>
      </div>
    </>
  );
}
