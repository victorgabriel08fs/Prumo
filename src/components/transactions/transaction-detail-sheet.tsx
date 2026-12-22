"use client";

import {
  ChevronRight,
  CircleCheck,
  Clock,
  Pencil,
  Repeat,
  Trash,
  Users,
} from "lucide-react";
import Link from "next/link";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useState,
} from "react";
import { CategoryIcon } from "@/components/finance/category-icon";
import { Money } from "@/components/money/money";
import type { QuickAddAccount } from "@/components/quick-add/types";
import { DivideForm } from "@/components/sharing/divide-form";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { categoryLabel } from "@/lib/categories/hierarchy";
import { isInGrace } from "@/lib/finance/business-days";
import { fullDateLabel, relativeDayLabel } from "@/lib/format/date";
import { graceLabel, nonBusinessDetail } from "@/lib/format/due-day";
import { formatBRL } from "@/lib/format/money";
import { adjustmentIcon, adjustmentLabel } from "@/lib/transactions/kind-label";
import type { ShareTarget } from "@/server/domain/sharing/groups";
import type { TagItem } from "@/server/domain/tags";
import { EXPENSE_TYPE_LABEL } from "./expense-type-model";
import { ExpenseTypeSheet } from "./expense-type-sheet";
import type { EditField } from "./field-patch";
import {
  recurrenceLabel,
  type StatementItem,
  transferEnds,
} from "./statement-data";
import type { FilterCategory } from "./statement-filters";
import {
  type FieldEdit,
  TransactionFieldSheet,
} from "./transaction-field-sheet";

export type DeleteScope = "this" | "future" | "all";

type Mode = "view" | "delete" | "divide";

type TransactionDetailSheetProps = {
  /** Entry on screen; kept while the sheet animates out. */
  item: StatementItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  categories: FilterCategory[];
  /** Every tag of the person (archived ones too), for the tag editor. */
  tags?: TagItem[];
  /** The person's active accounts, for changing an entry's account. */
  accounts?: QuickAddAccount[];
  onSetPaid: (item: StatementItem, paid: boolean) => void;
  onDelete: (item: StatementItem, scope: DeleteScope) => void;
  /** Row that opened the sheet: the focus goes back to it. */
  returnFocusRef: RefObject<HTMLElement | null>;
  /**
   * The groups an expense can be divided in ("Dividir"); null while
   * financas_compartilhadas is off.
   */
  sharing?: ShareTarget[] | null;
};

const KIND_LABEL: Record<StatementItem["kind"], string> = {
  income: "Receita",
  expense: "Despesa",
  transfer: "Transferência",
  adjustment: "Ajuste de saldo",
};

/**
 * "Pago", "Agendado", "Vence hoje", "Vencido" (expenses) or "Pendente"; an
 * expense due on a non-business day reads "Prazo até seg, 16 nov" up to the
 * next business day, instead of "Vencido".
 */
export function statusOf(
  item: StatementItem,
  today: string,
): { label: string; tone: BadgeTone } {
  if (item.status === "paid") return { label: "Pago", tone: "primary" };
  if (item.occurredOn > today) return { label: "Agendado", tone: "neutral" };
  if (item.kind !== "expense") return { label: "Pendente", tone: "warning" };
  if (isInGrace(item.occurredOn, item.nonBusinessDue, today)) {
    return {
      label: graceLabel(item.nonBusinessDue.nextBusinessDay, today),
      tone: "warning",
    };
  }
  return item.occurredOn === today
    ? { label: "Vence hoje", tone: "warning" }
    : { label: "Vencido", tone: "danger" };
}

/**
 * Detail of an entry (doc 02 §6.6) in a sheet over the statement: icon,
 * amount, status and the grouped facts, with Marcar como pago/pendente and
 * Excluir (with a scope for installments and recurrences; undone from the
 * toast). Each line that can change opens a low sheet for that field only.
 */
export function TransactionDetailSheet({
  item,
  open,
  onOpenChange,
  today,
  categories,
  tags = [],
  accounts = [],
  onSetPaid,
  onDelete,
  returnFocusRef,
  sharing = null,
}: TransactionDetailSheetProps) {
  const [mode, setMode] = useState<Mode>("view");
  const [saving, setSaving] = useState(false);
  const [divideError, setDivideError] = useState<string | null>(null);
  const [edit, setEdit] = useState<FieldEdit | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const formId = useId();
  const itemId = item?.id;

  // Every opening (or another entry) starts on the details.
  useEffect(() => {
    if (open && itemId) {
      setMode("view");
      setSaving(false);
      setDivideError(null);
    }
  }, [open, itemId]);

  // Closing the sheet closes the field sheet over it.
  useEffect(() => {
    if (!open) {
      setEditOpen(false);
      setTypeOpen(false);
    }
  }, [open]);

  function editField(field: EditField) {
    setEdit((current) => ({ field, nonce: (current?.nonce ?? 0) + 1 }));
    setEditOpen(true);
  }

  if (!item) {
    return <Sheet open={false} onOpenChange={onOpenChange} />;
  }

  const pending = item.status === "pending";
  const transfer = item.kind === "transfer";
  const adjustment = item.kind === "adjustment";
  // A contribution to a goal without a linked account (doc 02 §6.10).
  const goalId = adjustment ? item.goalId : null;
  const status = statusOf(item, today);
  const nonBusiness =
    pending && item.kind === "expense" ? (item.nonBusinessDue ?? null) : null;

  // An installment is always an installment: no line to change it.
  const expenseType =
    item.kind === "expense" && item.expenseType !== "installment"
      ? item.expenseType
      : null;

  function requestDelete(target: StatementItem) {
    if (target.installment || target.recurring) setMode("delete");
    else onDelete(target, "this");
  }

  let footer: ReactNode;
  if (mode === "divide") {
    footer = (
      <>
        <FieldError id={`${formId}-divide-error`}>{divideError}</FieldError>
        <Button
          type="submit"
          form={formId}
          size="lg"
          className="w-full"
          loading={saving}
        >
          Dividir
        </Button>
        <Button
          variant="ghost"
          className="w-full"
          disabled={saving}
          onClick={() => setMode("view")}
        >
          Cancelar
        </Button>
      </>
    );
  } else if (mode === "delete") {
    const installment = item.installment;
    footer = (
      <>
        <p className="pb-1 text-callout text-fg-2">
          {installment
            ? `Esta é a parcela ${installment.number} de ${installment.count}. O que você quer excluir?`
            : "Este lançamento se repete. O que você quer excluir?"}
        </p>
        <Button
          variant="secondary"
          size="lg"
          className="w-full text-danger"
          onClick={() => onDelete(item, "this")}
        >
          {installment ? "Só esta parcela" : "Só este"}
        </Button>
        <Button
          variant="destructive"
          size="lg"
          className="w-full"
          onClick={() => onDelete(item, installment ? "all" : "future")}
        >
          {installment ? "Todas as parcelas" : "Este e os próximos"}
        </Button>
        <Button
          variant="ghost"
          className="w-full"
          onClick={() => setMode("view")}
        >
          Cancelar
        </Button>
      </>
    );
  } else {
    const canDivide =
      sharing !== null &&
      sharing.length > 0 &&
      item.kind === "expense" &&
      item.amountCents < 0 &&
      !item.sharedIn;
    footer = (
      <>
        {canDivide || !adjustment ? (
          <div className="flex gap-2">
            {canDivide ? (
              <Button
                variant="secondary"
                className="shrink-0"
                onClick={() => setMode("divide")}
              >
                <Users aria-hidden="true" />
                Dividir
              </Button>
            ) : null}
            {adjustment ? null : (
              <Button
                variant={pending ? "tonal" : "secondary"}
                className="min-w-0 flex-1 px-3"
                onClick={() => onSetPaid(item, pending)}
              >
                {pending ? (
                  <CircleCheck aria-hidden="true" />
                ) : (
                  <Clock aria-hidden="true" />
                )}
                {pending ? "Marcar como pago" : "Marcar como pendente"}
              </Button>
            )}
          </div>
        ) : null}
        <Button
          variant="ghost"
          className="w-full text-danger hover:bg-danger-soft active:bg-danger-soft"
          onClick={() => requestDelete(item)}
        >
          <Trash aria-hidden="true" />
          Excluir
        </Button>
      </>
    );
  }

  // Expenses and incomes: every line can change.
  const flow = item.kind === "expense" || item.kind === "income";
  const ends = transfer ? transferEnds(item) : null;
  // "Mercado › Padaria", with "(arquivada)" as the edit select shows it.
  const itemCategory = item.categoryId
    ? categories.find((category) => category.id === item.categoryId)
    : undefined;
  const categoryText = itemCategory
    ? `${categoryLabel(itemCategory, categories)}${itemCategory.archived ? " (arquivada)" : ""}`
    : item.categoryName;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={mode === "divide" ? "Dividir despesa" : item.description}
        footer={footer}
        className="md:max-w-120"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const target = returnFocusRef.current;
          if (target?.isConnected) target.focus({ preventScroll: true });
        }}
      >
        {mode === "divide" && sharing ? (
          <DivideForm
            key={item.id}
            formId={formId}
            transaction={item}
            groups={sharing}
            onPendingChange={setSaving}
            onError={setDivideError}
            onDone={() => setMode("view")}
          />
        ) : (
          <div className="flex flex-col gap-5 pb-2">
            <div className="flex flex-col items-center gap-2 pt-1 text-center">
              <CategoryIcon
                icon={
                  transfer
                    ? "arrow-left-right"
                    : (item.categoryIcon ??
                      (adjustment ? adjustmentIcon(goalId) : "ellipsis"))
                }
                color={
                  transfer ? "transfer" : (item.categoryColor ?? "neutral")
                }
                size="lg"
                dashed={pending}
              />
              {adjustment ? (
                <Money
                  cents={item.amountCents}
                  variant="display"
                  tone="neutral"
                  sign="always"
                />
              ) : (
                <button
                  type="button"
                  aria-label={`Valor: ${formatBRL(Math.abs(item.amountCents))}. Mudar`}
                  onClick={() => editField("amount")}
                  className="relative rounded-control px-3 py-1 transition-colors duration-100 hover:bg-surface-2 active:bg-surface-3"
                >
                  <Pencil
                    aria-hidden="true"
                    className="absolute top-1/2 -right-5 size-4 -translate-y-1/2 text-fg-3"
                  />
                  <Money
                    cents={item.amountCents}
                    variant="display"
                    tone={transfer ? "transfer" : "auto"}
                    sign="auto"
                    className={transfer ? "text-fg" : undefined}
                  />
                </button>
              )}
              {adjustment && goalId ? (
                <p className="text-caption text-fg-3">
                  Para mudar o valor, exclua e aporte de novo.
                </p>
              ) : null}
              <div className="flex flex-wrap justify-center gap-1.5">
                <Badge tone={status.tone}>{status.label}</Badge>
                <Badge tone={transfer ? "transfer" : "neutral"}>
                  {adjustment ? adjustmentLabel(goalId) : KIND_LABEL[item.kind]}
                </Badge>
                {item.installment ? (
                  <Badge>
                    {item.installment.number}/{item.installment.count}
                  </Badge>
                ) : null}
                {item.recurring ? (
                  <Badge>
                    <Repeat aria-hidden="true" />
                    Recorrente
                  </Badge>
                ) : null}
              </div>
              <button
                type="button"
                aria-label={`Descrição: ${item.description}. Mudar`}
                onClick={() => editField("description")}
                className="flex max-w-full flex-col items-center rounded-control px-3 py-1.5 transition-colors duration-100 hover:bg-surface-2 active:bg-surface-3"
              >
                <span className="max-w-full text-headline wrap-break-word text-fg">
                  {item.description}
                </span>
                <span className="text-caption text-fg-3">toque para mudar</span>
              </button>
            </div>

            <dl className="overflow-hidden rounded-card bg-surface-2/60 [&>div+div]:border-t [&>div+div]:border-border">
              {ends ? (
                <>
                  <Fact label="De">{ends.from}</Fact>
                  <Fact label="Para">{ends.to}</Fact>
                </>
              ) : (
                <>
                  {/* A goal contribution has no category; its goal's name
                      would need another read, so the line is left out. */}
                  {goalId ? null : flow ? (
                    <EditableFact
                      label="Categoria"
                      value={categoryText ?? "Sem categoria"}
                      onEdit={() => editField("category")}
                    />
                  ) : (
                    <Fact label="Categoria">
                      {categoryText ??
                        (adjustment
                          ? adjustmentLabel(goalId)
                          : "Sem categoria")}
                    </Fact>
                  )}
                  {flow ? (
                    <EditableFact
                      label="Conta"
                      value={item.accountName}
                      onEdit={() => editField("account")}
                    />
                  ) : (
                    <Fact label="Conta">{item.accountName}</Fact>
                  )}
                </>
              )}
              <EditableFact
                label="Data"
                value={
                  <>
                    {fullDateLabel(item.occurredOn)}
                    {/* "Hoje", "Ontem"…; a plain date would only repeat itself. */}
                    {/^\d/.test(
                      relativeDayLabel(item.occurredOn, today),
                    ) ? null : (
                      <span className="font-normal text-fg-3">
                        {" "}
                        · {relativeDayLabel(item.occurredOn, today)}
                      </span>
                    )}
                  </>
                }
                spoken={fullDateLabel(item.occurredOn)}
                onEdit={() => editField("date")}
              />
              {expenseType ? (
                <EditableFact
                  label="Tipo de gasto"
                  spoken={`${EXPENSE_TYPE_LABEL[expenseType]}${item.expenseTypeSource ? ", marcada por você" : ""}`}
                  value={
                    <>
                      {EXPENSE_TYPE_LABEL[expenseType]}
                      {item.expenseTypeSource ? (
                        <span className="block text-caption font-normal text-fg-3">
                          Marcada por você
                        </span>
                      ) : null}
                    </>
                  }
                  onEdit={() => setTypeOpen(true)}
                />
              ) : null}
              {nonBusiness ? (
                <Fact label="Dia não útil" stacked>
                  {nonBusinessDetail(nonBusiness, item.occurredOn, today)}
                </Fact>
              ) : null}
              {adjustment ? (
                <Fact label="Status">{status.label}</Fact>
              ) : (
                <EditableFact
                  label="Status"
                  value={status.label}
                  onEdit={() => onSetPaid(item, pending)}
                />
              )}
              {flow ? (
                <EditableFact
                  label="Etiquetas"
                  empty={item.tags.length === 0}
                  spoken={item.tags.map((tag) => tag.name).join(", ")}
                  value={
                    <span className="flex flex-wrap justify-end gap-1.5">
                      {item.tags.map((tag, index) => (
                        <Badge key={tag.id}>
                          {tag.archived ? `${tag.name} (arquivada)` : tag.name}
                          {index < item.tags.length - 1 ? (
                            <span className="sr-only">,</span>
                          ) : null}
                        </Badge>
                      ))}
                    </span>
                  }
                  onEdit={() => editField("tags")}
                />
              ) : null}
              {item.installment ? (
                <Fact label="Parcela">
                  {item.installment.number} de {item.installment.count}
                  <span className="font-normal text-fg-3">
                    {" "}
                    · total{" "}
                    <Money
                      cents={item.installment.totalCents}
                      variant="callout"
                      sign="never"
                      tone="neutral"
                      className="text-fg-3"
                    />
                  </span>
                </Fact>
              ) : null}
              {item.recurring ? (
                <Fact label="Repetição">
                  {item.recurrence
                    ? recurrenceLabel(item.recurrence, item.occurredOn)
                    : "Lançamento recorrente"}
                </Fact>
              ) : null}
              {item.sharedIn ? (
                <Fact label="Dividida em">
                  <Link
                    href={`/compartilhado/${item.sharedIn.groupId}`}
                    className="text-primary underline-offset-2 hover:underline"
                  >
                    {item.sharedIn.groupName}
                  </Link>
                </Fact>
              ) : null}
              {flow || adjustment ? (
                <EditableFact
                  label="Nota"
                  empty={!item.notes}
                  stacked
                  spoken={item.notes ?? ""}
                  value={
                    <span className="whitespace-pre-wrap">{item.notes}</span>
                  }
                  onEdit={() => editField("notes")}
                />
              ) : item.notes ? (
                <Fact label="Nota" stacked>
                  <span className="whitespace-pre-wrap">{item.notes}</span>
                </Fact>
              ) : null}
            </dl>
            {goalId ? (
              <div className="flex flex-col items-start gap-1">
                <p className="text-caption text-fg-3">
                  Excluir este lançamento tira o valor do guardado da meta.
                </p>
                <Button asChild variant="ghost" className="-ml-5">
                  <Link href={`/planejar/metas/${goalId}`}>Ver meta</Link>
                </Button>
              </div>
            ) : null}
          </div>
        )}
        <TransactionFieldSheet
          edit={edit}
          open={editOpen && open}
          onOpenChange={setEditOpen}
          item={item}
          categories={categories}
          tags={tags}
          accounts={accounts}
          today={today}
        />
        <ExpenseTypeSheet
          entry={
            expenseType
              ? {
                  transactionId: item.id,
                  description: item.description,
                  type: expenseType,
                  source: item.expenseTypeSource,
                  recurring: item.recurring,
                }
              : null
          }
          open={typeOpen && open}
          onOpenChange={setTypeOpen}
        />
      </SheetContent>
    </Sheet>
  );
}

function EditableFact({
  label,
  value,
  onEdit,
  empty = false,
  stacked = false,
  spoken,
}: {
  label: string;
  value: ReactNode;
  onEdit: () => void;
  /** Nothing there yet: reads "Adicionar" in --primary. */
  empty?: boolean;
  stacked?: boolean;
  /** The value as a screen reader reads it, when `value` is not plain text. */
  spoken?: string;
}) {
  const text = empty
    ? "vazio"
    : (spoken ?? (typeof value === "string" ? value : ""));
  return (
    <div>
      <button
        type="button"
        aria-label={`${label}: ${text}. Mudar`}
        onClick={onEdit}
        className={
          stacked
            ? "flex min-h-12 w-full flex-col gap-1 px-4 py-3 text-left transition-colors duration-100 hover:bg-surface-2 active:bg-surface-3"
            : "flex min-h-12 w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors duration-100 hover:bg-surface-2 active:bg-surface-3"
        }
      >
        <span className="flex w-full items-center justify-between gap-4">
          <span className="shrink-0 text-callout text-fg-2">{label}</span>
          <span className="flex min-w-0 items-center gap-2">
            {stacked ? null : (
              <span
                className={
                  empty
                    ? "min-w-0 text-right text-body font-semibold text-primary"
                    : "min-w-0 text-right text-body font-semibold text-fg"
                }
              >
                {empty ? "Adicionar" : value}
              </span>
            )}
            <ChevronRight
              aria-hidden="true"
              className="size-5 shrink-0 text-fg-3"
            />
          </span>
        </span>
        {stacked ? (
          <span
            className={
              empty
                ? "text-body font-semibold text-primary"
                : "text-body text-fg"
            }
          >
            {empty ? "Adicionar" : value}
          </span>
        ) : null}
      </button>
    </div>
  );
}

function Fact({
  label,
  stacked = false,
  children,
}: {
  label: string;
  stacked?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={
        stacked
          ? "flex flex-col gap-1 px-4 py-3"
          : "flex min-h-12 items-baseline justify-between gap-4 px-4 py-3"
      }
    >
      <dt className="shrink-0 text-callout text-fg-2">{label}</dt>
      <dd
        className={
          stacked
            ? "text-body text-fg"
            : "min-w-0 text-right text-body font-semibold text-fg"
        }
      >
        {children}
      </dd>
    </div>
  );
}
