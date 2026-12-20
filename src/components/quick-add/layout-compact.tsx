"use client";

// "Tudo numa tela" (doc 02 §6.5): amount, description, category, a row of
// Data / Conta / Pago / Mais, the keypad and Salvar in one screen. Data and
// Mais open a panel in the keypad's place; nothing scrolls while the keypad
// fits docked, and with large text the whole sheet scrolls instead.

import { Sparkles } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { SheetContent } from "@/components/ui/sheet";
import { MIN_KEYPAD } from "@/components/ui/viewport-inset";
import { relativeDayLabel } from "@/lib/format/date";
import { cn } from "@/lib/utils";
import { AccountSheet } from "./account-picker";
import { AmountDisplay } from "./amount-display";
import { displayValue } from "./calculator";
import { CategoryChips } from "./category-picker";
import { DatePanel } from "./date-panel";
import { DescriptionField } from "./description-field";
import { SAVE_LABEL, statusLabel } from "./entry";
import { EntryActionRow } from "./entry-action-row";
import { TransferAccountChips } from "./entry-chips";
import { EntryPanel } from "./entry-panel";
import { Keypad } from "./keypad";
import { KindSegmented } from "./kind-segmented";
import { MoreOptionsFields, moreSummary } from "./more-options";
import { SaveRow } from "./save-row";
import { TextEntryField } from "./text-entry-field";
import { useKeypadDock } from "./use-keypad-dock";
import type { QuickAddEntry } from "./use-quick-add-entry";

const KIND_LABEL = {
  expense: "despesa",
  income: "receita",
  transfer: "transferência",
} as const;

const KIND_TEXT = {
  expense: "text-fg",
  income: "text-income",
  transfer: "text-transfer",
} as const;

export function LayoutCompact({ entry }: { entry: QuickAddEntry }) {
  const {
    sheetProps,
    data,
    draft,
    open,
    restored,
    keepAdding,
    setKeepAdding,
    keypadVisible,
    panel,
    setPanel,
    amountMessage,
    amountMessageId,
    amountError,
    formError,
    shakeSignal,
    saving,
    pickerOpen,
    setPickerOpen,
    pickerTarget,
    isPhone,
    amountRef,
    descriptionRef,
    listOpen,
    pinTopRef,
    topElRef,
    today,
    yesterday,
    accounts,
    kind,
    accountId,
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
    activateAmount,
    pickSuggestion,
    submitFromDescription,
    applyText,
    openPicker,
    save,
    clearRestored,
    setKeypadVisible,
    openedAt,
  } = entry;
  const regionId = useId();
  const [textOpen, setTextOpen] = useState(false);
  const [textNote, setTextNote] = useState<string | null>(null);
  const canWriteText = data.textEntry && kind !== "transfer";

  // Each opening starts on the description line, with no note from the text.
  useEffect(() => {
    if (openedAt === null) return;
    setTextOpen(false);
    setTextNote(null);
  }, [openedAt]);
  // Esc closes the text line before it closes the sheet.
  useEffect(() => {
    if (!textOpen) return;
    listOpen.current = true;
    return () => {
      listOpen.current = false;
    };
  }, [textOpen, listOpen]);

  const { docked, top, topRef } = useKeypadDock(
    open && keypadVisible && isPhone,
    {
      minKeypad: MIN_KEYPAD + 8,
      minMiddleRem: 0,
    },
  );
  // Pinned type and amount while the keypad fits; else the sheet scrolls.
  const pinTop = !isPhone || (keypadVisible && docked);
  pinTopRef.current = pinTop;
  topElRef.current = top;

  const hasOptions =
    moreSummary(draft, tags).length > 0 || draft.notes.trim() !== "";
  const futureUnpaid = date > today && !paid;
  const caption = [
    cardHint,
    futureUnpaid ? "Data futura: fica agendado até ser pago." : null,
    textNote,
  ]
    .filter(Boolean)
    .join(" · ");

  function closePanel() {
    setPanel("keypad");
    amountRef.current?.focus({ preventScroll: true });
  }

  const region =
    panel === "date" ? (
      <EntryPanel id={regionId} title="Data" onClose={closePanel}>
        <DatePanel
          date={date}
          today={today}
          yesterday={yesterday}
          onChange={(next) => {
            edit({ date: next, paid: null });
            closePanel();
          }}
        />
      </EntryPanel>
    ) : panel === "more" ? (
      <EntryPanel id={regionId} title="Mais opções" onClose={closePanel}>
        <MoreOptionsFields
          dense
          draft={draft}
          date={date}
          amountCents={amountCents}
          tags={tags}
          onChange={edit}
        />
      </EntryPanel>
    ) : keypadVisible ? (
      <div id={regionId} className="flex min-h-0 flex-1 flex-col gap-2">
        {/* Stacked (large text): the amount scrolled away, so it repeats here. */}
        {pinTop ? null : (
          <p
            aria-hidden="true"
            className={cn(
              "flex items-baseline justify-center gap-2 text-title-2 font-bold tabular-nums",
              draft.expression === "" ? "text-fg-3" : KIND_TEXT[kind],
            )}
          >
            <span className="text-callout font-semibold text-fg-2">R$</span>
            {displayValue(draft.expression)}
          </p>
        )}
        <Keypad fill onKey={entry.pressKey} className="pointer-fine:hidden" />
      </div>
    ) : null;

  const topBlock = (
    <div className="flex flex-col gap-2">
      {/* Kept above a stuck footer (SheetContent `stickyFooter`). */}
      <div data-sheet-keep="" className="flex flex-col gap-1.5">
        <KindSegmented entry={entry} />
        <AmountDisplay
          ref={amountRef}
          expression={draft.expression}
          kind={kind}
          compact
          message={
            amountError
              ? amountMessage
              : textNote
                ? caption
                : (amountMessage ?? caption)
          }
          messageTone={amountError ? "error" : "hint"}
          messageId={amountMessageId}
          shakeSignal={shakeSignal}
          active={keypadVisible && panel === "keypad"}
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

      {textOpen && canWriteText && (kind === "expense" || kind === "income") ? (
        <TextEntryField
          kind={kind}
          onClose={() => {
            setTextOpen(false);
            requestAnimationFrame(() =>
              descriptionRef.current?.focus({ preventScroll: true }),
            );
          }}
          onResult={(result) => {
            const feedback = applyText(result);
            setTextOpen(false);
            setTextNote(
              [feedback.summary, ...feedback.warnings]
                .filter(Boolean)
                .join(" · ") || null,
            );
            return feedback;
          }}
        />
      ) : (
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
          trailing={
            canWriteText ? (
              <button
                type="button"
                aria-label="Escrever o lançamento"
                aria-expanded={textOpen}
                onClick={() => setTextOpen(true)}
                className="inline-flex size-11 items-center justify-center rounded-full text-fg-2 hover:bg-surface-2"
              >
                <Sparkles aria-hidden="true" className="size-5" />
              </button>
            ) : null
          }
        />
      )}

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

      <EntryActionRow
        panel={panel}
        onPanelChange={(next) => {
          setPanel(next);
          // The system keyboard steps aside for a panel.
          if (next !== "keypad") setKeypadVisible(true);
        }}
        panelId={regionId}
        dateLabel={relativeDayLabel(date, today)}
        transfer={kind === "transfer"}
        account={account}
        accountInvalid={formError?.field === "account"}
        onPickAccount={() => openPicker("account")}
        paid={paid}
        statusLabel={statusLabel(paid, date, today)}
        onPaidChange={(next) => edit({ paid: next })}
        hasOptions={hasOptions}
      />
    </div>
  );

  return (
    <SheetContent
      title="Nova transação"
      fullHeight
      className="h-[calc(var(--sheet-vvh,100dvh)-max(2rem,env(safe-area-inset-top)+0.5rem))] max-h-none md:top-[8dvh] md:bottom-auto md:h-fit md:max-h-[min(84dvh,54rem)] md:max-w-120"
      dense
      bodyClassName={cn(
        "flex flex-col gap-2 pt-0 pb-2",
        // The keypad's rows take what the footer leaves.
        pinTop && "min-h-0",
        panel !== "keypad" && "pt-1",
      )}
      topClassName="pt-1 pb-1"
      topRef={topRef}
      pinTop={pinTop}
      stickyFooter={isPhone && !pinTop}
      top={topBlock}
      footer={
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
      }
      {...sheetProps}
    >
      {region}
      <AccountSheet
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        title={
          pickerTarget === "from"
            ? "De qual conta?"
            : pickerTarget === "to"
              ? "Para qual conta?"
              : "Conta"
        }
        accounts={accounts}
        selectedId={
          pickerTarget === "to" ? (draft.toAccountId ?? null) : accountId
        }
        excludeId={
          pickerTarget === "to"
            ? accountId
            : pickerTarget === "from"
              ? draft.toAccountId
              : null
        }
        onSelect={(id) => {
          edit(pickerTarget === "to" ? { toAccountId: id } : { accountId: id });
          setPickerOpen(false);
        }}
      />
    </SheetContent>
  );
}
