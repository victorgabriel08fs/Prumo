import { Masked } from "@/components/charts/masked";
import { cn } from "@/lib/utils";
import { coveredNumber, monthsLabel } from "./model";

/**
 * The reserve as one bar with a piece per month to cover: what is saved fills
 * them in order. The bar is decoration; the text above says the same.
 */
export function ReserveMeter({
  savedCents,
  targetCents,
  months,
  monthsCovered,
  label = "Reserva",
  className,
}: {
  savedCents: number;
  targetCents: number;
  months: number;
  monthsCovered: number;
  /** Null hides the line above the bar. */
  label?: string | null;
  className?: string;
}) {
  const filled =
    targetCents > 0 ? Math.min(1, savedCents / targetCents) * months : 0;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label ? (
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-headline text-fg">{label}</span>
          <span className="text-caption text-fg-2">
            <Masked>{coveredNumber(monthsCovered)}</Masked> de{" "}
            {monthsLabel(months)}
          </span>
        </p>
      ) : null}
      <div aria-hidden="true" className="flex gap-1" data-privacy-value="">
        {Array.from({ length: months }, (_, index) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed positions
            key={index}
            className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2"
          >
            <div
              className="h-full bg-primary"
              style={{
                width: `${Math.min(1, Math.max(0, filled - index)) * 100}%`,
              }}
            />
          </div>
        ))}
      </div>
      <div
        aria-hidden="true"
        data-privacy-mask=""
        className="h-2 rounded-full bg-surface-2"
      />
      <div aria-hidden="true" className="flex gap-1 text-micro text-fg-3">
        {Array.from({ length: months }, (_, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed positions
            key={index}
            className="min-w-0 flex-1 truncate text-right"
          >
            {months > 3 ? index + 1 : monthsLabel(index + 1)}
          </span>
        ))}
      </div>
    </div>
  );
}
