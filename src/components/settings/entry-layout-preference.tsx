"use client";

import { ChevronRight } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import { SectionHeader } from "@/components/app/section-header";
import { cn } from "@/lib/utils";
import { setEntryLayoutAction } from "@/server/actions/preferences";
import type { EntryLayout } from "@/server/db/schema/enums";

const OPTIONS: {
  value: EntryLayout;
  title: string;
  description: string;
}[] = [
  {
    value: "compact",
    title: "Tudo numa tela",
    description:
      "Valor, categoria e Salvar sem rolar. Data, conta e mais opções ficam em botões.",
  },
  {
    value: "steps",
    title: "Duas etapas",
    description:
      "Primeiro o valor no teclado, depois os detalhes com mais espaço.",
  },
];

const SAVED: Record<EntryLayout, string> = {
  compact: "Nova transação em uma tela só.",
  steps: "Nova transação em duas etapas.",
};

/** A tiny phone frame for the sketches. */
function Phone({
  children,
  small = false,
}: {
  children: ReactNode;
  small?: boolean;
}) {
  return (
    <span
      className={cn(
        "flex aspect-[9/16] shrink-0 flex-col gap-1 rounded-[0.625rem] border-2 border-border-strong bg-surface-2 p-1.5",
        small ? "w-12 gap-0.5 p-1" : "w-16",
      )}
    >
      {children}
    </span>
  );
}

function Keys({ rows }: { rows: number }) {
  return (
    <span
      className="grid flex-1 grid-cols-4 gap-0.5"
      style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: rows * 4 }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed decoration
        <span key={index} className="rounded-[2px] bg-surface-3" />
      ))}
    </span>
  );
}

/** A little drawing of the layout, in tokens (decorative). */
function Sketch({ layout }: { layout: EntryLayout }) {
  const line = "h-1 rounded-full bg-border-strong";
  const save = <span className="h-2 shrink-0 rounded-[3px] bg-primary" />;
  return (
    <span
      aria-hidden="true"
      className="flex h-32 w-full items-center justify-center gap-1.5 rounded-control bg-surface-2/60 py-2"
    >
      {layout === "compact" ? (
        <Phone>
          <span className="mx-auto h-1.5 w-2/3 rounded-full bg-fg-3" />
          <span className={cn(line, "w-full")} />
          <span className="flex gap-0.5">
            <span className="h-1.5 flex-1 rounded-full bg-primary-soft ring-1 ring-primary" />
            <span className="h-1.5 flex-1 rounded-full bg-surface-3" />
            <span className="h-1.5 flex-1 rounded-full bg-surface-3" />
          </span>
          <span className="grid grid-cols-4 gap-0.5">
            {Array.from({ length: 4 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed decoration
              <span key={index} className="h-1.5 rounded-[2px] bg-surface-3" />
            ))}
          </span>
          <Keys rows={4} />
          {save}
        </Phone>
      ) : (
        <>
          <Phone small>
            <span className="mx-auto mt-1 h-1.5 w-2/3 rounded-full bg-fg-3" />
            <span className="flex-1" />
            <Keys rows={4} />
            {save}
          </Phone>
          <ChevronRight className="size-3.5 shrink-0 text-fg-3" />
          <Phone small>
            <span className={cn(line, "w-full bg-fg-3")} />
            <span className={cn(line, "w-full")} />
            <span className="grid h-3.5 shrink-0 grid-cols-4 gap-0.5">
              {Array.from({ length: 8 }, (_, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed decoration
                <span key={index} className="rounded-[2px] bg-surface-3" />
              ))}
            </span>
            <span className={cn(line, "w-full")} />
            <span className={cn(line, "w-full")} />
            <span className={cn(line, "w-2/3")} />
            <span className="flex-1" />
            {save}
          </Phone>
        </>
      )}
    </span>
  );
}

/**
 * Ajustes › Preferências › Nova transação (doc 02 §6.14): "Tudo numa tela" or
 * "Duas etapas". Saved on the account; the choice shows at once and goes back
 * with a way to try again if saving fails.
 */
export function EntryLayoutPreference({ initial }: { initial: EntryLayout }) {
  const [layout, setLayout] = useState<EntryLayout>(initial);
  const labelId = useId();
  const helpId = useId();
  const radioName = useId();

  const save = useAction(setEntryLayoutAction, {
    onSuccess: ({ input }) => toast(SAVED[input.layout]),
    onError: ({ input }) => {
      setLayout((current) => (current === input.layout ? initial : current));
      toast.error("Não foi possível salvar. Tente de novo.", {
        action: {
          label: "Tentar de novo",
          onClick: () => choose(input.layout),
        },
      });
    },
  });

  function choose(next: EntryLayout) {
    if (next === layout && !save.isPending) return;
    setLayout(next);
    save.execute({ layout: next });
  }

  return (
    <section aria-labelledby={labelId} data-tip="nova-transacao-layout">
      <SectionHeader id={labelId} title="Nova transação" />
      <div className="@container flex flex-col gap-3 rounded-2xl bg-surface p-4 shadow-card">
        <div
          role="radiogroup"
          aria-label="Layout da Nova transação"
          aria-describedby={helpId}
          className="grid grid-cols-2 gap-3 @max-tight:grid-cols-1"
        >
          {OPTIONS.map((option) => (
            <label
              key={option.value}
              className="group relative flex cursor-pointer flex-col gap-2 rounded-card border border-border bg-surface p-3 text-left transition-[background-color,border-color] duration-100 hover:bg-surface-2 has-checked:border-primary has-checked:bg-primary-soft has-checked:shadow-[inset_0_0_0_1px_var(--primary)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
            >
              <input
                type="radio"
                name={radioName}
                value={option.value}
                checked={layout === option.value}
                onChange={() => choose(option.value)}
                className="sr-only"
              />
              <Sketch layout={option.value} />
              <span className="absolute top-2 right-2 flex size-5 items-center justify-center rounded-full border-2 border-border-strong bg-surface group-has-checked:border-primary">
                <span className="size-2.5 scale-0 rounded-full bg-primary group-has-checked:scale-100" />
              </span>
              <span className="text-body font-semibold text-fg">
                {option.title}
              </span>
              <span className="text-caption text-fg-2">
                {option.description}
              </span>
            </label>
          ))}
        </div>
        <p id={helpId} className="text-caption text-fg-3">
          Vale no celular e em todos os seus aparelhos. No computador, a Nova
          transação é sempre uma tela só.
        </p>
      </div>
    </section>
  );
}
