"use client";

import { type ReactNode, useState } from "react";
import {
  batchPaymentDateChoices,
  canAskPaymentDate,
  type PaymentDateChoices,
  paymentDateChoices,
} from "@/lib/transactions/payment-date";
import { type PaymentBatch, PaymentDateSheet } from "./payment-date-sheet";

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
  occurredOn: string;
  today: string;
  choices: PaymentDateChoices;
  batch?: PaymentBatch;
  run: (paidOn: string | null) => void;
  /** Changes with each request, so the sheet starts over. */
  key: number;
};

/**
 * Marking as paid with a date: `requestPay` pays right away (`run()`) when
 * the entry is dated today or cannot be moved, otherwise opens the sheet and
 * calls `run(paidOn)` with the day the person picked. `requestPayMany` asks
 * once for several entries; there `null` means each one on its own day.
 * Render `sheet` once.
 * `today` is the server's, never the device clock.
 */
export function usePayWithDate(today = ""): {
  requestPay: (entry: PayableEntry, run: (paidOn?: string) => void) => void;
  requestPayMany: (
    entries: PayableEntry[],
    run: (paidOn: string | null) => void,
  ) => void;
  sheet: ReactNode;
} {
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);

  function ask(next: Omit<Request, "key">) {
    setCount(count + 1);
    setRequest({ ...next, key: count + 1 });
    setOpen(true);
  }

  function requestPay(entry: PayableEntry, run: (paidOn?: string) => void) {
    const day = entry.today ?? today;
    const { occurredOn, recurring } = entry;
    const choices =
      day && canAskPaymentDate(entry)
        ? paymentDateChoices({ occurredOn, today: day, recurring })
        : null;
    if (!choices) {
      run();
      return;
    }
    ask({
      occurredOn,
      today: day,
      choices,
      run: (paidOn) =>
        run(paidOn && paidOn !== occurredOn ? paidOn : undefined),
    });
  }

  function requestPayMany(
    entries: PayableEntry[],
    run: (paidOn: string | null) => void,
  ) {
    const choices = today ? batchPaymentDateChoices(entries, today) : null;
    if (!choices) {
      run(null);
      return;
    }
    const movable = entries.filter(canAskPaymentDate);
    ask({
      occurredOn: today,
      today,
      choices,
      batch: {
        count: entries.length,
        hasFuture: movable.some((entry) => entry.occurredOn > today),
        hasLocked: movable.length < entries.length,
      },
      run,
    });
  }

  const sheet = request ? (
    <PaymentDateSheet
      key={request.key}
      open={open}
      onOpenChange={setOpen}
      occurredOn={request.occurredOn}
      today={request.today}
      choices={request.choices}
      batch={request.batch}
      onConfirm={(paidOn) => {
        setOpen(false);
        request.run(paidOn);
      }}
    />
  ) : null;

  return { requestPay, requestPayMany, sheet };
}
