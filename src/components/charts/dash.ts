import type { CSSProperties } from "react";

/** Ink of a target line: dashed here means "alvo" (doc 02 §6.10, §9.2). */
const TARGET_COLOR = "var(--text-3)";

/** A dashed rule drawn with a gradient: 6px dash, 4px gap at any width. */
export function dashStyle(dash = 6, gap = 4): CSSProperties {
  return {
    backgroundImage: `linear-gradient(to right, ${TARGET_COLOR} 0 ${dash}px, transparent ${dash}px ${dash + gap}px)`,
    backgroundSize: `${dash + gap}px 100%`,
  };
}
