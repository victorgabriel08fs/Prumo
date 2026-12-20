"use client";

import { useAction } from "next-safe-action/hooks";
import { useId, useState } from "react";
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

/** A little drawing of the layout, in tokens (decorative). */
function Sketch({ layout }: { layout: EntryLayout }) {
  const bar = "rounded-full bg-border-strong";
  return (
    <span
      aria-hidden="true"
      className="flex h-16 w-full flex-col gap-1 rounded-control bg-surface-2 p-2"
    >
      {layout === "compact" ? (
        <>
          <span className={cn(bar, "mx-auto h-2 w-1/2 bg-fg-3")} />
          <span className={cn(bar, "h-1.5 w-full")} />
          <span className="flex gap-1">
            <span className={cn(bar, "h-3 flex-1 bg-primary-soft")} />
            <span className={cn(bar, "h-3 flex-1")} />
            <span className={cn(bar, "h-3 flex-1")} />
          </span>
          <span className="grid flex-1 grid-cols-4 gap-0.5">
            {Array.from({ length: 8 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed decoration
              <span key={index} className="rounded-[2px] bg-surface-3" />
            ))}
          </span>
        </>
      ) : (
        <span className="flex flex-1 items-center gap-1.5">
          <span className="flex h-full flex-1 flex-col gap-1">
            <span className={cn(bar, "mx-auto h-2 w-2/3 bg-fg-3")} />
            <span className="grid flex-1 grid-cols-4 gap-0.5">
              {Array.from({ length: 8 }, (_, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed decoration
                <span key={index} className="rounded-[2px] bg-surface-3" />
              ))}
            </span>
          </span>
          <span className="text-fg-3">›</span>
          <span className="flex h-full flex-1 flex-col gap-1">
            <span className={cn(bar, "h-1.5 w-full")} />
            <span className={cn(bar, "h-3 w-full bg-primary-soft")} />
            <span className={cn(bar, "h-1.5 w-full")} />
            <span className={cn(bar, "h-1.5 w-2/3")} />
          </span>
        </span>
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
      <div className="flex flex-col gap-3 rounded-2xl bg-surface p-4 shadow-card">
        <div
          role="radiogroup"
          aria-label="Layout da Nova transação"
          aria-describedby={helpId}
          className="grid grid-cols-1 gap-3 min-[26rem]:grid-cols-2"
        >
          {OPTIONS.map((option) => (
            <label
              key={option.value}
              className="flex cursor-pointer flex-col gap-2 rounded-card border border-border bg-surface p-3 text-left transition-[background-color,border-color] duration-100 hover:bg-surface-2 has-checked:border-primary has-checked:bg-primary-soft has-checked:shadow-[inset_0_0_0_1px_var(--primary)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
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
