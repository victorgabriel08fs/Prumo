import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The illustration of a step, in a panel above the content (beside it from lg,
 * with `follow` keeping it in view while a long step scrolls). Decorative:
 * whatever it shows is also in the content. It leaves the screen when the window is very
 * short (a phone with the keyboard open).
 */
export function Stage({
  size,
  follow = false,
  children,
}: {
  size: "hero" | "compact";
  follow?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "@container relative flex flex-col overflow-hidden rounded-sheet bg-surface p-4 shadow-card",
        "lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:min-h-[min(40rem,calc(100dvh-3rem))] lg:p-8",
        follow && "lg:sticky lg:top-6 lg:self-start",
        "max-lg:[@media(max-height:479px)]:hidden",
        size === "hero"
          ? "min-h-[clamp(12.5rem,34svh,17.5rem)] max-lg:flex-1 max-lg:[@media(max-height:699px)]:min-h-[8.75rem]"
          : // With large text the form comes first.
            "min-h-[clamp(7rem,22svh,11rem)] @max-tight:hidden",
      )}
    >
      {children}
    </div>
  );
}
