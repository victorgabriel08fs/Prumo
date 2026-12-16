/**
 * Motion of the Assistente (doc 02 §3.8, §6.21): the owner asked for more
 * weight here than elsewhere, always tied to a gesture or a figure, never a
 * loop. With prefers-reduced-motion nothing moves: colours and opacity
 * crossfade instead (REDUCED_FADE_MS). Only transform and opacity animate,
 * except the check-in's collapse (height, once, after it said thanks).
 */
import { activeHrefOf } from "@/components/app/active-href";

export const EASE_ENTER = [0.05, 0.7, 0.1, 1] as const;
export const EASE_STANDARD = [0.2, 0, 0, 1] as const;
export const EASE_EXIT = [0.3, 0, 0.8, 0.15] as const;

/** The selection spring of doc 02 §3.8 (tab bar, segmented control). */
export const SELECTION_SPRING = {
  type: "spring",
  stiffness: 500,
  damping: 38,
} as const;

/** The picked face's bounce: a little overshoot. */
export const POP_SPRING = {
  type: "spring",
  stiffness: 600,
  damping: 14,
} as const;

/** Tactile press of a mood. */
export const PRESS_SCALE = 0.92;

export const REDUCED_FADE_MS = 120;

/** How long the Início's card says thanks before folding away. */
export const CHECK_IN_THANKS_MS = 1400;
export const CHECK_IN_COLLAPSE_MS = 360;
/** The thanks' ring: one pulse. */
export const CHECK_IN_RING_MS = 700;

/** Bars of "Dinheiro e humor". */
export const BAR_GROW_MS = 700;
export const BAR_STAGGER_MS = 70;

/** Days of the history: fade with an 8px rise, staggered up to the 10th. */
export const LIST_RISE_PX = 8;
export const LIST_ENTER_MS = 240;
export const LIST_STAGGER_MS = 30;
export const LIST_STAGGER_MAX = 10;
/** The highlight of a row just saved (doc 02 §3.8 "Lista"). */
export const ROW_HIGHLIGHT_MS = 1200;

/** Seconds of delay for the nth item of a staggered group. */
export function staggerDelay(index: number, stepMs: number, max: number) {
  return (Math.min(index, max) * stepMs) / 1000;
}

/** Marking a habit: the disc grows (POP_SPRING), then the check is drawn. */
export const CHECK_FILL_MS = 220;
export const CHECK_DRAW_MS = 240;
export const CHECK_DRAW_DELAY_MS = 60;
/** Unmarking: disc and check shrink. */
export const CHECK_UNDO_MS = 160;
/** The week ring grows from 0 on first view (doc 02 §3.8), then follows. */
export const RING_GROW_MS = 600;
export const RING_CHANGE_MS = 360;
/** The streak's number rolls: the old one leaves up, the new one enters. */
export const COUNTER_TICK_MS = 240;
export const COUNTER_RISE_PX = 8;
/** "Tudo feito hoje.": one pulse, as the mood's thanks. */
export const ALL_DONE_PULSE_MS = CHECK_IN_RING_MS;
/** Início's habits: their block eases down to the thanks' height. */
export const THANKS_SHRINK_MS = 240;
/** Calendar of the detail: each week a little after the previous one. */
export const CALENDAR_STAGGER_MS = 30;

/** Mood patterns: fade with a 12px rise as they scroll in, staggered. */
export const INSIGHT_RISE_PX = 12;
export const INSIGHT_ENTER_MS = 320;
export const INSIGHT_STAGGER_MS = 80;
export const INSIGHT_STAGGER_MAX = 8;

/** strokeDashoffset of an arc `length` long showing `progress` (0..1). */
export function ringDashOffset(length: number, progress: number): number {
  const clamped = Number.isFinite(progress)
    ? Math.min(Math.max(progress, 0), 1)
    : 0;
  return length * (1 - clamped);
}

/** Personal goals: the progress bar grows from 0 on first view, then follows. */
export const PROGRESS_GROW_MS = 700;
export const PROGRESS_CHANGE_MS = 360;
/** The hub's "Próximo:" swaps after the check has drawn. */
export const NEXT_STEP_SWAP_DELAY_MS = 400;
export const NEXT_STEP_SWAP_MS = 240;
/** How long a goal just done celebrates in place before leaving the list. */
export const CELEBRATE_MS = 1400;
export const CELEBRATE_PULSE_MS = 900;
export const CELEBRATE_PULSE_DELAY_MS = 150;
/** Sparks of the celebration: once, from the centre outwards. */
export const SPARK_COUNT = 8;
export const SPARK_DISTANCE_PX = 36;
export const SPARK_MS = 700;
export const SPARK_STAGGER_MS = 20;
/** A card leaving (a goal done): fade and a slight shrink. */
export const CARD_EXIT_MS = 240;

/**
 * Where each of `count` sparks ends, evenly around the centre (the first
 * straight up), with its stagger in seconds. Deterministic.
 */
export function celebrationSparks(
  count: number,
  radius: number,
): { x: number; y: number; delay: number }[] {
  return Array.from({ length: Math.max(0, Math.floor(count)) }, (_, i) => {
    const angle = (2 * Math.PI * i) / count - Math.PI / 2;
    return {
      x: Math.round(Math.cos(angle) * radius * 100) / 100,
      y: Math.round(Math.sin(angle) * radius * 100) / 100,
      delay: (i * SPARK_STAGGER_MS) / 1000,
    };
  });
}

/** Switching tabs: the new content enters 12px from the side it lies on. */
export const TAB_SLIDE_PX = 12;
export const TAB_ENTER_MS = 240;

/** Direction of a tab change: 1 to a later tab, -1 to an earlier, 0 none. */
export function tabDirection(prev: number | null, next: number | null) {
  if (prev === null || next === null || prev === next) return 0;
  return next > prev ? 1 : -1;
}

/** Index of the tab whose href is `pathname` or a parent of it, else null. */
export function tabIndexOf(hrefs: readonly string[], pathname: string) {
  const href = activeHrefOf(
    hrefs.map((h) => ({ href: h })),
    pathname,
  );
  return href === null ? null : hrefs.indexOf(href);
}

/** Diário: the writing area's top line grows on focus, shrinks on blur. */
export const WRITE_FOCUS_LINE_MS = 280;
export const WRITE_BLUR_LINE_MS = 200;
/** "Salvando…" only when a save takes longer than this (no flicker). */
export const SAVE_STATUS_DELAY_MS = 300;
/** "Salvo" turns into "Salvo às 21:14" after this. */
export const SAVED_SETTLE_MS = 2000;
export const SAVE_SWAP_MS = 160;
/** The prompt cards enter one after the other. */
export const PROMPT_CARD_STAGGER_MS = 60;
/** The highlight of a search term fades in a little after the results. */
export const MARK_FADE_MS = 200;
export const MARK_FADE_DELAY_MS = 80;
/** Search results swap by crossfade. */
export const RESULTS_SWAP_MS = 160;

/** Weekly review: switching weeks, the new one enters from its side. */
export const WEEK_SLIDE_PX = 24;
export const WEEK_ENTER_MS = 320;
/** "Dia a dia": columns staggered, bars grow, then the mood pops. */
export const STRIP_COLUMN_STAGGER_MS = 50;
export const STRIP_BAR_GROW_MS = 600;
export const STRIP_ICON_DELAY_MS = 250;
/** Highlights enter one after the other. */
export const HIGHLIGHT_STAGGER_MS = 120;
/** The line under "Seu foco nesta semana" grows. */
export const FOCUS_LINE_MS = 360;
/** The focus form crossfades into the saved view. */
export const FOCUS_SAVED_MS = 240;
export const SUGGESTION_STAGGER_MS = 50;
/** Bars of the mood's distribution, one level after the other. */
export const DISTRIBUTION_STAGGER_MS = 60;

/** Direction of a week change: 1 to a later week, -1 to an earlier, 0 none. */
export function weekDirection(prev: string | null, next: string) {
  if (prev === null || prev === next) return 0;
  return next > prev ? 1 : -1;
}

/** Consent: the shield's outline draws while its ring grows behind it. */
export const CONSENT_HERO_DRAW_MS = 560;
export const CONSENT_HERO_RING_MS = 700;
/** The lists' items rise one after the other. */
export const CONSENT_ITEM_STAGGER_MS = 60;
export const CONSENT_ITEM_RISE_PX = 12;
export const CONSENT_ITEM_STAGGER_MAX = 10;
/** Sending without ticking the box: it shakes once, sideways. */
export const CONSENT_NUDGE_MS = 360;
export const CONSENT_NUDGE_PX = 6;
/** How long "Autorizado" shows before the Assistente opens. */
export const CONSENT_GRANTED_MS = 900;
/** Revoking: the counts roll to zero, then the status crossfades. */
export const REVOKE_SWAP_MS = 320;
export const REVOKE_COUNT_STAGGER_MS = 60;

/** Keyframes of the nudge: ±px, three cycles, back to rest. */
export function nudgeKeyframes(px: number): number[] {
  return [0, -px, px, -px, px, -px, px, 0];
}

/** Início's check-in: the next step slides in from the right as thanks leave. */
export const CHECK_IN_STEP_MS = 280;
export const CHECK_IN_STEP_SLIDE_PX = 16;
/** The sleep stepper's number rolls in the direction of the change. */
export const STEPPER_TICK_MS = COUNTER_TICK_MS;
/** Bars of the week's sleep grow from the bottom, as "Dia a dia". */
export const SLEEP_BAR_GROW_MS = STRIP_BAR_GROW_MS;

/** "Foi impulso" / "Não foi": the pill slides on the selection spring. */
export const MARK_PILL = SELECTION_SPRING;
/** A row marked "Não foi" dims. */
export const MARK_DIM_MS = 200;
