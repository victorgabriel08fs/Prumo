import { Button } from "@/components/ui/button";
import type { BatchPaidResult } from "@/server/domain/transactions";

/**
 * The actions on the selected "Agendados" (doc 02 §6.4), above the tab bar
 * while the section is on screen.
 */
export function SelectionBar({
  count,
  allSelected,
  paying,
  onToggleAll,
  onCancel,
  onPay,
}: {
  count: number;
  allSelected: boolean;
  paying: boolean;
  onToggleAll: () => void;
  onCancel: () => void;
  onPay: () => void;
}) {
  return (
    <div className="sticky bottom-[calc(var(--tab-bar-h)+env(safe-area-inset-bottom)+0.75rem)] z-10 mt-3 lg:bottom-6">
      <div className="flex flex-col gap-2 rounded-card bg-surface p-3 shadow-dialog sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 px-1 sm:flex-1">
          <p className="text-callout text-fg-2 tabular-nums" aria-live="polite">
            {count === 1 ? "1 selecionado" : `${count} selecionados`}
          </p>
          <Button
            variant="ghost"
            className="px-3"
            disabled={paying}
            onClick={onToggleAll}
          >
            {allSelected ? "Desmarcar todos" : "Marcar todos"}
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            className="flex-1 sm:flex-none"
            disabled={paying}
            onClick={onCancel}
          >
            Cancelar
          </Button>
          <Button
            className="flex-1 sm:flex-none"
            disabled={count === 0}
            loading={paying}
            onClick={onPay}
          >
            Marcar pago
          </Button>
        </div>
      </div>
    </div>
  );
}

const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** What happened with the batch, for the toast. */
export function batchPaidMessage({ paid, skipped }: BatchPaidResult): string {
  const [first] = skipped;
  if (!first) {
    return paid.length === 1
      ? "Marcado como pago"
      : `${paid.length} lançamentos marcados como pagos`;
  }
  const left =
    skipped.length === 1
      ? `${first.description} ficou pendente: já existe um lançamento desta conta em ${dayMonth(first.date)}.`
      : `${skipped.length} ficaram pendentes: já existe um lançamento da mesma conta nessa data.`;
  if (paid.length === 0) return left;
  return `${paid.length === 1 ? "1 pago" : `${paid.length} pagos`}. ${left}`;
}
