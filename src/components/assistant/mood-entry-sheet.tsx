"use client";

import { ChevronRight, Trash2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { type FormEvent, useEffect, useId } from "react";
import { toast } from "sonner";
import { Money } from "@/components/money/money";
import { Button } from "@/components/ui/button";
import { SheetContent } from "@/components/ui/sheet";
import { toastWithUndo } from "@/components/ui/toast";
import { deleteMoodAction, saveMoodAction } from "@/server/actions/assistant";
import type { MoodEntry } from "@/server/domain/mood";
import type { DayMoney } from "@/server/domain/reports";
import {
  MOOD_NETWORK_ERROR,
  MoodFields,
  moodErrorOf,
  useMoodDraft,
} from "./mood-form";

/**
 * "Humor de {dia}": pick, note, save; with the day's money, "Neste dia" and
 * "Ver lançamentos do dia"; with an entry, "Apagar registro".
 */
export function MoodEntrySheet({
  day,
  dayLabel,
  entry,
  onDone,
  onSaved,
  money,
  statementHref,
  onOpenStatement,
}: {
  day: string;
  /** "Hoje", "Ontem" or "ter, 1/dez". */
  dayLabel: string;
  entry: MoodEntry | null;
  onDone: () => void;
  /** After a save or an undone delete: the list highlights the day. */
  onSaved?: (day: string) => void;
  /** Variable, recurring and income of the day ("Neste dia"). */
  money?: DayMoney;
  /** The Extrato of the day. */
  statementHref?: string;
  /**
   * Closes the sheet and opens `statementHref` once its history entry is
   * gone (so Back in the Extrato lands on Humor, not on the sheet).
   */
  onOpenStatement?: (href: string) => void;
}) {
  const dayTitleId = useId();
  const formId = useId();
  const draft = useMoodDraft(entry);
  // An earlier toast would cover the sheet's actions.
  useEffect(() => {
    toast.dismiss();
  }, []);

  const save = useAction(saveMoodAction, {
    onSuccess: () => {
      toast("Humor salvo.");
      onSaved?.(day);
      onDone();
    },
    onError: ({ error }) => {
      const failure = moodErrorOf(error);
      if (failure.field) draft.setError(failure.field);
      else toast(failure.toast);
    },
  });
  const remove = useAction(deleteMoodAction, {
    onError: ({ error }) => toast(error.serverError ?? MOOD_NETWORK_ERROR),
  });
  const undo = useAction(saveMoodAction, {
    onSuccess: () => onSaved?.(day),
    onError: ({ error }) => toast(error.serverError ?? MOOD_NETWORK_ERROR),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.level === null) return;
    if (draft.unchanged) {
      onDone();
      return;
    }
    save.execute({ day, level: draft.level, note: draft.note });
  }

  async function deleteEntry() {
    const result = await remove.executeAsync({ day });
    if (result?.serverError || result?.validationErrors) return;
    onDone();
    const deleted = result?.data;
    if (!deleted) return;
    toastWithUndo("Registro apagado.", () =>
      undo.execute({
        day: deleted.day,
        level: deleted.level,
        note: deleted.note ?? undefined,
      }),
    );
  }

  const lower = dayLabel === "Hoje" || dayLabel === "Ontem";
  return (
    <SheetContent
      flowFooter
      title={`Humor de ${lower ? dayLabel.toLowerCase() : dayLabel}`}
      footer={
        <Button
          type="submit"
          form={formId}
          size="lg"
          className="w-full"
          disabled={draft.level === null}
          loading={save.isPending}
        >
          Salvar
        </Button>
      }
    >
      <form
        id={formId}
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4 pb-2"
      >
        <MoodFields question="Como você estava?" questionAs="p" draft={draft} />
      </form>
      {money && statementHref ? (
        <section
          aria-labelledby={dayTitleId}
          className="mt-4 flex flex-col gap-2 border-t border-border pt-4"
        >
          <h3 id={dayTitleId} className="text-caption font-semibold text-fg-3">
            Neste dia
          </h3>
          <dl className="flex flex-col gap-1.5 text-callout">
            <DayAmount label="Gasto variável" cents={money.variableCents} />
            <DayAmount
              label="Recorrentes e parcelas"
              cents={money.recurringCents}
            />
            <DayAmount label="Receitas" cents={money.incomeCents} />
          </dl>
          <p className="text-caption text-fg-3">
            Gasto variável é o que não é recorrente nem parcelado.
          </p>
          <a
            href={statementHref}
            onClick={(event) => {
              if (
                !onOpenStatement ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              ) {
                return;
              }
              event.preventDefault();
              onOpenStatement(statementHref);
            }}
            className="-ml-1 inline-flex min-h-11 items-center gap-0.5 self-start rounded-full px-1 text-callout font-semibold text-primary"
          >
            Ver lançamentos do dia
            <ChevronRight aria-hidden="true" className="size-4" />
          </a>
        </section>
      ) : null}
      {entry ? (
        <div className="mt-4 border-t border-border pt-4 pb-2">
          <Button
            variant="ghost"
            size="lg"
            className="w-full justify-start text-danger hover:bg-danger-soft/60 active:bg-danger-soft"
            loading={remove.isPending}
            onClick={() => void deleteEntry()}
          >
            <Trash2 aria-hidden="true" />
            Apagar registro
          </Button>
        </div>
      ) : null}
    </SheetContent>
  );
}

function DayAmount({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <dt className="text-fg-2">{label}</dt>
      <dd className="text-fg">
        {cents > 0 ? (
          <Money cents={cents} variant="callout" tone="neutral" sign="never" />
        ) : (
          <>
            <span aria-hidden="true">—</span>
            <span className="sr-only">nada</span>
          </>
        )}
      </dd>
    </div>
  );
}
