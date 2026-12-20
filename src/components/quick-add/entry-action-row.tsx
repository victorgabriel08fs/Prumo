"use client";

import {
  CalendarClock,
  CalendarDays,
  CircleCheck,
  Clock,
  SlidersHorizontal,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { CategoryIcon } from "@/components/finance/category-icon";
import { cn } from "@/lib/utils";
import type { QuickAddAccount } from "./types";
import type { EntryPanel } from "./use-quick-add-entry";

function ActionButton({
  icon,
  label,
  active = false,
  badge = false,
  className,
  ...props
}: Omit<ComponentProps<"button">, "children"> & {
  icon: ReactNode;
  label: ReactNode;
  active?: boolean;
  /** A dot: something is set inside. */
  badge?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn(
        "relative flex h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-control border px-1 text-caption font-semibold transition-[background-color,border-color,scale] duration-100 ease-standard active:scale-97",
        active
          ? "border-primary bg-primary-soft text-on-primary-soft"
          : "border-border bg-surface-2 text-fg hover:bg-surface-3",
        "aria-invalid:border-danger",
        className,
      )}
      {...props}
    >
      {icon}
      <span className="w-full truncate text-center">{label}</span>
      {badge ? (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-2 size-2 rounded-full bg-primary"
        />
      ) : null}
    </button>
  );
}

type EntryActionRowProps = {
  panel: EntryPanel;
  onPanelChange: (panel: EntryPanel) => void;
  /** Id of the region the panels open in (aria-controls). */
  panelId: string;
  dateLabel: string;
  /** Transfers have only Data and Pago. */
  transfer: boolean;
  account: QuickAddAccount | undefined;
  accountInvalid: boolean;
  onPickAccount: () => void;
  paid: boolean;
  statusLabel: "Pago" | "Agendado" | "Pendente";
  onPaidChange: (paid: boolean) => void;
  /** Installments, repetition, tags or a note are set. */
  hasOptions: boolean;
};

/**
 * Data, Conta, Pago and Mais in one row of 56 px buttons (doc 02 §6.5): the
 * secondary fields of an entry, one tap each, without taking the screen.
 */
export function EntryActionRow({
  panel,
  onPanelChange,
  panelId,
  dateLabel,
  transfer,
  account,
  accountInvalid,
  onPickAccount,
  paid,
  statusLabel,
  onPaidChange,
  hasOptions,
}: EntryActionRowProps) {
  const toggle = (target: Exclude<EntryPanel, "keypad">) =>
    onPanelChange(panel === target ? "keypad" : target);
  return (
    <div
      className={cn(
        "grid gap-2",
        transfer ? "grid-cols-2" : "grid-cols-4 @max-tight:grid-cols-2",
      )}
    >
      <ActionButton
        aria-expanded={panel === "date"}
        aria-controls={panelId}
        active={panel === "date"}
        icon={<CalendarDays aria-hidden="true" className="size-5" />}
        label={
          <>
            <span className="sr-only">Data: </span>
            {dateLabel}
          </>
        }
        onClick={() => toggle("date")}
      />
      {transfer ? null : (
        <ActionButton
          aria-haspopup="dialog"
          aria-invalid={accountInvalid || undefined}
          icon={
            <CategoryIcon
              icon={account?.icon ?? "wallet"}
              color={account?.color ?? "neutral"}
              shape="square"
              size="sm"
              className="size-5 rounded-chip"
            />
          }
          label={
            <>
              <span className="sr-only">Conta: </span>
              {account?.name ?? "Conta"}
            </>
          }
          onClick={onPickAccount}
        />
      )}
      <ActionButton
        role="switch"
        aria-checked={paid}
        active={paid}
        icon={
          paid ? (
            <CircleCheck aria-hidden="true" className="size-5" />
          ) : statusLabel === "Agendado" ? (
            <CalendarClock aria-hidden="true" className="size-5 text-fg-2" />
          ) : (
            <Clock aria-hidden="true" className="size-5 text-fg-2" />
          )
        }
        label={statusLabel}
        onClick={() => onPaidChange(!paid)}
      />
      {transfer ? null : (
        <ActionButton
          aria-expanded={panel === "more"}
          aria-controls={panelId}
          active={panel === "more"}
          badge={hasOptions}
          icon={<SlidersHorizontal aria-hidden="true" className="size-5" />}
          label={
            <>
              Mais
              {hasOptions ? (
                <span className="sr-only"> (com opções)</span>
              ) : null}
            </>
          }
          onClick={() => toggle("more")}
        />
      )}
    </div>
  );
}
