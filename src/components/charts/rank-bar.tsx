import { cn } from "@/lib/utils";

type RankBarProps = {
  value: number;
  /** The value that fills the track. */
  max: number;
  /** The folded "Outras N" row: a paler bar. */
  muted?: boolean;
  className?: string;
};

/** The track of a ranked row (doc 02 §9.1): one hue, never below 1,5%. */
export function RankBar({
  value,
  max,
  muted = false,
  className,
}: RankBarProps) {
  const width = max > 0 ? Math.max(1.5, (value / max) * 100) : 0;
  return (
    <span aria-hidden="true" className={cn("block h-2 flex-1", className)}>
      <span
        className={cn(
          "block h-full rounded-r-[4px]",
          muted ? "bg-border-strong/40" : "bg-primary",
        )}
        style={{ width: `${width}%` }}
      />
    </span>
  );
}
