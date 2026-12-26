import { CalendarRange, Landmark, Tags } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { Money } from "@/components/money/money";
import type { AccountDraft } from "./account-step";
import { categorySummaryLabel, periodExample, startDaySummary } from "./model";
import { Thread } from "./plumb-line";
import { StepTitle } from "./step-title";

/** The thread all the way down, the weight at rest over its mark. */
export function DoneStage() {
  return (
    <div className="-m-4 flex flex-1 flex-col lg:-m-8">
      <div className="relative min-h-44 w-full flex-1">
        <span className="absolute bottom-[14px] left-1/2 size-[112px] -translate-x-1/2 rounded-full bg-primary-soft" />
        <Thread />
        <span className="absolute bottom-[28px] left-1/2 h-0.5 w-[64px] -translate-x-1/2 rounded-full bg-border-strong" />
      </div>
    </div>
  );
}

export function DoneContent({
  firstName,
  account,
  categoriesOn,
  startDay,
  month,
  titleRef,
}: {
  firstName: string;
  /** Null when the person already had accounts. */
  account: AccountDraft | null;
  categoriesOn: number;
  startDay: number;
  month: string;
  titleRef: Ref<HTMLHeadingElement>;
}) {
  return (
    <>
      <StepTitle
        titleRef={titleRef}
        title={`Tudo no prumo, ${firstName}`}
        text="Está salvo. Dá para mudar depois em Contas e Ajustes."
      />
      <ul className="@container flex flex-col divide-y divide-border rounded-card bg-surface px-4 shadow-card">
        <SummaryRow icon={<Landmark />}>
          {account ? (
            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="min-w-0 font-semibold text-fg [overflow-wrap:anywhere]">
                {account.name}
              </span>
              <Money
                cents={account.balanceCents}
                variant="headline"
                tone="neutral"
              />
            </span>
          ) : (
            <span className="font-semibold text-fg">Conta pronta</span>
          )}
        </SummaryRow>
        <SummaryRow icon={<Tags />}>
          <span className="font-semibold text-fg">
            {categorySummaryLabel(categoriesOn)}
          </span>
        </SummaryRow>
        <SummaryRow icon={<CalendarRange />}>
          <span className="font-semibold text-fg">
            {startDaySummary(startDay)}
          </span>
          <span className="block text-caption text-fg-3">
            {periodExample(month, startDay)}
          </span>
        </SummaryRow>
      </ul>
    </>
  );
}

function SummaryRow({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-3">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-on-primary-soft @max-tight:hidden [&_svg]:size-5"
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1 text-body">{children}</div>
    </li>
  );
}
