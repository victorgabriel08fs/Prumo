"use client";

import { useEffect } from "react";

/**
 * While the phone sheet is open the toasts ("Despesa salva") sit above its
 * footer instead of over the keypad and the save button (the default offset is
 * for the tab bar). `key` re-reads the footer when the sheet swaps its content;
 * the sheet also rebuilds the footer by itself when it starts to scroll whole
 * (the keypad steps aside for the description), and the one left behind reports
 * a last size of zero: the current one is looked up on every change.
 */
export function useToastAboveSheet(active: boolean, key: unknown) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` only re-runs it, to read the new footer
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    let observer: ResizeObserver | undefined;
    let observed: HTMLElement | undefined;
    // The footer mounts a frame after the sheet opens.
    const frame = requestAnimationFrame(() => {
      const place = () => {
        const footer = document.querySelector<HTMLElement>(
          '[data-slot="sheet-footer"]',
        );
        if (!footer) return;
        if (footer !== observed) {
          observer?.disconnect();
          observed = footer;
          observer = new ResizeObserver(place);
          observer.observe(footer);
        }
        root.style.setProperty(
          "--toast-offset-bottom",
          `calc(${footer.offsetHeight}px + 0.75rem)`,
        );
      };
      place();
    });
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      root.style.removeProperty("--toast-offset-bottom");
    };
  }, [active, key]);
}
