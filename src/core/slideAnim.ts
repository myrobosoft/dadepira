import type { AnimKind, ElAnim, SlideEl, TransKind } from './types';

export const ANIM_KINDS: [AnimKind, string, string][] = [
  ['fade', 'Fade in', 'ظاهر شدن'], ['flyL', 'Fly in from left', 'ورود از چپ'], ['flyR', 'Fly in from right', 'ورود از راست'], ['flyT', 'Fly in from top', 'ورود از بالا'], ['flyB', 'Fly in from bottom', 'ورود از پایین'], ['zoom', 'Zoom in', 'بزرگ‌نمایی'], ['grow', 'Grow from centre', 'رشد از مرکز'], ['wipe', 'Wipe', 'پاک‌کردن (wipe)'],
];
export const TRANS_KINDS: [TransKind, string, string][] = [
  ['none', 'None', 'بدون انتقال'], ['fade', 'Fade', 'محو'], ['slideL', 'Push left', 'هل به چپ'], ['slideR', 'Push right', 'هل به راست'], ['zoom', 'Zoom', 'زوم'], ['flip', 'Flip', 'چرخش'], ['cover', 'Cover from bottom', 'پوشش از پایین'],
];

export interface AnimStep { group: number; delay: number; ms: number; kind: AnimKind }
export interface AnimPlan { steps: Map<string, AnimStep>; /** number of clicks needed to show everything */ clicks: number }

const DEF_MS = 600;

/**
 * Orders the animated elements (in layer order). Group 0 plays when the slide appears; every "on click" element starts a new group that
 * plays on the next click. "with" joins the current group; "after" joins it and waits for the group's earlier items to finish.
 */
export function planAnimations(els: Pick<SlideEl, 'id' | 'anim'>[]): AnimPlan {
  const steps = new Map<string, AnimStep>();
  let group = 0, clicks = 0, lastEnd = 0;
  for (const e of els) {
    const a: ElAnim | undefined = e.anim;
    if (!a) continue;
    const ms = Math.max(50, a.ms ?? DEF_MS), own = Math.max(0, a.delay ?? 0);
    if (a.on === 'click') { group = ++clicks; lastEnd = 0; }
    const start = a.on === 'after' ? lastEnd + own : own;
    steps.set(e.id, { group, delay: start, ms, kind: a.kind });
    lastEnd = start + ms;
  }
  return { steps, clicks };
}

/** How an element looks at presentation step `step`: not yet shown, playing now, or already shown. */
export function animState(plan: AnimPlan, id: string, step: number): 'hidden' | 'play' | 'shown' {
  const s = plan.steps.get(id);
  if (!s || s.group < step) return 'shown';
  return s.group === step ? 'play' : 'hidden';
}

/** Next position in a show: [slide, step]. Moves through the click steps of a slide before the next slide. */
export function advance(slide: number, step: number, plans: AnimPlan[], dir: 1 | -1): [number, number] {
  const n = plans.length;
  if (dir === 1) {
    if (step < (plans[slide]?.clicks ?? 0)) return [slide, step + 1];
    return slide < n - 1 ? [slide + 1, 0] : [slide, step];
  }
  if (step > 0) return [slide, step - 1];
  if (slide > 0) return [slide - 1, plans[slide - 1].clicks];
  return [0, 0];
}
