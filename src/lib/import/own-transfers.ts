/**
 * "Parece transferência": a row of the file that is the other side of an
 * entry already in another of the person's accounts (the PIX that left the
 * salary account and arrived here, the invoice payment seen from the card).
 * The amounts must be exactly opposite and the dates close, but that alone
 * happens by chance: one of the two descriptions must also say so.
 */
import { daysBetween, parse } from "@/lib/finance/dates";
import { canPayInvoice } from "@/lib/finance/spendable";
import { ruleKey } from "./br-categories";

/** Days apart the two banks may have dated the same transfer. */
export const TRANSFER_WINDOW_DAYS = 2;

export type TransferRow = {
  /** Any key the caller uses to find the row again. */
  key: number;
  occurredOn: string;
  /** Signed cents, as in the ledger (negative = money out). */
  amountCents: number;
  description: string;
  /** The file marks it as an invoice payment (`flag: "payment"`). */
  payment: boolean;
};

export type TransferCandidate = {
  id: string;
  accountId: string;
  accountName: string;
  accountType: string;
  occurredOn: string;
  amountCents: number;
  description: string;
};

/** Words of a bank description that say the money only changed place. */
const TRANSFER_WORDS = [
  "transf",
  "transferencia",
  "pix",
  "ted",
  "doc",
  "tev",
  "aplicacao",
  "resgate",
  "guardado",
  "caixinha",
  "pagamento fatura",
  "pagamento de fatura",
  "pagamento da fatura",
  "pagto fatura",
  "pagamento recebido",
] as const;

/** Words of an account's name that many descriptions carry. */
const GENERIC_NAME_WORDS = new Set([
  "banco",
  "beneficio",
  "cartao",
  "conjunta",
  "conta",
  "corrente",
  "credito",
  "debito",
  "dinheiro",
  "das",
  "dos",
  "mercado",
  "meu",
  "minha",
  "para",
  "pessoal",
  "principal",
]);

const hasWords = (padded: string, words: string) =>
  padded.includes(` ${words} `);

const nameWords = (name: string) =>
  ruleKey(name)
    .split(" ")
    .filter((word) => word.length > 2 && !GENERIC_NAME_WORDS.has(word));

/** Of the two descriptions, how many facts say this is a transfer. */
function signalCount(
  row: TransferRow,
  accountName: string,
  candidate: TransferCandidate,
): number {
  const here = ` ${ruleKey(row.description)} `;
  const there = ` ${ruleKey(candidate.description)} `;
  return [
    row.payment,
    TRANSFER_WORDS.some((words) => hasWords(here, words)),
    TRANSFER_WORDS.some((words) => hasWords(there, words)),
    nameWords(candidate.accountName).some((word) => hasWords(here, word)),
    nameWords(accountName).some((word) => hasWords(there, word)),
  ].filter(Boolean).length;
}

/**
 * Whether the two sides may become one transfer. A card only receives (an
 * outflow of the card turned into a transfer would leave its invoice total),
 * and only from an account that may pay an invoice.
 */
export function canPairAsTransfer(input: {
  rowAmountCents: number;
  rowAccountType: string;
  otherAccountType: string;
}): boolean {
  const { rowAmountCents, rowAccountType, otherAccountType } = input;
  const [from, to] =
    rowAmountCents < 0
      ? [rowAccountType, otherAccountType]
      : [otherAccountType, rowAccountType];
  if (from === "credit_card") return false;
  return to !== "credit_card" || canPayInvoice(from);
}

/** Exactly opposite amounts, at most `windowDays` apart. */
export function areOppositeSides(
  a: { occurredOn: string; amountCents: number },
  b: { occurredOn: string; amountCents: number },
  windowDays = TRANSFER_WINDOW_DAYS,
): boolean {
  return (
    a.amountCents === -b.amountCents &&
    Math.abs(daysBetween(parse(a.occurredOn), parse(b.occurredOn))) <=
      windowDays
  );
}

/**
 * Pairs rows of `account`'s file with entries of other accounts, one to one.
 * When several fit, the pair with more signals wins, then the closest dates,
 * the earliest entry and the smallest id, so the answer never depends on the
 * order the entries came in.
 */
export function matchOwnTransfers<T extends TransferCandidate>(
  account: { name: string; type: string },
  rows: readonly TransferRow[],
  candidates: readonly T[],
  windowDays = TRANSFER_WINDOW_DAYS,
): Map<number, T> {
  const byAmount = new Map<number, T[]>();
  for (const candidate of candidates) {
    const list = byAmount.get(candidate.amountCents) ?? [];
    list.push(candidate);
    byAmount.set(candidate.amountCents, list);
  }
  const pairs: {
    row: TransferRow;
    candidate: T;
    signals: number;
    distance: number;
  }[] = [];
  for (const row of rows) {
    for (const candidate of byAmount.get(-row.amountCents) ?? []) {
      if (!areOppositeSides(row, candidate, windowDays)) continue;
      const allowed = canPairAsTransfer({
        rowAmountCents: row.amountCents,
        rowAccountType: account.type,
        otherAccountType: candidate.accountType,
      });
      if (!allowed) continue;
      const signals = signalCount(row, account.name, candidate);
      if (signals === 0) continue;
      const distance = Math.abs(
        daysBetween(parse(row.occurredOn), parse(candidate.occurredOn)),
      );
      pairs.push({ row, candidate, signals, distance });
    }
  }
  pairs.sort(
    (a, b) =>
      b.signals - a.signals ||
      a.distance - b.distance ||
      a.candidate.occurredOn.localeCompare(b.candidate.occurredOn) ||
      a.candidate.id.localeCompare(b.candidate.id) ||
      a.row.key - b.row.key,
  );
  const used = new Set<string>();
  const matches = new Map<number, T>();
  for (const { row, candidate } of pairs) {
    if (matches.has(row.key) || used.has(candidate.id)) continue;
    used.add(candidate.id);
    matches.set(row.key, candidate);
  }
  return matches;
}
