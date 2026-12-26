import type { ReactNode } from "react";
import { PLUMB_WEIGHT_PATH } from "@/components/brand/wordmark";
import { cn } from "@/lib/utils";

/** The diamond weight of the wordmark, hanging from its top point. */
export function PlumbWeight({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="-10 -1.5 20 25"
      width={32}
      height={40}
      className={cn("shrink-0", className)}
    >
      <path
        d={PLUMB_WEIGHT_PATH}
        className="fill-primary stroke-primary"
        strokeWidth={3}
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The whole thread, from the top of the stage to the weight at rest: the line
 * grows and the weight drops with it, overshoots a little and settles.
 */
export function Thread() {
  return (
    <div className="absolute top-0 bottom-[40px] left-1/2 w-[32px] -translate-x-1/2">
      <span className="onb-line absolute top-0 bottom-[36px] left-[15px] w-0.5 origin-top bg-primary" />
      <div className="onb-weight absolute inset-0 flex items-end">
        <PlumbWeight />
      </div>
    </div>
  );
}

/**
 * A step's illustration, centred; from lg, where the stage is tall, it hangs
 * from a thread that comes down from the top of it.
 */
export function Hung({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full flex-1 flex-col items-center justify-center lg:-mt-8">
      <span className="onb-line hidden w-0.5 flex-1 origin-top bg-primary lg:block" />
      {children}
      <span className="hidden flex-1 lg:block" />
    </div>
  );
}
