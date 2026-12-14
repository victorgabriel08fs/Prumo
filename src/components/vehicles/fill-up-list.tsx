import { Fuel } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { SectionHeader } from "@/components/app/section-header";
import { DayHeader } from "@/components/finance/day-header";
import { Money } from "@/components/money/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { dayHeaderLabel } from "@/lib/format/date";
import { formatKmPerLiter } from "@/lib/format/fuel";
import { type FillUpItem, fillUpLine } from "./model";

/**
 * "Abastecimentos" (doc 02 §6.21): by day, newest first; the km/l shows on
 * the full tank that closes a stretch. A tap opens the fill-up to edit.
 */
export function FillUpList({
  items,
  todayIso,
  onEdit,
  onAdd,
}: {
  items: FillUpItem[];
  todayIso: string;
  onEdit: (item: FillUpItem) => void;
  onAdd: () => void;
}) {
  const days: { date: string; items: FillUpItem[] }[] = [];
  for (const item of items) {
    const last = days.at(-1);
    if (last?.date === item.occurredOn) last.items.push(item);
    else days.push({ date: item.occurredOn, items: [item] });
  }

  return (
    <section aria-labelledby="veiculo-abastecimentos">
      <SectionHeader id="veiculo-abastecimentos" title="Abastecimentos" />
      {items.length === 0 ? (
        <EmptyState
          icon={<Fuel />}
          title="Nenhum abastecimento ainda"
          description="Registre o próximo ao abastecer. Encha o tanque para começar a medir o consumo."
          action={<Button onClick={onAdd}>Registrar abastecimento</Button>}
        />
      ) : (
        <div className="flex flex-col gap-2">
          {days.map((day) => (
            <div key={day.date} className="flex flex-col gap-1">
              <DayHeader label={dayHeaderLabel(day.date, todayIso)} />
              <ul className="@container overflow-hidden rounded-2xl bg-surface shadow-card [&>li+li]:border-t [&>li+li]:border-border">
                {day.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onEdit(item)}
                      className="flex min-h-16 w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left -outline-offset-2 transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2"
                    >
                      <span className="flex min-w-0 flex-[1_1_12rem] flex-col gap-1">
                        <span className="text-body text-fg tabular-nums">
                          {fillUpLine(item)}
                        </span>
                        <span className="flex flex-wrap gap-1">
                          <Badge tone={item.fullTank ? "primary" : "neutral"}>
                            {item.fullTank ? "Tanque cheio" : "Parcial"}
                          </Badge>
                          {item.transaction ? (
                            <Badge tone="neutral">No extrato</Badge>
                          ) : null}
                        </span>
                      </span>
                      <span className="ml-auto flex shrink-0 flex-col items-end">
                        <Money
                          cents={-item.totalCents}
                          variant="callout"
                          tone="neutral"
                        />
                        {item.closesKmPerLiter !== null ? (
                          <span className="text-caption text-fg-3 tabular-nums">
                            {formatKmPerLiter(item.closesKmPerLiter)}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
