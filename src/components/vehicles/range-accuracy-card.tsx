import { ArrowLeftRight, Gauge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { RangeView } from "./model";

/**
 * "Precisão da autonomia" (doc 02 §6.21): how far the dashboard's range was
 * from what a full tank gave. Neutral text: being off is information, not a
 * fault of the person.
 */
export function RangeAccuracyCard({
  range,
  lastReadingLine,
  onEditVehicle,
  onCompare,
}: {
  range: RangeView;
  /** "Última leitura: …", once one was saved in "Comparar autonomia". */
  lastReadingLine: string | null;
  onEditVehicle: () => void;
  onCompare: () => void;
}) {
  return (
    <Card className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-headline text-fg">
        <Gauge aria-hidden="true" className="size-5 text-fg-2" />
        Precisão da autonomia
      </h2>
      {range.kind === "readings" ? (
        <>
          <p className="text-body text-fg">{range.sentence}</p>
          <p className="text-caption text-fg-3">{range.detail}</p>
        </>
      ) : range.kind === "no_tank" ? (
        <>
          <p className="text-body text-fg-2">
            Informe a capacidade do tanque para comparar com a autonomia do
            painel.
          </p>
          <div>
            <Button variant="tonal" size="sm" onClick={onEditVehicle}>
              Editar veículo
            </Button>
          </div>
        </>
      ) : (
        <p className="text-body text-fg-2">
          Ao encher o tanque, anote a autonomia que o painel mostra. A gente
          compara com o que o carro rodou.
        </p>
      )}
      {lastReadingLine ? (
        <p className="text-caption text-fg-3 tabular-nums">{lastReadingLine}</p>
      ) : null}
      <div>
        <Button variant="secondary" size="sm" onClick={onCompare}>
          <ArrowLeftRight aria-hidden="true" />
          Comparar agora
        </Button>
      </div>
    </Card>
  );
}
