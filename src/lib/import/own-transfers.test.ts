import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDaysIso } from "./date";
import {
  areOppositeSides,
  canPairAsTransfer,
  matchOwnTransfers,
  type TransferCandidate,
  type TransferRow,
} from "./own-transfers";

const HERE = { name: "Nubank", type: "checking" };

const row = (overrides: Partial<TransferRow> = {}): TransferRow => ({
  key: 0,
  occurredOn: "2026-12-12",
  amountCents: 50_000,
  description: "PIX RECEBIDO",
  payment: false,
  ...overrides,
});

const entry = (
  overrides: Partial<TransferCandidate> = {},
): TransferCandidate => ({
  id: "a",
  accountId: "itau",
  accountName: "Itaú",
  accountType: "checking",
  occurredOn: "2026-12-12",
  amountCents: -50_000,
  description: "Saída",
  ...overrides,
});

const matched = (
  rows: TransferRow[],
  entries: TransferCandidate[],
  account = HERE,
) =>
  [...matchOwnTransfers(account, rows, entries)].map(([key, item]) => [
    key,
    item.id,
  ]);

describe("matchOwnTransfers", () => {
  it("needs the exact opposite amount, up to two days apart", () => {
    expect(matched([row()], [entry()])).toEqual([[0, "a"]]);
    expect(matched([row()], [entry({ occurredOn: "2026-12-10" })])).toEqual([
      [0, "a"],
    ]);
    expect(matched([row()], [entry({ occurredOn: "2026-12-09" })])).toEqual([]);
    expect(matched([row()], [entry({ amountCents: -50_001 })])).toEqual([]);
    expect(matched([row()], [entry({ amountCents: 50_000 })])).toEqual([]);
  });

  it("needs one of the descriptions to say it", () => {
    const plain = row({ description: "VENDA USADOS" });
    expect(matched([plain], [entry()])).toEqual([]);
    for (const description of [
      "Transf. entre contas",
      "PIX enviado",
      "Dinheiro guardado",
      "APLICAÇÃO CDB",
      "Enviado ao Nubank",
    ]) {
      expect(matched([plain], [entry({ description })]), description).toEqual([
        [0, "a"],
      ]);
    }
    expect(
      matched([row({ description: "Recebido do ITAU" })], [entry()]),
    ).toEqual([[0, "a"]]);
    expect(matched([{ ...plain, payment: true }], [entry()])).toEqual([
      [0, "a"],
    ]);
    // Whole words, and not the generic ones of a name.
    expect(matched([row({ description: "DOCERIA PIXEL" })], [entry()])).toEqual(
      [],
    );
    expect(
      matched(
        [row({ description: "MERCADO DA CONTA" })],
        [entry({ accountName: "Conta Mercado" })],
      ),
    ).toEqual([]);
  });

  it("prefers more signals, then closer, earlier and the smaller id", () => {
    expect(
      matched(
        [row()],
        [
          entry({ id: "perto" }),
          entry({
            id: "certo",
            occurredOn: "2026-12-10",
            description: "PIX Nubank",
          }),
        ],
      ),
    ).toEqual([[0, "certo"]]);
    expect(
      matched(
        [row()],
        [
          entry({ id: "c", occurredOn: "2026-12-13" }),
          entry({ id: "b", occurredOn: "2026-12-11" }),
          entry({ id: "z", occurredOn: "2026-12-10" }),
        ],
      ),
    ).toEqual([[0, "b"]]);
    expect(matched([row()], [entry({ id: "b" }), entry({ id: "a" })])).toEqual([
      [0, "a"],
    ]);
  });

  it("only lets a card receive, from an account that pays invoices", () => {
    const card = { name: "Roxinho", type: "credit_card" };
    const paid = row({ description: "PAGAMENTO RECEBIDO", payment: true });
    expect(matched([paid], [entry()], card)).toEqual([[0, "a"]]);
    expect(matched([paid], [entry({ accountType: "benefit" })], card)).toEqual(
      [],
    );
    expect(
      matched([paid], [entry({ accountType: "credit_card" })], card),
    ).toEqual([]);
    const out = row({ amountCents: -50_000, description: "PIX no crédito" });
    expect(matched([out], [entry({ amountCents: 50_000 })], card)).toEqual([]);
  });

  it("never reuses an entry, passes the window or pairs without a signal", () => {
    const day = fc
      .integer({ min: 0, max: 8 })
      .map((offset) => addDaysIso("2026-12-28", offset));
    const cents = fc.constantFrom(-200, -100, 100, 200);
    const text = fc.constantFrom("PIX", "Padaria", "Nubank", "Itaú", "Loja");
    const type = fc.constantFrom("checking", "credit_card", "benefit");
    fc.assert(
      fc.property(
        type,
        fc.array(fc.tuple(day, cents, text, fc.boolean()), { maxLength: 8 }),
        fc.array(fc.tuple(day, cents, text, type), { maxLength: 8 }),
        (accountType, rawRows, rawEntries) => {
          const rows = rawRows.map(
            ([occurredOn, amountCents, description, payment], key) => ({
              key,
              occurredOn,
              amountCents,
              description,
              payment,
            }),
          );
          const entries = rawEntries.map(
            ([occurredOn, amountCents, description, other], index) =>
              entry({
                id: `e${index}`,
                occurredOn,
                amountCents,
                description,
                accountType: other,
              }),
          );
          const account = { name: "Nubank", type: accountType };
          const matches = matchOwnTransfers(account, rows, entries);
          const ids = [...matches.values()].map((item) => item.id);
          expect(new Set(ids).size).toBe(ids.length);
          for (const [key, found] of matches) {
            const source = rows[key] as TransferRow;
            expect(areOppositeSides(source, found)).toBe(true);
            expect(
              source.payment ||
                ["PIX", "Itaú"].includes(source.description) ||
                ["PIX", "Nubank"].includes(found.description),
            ).toBe(true);
            const from =
              source.amountCents < 0 ? accountType : found.accountType;
            expect(from).not.toBe("credit_card");
          }
          // The order the entries come in changes nothing.
          expect(
            matchOwnTransfers(account, rows, [...entries].reverse()),
          ).toEqual(matches);
        },
      ),
    );
  });
});

describe("canPairAsTransfer", () => {
  it("says who may send and who may receive", () => {
    const pair = (amount: number, here: string, there: string) =>
      canPairAsTransfer({
        rowAmountCents: amount,
        rowAccountType: here,
        otherAccountType: there,
      });
    expect(pair(1, "checking", "savings")).toBe(true);
    expect(pair(-1, "checking", "credit_card")).toBe(true);
    expect(pair(1, "credit_card", "savings_box")).toBe(true);
    expect(pair(-1, "credit_card", "checking")).toBe(false);
    expect(pair(1, "checking", "credit_card")).toBe(false);
    expect(pair(1, "credit_card", "credit_card")).toBe(false);
    expect(pair(-1, "benefit", "credit_card")).toBe(false);
  });
});
