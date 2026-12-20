"use client";

import {
  type ComponentProps,
  type CSSProperties,
  type Ref,
  useCallback,
  useEffect,
  useState,
} from "react";
import { cn } from "@/lib/utils";

/** Distance (px) from an edge that still counts as "at the edge". */
const EDGE_TOLERANCE = 2;

export type ScrollEdges = { start: boolean; end: boolean };

/**
 * Whether there is more content before (`start`) and after (`end`) what a
 * scroller shows, from its scroll position, visible size and content size.
 */
export function scrollEdges(
  position: number,
  size: number,
  contentSize: number,
): ScrollEdges {
  return {
    start: position > EDGE_TOLERANCE,
    end: position + size < contentSize - EDGE_TOLERANCE,
  };
}

/**
 * Tracks the edges of a scroller: on scroll, and when it or its children
 * change size (content that appears, text zoom, a keyboard).
 */
export function useScrollEdges(
  scroller: HTMLElement | null,
  axis: "x" | "y" = "y",
): ScrollEdges {
  const [edges, setEdges] = useState<ScrollEdges>({
    start: false,
    end: false,
  });
  useEffect(() => {
    if (!scroller) return;
    const measure = () => {
      const next =
        axis === "y"
          ? scrollEdges(
              scroller.scrollTop,
              scroller.clientHeight,
              scroller.scrollHeight,
            )
          : scrollEdges(
              Math.abs(scroller.scrollLeft),
              scroller.clientWidth,
              scroller.scrollWidth,
            );
      setEdges((current) =>
        current.start === next.start && current.end === next.end
          ? current
          : next,
      );
    };
    measure();
    scroller.addEventListener("scroll", measure, { passive: true });
    const resize = new ResizeObserver(measure);
    const watch = () => {
      resize.disconnect();
      resize.observe(scroller);
      for (const child of Array.from(scroller.children)) resize.observe(child);
    };
    watch();
    const mutation = new MutationObserver(() => {
      watch();
      measure();
    });
    mutation.observe(scroller, { childList: true });
    return () => {
      scroller.removeEventListener("scroll", measure);
      resize.disconnect();
      mutation.disconnect();
    };
  }, [scroller, axis]);
  return edges;
}

/**
 * The two soft edges of a vertical scroller: `--surface` fading out, only
 * where there is more to scroll. Put in a `relative` parent that does not
 * scroll itself. `endInset` lifts the bottom one (a sticky footer).
 */
export function ScrollShadowOverlay({
  edges,
  endInset,
}: {
  edges: ScrollEdges;
  endInset?: string;
}) {
  const base =
    "pointer-events-none absolute inset-x-0 z-10 h-7 motion-safe:transition-opacity motion-safe:duration-150";
  return (
    <>
      <div
        aria-hidden="true"
        data-slot="scroll-shadow-start"
        className={cn(
          base,
          "top-0 bg-linear-to-b from-surface via-surface/70 to-transparent",
          edges.start ? "opacity-100" : "opacity-0",
        )}
      />
      <div
        aria-hidden="true"
        data-slot="scroll-shadow-end"
        style={endInset ? ({ bottom: endInset } as CSSProperties) : undefined}
        className={cn(
          base,
          "bottom-0 bg-linear-to-t from-surface via-surface/70 to-transparent",
          edges.end ? "opacity-100" : "opacity-0",
        )}
      />
    </>
  );
}

const MASK_X = (edges: ScrollEdges) =>
  `linear-gradient(to right, ${edges.start ? "transparent, #000 1.25rem" : "#000, #000"}, ${edges.end ? "#000 calc(100% - 1.25rem), transparent" : "#000, #000"})`;

type ScrollShadowProps = Omit<ComponentProps<"div">, "ref"> & {
  axis?: "x" | "y";
  /** False: a plain scroller (for a region that manages its own edges). */
  shadow?: boolean;
  /** Classes of the (non-scrolling) frame that holds the shadows. */
  frameClassName?: string;
  /** Lifts the bottom shadow, e.g. above a footer stuck inside the scroller. */
  endInset?: string;
  ref?: Ref<HTMLDivElement>;
};

/**
 * A scrolling region with shadows on the edges that have more content (doc
 * 02 §5): `className` styles the scroller, `frameClassName` the frame around
 * it. Vertical: `--surface` fades in over the edge; horizontal: the content
 * itself fades (a mask), so it works on any background.
 */
export function ScrollShadow({
  axis = "y",
  shadow = true,
  className,
  frameClassName,
  endInset,
  style,
  children,
  ref,
  ...props
}: ScrollShadowProps) {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const edges = useScrollEdges(scroller, axis);
  const setRef = useCallback(
    (element: HTMLDivElement | null) => {
      setScroller(element);
      if (typeof ref === "function") ref(element);
      else if (ref) ref.current = element;
    },
    [ref],
  );
  const mask = axis === "x" && shadow ? MASK_X(edges) : undefined;
  return (
    <div
      className={cn("relative flex min-h-0 min-w-0 flex-col", frameClassName)}
    >
      <div
        ref={setRef}
        className={cn(
          axis === "y"
            ? "min-h-0 flex-1 overflow-y-auto overscroll-contain"
            : "overflow-x-auto scrollbar-none [&::-webkit-scrollbar]:hidden",
          className,
        )}
        style={
          mask ? { ...style, maskImage: mask, WebkitMaskImage: mask } : style
        }
        {...props}
      >
        {children}
      </div>
      {axis === "y" && shadow ? (
        <ScrollShadowOverlay edges={edges} endInset={endInset} />
      ) : null}
    </div>
  );
}
