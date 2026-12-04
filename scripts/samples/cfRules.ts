// Ready-made colour rules for the templates' dashboard widgets.
import type { CondRule } from '../../src/core/condFormat';

/** Colour a status column by the emoji in it: 🟢/✔ green, 🟡 yellow, 🔴/⛔ red. */
export const statusRules = (col: string): CondRule[] => [
  { col, op: 'contains', v: '🟢', tone: 'good' }, { col, op: 'contains', v: '✔', tone: 'good' },
  { col, op: 'contains', v: '🟡', tone: 'warn' },
  { col, op: 'contains', v: '🔴', tone: 'bad' }, { col, op: 'contains', v: '⛔', tone: 'bad' },
];
/** Higher is better: below `bad` red, below `warn` yellow, otherwise green. */
export const higherBetter = (col: string, bad: number, warn: number): CondRule[] => [
  { col, op: 'lt', v: String(bad), tone: 'bad' }, { col, op: 'lt', v: String(warn), tone: 'warn' }, { col, op: 'ge', v: String(warn), tone: 'good' },
];
/** Lower is better (like spending): above `bad` red, above `warn` yellow, otherwise green. */
export const lowerBetter = (col: string, warn: number, bad: number): CondRule[] => [
  { col, op: 'gt', v: String(bad), tone: 'bad' }, { col, op: 'gt', v: String(warn), tone: 'warn' }, { col, op: 'le', v: String(warn), tone: 'good' },
];
