import { Landmark, ReceiptText, Target, Users, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import type { FirstStepId, FirstSteps } from "@/lib/home/first-steps";
import { Step } from "./step";

const ICONS: Record<FirstStepId, ReactNode> = {
  account: <Landmark />,
  transaction: <ReceiptText />,
  budget: <Wallet />,
  goal: <Target />,
  share: <Users />,
};

/**
 * "Primeiros passos" (doc 02 §6.3): for a person in their first 30 days with
 * an account, above the Início's blocks. It goes away once everything is done.
 */
export function FirstStepsCard({ steps, done, total }: FirstSteps) {
  return (
    // The padding does not grow with large text: the steps need the width.
    <Card className="p-[min(1.25rem,20px)]">
      <h2 className="text-title-3 text-fg">Primeiros passos</h2>
      <p className="mt-1 text-callout text-fg-2">
        {done} de {total} prontos
      </p>
      <ol className="mt-3 flex flex-col [&>li+li]:border-t [&>li+li]:border-border">
        {steps.map(({ id, ...step }, index) => (
          <Step key={id} number={index + 1} icon={ICONS[id]} {...step} />
        ))}
      </ol>
    </Card>
  );
}
