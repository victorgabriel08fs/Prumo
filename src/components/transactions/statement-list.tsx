"use client";

import { Check, Clock, ReceiptText, SearchX } from "lucide-react";
import Link from "next/link";
import {
  type MouseEvent,
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/app/empty-state";
import { DayMood } from "@/components/assistant/day-mood";
import { DayHeader } from "@/components/finance/day-header";
import { TransactionRow } from "@/components/finance/transaction-row";
import { QuickAddButton } from "@/components/quick-add/quick-add-trigger";
import type { QuickAddAccount } from "@/components/quick-add/types";
import { Button } from "@/components/ui/button";
import { toastWithUndo } from "@/components/ui/toast";
import { dayHeaderLabel, relativeDayLabel } from "@/lib/format/date";
import { nonBusinessSpoken } from "@/lib/format/due-day";
import { formatBRL } from "@/lib/format/money";
import type { MoodLevel } from "@/lib/mood/levels";
import { adjustmentLabel } from "@/lib/transactions/kind-label";
import { cn } from "@/lib/utils";
import {
  deleteTransactionAction,
  payManyAction,
  restoreTransactionsAction,
  setPaidAction,
  undoPayManyAction,
} from "@/server/actions/transactions";
import type { ShareTarget } from "@/server/domain/sharing/groups";
import type { TagItem } from "@/server/domain/tags";
import type { BatchPaidResult } from "@/server/domain/transactions";
import {
  actionErrorMessage,
  GENERIC_ERROR,
  NETWORK_ERROR,
} from "./action-result";
import { batchPaidMessage, SelectionBar } from "./selection-bar";
import {
  groupByDay,
  type StatementItem,
  splitScheduled,
  toRowData,
} from "./statement-data";
import { type FilterCategory, focusFirstFilterChip } from "./statement-filters";
import {
  type DeleteScope,
  statusOf,
  TransactionDetailSheet,
} from "./transaction-detail-sheet";
import { usePayWithDate } from "./use-pay-with-date";
import { useLongPress, useScheduledSelection } from "./use-scheduled-selection";
import { useStatementFilters } from "./use-statement-filters";

type StatementListProps = {
  items: StatementItem[];
  hasMore: boolean;
  /** `YYYY-MM-DD` in the user's time zone. */
  today: string;
  /** "outubro" */
  monthName: string;
  previousMonth: { href: string; name: string };
  /** Filters other than the month are on. */
  filtered: boolean;
  query: string;
  categories: FilterCategory[];
  /** Every tag of the person (archived ones too), for the edit form. */
  tags?: TagItem[];
  /** The person's active accounts, for changing an entry's account. */
  accounts?: QuickAddAccount[];
  /** The groups to divide an expense in; null with financas_compartilhadas off. */
  sharing?: ShareTarget[] | null;
  /**
   * The mood of each recorded day (Assistente open: flag and consent, checked
   * on the server); null or absent otherwise.
   */
  moods?: Record<string, MoodLevel> | null;
};

type OptimisticChange =
  | { type: "remove"; id: string }
  | { type: "status"; ids: string[]; status: StatementItem["status"] };

function applyChange(
  items: StatementItem[],
  change: OptimisticChange,
): StatementItem[] {
  if (change.type === "remove") {
    return items.filter((item) => item.id !== change.id);
  }
  return items.map((item) =>
    change.ids.includes(item.id) ? { ...item, status: change.status } : item,
  );
}

/**
 * The statement list (doc 02 §6.4): "Agendados" first (collapsible), then
 * one card per day under a sticky DayHeader with the day's total. A tap on a
 * row opens its detail sheet; paying and deleting show up at once
 * (useOptimistic) and can be undone from the toast. "Selecionar", or holding
 * a scheduled row, picks several of them to pay at once.
 */
export function StatementList({
  items,
  hasMore,
  today,
  monthName,
  previousMonth,
  filtered,
  query,
  categories,
  tags = [],
  accounts = [],
  sharing = null,
  moods = null,
}: StatementListProps) {
  const [shown, applyOptimistic] = useOptimistic(items, applyChange);
  const [, startTransition] = useTransition();
  const [selected, setSelected] = useState<StatementItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [scheduledOpen, setScheduledOpen] = useState(true);
  const returnFocus = useRef<HTMLElement | null>(null);
  const scheduledId = useId();
  const {
    requestPay,
    requestPayMany,
    sheet: paymentSheet,
  } = usePayWithDate(today);
  const [paying, setPaying] = useState(false);
  const selectButton = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  // From what the server sent: paying optimistically does not empty the
  // selection, which stays as it was if the payment fails.
  const selectable = splitScheduled(items).scheduled;
  const selection = useScheduledSelection(selectable.map((item) => item.id));
  const longPress = useLongPress(startSelection);
  const firstFocus = useRef<string | undefined>(undefined);
  const selecting = selection.active;
  const wasSelecting = useRef(false);

  // The control that had the focus is replaced on the way in and out.
  useEffect(() => {
    if (selecting === wasSelecting.current) return;
    wasSelecting.current = selecting;
    if (selecting) {
      document
        .getElementById(`${scheduledId}-check-${firstFocus.current}`)
        ?.focus({ preventScroll: true });
    } else if (document.activeElement === document.body) {
      (selectButton.current ?? root.current)?.focus({ preventScroll: true });
    }
  }, [selecting, scheduledId]);

  // The last one paid: "Agendados" goes away with the control in focus.
  const scheduledCount = splitScheduled(items).scheduled.length;
  const hadScheduled = useRef(scheduledCount > 0);
  useEffect(() => {
    const had = hadScheduled.current;
    hadScheduled.current = scheduledCount > 0;
    if (!had || scheduledCount > 0) return;
    // The payment sheet may still be closing, with the focus inside it.
    const active = document.activeElement;
    if (
      active === document.body ||
      active?.closest('[role="dialog"][data-state="closed"]')
    )
      root.current?.focus({ preventScroll: true });
  }, [scheduledCount]);

  const selectedId = selected?.id;
  // The open entry left the list (moved to another month, deleted elsewhere).
  useEffect(() => {
    if (detailOpen && selectedId && !items.some((i) => i.id === selectedId)) {
      setDetailOpen(false);
    }
  }, [items, detailOpen, selectedId]);

  const detailItem =
    (selectedId ? shown.find((item) => item.id === selectedId) : undefined) ??
    selected;

  function openDetail(item: StatementItem, trigger: HTMLElement) {
    returnFocus.current = trigger;
    setSelected(item);
    setDetailOpen(true);
  }

  function startSelection(id?: string) {
    firstFocus.current = id ?? selectable[0]?.id;
    setScheduledOpen(true);
    selection.start(id);
  }

  function paySelected() {
    const chosen = new Set(selection.ids);
    const entries = selectable.filter((item) => chosen.has(item.id));
    const [only] = entries;
    if (!only) return;
    // One entry is the same payment as from its detail.
    if (entries.length === 1) {
      requestPay(only, (paidOn) =>
        runSetPaid(only, true, paidOn, selection.clear),
      );
      return;
    }
    requestPayMany(entries, (paidOn) =>
      runPayMany(
        entries.map((item) => item.id),
        paidOn,
      ),
    );
  }

  function runPayMany(ids: string[], paidOn: string | null) {
    setPaying(true);
    startTransition(async () => {
      applyOptimistic({ type: "status", ids, status: "paid" });
      try {
        const result = await payManyAction({ ids, paidOn });
        const message = actionErrorMessage(result);
        const data = result?.data;
        if (message || !data) {
          toast.error(message ?? GENERIC_ERROR);
          return;
        }
        // What stayed pending stays selected, to try another day.
        if (data.skipped.length > 0) {
          selection.keep(data.skipped.map((item) => item.id));
        } else {
          selection.clear();
        }
        if (data.paid.length > 0) {
          toastWithUndo(
            batchPaidMessage(data),
            () => void undoPayMany(data.paid),
          );
        } else if (data.skipped.length > 0) {
          toast.error(batchPaidMessage(data));
        }
      } catch {
        toast.error(NETWORK_ERROR);
      } finally {
        setPaying(false);
      }
    });
  }

  async function undoPayMany(paid: BatchPaidResult["paid"]) {
    try {
      const message = actionErrorMessage(
        await undoPayManyAction({
          items: paid.map((item) => ({
            id: item.id,
            restoreOccurredOn: item.previousOccurredOn,
          })),
        }),
      );
      if (message) toast.error(message);
    } catch {
      toast.error(NETWORK_ERROR);
    }
  }

  function setPaid(item: StatementItem, paid: boolean) {
    if (paid) {
      requestPay(item, (paidOn) => runSetPaid(item, true, paidOn));
      return;
    }
    runSetPaid(item, false);
  }

  function runSetPaid(
    item: StatementItem,
    paid: boolean,
    paidOn?: string,
    onDone?: () => void,
  ) {
    startTransition(async () => {
      applyOptimistic({
        type: "status",
        ids: [item.id],
        status: paid ? "paid" : "pending",
      });
      try {
        const result = await setPaidAction({ id: item.id, paid, paidOn });
        const message = actionErrorMessage(result);
        if (message) {
          toast.error(message);
          return;
        }
        onDone?.();
        // Undoing a payment made on another day puts the old date back.
        const moved = paidOn ? result?.data?.previousOccurredOn : undefined;
        toastWithUndo(
          paid ? "Marcado como pago" : "Marcado como pendente",
          () => void undoPaid(item.id, !paid, moved),
        );
      } catch {
        toast.error(NETWORK_ERROR);
      }
    });
  }

  async function undoPaid(
    id: string,
    paid: boolean,
    restoreOccurredOn?: string,
  ) {
    try {
      const message = actionErrorMessage(
        await setPaidAction({ id, paid, restoreOccurredOn }),
      );
      if (message) toast.error(message);
    } catch {
      toast.error(NETWORK_ERROR);
    }
  }

  function remove(item: StatementItem, scope: DeleteScope) {
    setDetailOpen(false);
    startTransition(async () => {
      applyOptimistic({ type: "remove", id: item.id });
      try {
        const result = await deleteTransactionAction({ id: item.id, scope });
        const message = actionErrorMessage(result);
        const ids = result?.data?.ids;
        if (message || !ids) {
          toast.error(message ?? GENERIC_ERROR);
          return;
        }
        toastWithUndo(
          item.kind === "transfer"
            ? "Transferência excluída"
            : ids.length > 1
              ? `${ids.length} lançamentos excluídos`
              : "Lançamento excluído",
          () => void restore(ids),
        );
      } catch {
        toast.error(NETWORK_ERROR);
      }
    });
  }

  async function restore(ids: string[]) {
    if (ids.length === 0) return;
    try {
      const message = actionErrorMessage(
        await restoreTransactionsAction({ ids }),
      );
      if (message) toast.error(message);
    } catch {
      toast.error(NETWORK_ERROR);
    }
  }

  const detail = (
    <TransactionDetailSheet
      item={detailItem}
      open={detailOpen}
      onOpenChange={setDetailOpen}
      today={today}
      categories={categories}
      tags={tags}
      accounts={accounts}
      onSetPaid={setPaid}
      onDelete={remove}
      returnFocusRef={returnFocus}
      sharing={sharing}
    />
  );

  if (shown.length === 0) {
    return (
      <>
        <StatementEmpty
          monthName={monthName}
          filtered={filtered}
          query={query}
        />
        {detail}
        {paymentSheet}
      </>
    );
  }

  const { scheduled, settled } = splitScheduled(shown);
  const days = groupByDay(settled);

  return (
    <div ref={root} tabIndex={-1} className="flex flex-col outline-0">
      {scheduled.length > 0 ? (
        <section aria-labelledby={`${scheduledId}-title`} className="mb-2">
          <div className="flex min-h-10 flex-wrap items-center gap-x-3">
            <h2
              id={`${scheduledId}-title`}
              className="flex min-w-0 items-center gap-1.5 text-caption font-bold text-fg-2"
            >
              <Clock aria-hidden="true" className="size-4 shrink-0" />
              {/* No-break spaces: the count never wraps away from the word. */}
              Agendados&nbsp;·&nbsp;{scheduled.length}
            </h2>
            {selecting ? null : (
              <div className="ml-auto flex flex-wrap items-center gap-x-4">
                <button
                  ref={selectButton}
                  type="button"
                  onClick={() => startSelection()}
                  className={HEADER_BUTTON}
                >
                  Selecionar
                </button>
                <button
                  type="button"
                  aria-expanded={scheduledOpen}
                  aria-controls={`${scheduledId}-list`}
                  onClick={() => setScheduledOpen((value) => !value)}
                  className={HEADER_BUTTON}
                >
                  {scheduledOpen ? "Recolher" : "Mostrar"}
                </button>
              </div>
            )}
          </div>
          <RowList
            id={`${scheduledId}-list`}
            hidden={!scheduledOpen}
            items={scheduled}
            today={today}
            onOpen={openDetail}
            longPress={longPress.handlers}
            selection={
              selecting
                ? {
                    ids: selection.ids,
                    checkId: (id) => `${scheduledId}-check-${id}`,
                    onToggle: (id) => {
                      if (paying || longPress.isGhostClick(id)) return;
                      selection.toggle(id);
                    },
                  }
                : undefined
            }
          />
          {selecting ? (
            <SelectionBar
              count={selection.ids.length}
              allSelected={selection.ids.length === selectable.length}
              paying={paying}
              onToggleAll={selection.all}
              onCancel={selection.clear}
              onPay={paySelected}
            />
          ) : null}
        </section>
      ) : null}

      {days.map((day) => {
        const mood = moods?.[day.date];
        return (
          <section key={day.date} className="flex flex-col">
            <DayHeader
              label={dayHeaderLabel(day.date, today)}
              totalCents={day.totalCents}
              extra={mood ? <DayMood level={mood} /> : undefined}
            />
            <RowList items={day.items} today={today} onOpen={openDetail} />
          </section>
        );
      })}

      <div className="flex flex-col items-center gap-1 px-4 pt-6 pb-2 text-center">
        {hasMore ? (
          <p className="text-caption text-fg-3">
            Mostrando os lançamentos mais recentes de {monthName}. Use a busca
            ou os filtros para achar os demais.
          </p>
        ) : (
          <>
            <p className="text-caption text-fg-3">
              {filtered
                ? `Isso é tudo de ${monthName} com esses filtros`
                : `Isso é tudo de ${monthName}`}
            </p>
            <Button asChild variant="ghost" size="sm">
              <Link href={previousMonth.href}>Ver {previousMonth.name}</Link>
            </Button>
          </>
        )}
      </div>

      {detail}
      {paymentSheet}
    </div>
  );
}

const HEADER_BUTTON =
  "relative min-h-10 shrink-0 rounded-control px-1 text-caption font-bold whitespace-nowrap text-primary after:absolute after:inset-x-0 after:-inset-y-0.5";

/** The control over a whole row: the row itself is only drawn. */
const ROW_OVERLAY =
  "absolute inset-0 outline-0 transition-colors duration-100 hover:bg-fg/3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus active:bg-fg/6";

export function RowList({
  items,
  today,
  onOpen,
  id,
  hidden,
  longPress,
  selection,
}: {
  items: StatementItem[];
  today: string;
  onOpen: (item: StatementItem, trigger: HTMLElement) => void;
  id?: string;
  hidden?: boolean;
  /** What a row's button needs to start the selection when held. */
  longPress?: ReturnType<typeof useLongPress>["handlers"];
  /** While selecting, each row is a checkbox instead of a button. */
  selection?: {
    ids: string[];
    checkId: (id: string) => string;
    onToggle: (id: string) => void;
  };
}) {
  return (
    <ul
      id={id}
      hidden={hidden}
      className="overflow-hidden rounded-card bg-surface shadow-card"
    >
      {items.map((item, index) => (
        <li key={item.id} className="relative">
          {index > 0 ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 left-17 h-px bg-border"
            />
          ) : null}
          <div aria-hidden="true">
            <TransactionRow
              txn={toRowData(item)}
              today={today}
              leading={
                selection ? (
                  <SelectionMark checked={selection.ids.includes(item.id)} />
                ) : undefined
              }
            />
          </div>
          {selection ? (
            <input
              type="checkbox"
              id={selection.checkId(item.id)}
              aria-label={rowLabel(item, today)}
              checked={selection.ids.includes(item.id)}
              onChange={() => selection.onToggle(item.id)}
              className={cn(
                ROW_OVERLAY,
                "size-full cursor-pointer appearance-none",
                // Focused, it stops above the selection bar and the tab bar.
                "scroll-mb-[calc(var(--tab-bar-h)+env(safe-area-inset-bottom)+var(--selection-bar-h,0px)+1.5rem)]",
              )}
            />
          ) : (
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={rowLabel(item, today)}
              onClick={(event: MouseEvent<HTMLButtonElement>) =>
                onOpen(item, event.currentTarget)
              }
              {...longPress?.(item.id)}
              className={cn(
                ROW_OVERLAY,
                longPress && "select-none [-webkit-touch-callout:none]",
              )}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

/** The tick of a row while selecting, in the place of its category icon. */
function SelectionMark({ checked }: { checked: boolean }) {
  return (
    <span className="inline-flex size-(--row-icon) shrink-0 items-center justify-center">
      <span
        className={cn(
          "inline-flex size-6 items-center justify-center rounded-full border-2",
          checked
            ? "border-primary bg-primary text-on-primary"
            : "border-border-strong",
        )}
      >
        {checked ? <Check className="size-4" strokeWidth={3} /> : null}
      </span>
    </span>
  );
}

const KIND_WORD: Record<StatementItem["kind"], string> = {
  income: "receita",
  expense: "despesa",
  transfer: "transferência",
  adjustment: "ajuste de saldo",
};

/** "Supermercado, despesa de R$ 64,50, Mercado, Conta principal, hoje, pago". */
function rowLabel(item: StatementItem, today: string): string {
  const where =
    item.kind === "transfer"
      ? item.amountCents < 0
        ? `de ${item.accountName} para ${item.counterpartName ?? "outra conta"}`
        : `de ${item.counterpartName ?? "outra conta"} para ${item.accountName}`
      : item.kind === "adjustment"
        ? item.accountName
        : `${item.categoryName ?? "sem categoria"}, ${item.accountName}`;
  return [
    item.description,
    `${item.kind === "adjustment" ? adjustmentLabel(item.goalId).toLowerCase() : KIND_WORD[item.kind]} de ${formatBRL(Math.abs(item.amountCents))}`,
    where,
    relativeDayLabel(item.occurredOn, today).toLowerCase(),
    statusOf(item, today).label.toLowerCase(),
    item.installment
      ? `parcela ${item.installment.number} de ${item.installment.count}`
      : null,
    item.recurring ? "recorrente" : null,
    item.nonBusinessDue && item.status === "pending" && item.kind === "expense"
      ? nonBusinessSpoken(item.nonBusinessDue)
      : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function StatementEmpty({
  monthName,
  filtered,
  query,
}: {
  monthName: string;
  filtered: boolean;
  query: string;
}) {
  if (!filtered) {
    return (
      <EmptyState
        icon={<ReceiptText />}
        title={`Nenhum lançamento em ${monthName}`}
        description="Registre seu primeiro gasto — leva 5 segundos."
        action={
          <QuickAddButton kind="expense">Adicionar despesa</QuickAddButton>
        }
      />
    );
  }
  return (
    <EmptyState
      icon={<SearchX />}
      title={
        query ? `Nada com “${query}”` : "Nada encontrado com esses filtros"
      }
      description={
        query
          ? "Tente outra palavra ou confira os filtros."
          : `Nenhum lançamento de ${monthName} combina com os filtros escolhidos.`
      }
      action={<ClearFiltersButton />}
    />
  );
}

function ClearFiltersButton() {
  const { clearAll, isPending } = useStatementFilters();
  return (
    <Button
      variant="tonal"
      loading={isPending}
      data-pending={isPending ? "" : undefined}
      onClick={() => {
        clearAll();
        focusFirstFilterChip();
      }}
    >
      Limpar filtros
    </Button>
  );
}
