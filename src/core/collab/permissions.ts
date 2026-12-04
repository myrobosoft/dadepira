// Who may write what. Permissions live in the shared state under the key `perm` and only the admin may change them.
// Every replica applies the same rule at the transaction's turn in the total order, so all machines agree.
import type { Authorize, Json } from './merge';

export interface RangeRule { r1: number; c1: number; r2: number; c2: number; /** member ids allowed (the admin always is) */ editors: string[] }
export interface SheetRule {
  /** true: only the admin may change this sheet */
  lock?: boolean;
  /** when set, only these members (and the admin) may change the sheet */
  editors?: string[];
  ranges?: RangeRule[];
}
/** a whole data table (by name) or a whole collection of objects such as dashboards */
export interface WholeRule {
  lock?: boolean;
  editors?: string[];
  /** tables only: members may add rows and change or delete only rows they added themselves (the admin may change any) */
  ownRows?: boolean;
}
/** row ids start with the first 6 characters of the member id that created the row (projectSync.newRowId) */
export const rowOwnerPrefix = (client: string) => client.slice(0, 6);
export interface Perm {
  sheets: Record<string, SheetRule>;
  /** data tables by name */
  tables?: Record<string, WholeRule>;
  /** object collections (dashboards, presentations, ...) */
  collections?: Record<string, WholeRule>;
}
const denied = (r: WholeRule | undefined, client: string) => !!r && (!!r.lock || (!!r.editors && !r.editors.includes(client)));

export const emptyPerm = (): Perm => ({ sheets: {} });

const TABLE_KEY = /^(?:pos:)?(?:tbl|row):([^:|]+)/;
const COLL_KEY = /^(?:pos:)?(?:obj|ord):([^:|/]+)/;
const SHEET_KEY = /^(?:sheet:([^:]+)|(?:cell|fmt):([^:]+):(\d+):(\d+))$/;

/** `adminId` is the project's admin; the viewer role is already filtered out when files are read. */
const perm0 = (state: ReadonlyMap<string, Json>): Perm => (state.get('perm') as unknown as Perm | undefined) ?? { sheets: {} };

export const makeAuthorize = (adminId: string): Authorize => (t, state) => {
  if (t.client === adminId) return true;
  const perm = (state.get('perm') as unknown as Perm | undefined)?.sheets ?? {};
  for (const w of t.writes) {
    if (w.key === 'perm') return false;
    const tm = TABLE_KEY.exec(w.key);
    if (tm) {
      const rule = (perm0(state).tables ?? {})[decodeURIComponent(tm[1])];
      if (denied(rule, t.client)) return false;
      if (rule?.ownRows && w.key.startsWith('row:')) {
        const id = w.key.slice(w.key.indexOf(':', 4) + 1);
        if (!id.startsWith(rowOwnerPrefix(t.client))) return false;
      }
      continue;
    }
    const cm = COLL_KEY.exec(w.key);
    if (cm) { if (denied((perm0(state).collections ?? {})[cm[1]], t.client)) return false; continue; }
    const m = SHEET_KEY.exec(w.key);
    if (!m) continue;
    const rule = perm[m[1] ?? m[2]];
    if (!rule) continue;
    if (rule.lock) return false;
    if (rule.editors && !rule.editors.includes(t.client)) return false;
    if (m[3] !== undefined && rule.ranges) {
      const r = +m[3], c = +m[4];
      for (const g of rule.ranges) if (r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2 && !g.editors.includes(t.client)) return false;
    }
  }
  return true;
};

export const permOf = (state: ReadonlyMap<string, Json>): Perm => ((state.get('perm') as unknown as Perm | undefined) ?? emptyPerm());
