"use client";

import { CalendarCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Money } from "@/components/money/money";
import {
  type ActionResultLike,
  actionErrorMessage,
  NETWORK_ERROR,
} from "@/components/transactions/action-result";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toastWithUndo } from "@/components/ui/toast";
import {
  createSuggestedRecurrenceAction,
  dismissSuggestionAction,
  undoSuggestedRecurrenceAction,
} from "@/server/actions/imports";
import { monthlyDayLabel } from "./labels";
import type { ConfirmData } from "./types";

type Suggestion = ConfirmData["suggestions"][number];
type ItemState = "open" | "creating" | "dismissing" | "created" | "dismissed";

/**
 * "Isso parece mensal" (doc 02 §6.13), below the result of an import: the
 * expenses that came every month, each to schedule or to dismiss. Nothing is
 * scheduled without a tap, and both choices can be undone from the toast.
 */
export function MonthlySuggestions({
  items,
  onEmptied,
}: {
  items: Suggestion[];
  /** The last one was dismissed and the section goes away with the focus. */
  onEmptied?: () => void;
}) {
  const [states, setStates] = useState<Record<string, ItemState>>({});
  const headingRef = useRef<HTMLHeadingElement>(null);
  // "Desfazer" of the toast: the focus goes to the section once it is back.
  const [restored, setRestored] = useState(0);
  useEffect(() => {
    if (restored === 0) return;
    // Twice: when the focus leaves the toast, sonner sends it back to where it
    // was before (only the first time).
    headingRef.current?.focus();
    headingRef.current?.focus();
  }, [restored]);
  const set = (id: string, state: ItemState) =>
    setStates((current) => ({ ...current, [id]: state }));

  /** Runs an action, showing what went wrong; null when it failed. */
  async function attempt<T extends ActionResultLike>(run: () => Promise<T>) {
    try {
      const result = await run();
      const message = actionErrorMessage(result);
      if (!message) return result;
      toast.error(message);
    } catch {
      toast.error(NETWORK_ERROR);
    }
    return null;
  }

  async function create({ transactionId }: Suggestion) {
    set(transactionId, "creating");
    const result = await attempt(() =>
      createSuggestedRecurrenceAction({ transactionId }),
    );
    const recurrenceId = result?.data?.recurrenceId;
    if (!recurrenceId) {
      set(transactionId, "open");
      return;
    }
    set(transactionId, "created");
    // The buttons are gone: the focus goes to the section, not to the page.
    headingRef.current?.focus();
    toastWithUndo("Agendado todo mês", async () => {
      const undone = await attempt(() =>
        undoSuggestedRecurrenceAction({ recurrenceId }),
      );
      if (!undone) return;
      set(transactionId, "open");
      setRestored((count) => count + 1);
    });
  }

  async function dismiss({ transactionId }: Suggestion) {
    set(transactionId, "dismissing");
    const done = await attempt(() =>
      dismissSuggestionAction({ transactionId, dismissed: true }),
    );
    if (!done) {
      set(transactionId, "open");
      return;
    }
    const last = items.every(
      (item) =>
        item.transactionId === transactionId ||
        states[item.transactionId] === "dismissed",
    );
    if (last) onEmptied?.();
    else headingRef.current?.focus();
    set(transactionId, "dismissed");
    toastWithUndo("Não vamos sugerir de novo", async () => {
      const undone = await attempt(() =>
        dismissSuggestionAction({ transactionId, dismissed: false }),
      );
      if (!undone) return;
      set(transactionId, "open");
      setRestored((count) => count + 1);
    });
  }

  const shown = items.filter(
    (item) => states[item.transactionId] !== "dismissed",
  );
  if (shown.length === 0) return null;

  return (
    <Card asChild>
      <section aria-labelledby="parece-mensal">
        <h2
          ref={headingRef}
          id="parece-mensal"
          tabIndex={-1}
          className="text-title-3 text-balance text-fg outline-none"
        >
          Isso parece mensal
        </h2>
        <p className="mt-1 text-callout text-pretty text-fg-2">
          Veio nos últimos 3 meses. Quer deixar agendado?
        </p>
        <ul
          aria-labelledby="parece-mensal"
          className="mt-2 [&>li+li]:border-t [&>li+li]:border-border"
        >
          {shown.map((item) => {
            const state = states[item.transactionId] ?? "open";
            const busy = state === "creating" || state === "dismissing";
            return (
              <li
                key={item.transactionId}
                className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3 last:pb-0"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-body font-semibold text-fg wrap-anywhere">
                    {item.description}
                  </p>
                  <p className="text-callout text-fg-2 wrap-anywhere">
                    <Money
                      cents={item.amountCents}
                      variant="callout"
                      sign="never"
                      tone="transfer"
                    />
                    {` · ${monthlyDayLabel(item.day)} · ${item.accountName}`}
                  </p>
                </div>
                {state === "created" ? (
                  <p className="flex min-h-11 items-center gap-2 text-callout font-semibold text-primary">
                    <CalendarCheck
                      aria-hidden="true"
                      className="size-5 shrink-0"
                    />
                    Agendado todo mês
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="tonal"
                      loading={state === "creating"}
                      disabled={busy}
                      aria-label={`Repetir todo mês: ${item.description}`}
                      onClick={() => create(item)}
                    >
                      Repetir todo mês
                    </Button>
                    <Button
                      variant="secondary"
                      loading={state === "dismissing"}
                      disabled={busy}
                      aria-label={`Dispensar: ${item.description}`}
                      onClick={() => dismiss(item)}
                    >
                      Dispensar
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </Card>
  );
}
