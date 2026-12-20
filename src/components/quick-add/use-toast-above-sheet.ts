"use client";

import { useEffect } from "react";

/**
 * While the phone sheet is open the toasts ("Despesa salva") sit above its
 * footer instead of over the keypad and the save button (the default offset is
 * for the tab bar). `key` re-reads the footer when the sheet swaps its content.
 */
export function useToastAboveSheet(active: boolean, key: unknown) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` only re-runs it, to read the new footer
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    let observer: ResizeObserver | undefined;
    // The footer mounts a frame after the sheet opens.
    const frame = requestAnimationFrame(() => {
      const footer = document.querySelector<HTMLElement>(
        '[data-slot="sheet-footer"]',
      );
      if (!footer) return;
      const apply = () =>
        root.style.setProperty(
          "--toast-offset-bottom",
          `calc(${footer.offsetHeight}px + 0.75rem)`,
        );
      apply();
      observer = new ResizeObserver(apply);
      observer.observe(footer);
    });
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      root.style.removeProperty("--toast-offset-bottom");
    };
  }, [active, key]);
}
