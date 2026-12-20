"use client";

import { type FormEvent, type KeyboardEvent, useId, useState } from "react";
import { toast } from "sonner";
import { AccountSheet } from "@/components/quick-add/account-picker";
import { AmountDisplay } from "@/components/quick-add/amount-display";
import {
  type CalcKey,
  centsToExpression,
  evaluate,
  formatCents,
  keyFromKeyboard,
  press,
  validateAmount,
} from "@/components/quick-add/calculator";
import { CategoryGrid } from "@/components/quick-add/category-picker";
import { DatePanel } from "@/components/quick-add/date-panel";
import { AMOUNT_MESSAGES } from "@/components/quick-add/entry";
import { HAPTIC, vibrate } from "@/components/quick-add/haptics";
import { Keypad } from "@/components/quick-add/keypad";
import type {
  QuickAddAccount,
  QuickAddCategory,
} from "@/components/quick-add/types";
import { useIsPhone } from "@/components/quick-add/use-quick-add-entry";
import { TagPicker } from "@/components/tags/tag-picker";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { parseBRLToCents } from "@/lib/finance";
import { addDays, iso, parse } from "@/lib/finance/dates";
import { fullDateLabel } from "@/lib/format/date";
import type { TagItem } from "@/server/domain/tags";
import type { EditField } from "./field-patch";
import {
  editScopeOptions,
  editScopePrompt,
  type StatementItem,
} from "./statement-data";
import type { FilterCategory } from "./statement-filters";
import { useTransactionFieldEdit } from "./use-transaction-field-edit";

export const FIELD_TITLES: Record<EditField, string> = {
  amount: "Mudar valor",
  description: "Mudar descrição",
  category: "Mudar categoria",
  account: "Mudar conta",
  date: "Mudar data",
  tags: "Etiquetas",
  notes: "Nota",
};

export type FieldEdit = { field: EditField; nonce: number };

type FieldSheetProps = {
  edit: FieldEdit | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: StatementItem;
  categories: FilterCategory[];
  tags: TagItem[];
  accounts: QuickAddAccount[];
  /** `YYYY-MM-DD`. */
  today: string;
};

/**
 * The low sheet over the detail where one field is changed (doc 02 §6.6):
 * each editor saves just that field, asks the scope of a series and ends with
 * a toast that can undo it.
 */
export function TransactionFieldSheet({
  edit,
  open,
  onOpenChange,
  ...rest
}: FieldSheetProps) {
  if (!edit) return null;
  return (
    <FieldSession
      key={edit.nonce}
      field={edit.field}
      open={open}
      onOpenChange={onOpenChange}
      {...rest}
    />
  );
}

type SessionProps = Omit<FieldSheetProps, "edit"> & { field: EditField };

function FieldSession({
  field,
  open,
  onOpenChange,
  item,
  categories,
  tags,
  accounts,
  today,
}: SessionProps) {
  const fieldEdit = useTransactionFieldEdit({
    item,
    onDone: () => onOpenChange(false),
  });
  const title = FIELD_TITLES[field];

  if (field === "account" && !fieldEdit.asking) {
    return (
      <AccountSheet
        open={open}
        onOpenChange={onOpenChange}
        title={title}
        accounts={accounts}
        selectedId={item.accountId}
        onSelect={(id) =>
          void fieldEdit.submit("account", id).then((message) => {
            if (message) toast.error(message);
          })
        }
      />
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {fieldEdit.asking ? (
        <ScopeQuestion item={item} title={title} edit={fieldEdit} />
      ) : field === "amount" ? (
        <AmountEditor item={item} title={title} edit={fieldEdit} />
      ) : field === "description" ? (
        <TextEditor
          kind="description"
          item={item}
          title={title}
          edit={fieldEdit}
        />
      ) : field === "notes" ? (
        <TextEditor kind="notes" item={item} title={title} edit={fieldEdit} />
      ) : field === "category" ? (
        <CategoryEditor
          item={item}
          title={title}
          edit={fieldEdit}
          categories={categories}
        />
      ) : field === "date" ? (
        <DateEditor item={item} title={title} edit={fieldEdit} today={today} />
      ) : (
        <TagsEditor item={item} title={title} edit={fieldEdit} tags={tags} />
      )}
    </Sheet>
  );
}

type FieldEditApi = ReturnType<typeof useTransactionFieldEdit>;

/**
 * State of an editor that survives the scope question: asking replaces the
 * editor, and "Cancelar" must bring back what was typed, not the original.
 */
function useKept<T>(edit: FieldEditApi, key: string, initial: T | (() => T)) {
  const [value, set] = useState<T>(() =>
    edit.kept.has(key)
      ? (edit.kept.get(key) as T)
      : typeof initial === "function"
        ? (initial as () => T)()
        : initial,
  );
  const setKept = (next: T) => {
    edit.kept.set(key, next);
    set(next);
  };
  return [value, setKept] as const;
}
type EditorProps = { item: StatementItem; title: string; edit: FieldEditApi };

function ScopeQuestion({ item, title, edit }: EditorProps) {
  return (
    <SheetContent
      title={title}
      flowFooter
      focusTitle
      footer={
        <Button variant="ghost" className="w-full" onClick={edit.cancelScope}>
          Cancelar
        </Button>
      }
    >
      <div className="flex flex-col gap-2 pb-2">
        <p className="pb-1 text-callout text-fg-2">{editScopePrompt(item)}</p>
        {editScopeOptions(item).map((option) => (
          <Button
            key={option.value}
            variant="secondary"
            size="lg"
            className="w-full"
            loading={edit.pending}
            onClick={() => edit.answerScope(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </SheetContent>
  );
}

function SaveButton({
  formId,
  pending,
  children,
}: {
  formId: string;
  pending: boolean;
  children: string;
}) {
  return (
    <Button
      type="submit"
      form={formId}
      size="lg"
      className="w-full"
      loading={pending}
    >
      {children}
    </Button>
  );
}

function AmountEditor(props: EditorProps) {
  return useIsPhone() ? (
    <PhoneAmountEditor {...props} />
  ) : (
    <DesktopAmountEditor {...props} />
  );
}

const INVALID_AMOUNT = "Digite um valor válido, como 64,50";

function PhoneAmountEditor({ item, title, edit }: EditorProps) {
  const messageId = useId();
  const [expression, setExpression] = useKept(
    edit,
    "expression",
    centsToExpression(Math.abs(item.amountCents)),
  );
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const cents = evaluate(expression);
  const changed = cents !== null && cents !== Math.abs(item.amountCents);
  const hint = changed ? edit.lockFor("amount", true) : null;
  const message = error ?? edit.error ?? hint;

  function fail(text: string) {
    setError(text);
    setShake((n) => n + 1);
    vibrate(HAPTIC.error);
  }

  function pressKey(key: CalcKey) {
    const result = press(expression, key);
    if (result.error) {
      fail(AMOUNT_MESSAGES[result.error]);
      return;
    }
    setError(null);
    edit.clearError();
    setExpression(result.expression);
  }

  async function save() {
    const total = evaluate(expression);
    const invalid = total === null ? "not-positive" : validateAmount(total);
    if (invalid || total === null) {
      fail(AMOUNT_MESSAGES[invalid ?? "not-positive"]);
      return;
    }
    await edit.submit("amount", total);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Enter") {
      event.preventDefault();
      void save();
      return;
    }
    const key = keyFromKeyboard(event.key);
    if (!key) return;
    event.preventDefault();
    pressKey(key);
  }

  return (
    <SheetContent
      title={title}
      flowFooter
      footer={
        <Button
          size="lg"
          className="w-full"
          loading={edit.pending}
          onClick={() => void save()}
        >
          Salvar valor
        </Button>
      }
    >
      <div className="flex flex-col gap-3 pb-2">
        <AmountDisplay
          expression={expression}
          kind={
            item.kind === "income"
              ? "income"
              : item.kind === "transfer"
                ? "transfer"
                : "expense"
          }
          message={message}
          messageTone={error || edit.error ? "error" : "hint"}
          shakeSignal={shake}
          active
          onActivate={() => undefined}
          onKeyDown={onKeyDown}
          messageId={messageId}
        />
        <Keypad onKey={pressKey} />
      </div>
    </SheetContent>
  );
}

function DesktopAmountEditor({ item, title, edit }: EditorProps) {
  const ids = useId();
  const [text, setText] = useKept(
    edit,
    "text",
    formatCents(Math.abs(item.amountCents)),
  );
  const [error, setError] = useState<string | null>(null);
  const cents = parseBRLToCents(text);
  const changed = cents !== null && cents !== Math.abs(item.amountCents);
  const hint = changed ? edit.lockFor("amount", true) : null;
  const shown = error ?? edit.error;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (cents === null) return setError(INVALID_AMOUNT);
    const invalid = validateAmount(cents);
    if (invalid) return setError(AMOUNT_MESSAGES[invalid]);
    setError(null);
    await edit.submit("amount", cents);
  }

  return (
    <SheetContent
      title={title}
      flowFooter
      footer={
        <SaveButton formId={ids} pending={edit.pending}>
          Salvar valor
        </SaveButton>
      }
    >
      <form
        id={ids}
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-1.5 pb-2"
      >
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-input font-semibold text-fg-2"
          >
            R$
          </span>
          <Input
            aria-label="Valor"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            value={text}
            aria-invalid={shown ? true : undefined}
            aria-describedby={`${ids}-msg`}
            onChange={(event) => {
              setText(event.target.value);
              setError(null);
              edit.clearError();
            }}
            className="pl-12 tabular-nums"
          />
        </div>
        <FieldError id={`${ids}-msg`}>{shown}</FieldError>
        {!shown && hint ? (
          <p id={`${ids}-msg`} className="text-caption text-fg-2">
            {hint}
          </p>
        ) : null}
      </form>
    </SheetContent>
  );
}

function TextEditor({
  kind,
  item,
  title,
  edit,
}: EditorProps & { kind: "description" | "notes" }) {
  const ids = useId();
  const notes = kind === "notes";
  const [value, setValue] = useKept(
    edit,
    "value",
    notes ? (item.notes ?? "") : item.description,
  );
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!notes && !value.trim()) {
      setError("Escreva uma descrição");
      return;
    }
    setError(null);
    await edit.submit(kind, value);
  }

  const shown = error ?? edit.error;
  return (
    <SheetContent
      title={title}
      flowFooter
      footer={
        <SaveButton formId={ids} pending={edit.pending}>
          {notes ? "Salvar nota" : "Salvar descrição"}
        </SaveButton>
      }
    >
      <form
        id={ids}
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-1.5 pb-2"
      >
        {notes ? (
          <textarea
            aria-label="Nota"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={500}
            rows={4}
            placeholder="Opcional"
            aria-describedby={shown ? `${ids}-msg` : undefined}
            className="min-h-28 w-full resize-y rounded-control border border-border-strong bg-surface px-4 py-3 text-input text-fg outline-none placeholder:text-fg-3 focus-visible:border-primary focus-visible:shadow-[inset_0_0_0_1px_var(--primary)]"
          />
        ) : (
          <Input
            aria-label="Descrição"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={120}
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={shown ? true : undefined}
            aria-describedby={shown ? `${ids}-msg` : undefined}
          />
        )}
        <FieldError id={`${ids}-msg`}>{shown}</FieldError>
      </form>
    </SheetContent>
  );
}

function CategoryEditor({
  item,
  title,
  edit,
  categories,
}: EditorProps & { categories: FilterCategory[] }) {
  // Active categories of the entry's type; an archived one only as its own.
  const options: QuickAddCategory[] = categories
    .filter(
      (category) =>
        category.kind === item.kind &&
        (!category.archived || category.id === item.categoryId),
    )
    .map((category, index) => ({
      id: category.id,
      name: category.archived ? `${category.name} (arquivada)` : category.name,
      icon: category.icon,
      color: category.color,
      parentId: category.parentId,
      order: index,
    }));
  return (
    <SheetContent title={title} bodyClassName="pt-0">
      <FieldError id="category-edit-error">{edit.error}</FieldError>
      <div className="pb-2">
        <Button
          variant={item.categoryId === null ? "tonal" : "secondary"}
          aria-pressed={item.categoryId === null}
          className="mb-2 w-full"
          disabled={edit.pending}
          onClick={() => void edit.submit("category", null)}
        >
          Sem categoria
        </Button>
        <CategoryGrid
          categories={options}
          selectedId={item.categoryId}
          onSelect={(id) => void edit.submit("category", id)}
        />
      </div>
    </SheetContent>
  );
}

function DateEditor({
  item,
  title,
  edit,
  today,
}: EditorProps & { today: string }) {
  const ids = useId();
  const [date, setDate] = useKept(edit, "date", item.occurredOn);
  // A contribution to a goal left the account on its day: it stops at today.
  const max = item.kind === "adjustment" && item.goalId ? today : undefined;
  const yesterday = iso(addDays(parse(today), -1));
  const hint = date !== item.occurredOn ? edit.lockFor("date", true) : null;
  return (
    <SheetContent
      title={title}
      flowFooter
      footer={
        <SaveButton formId={ids} pending={edit.pending}>
          Salvar data
        </SaveButton>
      }
    >
      <form
        id={ids}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void edit.submit("date", date);
        }}
        className="flex flex-col gap-3 pb-2"
      >
        <DatePanel
          date={date}
          today={today}
          yesterday={yesterday}
          max={max}
          onChange={(next) => setDate(next ?? today)}
        />
        <p className="text-callout font-semibold text-fg">
          {fullDateLabel(date)}
        </p>
        {hint ? <p className="text-caption text-fg-2">{hint}</p> : null}
        <FieldError id={`${ids}-msg`}>{edit.error}</FieldError>
      </form>
    </SheetContent>
  );
}

function TagsEditor({
  item,
  title,
  edit,
  tags,
}: EditorProps & { tags: TagItem[] }) {
  const ids = useId();
  const [selected, setSelected] = useKept(edit, "selected", () =>
    item.tags.map((t) => t.id),
  );
  // Active tags plus the archived ones the entry already has.
  const options = [
    ...tags.filter((tag) => !tag.archived),
    ...item.tags.filter((tag) => tag.archived),
  ];
  return (
    <SheetContent
      title={title}
      flowFooter
      footer={
        <SaveButton formId={ids} pending={edit.pending}>
          Salvar etiquetas
        </SaveButton>
      }
    >
      <form
        id={ids}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void edit.submit("tags", selected);
        }}
        className="flex flex-col gap-3 pb-2"
      >
        <TagPicker tags={options} selected={selected} onChange={setSelected} />
        <FieldError id={`${ids}-msg`}>{edit.error}</FieldError>
      </form>
    </SheetContent>
  );
}
