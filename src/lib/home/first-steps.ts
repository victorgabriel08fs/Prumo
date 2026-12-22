// "Primeiros passos" of the Início (doc 02 §6.3): what a new person has not
// done yet, worked out from their data. Nothing is stored or dismissed.
import { daysBetween, parse } from "@/lib/finance";

/** The card shows up to this many days after the person started. */
export const FIRST_STEPS_DAYS = 30;

export function firstStepsVisible({
  startedOn,
  today,
}: {
  startedOn: string;
  today: string;
}): boolean {
  return daysBetween(parse(startedOn), parse(today)) <= FIRST_STEPS_DAYS;
}

export type FirstStepId =
  | "account"
  | "transaction"
  | "budget"
  | "goal"
  | "share";

export type FirstStepFacts = {
  hasTransaction: boolean;
  hasBudget: boolean;
  hasGoal: boolean;
  /** Flag importar_extrato: the first transaction can come from a statement. */
  importing: boolean;
  /** Null with financas_compartilhadas off: no such step. */
  hasShare: boolean | null;
};

export type FirstStep = {
  id: FirstStepId;
  title: string;
  description?: string;
  href?: string;
  done: boolean;
};

export type FirstSteps = { steps: FirstStep[]; done: number; total: number };

/** Null once everything is done: the card goes away. */
export function buildFirstSteps(facts: FirstStepFacts): FirstSteps | null {
  const steps: FirstStep[] = [
    // The card only shows with an account.
    { id: "account", title: "Criar uma conta", done: true },
    {
      id: "transaction",
      title: "Registrar um lançamento",
      description: facts.importing
        ? "Toque no + ou traga o extrato do banco."
        : "Toque no + para registrar.",
      href: facts.importing ? "/importar" : "/extrato",
      done: facts.hasTransaction,
    },
    {
      id: "budget",
      title: "Criar um orçamento",
      description: "Quanto gastar por categoria no mês.",
      href: "/planejar/orcamentos",
      done: facts.hasBudget,
    },
    {
      id: "goal",
      title: "Criar uma meta",
      description: "Para onde vai o que você guarda.",
      href: "/planejar/metas",
      done: facts.hasGoal,
    },
  ];
  if (facts.hasShare !== null) {
    steps.push({
      id: "share",
      title: "Dividir despesas com alguém",
      description: "Crie um grupo e convide pelo e-mail.",
      href: "/compartilhado",
      done: facts.hasShare,
    });
  }
  const done = steps.filter((step) => step.done).length;
  return done === steps.length ? null : { steps, done, total: steps.length };
}
