"use client";

import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { useBackToClose } from "@/components/ui/use-back-to-close";

/** What is still selected once the list changes: only ids it still shows. */
export function pruneSelection(
  chosen: ReadonlySet<string>,
  available: readonly string[],
): string[] {
  return available.filter((id) => chosen.has(id));
}

/** The selection with `id` in it or out of it. */
export function toggleId(
  chosen: ReadonlySet<string>,
  id: string,
): ReadonlySet<string> {
  const next = new Set(chosen);
  if (!next.delete(id)) next.add(id);
  return next;
}

export type ScheduledSelection = {
  active: boolean;
  /** Selected ids, in the order of the list. */
  ids: string[];
  start: (id?: string) => void;
  toggle: (id: string) => void;
  /** Selects everything, or nothing when everything already is. */
  all: () => void;
  /** Keeps only these selected. */
  keep: (ids: string[]) => void;
  /** Leaves the selection mode. */
  clear: () => void;
};

const NONE: ReadonlySet<string> = new Set();

/**
 * Multiple selection of the "Agendados" (doc 02 §6.4). `available` is what
 * the list has now: an id that leaves it leaves the selection, and the mode
 * ends with the last one. Esc and the back button leave it too.
 */
export function useScheduledSelection(available: string[]): ScheduledSelection {
  const [on, setOn] = useState(false);
  const [chosen, setChosen] = useState(NONE);
  const active = on && available.length > 0;
  const key = available.join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is the content of `available`.
  const ids = useMemo(() => pruneSelection(chosen, available), [chosen, key]);

  function clear() {
    setOn(false);
    setChosen(NONE);
  }

  useEffect(() => {
    if (!on) return;
    const left = key ? key.split(",") : [];
    if (left.length === 0) setOn(false);
    // Gone for good: it does not come back selected if it is listed again.
    setChosen((current) => {
      const next = pruneSelection(current, left);
      return next.length === current.size ? current : new Set(next);
    });
  }, [on, key]);

  useBackToClose(active, clear);

  useEffect(() => {
    if (!active) return;
    function onKeyDown(event: KeyboardEvent) {
      // A sheet or menu above already took this Esc; a text field keeps its own.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLInputElement && target.type !== "checkbox") {
        return;
      }
      setOn(false);
      setChosen(NONE);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);

  return {
    active,
    ids,
    start: (id) => {
      setChosen(id ? new Set([id]) : NONE);
      setOn(true);
    },
    toggle: (id) => setChosen((current) => toggleId(current, id)),
    all: () =>
      setChosen(ids.length === available.length ? NONE : new Set(available)),
    keep: (left) => setChosen(new Set(left)),
    clear,
  };
}

const LONG_PRESS_MS = 400;
/** Moving more than this is a scroll, not a press. */
const PRESS_SLOP_PX = 8;
/** Ignored right after a long press: its release can click the same row. */
const GHOST_CLICK_MS = 600;

type Press = { id: string; x: number; y: number; timer: number };

/**
 * Holding a row for 400 ms calls `onLongPress`. Spread `handlers(id)` on the
 * row's button and check `isGhostClick(id)` in what takes its place.
 */
export function useLongPress(onLongPress: (id: string) => void) {
  const press = useRef<Press | null>(null);
  const fired = useRef<{ id: string; releasedAt: number | null } | null>(null);

  useEffect(() => {
    // The pressed button is gone by now: the release is heard on the window.
    function onRelease() {
      if (press.current) window.clearTimeout(press.current.timer);
      press.current = null;
      if (fired.current?.releasedAt === null) {
        fired.current.releasedAt = performance.now();
      }
    }
    window.addEventListener("pointerup", onRelease);
    window.addEventListener("pointercancel", onRelease);
    return () => {
      onRelease();
      window.removeEventListener("pointerup", onRelease);
      window.removeEventListener("pointercancel", onRelease);
    };
  }, []);

  function cancel() {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  }

  return {
    handlers: (id: string) => ({
      onPointerDown: (event: PointerEvent) => {
        cancel();
        if (event.button !== 0) return;
        press.current = {
          id,
          x: event.clientX,
          y: event.clientY,
          timer: window.setTimeout(() => {
            press.current = null;
            fired.current = { id, releasedAt: null };
            onLongPress(id);
          }, LONG_PRESS_MS),
        };
      },
      onPointerMove: (event: PointerEvent) => {
        const start = press.current;
        if (!start) return;
        const moved = Math.hypot(
          event.clientX - start.x,
          event.clientY - start.y,
        );
        if (moved > PRESS_SLOP_PX) cancel();
      },
      onPointerLeave: cancel,
    }),
    isGhostClick: (id: string) => {
      const last = fired.current;
      if (last?.id !== id) return false;
      return (
        last.releasedAt === null ||
        performance.now() - last.releasedAt < GHOST_CLICK_MS
      );
    },
  };
}
