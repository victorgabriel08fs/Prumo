/**
 * Timing of the onboarding (doc 02 §6.2 and §3.8). Everything is CSS keyframes
 * (globals.css, "Onboarding"), so it plays before hydration; only transform and
 * opacity, once. The CSS reads these through `ONBOARDING_MOTION_VARS`; with
 * reduced motion a step only fades in.
 */
export const STEP_MS = 240;
export const STEP_SHIFT_PX = 24;
export const DROP_MS = 720;
export const DROP_PX = 40;
export const CARD_MS = 480;
export const CARD_RISE_PX = 16;
export const CARD_DELAY_MS = 300;
export const STAGGER_MS = 100;
export const THREAD_MS = 900;
export const STRIP_MS = 240;
export const REDUCED_FADE_MS = 120;

export const ONBOARDING_MOTION_VARS = {
  "--onb-step-ms": `${STEP_MS}ms`,
  "--onb-step-px": `${STEP_SHIFT_PX}px`,
  "--onb-drop-ms": `${DROP_MS}ms`,
  "--onb-drop-px": `${DROP_PX}px`,
  "--onb-card-ms": `${CARD_MS}ms`,
  "--onb-card-px": `${CARD_RISE_PX}px`,
  "--onb-card-delay-ms": `${CARD_DELAY_MS}ms`,
  "--onb-stagger-ms": `${STAGGER_MS}ms`,
  "--onb-thread-ms": `${THREAD_MS}ms`,
  "--onb-strip-ms": `${STRIP_MS}ms`,
  "--onb-fade-ms": `${REDUCED_FADE_MS}ms`,
} as const;
