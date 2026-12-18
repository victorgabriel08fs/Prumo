"use client";

import { type ReactNode, useState } from "react";
import {
  canAskPaymentDate,
  paymentDateChoices,
} from "@/lib/transactions/payment-date";
import { PaymentDateSheet } from "./payment-date-sheet";

/** What the rule needs to know about the entry being paid. */
export type PayableEntry = {
  occurredOn: string;
  recurring: boolean;
  invoiceId?: string | null;
  goalId?: string | null;
  installment?: unknown;
  accountType?: string | null;
  dateLocked?: boolean;
  /** The server's today for this entry, when it differs from the hook's. */
  today?: string;
};

type Request = {
  entry: PayableEntry;
  today: string;
  run: (paidOn?: string) => void;
  /** Changes with each request, so the sheet starts over. */
  key: number;
};

/**
 * Marking as paid with a date: `requestPay` pays right away (`run()`) when
 * the entry is dated today or cannot be moved, otherwise opens the sheet and
 * calls `run(paidOn)` with the day the person picked. Render `sheet` once.
 * `today` is the server's, never the device clock.
 */
export function usePayWithDate(today = ""): {
  requestPay: (entry: PayableEntry, run: (paidOn?: string) => void) => void;
  sheet: ReactNode;
} {
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);

  function requestPay(entry: PayableEntry, run: (paidOn?: string) => void) {
    const day = entry.today ?? today;
    const choices =
      day && canAskPaymentDate(entry)
        ? paymentDateChoices({
            occurredOn: entry.occurredOn,
            today: day,
            recurring: entry.recurring,
          })
        : null;
    if (!choices) {
      run();
      return;
    }
    setCount(count + 1);
    setRequest({ entry, today: day, run, key: count + 1 });
    setOpen(true);
  }

  const choices = request
    ? paymentDateChoices({
        occurredOn: request.entry.occurredOn,
        today: request.today,
        recurring: request.entry.recurring,
      })
    : null;
  const sheet =
    request && choices ? (
      <PaymentDateSheet
        key={request.key}
        open={open}
        onOpenChange={setOpen}
        occurredOn={request.entry.occurredOn}
        today={request.today}
        choices={choices}
        onConfirm={(paidOn) => {
          setOpen(false);
          request.run(paidOn === request.entry.occurredOn ? undefined : paidOn);
        }}
      />
    ) : null;

  return { requestPay, sheet };
}
