import { ChevronRight, PiggyBank } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { monthName } from "@/components/charts/format";
import { CategoryIcon } from "@/components/finance/category-icon";
import { Money } from "@/components/money/money";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ReserveDetail } from "@/server/domain/reserve";
import type { SavingsOverview } from "@/server/domain/savings";
import { MixCard } from "./mix-card";
import {
  coveredLabel,
  etaLabel,
  missingMonthsText,
  opportunityHref,
  RESERVE_HREF,
  sooner,
} from "./model";
import { ReserveMeter } from "./reserve-meter";

type SavingsViewProps = {
  overview: SavingsOverview;
  reserve: ReserveDetail | null;
  /** The blocks of the Início reused here; left out with nothing to list. */
  subscriptions?: ReactNode;
  installments?: ReactNode;
};

/** Planejar › Economizar (doc 02 §6.22). */
export function SavingsView({
  overview,
  reserve,
  subscriptions,
  installments,
}: SavingsViewProps) {
  return (
    <div className="grid gap-7 lg:grid-cols-2 lg:items-start">
      <div className="flex min-w-0 flex-col gap-7">
        {overview.totalCents > 0 ? (
          <Highlight totalCents={overview.totalCents} reserve={reserve} />
        ) : null}
        <ReserveSummary reserve={reserve} />
        <Opportunities overview={overview} />
      </div>
      <div className="flex min-w-0 flex-col gap-7">
        {subscriptions}
        {installments}
        {overview.hasRecords && overview.missingMonths < 4 ? (
          <MixCard mix={overview.mix} month={overview.month} />
        ) : null}
      </div>
    </div>
  );
}

function Highlight({
  totalCents,
  reserve,
}: {
  totalCents: number;
  reserve: ReserveDetail | null;
}) {
  const projection = reserve && !reserve.complete ? reserve.projections : null;
  const eta = projection?.withSavings.eta;
  return (
    <Card className="flex flex-col gap-2">
      <p className="text-caption text-fg-2">
        Voltando à sua média, dá para guardar mais
      </p>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <Money cents={totalCents} variant="display" tone="neutral" />
        <span className="text-headline text-fg-2">por mês</span>
      </p>
      {eta ? (
        <p className="text-body text-fg">
          Com isso, sua reserva fica pronta em <strong>{etaLabel(eta)}</strong>
          {sooner(projection.monthsSooner)}.
        </p>
      ) : null}
    </Card>
  );
}

function ReserveSummary({ reserve }: { reserve: ReserveDetail | null }) {
  if (!reserve) {
    return (
      <Card className="flex flex-wrap items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-on-primary-soft"
        >
          <PiggyBank className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 basis-48 flex-col">
          <h2 className="text-headline text-fg">Reserva de emergência</h2>
          <p className="text-caption text-fg-3">
            Guarde alguns meses do seu custo para imprevistos.
          </p>
        </div>
        <Button asChild variant="tonal" size="sm">
          <Link href={RESERVE_HREF}>Criar reserva</Link>
        </Button>
      </Card>
    );
  }
  return (
    <Card className="flex flex-col gap-3">
      {reserve.complete ? (
        <div>
          <h2 className="text-headline text-fg">Reserva completa</h2>
          <p
            className="text-caption text-fg-2"
            data-privacy-value=""
          >{`Você tem ${coveredLabel(reserve.monthsCovered)} cobertos.`}</p>
        </div>
      ) : null}
      <ReserveMeter
        savedCents={reserve.goal.currentCents}
        targetCents={reserve.goal.targetCents}
        months={reserve.goal.reserveMonths}
        monthsCovered={reserve.monthsCovered}
      />
      <Button asChild variant="ghost" size="sm" className="self-start">
        <Link href={RESERVE_HREF}>
          Ver reserva
          <ChevronRight aria-hidden="true" />
        </Link>
      </Button>
    </Card>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <Card className="flex flex-col gap-1">
      <h3 className="text-headline text-fg">{title}</h3>
      <p className="text-body text-fg-2">{text}</p>
    </Card>
  );
}

function Opportunities({ overview }: { overview: SavingsOverview }) {
  const { opportunities, applied, missingMonths, month } = overview;
  const name = monthName(month);
  return (
    <section aria-labelledby="economizar-onde" className="flex flex-col gap-3">
      <h2 id="economizar-onde" className="text-title-3 text-fg">
        Onde dá para economizar
      </h2>
      {missingMonths > 0 ? (
        <Notice
          title="Ainda estamos conhecendo seus gastos"
          text={missingMonthsText(missingMonths)}
        />
      ) : null}
      {missingMonths === 0 &&
      opportunities.length === 0 &&
      applied.length === 0 ? (
        <Notice
          title="Você ficou dentro da sua média"
          text={`Em ${name}, nenhuma categoria passou do seu normal.`}
        />
      ) : null}
      {opportunities.map((item) => (
        <CategoryRow
          key={item.categoryId}
          href={opportunityHref(item.categoryId)}
          icon={item.icon}
          color={item.color}
          name={item.name}
          detail={
            <>
              <Money cents={item.lastCents} variant="caption" tone="neutral" />{" "}
              em {name}. Sua média é{" "}
              <Money
                cents={item.averageCents}
                variant="caption"
                tone="neutral"
              />
              .
            </>
          }
          aside={
            <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-caption font-bold text-on-primary-soft">
              <Money
                cents={item.savingCents}
                variant="caption"
                tone="neutral"
                className="text-inherit"
              />
              /mês
            </span>
          }
          action="Ver o que pesou"
        />
      ))}
      {applied.map((item) => (
        <CategoryRow
          key={item.categoryId}
          href={opportunityHref(item.categoryId)}
          icon={item.icon}
          color={item.color}
          name={item.name}
          detail={
            <>
              Limite aplicado em {monthName(item.month)}:{" "}
              <Money cents={item.limitCents} variant="caption" tone="neutral" />
            </>
          }
          action="Ver ou mudar"
        />
      ))}
    </section>
  );
}

function CategoryRow({
  href,
  icon,
  color,
  name,
  detail,
  aside,
  action,
}: {
  href: string;
  icon: string;
  color: string;
  name: string;
  detail: ReactNode;
  aside?: ReactNode;
  action: string;
}) {
  return (
    <Card className="relative flex flex-col gap-2 transition-colors duration-100 has-[a:active]:bg-surface-2">
      <div className="flex flex-wrap items-center gap-3">
        <CategoryIcon icon={icon} color={color} />
        <div className="flex min-w-0 flex-[1_1_9rem] flex-col">
          <h3 className="text-headline break-words text-fg">{name}</h3>
          <p className="text-caption text-fg-2">{detail}</p>
        </div>
        {aside ? <div className="ml-auto">{aside}</div> : null}
      </div>
      <Link
        href={href}
        className="inline-flex min-h-6 items-center gap-0.5 self-start text-callout font-semibold text-primary outline-0 after:absolute after:inset-0 after:rounded-card focus-visible:after:outline-2 focus-visible:after:outline-focus focus-visible:after:outline-solid"
      >
        {action}
        <span className="sr-only">: {name}</span>
        <ChevronRight aria-hidden="true" className="size-4" />
      </Link>
    </Card>
  );
}
