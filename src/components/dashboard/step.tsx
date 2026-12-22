// The numbered row of the Início's checklists: "Comece por aqui" and
// "Primeiros passos" (doc 02 §6.2, §6.3).
import { Check, ChevronRight, Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Too narrow for text beside the icon (large text on a phone): the text goes
// below. The `li` is the container measured.
export const stepRowClass =
  "flex min-h-16 items-center gap-3 py-2.5 @max-[14rem]:flex-wrap @max-[14rem]:gap-y-1";

export function StepBadge({
  number,
  icon,
  highlight = false,
  disabled = false,
}: {
  number: number;
  icon: ReactNode;
  highlight?: boolean;
  disabled?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative flex size-10 shrink-0 items-center justify-center rounded-full [&_svg]:size-5",
        highlight ? "bg-primary text-on-primary" : "bg-surface-2 text-fg-2",
        disabled && "opacity-60",
      )}
    >
      {icon}
      <span className="absolute -right-1 -bottom-1 flex size-4.5 items-center justify-center rounded-full bg-surface text-micro font-bold text-fg-2 ring-1 ring-border">
        {number}
      </span>
    </span>
  );
}

export function Step({
  number,
  icon,
  title,
  description,
  href,
  highlight = false,
  done = false,
}: {
  number: number;
  icon: ReactNode;
  title: string;
  description?: string;
  /** Without it (and not done) the step is shown as not available yet. */
  href?: string;
  highlight?: boolean;
  /** Already done: a check instead of the link. */
  done?: boolean;
}) {
  const link = done ? undefined : href;
  const locked = !done && !href;
  const content = (
    <>
      <StepBadge
        number={number}
        icon={icon}
        highlight={highlight}
        disabled={locked}
      />
      <span className="flex min-w-0 flex-1 flex-col @max-[14rem]:order-last @max-[14rem]:basis-full">
        <span
          className={cn(
            "text-body font-semibold",
            locked ? "text-fg-3" : done ? "text-fg-2" : "text-fg",
          )}
        >
          {title}
        </span>
        {description ? (
          <span className="text-caption text-fg-3">{description}</span>
        ) : null}
      </span>
      {done ? (
        <>
          <Check
            aria-hidden="true"
            className="size-5 shrink-0 text-income @max-[14rem]:ml-auto"
          />
          <span className="sr-only">feito</span>
        </>
      ) : link ? (
        <ChevronRight
          aria-hidden="true"
          className="size-5 shrink-0 text-fg-3 @max-[14rem]:ml-auto"
        />
      ) : (
        <Lock
          aria-hidden="true"
          className="size-4.5 shrink-0 text-fg-3 @max-[14rem]:ml-auto"
        />
      )}
    </>
  );

  return (
    <li className="@container">
      {link ? (
        <Link
          href={link}
          className={cn(
            stepRowClass,
            "-mx-2 rounded-control px-2 transition-colors duration-100 hover:bg-surface-2/50 active:bg-surface-2",
          )}
        >
          {content}
        </Link>
      ) : (
        <div className={stepRowClass}>{content}</div>
      )}
    </li>
  );
}
