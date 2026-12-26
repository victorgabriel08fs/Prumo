import { CalendarRange, TrendingUp, Zap } from "lucide-react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { BrandMark } from "@/components/brand/brand-mark";
import { CategoryIcon } from "@/components/finance/category-icon";
import { Money } from "@/components/money/money";
import { cn } from "@/lib/utils";

/**
 * The brand hanging from its thread over three example cards (made-up values,
 * said so under them).
 */
export function WelcomeStage() {
  return (
    <div className="-mt-4 flex w-full flex-1 flex-col items-center gap-5 lg:-mt-8 lg:gap-20 lg:pb-10">
      <div className="onb-drop flex min-h-27 w-full flex-1 flex-col items-center lg:min-h-64">
        <span className="relative z-1 min-h-7 w-0.5 flex-1 bg-primary before:absolute before:bottom-full before:left-0 before:h-10 before:w-full before:bg-primary" />
        <span className="relative flex">
          <span className="absolute top-1/2 left-1/2 size-32 -translate-1/2 rounded-full bg-primary-soft max-lg:[@media(max-height:699px)]:size-28 lg:size-44" />
          <BrandMark className="relative size-20 lg:size-24" />
        </span>
      </div>
      <div className="relative flex w-full max-w-[22rem] flex-col gap-2 lg:max-w-[24rem] lg:gap-3 @max-tight:hidden max-lg:[@media(max-height:699px)]:hidden">
        <div className="grid grid-cols-2 gap-2">
          <ExampleCard index={0}>
            <p className="text-caption text-fg-3">Saldo</p>
            <Money cents={423_015} variant="title" tone="neutral" />
          </ExampleCard>
          <ExampleCard index={1}>
            <p className="flex items-center gap-2 text-caption text-fg-3">
              <CategoryIcon
                icon="shopping-cart"
                color="cat-3"
                size="sm"
                className="size-5 [&_svg]:size-3"
              />
              Mercado
            </p>
            <Money cents={-6_450} variant="title" tone="neutral" />
          </ExampleCard>
          <ExampleCard index={2} className="col-span-2">
            <p className="flex justify-between gap-2 text-caption">
              <span className="min-w-0 text-fg-2">Reserva de emergência</span>
              <span className="tabular-nums text-fg-3">62%</span>
            </p>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-3">
              <span className="block h-full w-[62%] rounded-full bg-primary" />
            </span>
          </ExampleCard>
        </div>
        <p className="text-center text-caption text-fg-3">Valores de exemplo</p>
      </div>
    </div>
  );
}

function ExampleCard({
  index,
  className,
  children,
}: {
  index: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "onb-card @container min-w-0 rounded-card border bg-surface-2 p-3",
        className,
      )}
      style={{ "--i": index } as CSSProperties}
    >
      {children}
    </div>
  );
}

export function WelcomeContent({
  firstName,
  titleRef,
}: {
  firstName: string;
  titleRef: Ref<HTMLHeadingElement>;
}) {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <p className="text-callout font-semibold text-fg-2">Olá, {firstName}</p>
        <h1
          ref={titleRef}
          tabIndex={-1}
          className="text-display text-[length:min(2.5rem,12vw)] leading-[1.1] max-lg:[@media(max-height:699px)]:text-title-1 text-fg text-balance outline-none"
        >
          Seu dinheiro, claro como deveria ser
        </h1>
      </div>
      <ul className="flex flex-col gap-3.5 max-lg:[@media(max-height:699px)]:gap-2.5">
        <Benefit
          icon={<Zap />}
          title="Registre um gasto em segundos"
          text="Valor, categoria e pronto. O resto o app completa."
        />
        <Benefit
          icon={<CalendarRange />}
          title="Veja o mês inteiro numa tela"
          text="Quanto entrou, quanto saiu e o que ainda vai vencer."
        />
        <Benefit
          icon={<TrendingUp />}
          title="Planeje e veja o dinheiro render"
          text="Orçamentos, metas e simulador com CDI, IPCA e IR."
        />
      </ul>
    </>
  );
}

function Benefit({
  icon,
  title,
  text,
}: {
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-on-primary-soft [&_svg]:size-5"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-body font-semibold text-fg">{title}</span>
        <span className="text-callout text-fg-2">{text}</span>
      </span>
    </li>
  );
}
