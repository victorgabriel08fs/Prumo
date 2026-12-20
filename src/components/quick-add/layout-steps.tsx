"use client";

// "Duas etapas" (doc 02 §6.5): first the amount on the keypad, then the
// details with more room: description, category, a short list (Data, Conta,
// Pago) and Mais opções. Only on a phone; the dialog on a computer is always
// the "Tudo numa tela" layout.

import { ChevronDown, ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { CategoryIcon } from "@/components/finance/category-icon";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { MIN_KEYPAD } from "@/components/ui/viewport-inset";
import { relativeDayLabel } from "@/lib/format/date";
import { formatBRL } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { AccountSheet } from "./account-picker";
import { AmountDisplay } from "./amount-display";
import { CategoryChips } from "./category-picker";
import { DatePanel } from "./date-panel";
import { DescriptionField } from "./description-field";
import { SAVE_LABEL, statusLabel } from "./entry";
import { TransferAccountChips } from "./entry-chips";
import { Keypad } from "./keypad";
import { KindSegmented } from "./kind-segmented";
import { MoreOptionsFields, moreHint, moreSummary } from "./more-options";
import { SaveRow } from "./save-row";
import { TextEntryField } from "./text-entry-field";
import { useKeypadDock } from "./use-keypad-dock";
import type { QuickAddEntry } from "./use-quick-add-entry";

const KIND_LABEL = {
  expense: "despesa",
  income: "receita",
  transfer: "transferência",
} as const;
const KIND_TITLE = {
  expense: "Despesa",
  income: "Receita",
  transfer: "Transferência",
} as const;

export function LayoutSteps({ entry }: { entry: QuickAddEntry }) {
  const [dateOpen, setDateOpen] = useState(false);
  const amount = useAmountStep(entry);
  const details = useDetailsStep(entry, () => setDateOpen(true));
  const parts = entry.step === 1 ? amount : details;
  return (
    <>
      <SheetContent
        title={parts.title}
        fullHeight
        dense
        className="h-[calc(var(--sheet-vvh,100dvh)-max(2rem,env(safe-area-inset-top)+0.5rem))] max-h-none"
        bodyClassName={parts.bodyClassName}
        topClassName="pb-2"
        topRef={amount.topRef}
        pinTop={parts.pinTop}
        stickyFooter={parts.stickyFooter}
        top={parts.top}
        footer={parts.footer}
        {...entry.sheetProps}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (entry.step === 1) {
            entry.amountRef.current?.focus({ preventScroll: true });
          }
        }}
      >
        {parts.body}
        <AccountSheet
          open={entry.pickerOpen}
          onOpenChange={entry.setPickerOpen}
          title={
            entry.pickerTarget === "from"
              ? "De qual conta?"
              : entry.pickerTarget === "to"
                ? "Para qual conta?"
                : "Conta"
          }
          accounts={entry.accounts}
          selectedId={
            entry.pickerTarget === "to"
              ? (entry.draft.toAccountId ?? null)
              : entry.accountId
          }
          excludeId={
            entry.pickerTarget === "to"
              ? entry.accountId
              : entry.pickerTarget === "from"
                ? entry.draft.toAccountId
                : null
          }
          onSelect={(id) => {
            entry.edit(
              entry.pickerTarget === "to"
                ? { toAccountId: id }
                : { accountId: id },
            );
            entry.setPickerOpen(false);
          }}
        />
      </SheetContent>
      <Sheet open={dateOpen} onOpenChange={setDateOpen}>
        <SheetContent title="Data" flowFooter>
          <DatePanel
            date={entry.date}
            today={entry.today}
            yesterday={entry.yesterday}
            onChange={(next) => {
              entry.edit({ date: next, paid: null });
              setDateOpen(false);
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}

function useAmountStep(entry: QuickAddEntry) {
  const {
    data,
    open,
    restored,
    keepAdding,
    setKeepAdding,
    keypadVisible,
    setStep,
    amountMessage,
    amountMessageId,
    amountError,
    shakeSignal,
    isPhone,
    amountRef,
    pinTopRef,
    topElRef,
    enterRef,
    failAmount,
    draft,
    kind,
    nothingTyped,
    activateAmount,
    applyText,
    clearRestored,
    pressKey,
  } = entry;

  function next() {
    if (nothingTyped) {
      failAmount("Digite um valor");
      return;
    }
    setStep(2);
  }
  const nextRef = useLatest(next);
  const active = entry.step === 1;
  useEffect(() => {
    if (!active) return;
    enterRef.current = () => nextRef.current();
    return () => {
      enterRef.current = null;
    };
  }, [active, enterRef, nextRef]);

  const { docked, top, topRef } = useKeypadDock(
    open && keypadVisible && isPhone,
    {
      minKeypad: MIN_KEYPAD + 8,
      minMiddleRem: 0,
    },
  );
  const pinTop = !isPhone || (keypadVisible && docked);
  if (active) {
    pinTopRef.current = pinTop;
    topElRef.current = top;
  }

  const topBlock = (
    <div className="flex flex-col gap-3">
      <div data-sheet-keep="" className="flex flex-col gap-3">
        <KindSegmented entry={entry} />
        <AmountDisplay
          ref={amountRef}
          expression={draft.expression}
          kind={kind}
          message={amountMessage}
          messageTone={amountError ? "error" : "hint"}
          messageId={amountMessageId}
          shakeSignal={shakeSignal}
          active={keypadVisible}
          onActivate={activateAmount}
        />
      </div>
      {restored ? (
        <div className="flex items-center justify-between gap-3 rounded-control bg-surface-2 py-0.5 pr-1 pl-3.5">
          <p className="text-callout font-semibold text-fg-2">
            Rascunho restaurado
          </p>
          <Button variant="ghost" size="sm" onClick={clearRestored}>
            Limpar
          </Button>
        </div>
      ) : null}
      {data.textEntry && kind !== "transfer" ? (
        <TextEntryField kind={kind} onResult={applyText} />
      ) : null}
    </div>
  );

  return {
    topRef,
    title: "Nova transação",
    // The keypad's rows take what the footer leaves.
    bodyClassName: cn("flex flex-col pt-0 pb-2", pinTop && "min-h-0"),
    pinTop,
    stickyFooter: isPhone && !pinTop,
    top: topBlock,
    footer: (
      <SaveRow
        label="Continuar"
        onPress={next}
        disabled={nothingTyped}
        describedBy={amountMessageId}
        keepAdding={keepAdding}
        onKeepAddingChange={setKeepAdding}
      />
    ),
    body: keypadVisible ? (
      <div className="flex min-h-0 flex-1 flex-col">
        <Keypad fill onKey={pressKey} className="pointer-fine:hidden" />
      </div>
    ) : null,
  };
}

function useDetailsStep(entry: QuickAddEntry, onPickDate: () => void) {
  const {
    draft,
    keepAdding,
    setKeepAdding,
    setStep,
    formError,
    saving,
    moreOpen,
    setMoreOpen,
    descriptionRef,
    listOpen,
    amountMessageId,
    today,
    kind,
    account,
    toAccount,
    date,
    paid,
    amountCents,
    nothingTyped,
    categories,
    categoryId,
    cardHint,
    tags,
    edit,
    pickSuggestion,
    submitFromDescription,
    openPicker,
    save,
  } = entry;
  const moreId = useId();
  const paidLabelId = useId();
  const summary = moreSummary(draft, tags);
  const hint = summary.length > 0 ? summary.join(" · ") : moreHint(kind);
  const total = formatBRL(amountCents ?? 0);
  const futureUnpaid = date > today && !paid;
  const status = statusLabel(paid, date, today);

  const rowClass =
    "flex min-h-13 w-full items-center gap-3 px-4 text-left text-body text-fg";
  const rows = (
    <div className="flex flex-col divide-y divide-border overflow-hidden rounded-card bg-surface-2">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onPickDate}
        className={rowClass}
      >
        <span className="flex-1 text-fg-2">Data</span>
        <span className="font-semibold">{relativeDayLabel(date, today)}</span>
        <ChevronRight aria-hidden="true" className="size-4 text-fg-3" />
      </button>
      {kind === "transfer" ? null : (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-invalid={formError?.field === "account" || undefined}
          onClick={() => openPicker("account")}
          className={cn(
            rowClass,
            "aria-invalid:shadow-[inset_0_0_0_1.5px_var(--danger)]",
          )}
        >
          <span className="flex-1 text-fg-2">Conta</span>
          <CategoryIcon
            icon={account?.icon ?? "wallet"}
            color={account?.color ?? "neutral"}
            shape="square"
            size="sm"
            className="rounded-chip"
          />
          <span className="max-w-[45%] truncate font-semibold">
            {account?.name ?? "Escolha a conta"}
          </span>
          <ChevronRight aria-hidden="true" className="size-4 text-fg-3" />
        </button>
      )}
      <div className={cn(rowClass, "py-0.5")}>
        <span id={paidLabelId} className="flex-1 text-fg-2">
          Status
        </span>
        <span className="font-semibold" aria-hidden="true">
          {status}
        </span>
        <Switch
          checked={paid}
          labelledBy={paidLabelId}
          describedBy={undefined}
          onCheckedChange={(next) => edit({ paid: next })}
          aria-valuetext={status}
        />
      </div>
      {kind === "transfer" ? null : (
        <button
          type="button"
          aria-expanded={moreOpen}
          aria-controls={moreId}
          onClick={() => setMoreOpen(!moreOpen)}
          className={rowClass}
        >
          <span className="shrink-0 font-semibold text-primary">
            Mais opções
          </span>
          <span className="min-w-0 flex-1 truncate text-callout text-fg-3">
            · {hint}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 text-fg-3 transition-transform duration-150",
              moreOpen && "rotate-180",
            )}
          />
        </button>
      )}
    </div>
  );

  const topBlock = (
    <button
      type="button"
      aria-label={`Mudar valor: ${total}`}
      onClick={() => setStep(1)}
      className="flex min-h-11 w-full items-center gap-2 rounded-control bg-surface-2 pr-4 pl-2 text-body"
    >
      <ChevronLeft aria-hidden="true" className="size-5 shrink-0 text-fg-3" />
      <span className="flex-1 text-left text-fg-2">{KIND_TITLE[kind]}</span>
      <span className="font-bold tabular-nums">{total}</span>
      <Pencil aria-hidden="true" className="size-4 shrink-0 text-fg-3" />
    </button>
  );

  return {
    title: "Detalhes",
    bodyClassName: "flex flex-col gap-4",
    pinTop: true,
    stickyFooter: false,
    top: topBlock,
    footer: (
      <SaveRow
        label={SAVE_LABEL[kind]}
        onPress={() => void save()}
        loading={saving}
        disabled={nothingTyped}
        describedBy={amountMessageId}
        error={formError?.message}
        keepAdding={keepAdding}
        onKeepAddingChange={setKeepAdding}
      />
    ),
    body: (
      <>
        <DescriptionField
          ref={descriptionRef}
          kind={kind}
          value={draft.description}
          onChange={(description) => edit({ description })}
          onPick={pickSuggestion}
          onSubmit={submitFromDescription}
          onListOpenChange={(isOpen) => {
            listOpen.current = isOpen;
          }}
          categories={categories}
        />
        {kind === "transfer" ? (
          <TransferAccountChips
            from={account}
            to={toAccount}
            invalid={
              formError?.field === "account"
                ? "from"
                : formError?.field === "toAccount"
                  ? "to"
                  : null
            }
            onPickFrom={() => openPicker("from")}
            onPickTo={() => openPicker("to")}
          />
        ) : (
          <CategoryChips
            variant="grid"
            categories={categories}
            selectedId={categoryId}
            suggestedId={
              kind === "income"
                ? draft.suggestedIncomeCategoryId
                : draft.suggestedExpenseCategoryId
            }
            kindLabel={KIND_LABEL[kind]}
            onSelect={(id) =>
              edit(
                kind === "income"
                  ? { incomeCategoryId: id }
                  : { expenseCategoryId: id },
              )
            }
          />
        )}
        {rows}
        {cardHint || futureUnpaid ? (
          <p className="-mt-2 text-caption text-fg-3">
            {[
              cardHint,
              futureUnpaid ? "Data futura: fica agendado até ser pago." : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : null}
        {kind === "transfer" ? null : (
          <MoreOptionsFields
            id={moreId}
            hidden={!moreOpen}
            draft={draft}
            date={date}
            amountCents={amountCents}
            tags={tags}
            onChange={edit}
            className="rounded-card bg-surface-2/60 p-4"
          />
        )}
      </>
    ),
  };
}

/** The latest value of a callback, for effects that must not re-run on it. */
function useLatest<T>(value: T) {
  const [ref] = useState(() => ({ current: value }));
  ref.current = value;
  return ref;
}
