import { StatTile } from "@/components/app/stat-tile";
import { Money } from "@/components/money/money";
import { formatKmPerLiter, formatPricePerLiter } from "@/lib/format/fuel";
import { FUEL_LABEL } from "@/lib/vehicles/rules";
import type { VehicleView } from "./model";

/** A figure with its unit small and in --text-2, like Money's "R$" and cents. */
function Figure({ text }: { text: string }) {
  const match = /^(R\$)?[\s\u00a0]*([\d.,]+)(.*)$/.exec(text);
  if (!match) return <>{text}</>;
  const [, prefix, number, suffix] = match;
  const unit = "text-[0.55em] font-semibold text-fg-2";
  return (
    <span className="whitespace-nowrap">
      {prefix ? <span className={`${unit} mr-[0.2em]`}>{prefix}</span> : null}
      {number}
      {suffix ? <span className={unit}>{suffix}</span> : null}
    </span>
  );
}

/**
 * "Consumo" of a vehicle (doc 02 §6.21): four stat tiles (average km/l, cost
 * per km, the month's spending, average price) and, for a flex car, the
 * average on each fuel.
 */
export function ConsumptionCard({ view }: { view: VehicleView }) {
  const measured = view.kmPerLiter !== null;
  const perFuel = view.perFuel
    .filter((entry) => entry.kmPerLiter !== null)
    .map(
      (entry) =>
        `${FUEL_LABEL[entry.fuel]} ${formatKmPerLiter(entry.kmPerLiter ?? 0)}`,
    );
  return (
    <section aria-labelledby="veiculo-consumo" className="flex flex-col gap-3">
      <h2 id="veiculo-consumo" className="text-overline uppercase text-fg-3">
        Consumo
      </h2>
      <div className="grid grid-cols-fit gap-3 *:wrap-break-word">
        <StatTile
          label="Consumo médio"
          value={
            measured ? (
              <Figure text={formatKmPerLiter(view.kmPerLiter ?? 0)} />
            ) : (
              "—"
            )
          }
          support={
            view.lastSegmentKmPerLiter !== null
              ? `Último trecho: ${formatKmPerLiter(view.lastSegmentKmPerLiter)}`
              : undefined
          }
        />
        <StatTile
          label="Custo por km"
          value={
            view.costPerKmCents !== null ? (
              <Money
                cents={Math.round(view.costPerKmCents)}
                variant="title"
                tone="neutral"
              />
            ) : (
              "—"
            )
          }
        />
        <StatTile
          label={`Gasto em ${view.monthName}`}
          value={
            <Money
              cents={view.monthSpendCents}
              variant="title"
              tone="neutral"
            />
          }
        />
        <StatTile
          label="Preço médio"
          value={
            view.averagePriceMillis !== null ? (
              <Figure text={formatPricePerLiter(view.averagePriceMillis)} />
            ) : (
              "—"
            )
          }
        />
      </div>
      {perFuel.length > 0 ? (
        <p className="text-callout text-fg-2">{perFuel.join(" · ")}</p>
      ) : null}
      {measured ? null : (
        <p className="text-callout text-fg-2">
          Encha o tanque em dois abastecimentos seguidos para medir o consumo.
        </p>
      )}
    </section>
  );
}
