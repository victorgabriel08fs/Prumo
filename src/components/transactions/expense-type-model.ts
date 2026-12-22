// Copy and choices of "Tipo de gasto" (doc 02 §6.6): pure.
import type { ExpenseTypeChoice } from "@/server/db/schema";
import type {
  ExpenseType,
  ExpenseTypeScope,
  ExpenseTypeSource,
} from "@/server/domain/expense-type";

export const EXPENSE_TYPE_LABEL: Record<ExpenseType, string> = {
  fixed: "Fixa",
  installment: "Parcela",
  variable: "Variável",
};

/** The entry the sheet corrects: a statement row or a line of the report. */
export type ExpenseTypeEntry = {
  transactionId: string;
  description: string;
  type: ExpenseTypeChoice;
  /** Null: automatic. */
  source: ExpenseTypeSource;
  /** Part of a recurrence: the choice reaches the whole series. */
  recurring: boolean;
};

export type ScopeOption = {
  value: ExpenseTypeScope;
  label: string;
  hint: string | null;
};

/** How far a choice can reach, the default first. */
export function scopeOptions(
  entry: Pick<ExpenseTypeEntry, "description" | "recurring">,
): ScopeOption[] {
  if (entry.recurring) {
    return [{ value: "series", label: "Todos desta repetição", hint: null }];
  }
  return [
    {
      value: "name",
      label: `Todos com o nome “${entry.description}”`,
      hint: "Inclui os anteriores e os próximos",
    },
    { value: "entry", label: "Só este lançamento", hint: null },
  ];
}

/** The scope on screen: what was marked before, else the default. */
export function initialScope(
  entry: Pick<ExpenseTypeEntry, "description" | "recurring" | "source">,
): ExpenseTypeScope {
  const [first] = scopeOptions(entry);
  if (!entry.recurring && entry.source === "entry") return "entry";
  return first?.value ?? "name";
}

/** "Energia agora conta como fixa" · "Energia voltou ao automático". */
export function expenseTypeDone(
  description: string,
  type: ExpenseTypeChoice | null,
): string {
  if (type === null) return `${description} voltou ao automático`;
  return `${description} agora conta como ${EXPENSE_TYPE_LABEL[type].toLowerCase()}`;
}
