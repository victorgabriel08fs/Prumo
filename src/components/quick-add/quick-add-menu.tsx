"use client";

import {
  ArrowLeftRight,
  Fuel,
  ListChecks,
  type LucideIcon,
  NotebookPen,
  Smile,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useReducedMotion } from "motion/react";
import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type EntryKind, useQuickAddStore } from "@/stores/quick-add";
import { vibrate } from "./haptics";

const ENTRIES: readonly { kind: EntryKind; label: string; icon: LucideIcon }[] =
  [
    { kind: "expense", label: "Nova despesa", icon: TrendingDown },
    { kind: "income", label: "Nova receita", icon: TrendingUp },
    { kind: "transfer", label: "Transferência", icon: ArrowLeftRight },
  ];

const ASSISTANT_LINKS: readonly {
  href: string;
  label: string;
  icon: LucideIcon;
}[] = [
  { href: "/assistente#humor-hoje", label: "Registrar humor", icon: Smile },
  {
    href: "/assistente#habitos-hoje",
    label: "Marcar hábito",
    icon: ListChecks,
  },
  {
    href: "/assistente/diario",
    label: "Escrever no diário",
    icon: NotebookPen,
  },
];

/** Veículos (flag `veiculos`): opens a new fill-up over /veiculos. */
const VEHICLE_LINKS: readonly {
  href: string;
  label: string;
  icon: LucideIcon;
}[] = [{ href: "/veiculos?abastecer=1", label: "Abastecer", icon: Fuel }];

const ITEM_CLASS =
  "flex h-11 cursor-pointer items-center gap-3 rounded-control px-3 text-body text-fg outline-none select-none data-[highlighted]:bg-surface-2";

const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP = 10;

/**
 * Quick-add menu of the tab bar's "+" (doc 02 §4.2): a long press (touch or
 * pen), right click or Shift+F10 opens it, anchored above the button and kept
 * inside the viewport. It is controlled, so a short tap still reaches the
 * button's own click. Non-modal: nothing behind it is hidden from assistive
 * technology, and the page keeps its landmarks. The Assistente's shortcuts
 * and "Abastecer" show with their flags.
 */
export function QuickAddMenu({
  children,
  onOpenChange,
  assistant = true,
  vehicles = false,
}: {
  /** The "+" button, the menu's anchor. */
  children: ReactNode;
  onOpenChange?: (open: boolean) => void;
  /** assistente_pessoal: "Registrar humor", "Marcar hábito", diário. */
  assistant?: boolean;
  /** veiculos: "Abastecer". */
  vehicles?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const openQuickAdd = useQuickAddStore((state) => state.openQuickAdd);
  const [open, setOpenState] = useState(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  // What to do once the menu has closed and focus is back on the "+".
  const pending = useRef<EntryKind | "link" | null>(null);
  const press = useRef<{
    timer: number;
    x: number;
    y: number;
  } | null>(null);

  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (next && !reduceMotion) vibrate(10);
    onOpenChange?.(next);
  };

  const cancelPress = () => {
    if (!press.current) return;
    window.clearTimeout(press.current.timer);
    press.current = null;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: unmount only
  useEffect(() => cancelPress, []);

  return (
    <DropdownMenu.Root
      open={open}
      modal={false}
      // Only closing comes from Radix; opening is ours (see above).
      onOpenChange={(next) => {
        if (!next) setOpen(false);
      }}
    >
      <DropdownMenu.Trigger
        asChild
        // The span is just the anchor, not a second button.
        type={undefined}
        // biome-ignore lint/a11y/useValidAriaValues: removes the default
        aria-haspopup={undefined}
        aria-expanded={undefined}
        aria-controls={undefined}
        id={undefined}
        onPointerDownCapture={(event) => {
          cancelPress();
          if (event.pointerType === "mouse") return;
          press.current = {
            x: event.clientX,
            y: event.clientY,
            timer: window.setTimeout(() => {
              press.current = null;
              setOpen(true);
            }, LONG_PRESS_MS),
          };
        }}
        onPointerMoveCapture={(event) => {
          const start = press.current;
          if (
            start &&
            Math.hypot(event.clientX - start.x, event.clientY - start.y) >
              LONG_PRESS_SLOP
          ) {
            cancelPress();
          }
        }}
        onPointerUpCapture={cancelPress}
        onPointerCancelCapture={cancelPress}
        onContextMenu={(event) => {
          event.preventDefault();
          cancelPress();
          setOpen(true);
        }}
        onKeyDownCapture={(event) => {
          if (
            event.key === "ContextMenu" ||
            (event.shiftKey && event.key === "F10")
          ) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {/* The trigger's own pointer/key handlers (toggle, Enter, Space) would
            swallow the button's click: stop them here. */}
        <span className="inline-flex">
          {/* biome-ignore lint/a11y/noStaticElementInteractions: only stops bubbling */}
          <span
            ref={anchorRef}
            className="inline-flex"
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {children}
          </span>
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="center"
          sideOffset={12}
          collisionPadding={8}
          loop
          onCloseAutoFocus={(event) => {
            // Focus goes back to the "+" (Esc, a pick that opens the sheet);
            // the assistant links move on to their page instead.
            event.preventDefault();
            const kind = pending.current;
            pending.current = null;
            if (kind === "link") return;
            anchorRef.current?.querySelector("button")?.focus();
            if (kind) openQuickAdd(kind);
          }}
          className="z-50 min-w-56 rounded-card border border-border bg-surface p-1 text-fg shadow-card data-[state=open]:animate-[dialog-in_150ms_var(--ease-enter)] motion-reduce:data-[state=open]:animate-[fade-in_150ms_linear]"
        >
          {ENTRIES.map(({ kind, label, icon: Icon }) => (
            <DropdownMenu.Item
              key={kind}
              className={ITEM_CLASS}
              onSelect={() => {
                pending.current = kind;
              }}
            >
              <Icon aria-hidden="true" className="size-5 text-fg-2" />
              {label}
            </DropdownMenu.Item>
          ))}
          {assistant ? (
            <>
              <DropdownMenu.Separator className="mx-1 my-1 h-px bg-border" />
              <DropdownMenu.Label className="px-3 py-1 text-caption text-fg-3">
                Assistente
              </DropdownMenu.Label>
              {ASSISTANT_LINKS.map((link) => (
                <MenuLink
                  key={link.href}
                  {...link}
                  onSelect={() => {
                    pending.current = "link";
                  }}
                />
              ))}
            </>
          ) : null}
          {vehicles ? (
            <>
              <DropdownMenu.Separator className="mx-1 my-1 h-px bg-border" />
              <DropdownMenu.Label className="px-3 py-1 text-caption text-fg-3">
                Veículos
              </DropdownMenu.Label>
              {VEHICLE_LINKS.map((link) => (
                <MenuLink
                  key={link.href}
                  {...link}
                  onSelect={() => {
                    pending.current = "link";
                  }}
                />
              ))}
            </>
          ) : null}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function MenuLink({
  href,
  label,
  icon: Icon,
  onSelect,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
}) {
  return (
    <DropdownMenu.Item asChild className={ITEM_CLASS} onSelect={onSelect}>
      <Link href={href}>
        <Icon aria-hidden="true" className="size-5 text-fg-2" />
        {label}
      </Link>
    </DropdownMenu.Item>
  );
}
