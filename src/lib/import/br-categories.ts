/**
 * Category for merchants and bank texts common in Brazil, used only when the
 * person's own rules and history say nothing (see createCategorySuggester).
 * The list names the default categories (src/server/db/seed-defaults.ts) and
 * is matched against the ones the person has by name: a category renamed or
 * archived simply gets no suggestion, so the app never brings one back.
 */
import type { EntryKind } from "./suggest";
import { normalizeText } from "./text";

export type BrRule = {
  /** Already in {@link ruleKey} form; matches whole words. */
  pattern: string;
  kind: EntryKind;
  /** Name of a default category; null = known, but not to be guessed. */
  category: string | null;
  /** The whole description must be the pattern ("99"). */
  exact?: true;
};

const rules = (
  kind: EntryKind,
  category: string | null,
  patterns: readonly string[],
): BrRule[] => patterns.map((pattern) => ({ pattern, kind, category }));

/** Money that only changes place, or a wallet that hides the merchant. */
const NOT_GUESSED = [
  "mercado pago",
  "pagamento fatura",
  "pagamento de fatura",
  "pagto fatura",
  "pagamento recebido",
  "fatura cartao",
] as const;

export const BR_RULES: readonly BrRule[] = [
  ...rules("expense", "Restaurantes", [
    "ifood",
    "uber eats",
    "99food",
    "99 food",
    "rappi",
    "restaurante",
    "lanchonete",
    "pizzaria",
    "padaria",
    "mcdonalds",
    "mcdonald s",
    "mc donalds",
    "burger king",
  ]),
  ...rules("expense", "Transporte", [
    "uber",
    "99app",
    "99 app",
    "99pop",
    "99 pop",
    "99 taxi",
    "99 tecnologia",
    "posto",
    "auto posto",
    "ipiranga",
    "shell",
    "estacionamento",
    "pedagio",
    "sem parar",
    "metro",
    "bilhete unico",
  ]),
  { pattern: "99", kind: "expense", category: "Transporte", exact: true },
  ...rules("expense", "Mercado", [
    "supermercado",
    "supermercados",
    "carrefour",
    "assai",
    "atacadao",
    "pao de acucar",
    "hortifruti",
    "sacolao",
  ]),
  ...rules("expense", "Saúde", [
    "farmacia",
    "drogaria",
    "droga raia",
    "drogasil",
    "pague menos",
    "posto de saude",
    "laboratorio",
    "hospital",
    "unimed",
    "smart fit",
  ]),
  ...rules("expense", "Moradia", ["condominio", "aluguel"]),
  ...rules("expense", "Contas da casa", [
    "enel",
    "cemig",
    "copel",
    "cpfl",
    "energisa",
    "equatorial",
    "sabesp",
    "sanepar",
    "comgas",
    "vivo",
    "claro",
    "tim",
    "internet",
  ]),
  ...rules("expense", "Assinaturas", [
    "netflix",
    "spotify",
    "disney plus",
    "prime video",
    "amazon prime",
    "youtube premium",
    "icloud",
    "google one",
    "apple com bill",
  ]),
  ...rules("expense", "Compras", [
    "mercado livre",
    "mercadolivre",
    "amazon",
    "shopee",
    "magalu",
    "magazine luiza",
    "aliexpress",
    "shein",
  ]),
  ...rules("expense", "Impostos e taxas", [
    "iof",
    "tarifa",
    "anuidade",
    "cesta de servicos",
    "ipva",
    "iptu",
    "darf",
  ]),
  ...rules("expense", "Pets", ["petz", "cobasi", "pet shop", "petshop"]),
  ...rules("expense", "Viagem", ["airbnb", "booking", "decolar", "latam"]),
  ...rules("expense", "Educação", ["faculdade", "escola", "udemy", "alura"]),
  ...rules("expense", "Lazer", ["cinemark", "cinema", "steam"]),
  ...rules("expense", "Cuidados pessoais", [
    "barbearia",
    "salao de beleza",
    "boticario",
  ]),
  ...rules("income", "Salário", ["salario", "folha de pagamento", "provento"]),
  ...rules("income", "Rendimentos", [
    "rendimento",
    "rendimentos",
    "dividendos",
    "juros sobre capital",
    "rend pago aplic",
  ]),
  ...rules("income", "Reembolsos", ["estorno", "reembolso"]),
  ...rules("expense", null, NOT_GUESSED),
  ...rules("income", null, NOT_GUESSED),
];

/**
 * Normalised, with punctuation as spaces. Unlike `descriptionKey` it keeps
 * the digits: "99* POP SP" → "99 pop sp".
 */
export function ruleKey(text: string): string {
  return normalizeText(text)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The rule for a description: the longest pattern found as whole words. */
export function brRuleFor(description: string, kind: EntryKind): BrRule | null {
  const key = ruleKey(description);
  if (key === "") return null;
  const padded = ` ${key} `;
  let best: BrRule | null = null;
  for (const rule of BR_RULES) {
    if (rule.kind !== kind) continue;
    if (best && rule.pattern.length <= best.pattern.length) continue;
    const found = rule.exact
      ? rule.pattern === key
      : padded.includes(` ${rule.pattern} `);
    if (found) best = rule;
  }
  return best;
}

/** What the suggester needs of the person's (active) categories. */
export type SuggestableCategory = {
  id: string;
  kind: EntryKind;
  name: string;
  parentId: string | null;
};

export type DefaultSuggester = (
  description: string,
  kind: EntryKind,
) => string | null;

/**
 * Suggests one of `categories` for a known Brazilian merchant. The name is
 * looked up among the main categories first, then among the subcategories.
 */
export function createDefaultSuggester(
  categories: readonly SuggestableCategory[],
): DefaultSuggester {
  const byName = new Map<string, string>();
  const topFirst = [...categories].sort(
    (a, b) => Number(a.parentId !== null) - Number(b.parentId !== null),
  );
  for (const category of topFirst) {
    const key = `${category.kind}|${normalizeText(category.name)}`;
    if (!byName.has(key)) byName.set(key, category.id);
  }
  return (description, kind) => {
    const name = brRuleFor(description, kind)?.category;
    if (!name) return null;
    return byName.get(`${kind}|${normalizeText(name)}`) ?? null;
  };
}
