import { cn } from "@/lib/utils";

/** The four steps of the onboarding; the current one is a longer dot. */
export function Progress({ step }: { step: number }) {
  return (
    <div
      role="progressbar"
      aria-label="Progresso"
      aria-valuemin={1}
      aria-valuemax={4}
      aria-valuenow={step}
      aria-valuetext={`Passo ${step} de 4`}
      className="flex items-center gap-1.5"
    >
      {[1, 2, 3, 4].map((dot) => (
        <span
          key={dot}
          className={cn(
            "h-1.5 rounded-full transition-[width,background-color] duration-200 ease-standard motion-reduce:transition-none",
            dot === step ? "w-6 bg-primary" : "w-1.5",
            dot < step ? "bg-primary/60" : dot > step ? "bg-border-strong" : "",
          )}
        />
      ))}
    </div>
  );
}
