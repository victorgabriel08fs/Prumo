import { Check, Plus } from "lucide-react";
import type { Ref } from "react";
import { CategoryIcon } from "@/components/finance/category-icon";
import { cn } from "@/lib/utils";
import { categoryCountLabel } from "./model";
import { Hung } from "./plumb-line";
import { StepTitle } from "./step-title";

export type OnboardingCategory = {
  id: string;
  name: string;
  kind: "expense" | "income";
  icon: string;
  color: string;
};

/** How many icons the stage shows before "+N". */
const STAGE_ICONS = 8;

/** A live count of what stays on, with the first icons. */
export function CategoriesStage({
  categories,
  off,
}: {
  categories: OnboardingCategory[];
  off: ReadonlySet<string>;
}) {
  // Same order as the grid below: expenses first.
  const on = [
    ...categories.filter((item) => item.kind === "expense"),
    ...categories.filter((item) => item.kind === "income"),
  ].filter((item) => !off.has(item.id));
  const rest = on.length - STAGE_ICONS;
  return (
    <Hung>
      <p className="text-center text-title-2 text-fg tabular-nums lg:pt-3 lg:text-title-1">
        {categories.length === 0
          ? "Nenhuma categoria ativa"
          : categoryCountLabel(on.length, categories.length)}
      </p>
      {on.length > 0 ? (
        <div className="mt-3 flex max-w-[22rem] flex-wrap items-center justify-center gap-1 @[22rem]:gap-2 lg:mt-5 lg:max-w-none lg:gap-1.5 xl:gap-3">
          {on.slice(0, STAGE_ICONS).map((item) => (
            <CategoryIcon
              key={item.id}
              icon={item.icon}
              color={item.color}
              size="sm"
              className="@[22rem]:max-lg:size-8 lg:size-10 lg:[&_svg]:size-5"
            />
          ))}
          {rest > 0 ? (
            <span className="flex size-7 items-center justify-center rounded-full bg-surface-2 text-caption @[22rem]:max-lg:size-8 lg:size-10 font-bold text-fg-2 tabular-nums">
              +{rest}
            </span>
          ) : null}
        </div>
      ) : null}
    </Hung>
  );
}

export function CategoriesContent({
  categories,
  off,
  onToggle,
  titleRef,
}: {
  categories: OnboardingCategory[];
  off: ReadonlySet<string>;
  onToggle: (id: string) => void;
  titleRef: Ref<HTMLHeadingElement>;
}) {
  const noneOn =
    categories.length > 0 && categories.every((item) => off.has(item.id));
  return (
    <>
      <StepTitle
        titleRef={titleRef}
        title="Categorias"
        text="Já deixamos estas prontas. Toque para desligar as que não servem — dá para criar e editar depois."
      />
      <CategoryGroup
        title="Despesas"
        items={categories.filter((item) => item.kind === "expense")}
        off={off}
        onToggle={onToggle}
      />
      <CategoryGroup
        title="Receitas"
        items={categories.filter((item) => item.kind === "income")}
        off={off}
        onToggle={onToggle}
      />
      {noneOn ? (
        <p className="text-callout text-fg-2">
          Nenhuma ligada. Você pode criar categorias depois, em Ajustes.
        </p>
      ) : null}
    </>
  );
}

function CategoryGroup({
  title,
  items,
  off,
  onToggle,
}: {
  title: string;
  items: OnboardingCategory[];
  off: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className="mb-3 text-overline text-fg-3 uppercase">
        {title}
      </legend>
      <ul className="grid grid-cols-fit gap-2.5 lg:grid-cols-2">
        {items.map((item) => {
          const on = !off.has(item.id);
          return (
            <li key={item.id} className="flex">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onToggle(item.id)}
                className={cn(
                  "relative flex min-h-13 w-full items-center gap-2.5 rounded-control border px-2.5 py-2 text-left transition-[background-color,border-color,scale] duration-100 ease-standard active:scale-97",
                  on
                    ? "border-border bg-surface shadow-card"
                    : "border-dashed border-border-strong bg-transparent",
                )}
              >
                <CategoryIcon
                  icon={item.icon}
                  color={on ? item.color : "neutral"}
                  size="sm"
                  className="@max-tight:hidden"
                />
                <span
                  className={cn(
                    "line-clamp-2 min-w-0 flex-1 text-callout leading-tight font-semibold",
                    on ? "text-fg" : "text-fg-3",
                  )}
                >
                  {item.name}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute -top-1.5 -right-1 flex size-5 items-center justify-center rounded-full ring-2 ring-bg",
                    on
                      ? "bg-primary text-on-primary"
                      : "border border-border-strong bg-bg text-fg-3",
                  )}
                >
                  {on ? (
                    <Check className="size-3.5" strokeWidth={3} />
                  ) : (
                    <Plus className="size-3.5" strokeWidth={2.5} />
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
