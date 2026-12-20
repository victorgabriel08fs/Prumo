"use client";

import { LayoutGrid, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CategoryIcon } from "@/components/finance/category-icon";
import { Badge } from "@/components/ui/badge";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import {
  SHEET_SEARCH_THRESHOLD,
  SheetSearch,
} from "@/components/ui/sheet-search";
import { categoryLabel, categoryTree } from "@/lib/categories/hierarchy";
import { matchesSearch } from "@/lib/format/search";
import { cn } from "@/lib/utils";
import { ChoiceChip } from "./choice-chip";
import type { QuickAddCategory } from "./types";

/** Chips shown before "Todas" (doc 02 §6.5): in a row, and in the 4x2 grid. */
const ROW_COUNT = 6;
const GRID_COUNT = 7;

type CategoryChipsProps = {
  /** Ordered by use in the last 90 days. */
  categories: QuickAddCategory[];
  selectedId: string | null;
  /** The category "Preencher" put in: badged "sugerida" while selected. */
  suggestedId: string | null;
  onSelect: (id: string | null) => void;
  kindLabel: string;
  /**
   * `row` (default): one line of chips that scrolls sideways, 6 and "Todas".
   * `grid`: 4 columns, 7 categories and "Todas" (the second step of the
   * "Duas etapas" layout).
   */
  variant?: "row" | "grid";
};

/**
 * The most used categories of the type (6 in a row, 7 in a grid), plus
 * "Todas" (a sheet with a 4-column grid and search). A choice outside them
 * shows up front so the selection is always visible; tapping the selected
 * one clears it.
 */
export function CategoryChips({
  categories,
  selectedId,
  suggestedId,
  onSelect,
  kindLabel,
  variant = "row",
}: CategoryChipsProps) {
  const [allOpen, setAllOpen] = useState(false);
  const count = variant === "grid" ? GRID_COUNT : ROW_COUNT;
  const top = categories.slice(0, count);
  const selected = categories.find((category) => category.id === selectedId);
  const chips =
    selected && !top.some((category) => category.id === selected.id)
      ? [selected, ...top.slice(0, count - 1)]
      : top;

  // The chosen chip may sit past the edge of the row: bring it into view.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (variant !== "row" || selectedId === null) return;
    row.current
      ?.querySelector("[data-selected]")
      ?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [variant, selectedId]);

  const all = (
    <CategoryAllButton variant={variant} onClick={() => setAllOpen(true)} />
  );
  const items = chips.map((category) => {
    const isSelected = category.id === selectedId;
    const suggested = isSelected && category.id === suggestedId;
    return variant === "grid" ? (
      <CategoryCell
        key={category.id}
        category={category}
        label={category.name}
        selected={isSelected}
        suggested={suggested}
        onClick={() => onSelect(isSelected ? null : category.id)}
      />
    ) : (
      <ChoiceChip
        key={category.id}
        selected={isSelected}
        aria-pressed={isSelected}
        iconCircle
        icon={
          <CategoryIcon icon={category.icon} color={category.color} size="sm" />
        }
        trailing={
          suggested ? (
            <Badge className="min-w-0 shrink bg-surface text-fg-2">
              <Sparkles aria-hidden="true" />
              <span className="truncate">sugerida</span>
            </Badge>
          ) : null
        }
        onClick={() => onSelect(isSelected ? null : category.id)}
      >
        {category.name}
        {suggested ? (
          // Inline and 0 px wide: an sr-only (absolute) span would get
          // a space before it in the name ("Mercado , sugerida").
          <span className="text-[0px]">,</span>
        ) : null}
      </ChoiceChip>
    );
  });

  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Categoria de {kindLabel}</legend>
      {variant === "grid" ? (
        <div className="grid grid-cols-4 gap-x-0.5 gap-y-1.5">
          {items}
          {all}
        </div>
      ) : (
        <ScrollShadow
          axis="x"
          ref={row}
          frameClassName="-mx-5"
          className="flex snap-x gap-2 scroll-px-5 px-5 pb-1 *:snap-start"
        >
          {items}
          {all}
        </ScrollShadow>
      )}
      <CategorySheet
        open={allOpen}
        onOpenChange={setAllOpen}
        categories={categories}
        selectedId={selectedId}
        onSelect={(id) => {
          onSelect(id);
          setAllOpen(false);
        }}
      />
    </fieldset>
  );
}

function CategoryAllButton({
  variant,
  onClick,
}: {
  variant: "row" | "grid";
  onClick: () => void;
}) {
  if (variant === "grid") {
    return (
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onClick}
        className={CELL_CLASS(false)}
      >
        <span className="inline-flex size-9 items-center justify-center rounded-full bg-surface-2">
          <LayoutGrid aria-hidden="true" className="size-4.5 text-fg-2" />
        </span>
        <span className="line-clamp-1 w-full text-center text-caption font-semibold">
          Todas
        </span>
      </button>
    );
  }
  return (
    <ChoiceChip
      aria-haspopup="dialog"
      icon={<LayoutGrid aria-hidden="true" className="size-4 text-fg-2" />}
      onClick={onClick}
    >
      Todas
    </ChoiceChip>
  );
}

const CELL_CLASS = (selected: boolean) =>
  cn(
    "flex w-full min-w-0 flex-col items-center gap-1.5 rounded-control px-0 pt-2 pb-1.5 transition-colors duration-100",
    selected
      ? "bg-primary-soft text-on-primary-soft shadow-[inset_0_0_0_2px_var(--primary)]"
      : "text-fg hover:bg-surface-2 active:bg-surface-3",
  );

/** A category as an icon over its name: the cell of the grids. */
function CategoryCell({
  category,
  label,
  parent,
  selected,
  suggested = false,
  onClick,
}: {
  category: QuickAddCategory;
  /** The accessible name (a subcategory is read with its parent). */
  label: string;
  parent?: QuickAddCategory;
  selected: boolean;
  suggested?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={suggested ? `${label}, sugerida` : label}
      data-selected={selected ? "" : undefined}
      onClick={onClick}
      className={CELL_CLASS(selected)}
    >
      <span className="relative">
        <CategoryIcon icon={category.icon} color={category.color} size="md" />
        {suggested ? (
          <Sparkles
            aria-hidden="true"
            className="absolute -top-1 -right-1 size-3.5 rounded-full bg-surface p-0.5 text-fg-2"
          />
        ) : null}
      </span>
      {parent ? (
        <span
          aria-hidden="true"
          className="flex min-h-9 w-full flex-col items-center"
        >
          <span className="w-full truncate text-center text-caption text-fg-2">
            {parent.name} ›
          </span>
          <span className="line-clamp-1 w-full text-center text-caption font-semibold wrap-break-word">
            {category.name}
          </span>
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="line-clamp-2 min-h-9 w-full text-center text-caption font-semibold hyphens-auto wrap-break-word"
        >
          {category.name}
        </span>
      )}
    </button>
  );
}

/**
 * Every category in a 4-column grid, each subcategory right after its parent,
 * with a search past a few: the content of the "Todas" sheet, and of the
 * category editor of an entry.
 */
export function CategoryGrid({
  categories,
  selectedId,
  onSelect,
}: {
  categories: QuickAddCategory[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const label = (category: QuickAddCategory) =>
    categoryLabel(category, categories);
  // The person's own order: each subcategory right after its parent.
  const sorted = categoryTree(
    [...categories].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
  );
  const visible = sorted.filter((category) =>
    matchesSearch(label(category), query),
  );
  return (
    <>
      {categories.length > SHEET_SEARCH_THRESHOLD ? (
        <SheetSearch
          label="Buscar categoria"
          value={query}
          onChange={setQuery}
        />
      ) : null}
      {visible.length === 0 ? (
        <p className="py-8 text-center text-body text-fg-2">
          Nenhuma categoria com “{query.trim()}”.
        </p>
      ) : (
        <ul className="grid grid-cols-4 gap-x-0.5 gap-y-2 pb-2">
          {visible.map((category) => (
            <li key={category.id}>
              <CategoryCell
                category={category}
                label={label(category)}
                parent={
                  category.parentId
                    ? categories.find((item) => item.id === category.parentId)
                    : undefined
                }
                selected={category.id === selectedId}
                onClick={() => onSelect(category.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function CategorySheet({
  open,
  onOpenChange,
  categories,
  selectedId,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: QuickAddCategory[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Categorias" bodyClassName="pt-0">
        <CategoryGrid
          categories={categories}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      </SheetContent>
    </Sheet>
  );
}
