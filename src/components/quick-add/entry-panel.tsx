"use client";

import { ChevronUp, Grid3x3 } from "lucide-react";
import { type ReactNode, type Ref, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { ScrollShadow } from "@/components/ui/scroll-shadow";

/**
 * What takes the keypad's place in the "Tudo numa tela" layout (Data, Mais
 * opções): same region, a title, a button back to the keypad, and the content
 * scrolling under soft edges when it does not fit. Opening moves the focus to
 * the title; the physical keyboard keeps typing the amount.
 */
export function EntryPanel({
  id,
  title,
  onClose,
  children,
  ref,
}: {
  id: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      ref={ref}
      id={id}
      aria-labelledby={`${id}-title`}
      className="flex min-h-0 flex-1 flex-col gap-2"
    >
      <div className="flex shrink-0 items-center justify-between gap-2">
        <h3
          id={`${id}-title`}
          ref={heading}
          tabIndex={-1}
          className="text-callout font-bold text-fg outline-none"
        >
          {title}
        </h3>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <Grid3x3 aria-hidden="true" className="size-4 pointer-fine:hidden" />
          <ChevronUp
            aria-hidden="true"
            className="hidden size-4 pointer-fine:block"
          />
          <span className="pointer-fine:hidden">Teclado</span>
          <span className="hidden pointer-fine:inline">Recolher</span>
        </Button>
      </div>
      <ScrollShadow className="pb-1" frameClassName="flex-1">
        {children}
      </ScrollShadow>
    </section>
  );
}
