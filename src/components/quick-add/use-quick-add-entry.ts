"use client";

// The state and actions of the Nova transação (doc 02 §6.5): what the layouts
// (layout-compact, layout-steps, and today's form) show and press. No markup.

import {
  type FocusEvent,
  type KeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { uuidv7 } from "uuidv7";
import { useFlag } from "@/components/flags/flags-provider";
import { DIALOG_QUERY } from "@/components/ui/sheet";
import { toastWithUndo } from "@/components/ui/toast";
import { sortTags } from "@/lib/tags/name";
import {
  createEntryAction,
  discardCreatedAction,
} from "@/server/actions/transactions";
import type { EntryTextResult } from "@/server/domain/entry-text";
import {
  draftHasContent,
  type QuickAddDraft,
  useQuickAddStore,
} from "@/stores/quick-add";
import {
  actionErrorMessage,
  NETWORK_ERROR,
} from "../transactions/action-result";
import {
  type CalcKey,
  centsToExpression,
  evaluate,
  keyFromKeyboard,
  press,
} from "./calculator";
import type { DescriptionSuggestion } from "./description-field";
import {
  AMOUNT_MESSAGES,
  type BuildResult,
  buildEntry,
  defaultAccountFor,
  effectivePaid,
  invoiceHint,
  localDays,
  savedMessage,
} from "./entry";
import { HAPTIC, vibrate } from "./haptics";
import { applyTextResult, filledSummary } from "./text-entry";
import { TEXT_FIELDS } from "./text-fields";
import type { QuickAddSheetData } from "./types";
import { useToastAboveSheet } from "./use-toast-above-sheet";

/** Mouse or trackpad: the on-screen keypad is hidden and Enter saves. */
export const FINE_POINTER = "(pointer: fine)";

/** Fields that bring up the system keyboard (the on-screen keypad steps aside). */
const KEYBOARD_FIELDS =
  "input:not([type='checkbox']):not([type='radio']):not([type='date']), textarea, [contenteditable='true']";

/** A phone: the on-screen keypad is used (touch, narrower than a dialog). */
function subscribePhone(onChange: () => void) {
  const queries = [FINE_POINTER, DIALOG_QUERY].map((query) =>
    window.matchMedia(query),
  );
  for (const query of queries) query.addEventListener("change", onChange);
  return () => {
    for (const query of queries) query.removeEventListener("change", onChange);
  };
}
function phoneSnapshot() {
  return (
    !window.matchMedia(FINE_POINTER).matches &&
    !window.matchMedia(DIALOG_QUERY).matches
  );
}

/** True on a phone (false on the server and until hydration). */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribePhone, phoneSnapshot, () => false);
}

/** What takes the place of the keypad in the "Tudo numa tela" layout. */
export type EntryPanel = "keypad" | "date" | "more";

export type PickerTarget = "account" | "from" | "to";

export type BuildResultField =
  | Extract<BuildResult, { ok: false }>["field"]
  | "server";

export function useQuickAddEntry(data: QuickAddSheetData) {
  const draft = useQuickAddStore((state) => state.draft);
  const open = useQuickAddStore((state) => state.open);
  const openedAt = useQuickAddStore((state) => state.openedAt);
  const restored = useQuickAddStore((state) => state.restored);
  const keepAdding = useQuickAddStore((state) => state.keepAdding);
  const updateDraft = useQuickAddStore((state) => state.updateDraft);
  const resetDraft = useQuickAddStore((state) => state.resetDraft);
  const closeQuickAdd = useQuickAddStore((state) => state.closeQuickAdd);
  // veiculos: "Abastecer" next to the kinds. Local UI state, reset on each opening.
  const vehiclesOn = useFlag("veiculos");
  const [fuel, setFuel] = useState(false);
  const fuelChosen = vehiclesOn && fuel;
  const reopenWith = useQuickAddStore((state) => state.reopenWith);
  const dismissRestored = useQuickAddStore((state) => state.dismissRestored);
  const setKeepAdding = useQuickAddStore((state) => state.setKeepAdding);

  const [keypadVisible, setKeypadVisible] = useState(true);
  const [panel, setPanel] = useState<EntryPanel>("keypad");
  // "Duas etapas": 1 is the amount, 2 the details.
  const [step, setStep] = useState<1 | 2>(1);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [formError, setFormError] = useState<{
    message: string;
    field: BuildResultField;
  } | null>(null);
  const [shakeSignal, setShakeSignal] = useState(0);
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>("account");
  // Tags the text field created or restored: the layout's list only has them
  // after the refresh, and `buildEntry` drops ids it does not know.
  const [textTags, setTextTags] = useState<{ id: string; name: string }[]>([]);
  const isPhone = useIsPhone();
  useToastAboveSheet(open && isPhone, step);
  // Set by the layout: where the type and amount start, and whether they are pinned.
  const pinTopRef = useRef(true);
  // What Enter does instead of saving (the first step of "Duas etapas").
  const enterRef = useRef<(() => void) | null>(null);
  const topElRef = useRef<HTMLDivElement | null>(null);
  const amountRef = useRef<HTMLDivElement>(null);
  const descriptionRef = useRef<HTMLInputElement>(null);
  const listOpen = useRef(false);
  const savingRef = useRef(false);
  const amountMessageId = useId();

  // Each opening starts with the keypad up and no stale messages.
  useEffect(() => {
    if (openedAt === null) return;
    const current = useQuickAddStore.getState().draft;
    setFuel(false);
    setKeypadVisible(true);
    setPanel("keypad");
    // A draft that comes back without being "restored" (Desfazer) has its
    // amount: straight to the details.
    const restoredNow = useQuickAddStore.getState().restored;
    setStep(!restoredNow && evaluate(current.expression) ? 2 : 1);
    setAmountError(null);
    setFormError(null);
    setPickerOpen(false);
    setTextTags([]);
    setMoreOpen(
      current.installments > 1 ||
        current.repeat !== "never" ||
        current.notes.trim() !== "",
    );
  }, [openedAt]);

  const { today, yesterday } = useMemo(
    () => localDays(openedAt ?? 0, data.timeZone),
    [openedAt, data.timeZone],
  );

  const { accounts } = data;
  const kind = draft.kind;
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const defaultAccountId = defaultAccountFor(
    kind,
    accounts,
    data.lastAccountId,
  );
  const accountId =
    draft.accountId && accountById.has(draft.accountId)
      ? draft.accountId
      : defaultAccountId;
  const account = accountId ? accountById.get(accountId) : undefined;
  const toAccount = draft.toAccountId
    ? accountById.get(draft.toAccountId)
    : undefined;
  const date = draft.date ?? today;
  const paid = effectivePaid(draft.paid, date, today);
  const amountCents = evaluate(draft.expression);
  const nothingTyped = amountCents === null || amountCents === 0;
  const categories =
    kind === "income" ? data.incomeCategories : data.expenseCategories;
  const categoryId =
    kind === "income" ? draft.incomeCategoryId : draft.expenseCategoryId;
  const cardHint =
    kind !== "transfer" && account?.card
      ? invoiceHint(date, account.card)
      : null;
  const noAccounts = accounts.length === 0;
  const tags = useMemo(() => {
    const known = new Set(data.tags.map((tag) => tag.id));
    return textTags.length === 0
      ? data.tags
      : sortTags([
          ...data.tags,
          ...textTags.filter((tag) => !known.has(tag.id)),
        ]);
  }, [data.tags, textTags]);

  function edit(patch: Partial<QuickAddDraft>) {
    updateDraft(patch);
    if (formError) setFormError(null);
  }

  function failAmount(message: string) {
    setAmountError(message);
    setShakeSignal((signal) => signal + 1);
    vibrate(HAPTIC.error);
  }

  function pressKey(key: CalcKey) {
    const current = useQuickAddStore.getState().draft.expression;
    const result = press(current, key);
    if (result.error) {
      failAmount(AMOUNT_MESSAGES[result.error]);
      return;
    }
    setAmountError(null);
    if (result.expression !== current) edit({ expression: result.expression });
  }

  function onSheetKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const target = event.target as HTMLElement;
    // Keys typed in a nested picker (portaled elsewhere) are not for the amount.
    if (!event.currentTarget.contains(target)) return;
    if (target.closest(TEXT_FIELDS) || fuelChosen) return;
    if (event.key === "Enter") {
      if (target.closest("button, a, [role='switch']")) return;
      event.preventDefault();
      if (enterRef.current) enterRef.current();
      else void save();
      return;
    }
    const key = keyFromKeyboard(event.key);
    if (!key) return;
    event.preventDefault();
    pressKey(key);
  }

  function onSheetFocus(event: FocusEvent<HTMLDivElement>) {
    // The system keyboard takes over while a text field has the focus.
    const target = event.target as HTMLElement;
    // A panel (Data, Mais opções) already took the keypad's place: hiding it
    // here would reshape the sheet, remount the panel and steal the focus.
    if (
      panel === "keypad" &&
      event.currentTarget.contains(target) &&
      target.matches(KEYBOARD_FIELDS)
    ) {
      setKeypadVisible(false);
    }
  }

  /** Stacked layout: scrolls type and amount back to the start of the view. */
  function revealAmount() {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const element = topElRef.current;
        if (!element?.isConnected || pinTopRef.current) return;
        // Type and amount already in view (opening, say): leave the scroll be.
        const panel = element.closest("[data-slot='sheet-panel']");
        const amount = amountRef.current;
        if (panel && amount) {
          const area = panel.getBoundingClientRect();
          if (
            element.getBoundingClientRect().top >= area.top &&
            amount.getBoundingClientRect().bottom <= area.bottom
          )
            return;
        }
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
        element.scrollIntoView({
          block: "start",
          behavior: calm.matches ? "auto" : "smooth",
        });
      }),
    );
  }

  function activateAmount() {
    setKeypadVisible(true);
    setPanel("keypad");
    setStep(1);
    revealAmount();
  }

  function pickSuggestion(suggestion: DescriptionSuggestion) {
    const patch: Partial<QuickAddDraft> = {
      description: suggestion.description,
    };
    if (
      suggestion.categoryId &&
      categories.some((category) => category.id === suggestion.categoryId)
    ) {
      if (kind === "income") patch.incomeCategoryId = suggestion.categoryId;
      else patch.expenseCategoryId = suggestion.categoryId;
    }
    if (accountById.has(suggestion.accountId)) {
      patch.accountId = suggestion.accountId;
    }
    if (
      useQuickAddStore.getState().draft.expression === "" &&
      suggestion.amountCents > 0
    ) {
      patch.expression = centsToExpression(suggestion.amountCents);
    }
    edit(patch);
    setKeypadVisible(true);
    setPanel("keypad");
    amountRef.current?.focus({ preventScroll: true });
    revealAmount();
  }

  /**
   * Enter in the description: saves on desktop (§6.5 "Enter salva"); on a
   * phone, "Concluído" only puts the keypad back, so the entry is not saved
   * before the category is chosen.
   */
  function submitFromDescription() {
    if (window.matchMedia(FINE_POINTER).matches) {
      void save();
      return;
    }
    descriptionRef.current?.blur();
    setKeypadVisible(true);
    revealAmount();
  }

  function applyText(result: EntryTextResult) {
    if (kind === "transfer") return { summary: "", warnings: [] };
    const applied = applyTextResult(
      useQuickAddStore.getState().draft,
      result,
      kind,
      {
        categoryIds: new Set(categories.map((category) => category.id)),
        accountIds: new Set(accounts.map((entry) => entry.id)),
        currentAccountName: account?.name,
      },
    );
    if (result.tags.length > 0) {
      setTextTags((current) => [
        ...current,
        ...result.tags.filter((tag) => !current.some((c) => c.id === tag.id)),
      ]);
    }
    edit(applied.patch);
    setKeypadVisible(true);
    setPanel("keypad");
    amountRef.current?.focus({ preventScroll: true });
    revealAmount();
    return {
      summary: filledSummary(applied.filled),
      warnings: applied.warnings,
    };
  }

  function openPicker(target: PickerTarget) {
    setPickerTarget(target);
    setPickerOpen(true);
  }

  async function save() {
    // A ref, not the state: a double tap lands before the re-render.
    if (savingRef.current) return;
    const current = useQuickAddStore.getState().draft;
    const requestId = current.requestId ?? uuidv7();
    const built = buildEntry(current, {
      today,
      defaultAccountId,
      requestId,
      tagIds: new Set(tags.map((tag) => tag.id)),
    });
    if (!built.ok) {
      if (built.field === "amount") {
        setStep(1);
        setPanel("keypad");
        failAmount(built.message);
        amountRef.current?.focus({ preventScroll: true });
      } else {
        setFormError({ message: built.message, field: built.field });
        vibrate(HAPTIC.error);
        setStep(2);
        if (built.field === "options") {
          setMoreOpen(true);
          setPanel("more");
        }
      }
      return;
    }
    if (current.requestId !== requestId) updateDraft({ requestId });
    savingRef.current = true;
    setSaving(true);
    setFormError(null);
    try {
      const result = await createEntryAction(built.payload);
      if (result?.data) {
        onSaved(current, built, result.data);
      } else {
        setFormError({
          message: actionErrorMessage(result) ?? NETWORK_ERROR,
          field: "server",
        });
        vibrate(HAPTIC.error);
      }
    } catch {
      setFormError({ message: NETWORK_ERROR, field: "server" });
      vibrate(HAPTIC.error);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function onSaved(
    saved: QuickAddDraft,
    built: Extract<BuildResult, { ok: true }>,
    created: { ids: string[]; transferId: string | null },
  ) {
    vibrate(HAPTIC.success);
    if (useQuickAddStore.getState().keepAdding) {
      // "Adicionar outra em seguida": clear amount and description, keep the rest.
      resetDraft({
        kind: saved.kind,
        date: saved.date,
        paid: saved.paid,
        accountId: saved.accountId,
        toAccountId: saved.toAccountId,
        tagIds: saved.tagIds,
      });
      setAmountError(null);
      setKeypadVisible(true);
      setPanel("keypad");
      setStep(1);
      amountRef.current?.focus({ preventScroll: true });
      revealAmount();
    } else {
      closeQuickAdd({ discard: true });
    }
    const installments =
      built.payload.kind === "transfer"
        ? undefined
        : (built.payload.installments ?? undefined);
    toastWithUndo(
      savedMessage(saved.kind, built.amountCents, {
        installments,
        scheduled: built.scheduled,
      }),
      () => void undo(saved, created),
    );
  }

  async function undo(
    saved: QuickAddDraft,
    created: { ids: string[]; transferId: string | null },
  ) {
    try {
      const result = await discardCreatedAction(
        created.transferId
          ? { transferId: created.transferId }
          : { ids: created.ids },
      );
      const message = actionErrorMessage(result);
      if (message) {
        toast.error(message);
        return;
      }
      const state = useQuickAddStore.getState();
      // Put the entry back in the sheet to fix it, unless another one is under way.
      if (!state.open || !draftHasContent(state.draft)) reopenWith(saved);
      else toast("Lançamento desfeito");
    } catch {
      toast.error("Não deu para desfazer. Verifique a conexão.");
    }
  }

  /** "Limpar" on the restored-draft strip. */
  function clearRestored() {
    resetDraft();
    dismissRestored();
    setPanel("keypad");
    amountRef.current?.focus({ preventScroll: true });
    revealAmount();
  }

  const amountMessage =
    amountError ?? (nothingTyped ? "Digite um valor" : null);

  // What every layout's SheetContent shares.
  const sheetProps = {
    onKeyDown: onSheetKeyDown,
    onFocus: onSheetFocus,
    onOpenAutoFocus: (event: Event) => {
      event.preventDefault();
      amountRef.current?.focus({ preventScroll: true });
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      const target = useQuickAddStore.getState().returnFocus;
      if (target?.isConnected) target.focus({ preventScroll: true });
    },
    onEscapeKeyDown: (event: globalThis.KeyboardEvent) => {
      // Esc first closes the suggestion list of the description.
      if (listOpen.current) event.preventDefault();
    },
  };

  return {
    sheetProps,
    data,
    draft,
    open,
    openedAt,
    restored,
    keepAdding,
    setKeepAdding,
    resetDraft,
    dismissRestored,
    closeQuickAdd,
    vehiclesOn,
    fuel,
    setFuel,
    fuelChosen,
    keypadVisible,
    setKeypadVisible,
    panel,
    setPanel,
    step,
    setStep,
    amountError,
    amountMessage,
    amountMessageId,
    formError,
    shakeSignal,
    saving,
    moreOpen,
    setMoreOpen,
    pickerOpen,
    setPickerOpen,
    pickerTarget,
    isPhone,
    amountRef,
    descriptionRef,
    listOpen,
    pinTopRef,
    topElRef,
    enterRef,
    failAmount,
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
    noAccounts,
    tags,
    edit,
    pressKey,
    onSheetKeyDown,
    onSheetFocus,
    revealAmount,
    activateAmount,
    pickSuggestion,
    submitFromDescription,
    applyText,
    openPicker,
    save,
    clearRestored,
  };
}

export type QuickAddEntry = ReturnType<typeof useQuickAddEntry>;
