import type { StatementItem } from "./statement-data";

/** What the mini-sheets of the detail edit, one at a time. */
export type EditField =
  | "amount"
  | "description"
  | "category"
  | "account"
  | "date"
  | "tags"
  | "notes";

export type TransactionPatch = {
  description?: string;
  amountCents?: number;
  categoryId?: string | null;
  accountId?: string;
  occurredOn?: string;
  notes?: string | null;
  tagIds?: string[];
};

export type FieldValue = {
  /** Magnitude in cents. */
  amount: number;
  description: string;
  category: string | null;
  account: string;
  /** `YYYY-MM-DD`. */
  date: string;
  tags: string[];
  /** Empty (after trimming) removes the note. */
  notes: string;
};

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

/**
 * The patch that changes one field of an entry to `value`, or null when
 * nothing changes (the mini-sheet then just closes). An empty description is
 * not a change: the entry always keeps one.
 */
export function fieldPatch<F extends EditField>(
  item: StatementItem,
  field: F,
  value: FieldValue[F],
): TransactionPatch | null {
  const v = value as FieldValue[EditField];
  switch (field) {
    case "amount":
      return v !== Math.abs(item.amountCents)
        ? { amountCents: v as number }
        : null;
    case "description": {
      const text = (v as string).trim();
      return text && text !== item.description ? { description: text } : null;
    }
    case "category":
      return v !== item.categoryId ? { categoryId: v as string | null } : null;
    case "account":
      return v !== item.accountId ? { accountId: v as string } : null;
    case "date":
      return v !== item.occurredOn ? { occurredOn: v as string } : null;
    case "tags":
      return sameIds(
        v as string[],
        item.tags.map((tag) => tag.id),
      )
        ? null
        : { tagIds: v as string[] };
    case "notes": {
      const next = (v as string).trim() || null;
      return next !== (item.notes ?? null) ? { notes: next } : null;
    }
  }
}

/** The patch that puts the field back as the entry has it now (Desfazer). */
export function restorePatch(
  item: StatementItem,
  field: EditField,
): TransactionPatch {
  switch (field) {
    case "amount":
      return { amountCents: Math.abs(item.amountCents) };
    case "description":
      return { description: item.description };
    case "category":
      return { categoryId: item.categoryId };
    case "account":
      return { accountId: item.accountId };
    case "date":
      return { occurredOn: item.occurredOn };
    case "tags":
      return { tagIds: item.tags.map((tag) => tag.id) };
    case "notes":
      return { notes: item.notes ?? null };
  }
}
