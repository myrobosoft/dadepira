// Links on slide elements: web / mail links open a page; "#…" links jump inside the deck while presenting.
import { safeLink } from './slideRich';

/** '#next' · '#prev' · '#first' · '#last' · '#slide:N' (N counts from 1) */
export function slideJump(link: string | undefined, current: number, count: number): number | null {
  const u = safeLink(link);
  if (!u.startsWith('#') || count < 1) return null;
  const k = u.slice(1).toLowerCase();
  let to: number;
  if (k === 'next') to = current + 1;
  else if (k === 'prev') to = current - 1;
  else if (k === 'first') to = 0;
  else if (k === 'last') to = count - 1;
  else { const m = /^slide:(\d{1,4})$/.exec(k); if (!m) return null; to = Number(m[1]) - 1; }
  return Math.max(0, Math.min(count - 1, to));
}

/** an in-deck link (not a web address) */
export const isDeckLink = (link: string | undefined): boolean => safeLink(link).startsWith('#');
/** a web / mail link that the browser should open */
export const webLink = (link: string | undefined): string => (isDeckLink(link) ? '' : safeLink(link));
