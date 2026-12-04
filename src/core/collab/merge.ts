// Concurrent editing the way a database does it: optimistic concurrency with first-committer-wins transactions.
//
// * Every change is a TRANSACTION: a set of writes to keys (cells, rows, objects) that is applied completely or not at all.
// * Each write remembers which version of the key it SAW (`base`). A transaction commits only if every key it writes
//   still has that version when its turn comes; otherwise it is ABORTED (write–write conflict) and kept in `rejected`
//   with everything it wanted to write, so no typing is ever lost and the author can re-apply it.
// * The turn order is a total order that every machine computes the same way: (Lamport clock, client id, sequence).
//   So all replicas converge to the same state no matter in which order, how often or how late they receive the ops.
// * Nothing is ever overwritten or deleted from the log: the state is always recomputed from the append-only ops.

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export interface Write {
  key: string;
  /** undefined = delete the key */
  value?: Json;
  /** id of the write that was the current version of `key` when the author made this change (null: key did not exist) */
  base: string | null;
}

export interface Txn {
  /** globally unique: `${client}:${seq}` */
  id: string;
  client: string;
  seq: number;
  lamport: number;
  writes: Write[];
  /** free text for the history ("edit B2", "insert 2 rows") */
  note?: string;
  /** wall-clock time, display only (never used for ordering) */
  at?: number;
}

export interface Version { txn: string; client: string; lamport: number; value: Json | undefined }
export interface Rejected { txn: Txn; /** keys whose current version differed from what the author saw */ keys: string[]; /** the winners that blocked it */ by: string[] }
export interface Merged {
  /** current value of every existing key */
  state: Map<string, Json>;
  /** current version of every key ever written (deleted keys have value undefined) */
  versions: Map<string, Version>;
  rejected: Rejected[];
  /** committed transactions in commit order */
  committed: Txn[];
}

export const compareTxn = (a: Txn, b: Txn): number => a.lamport - b.lamport || (a.client < b.client ? -1 : a.client > b.client ? 1 : 0) || a.seq - b.seq;

/** Recomputes the state from a set of transactions (duplicates are ignored; the input order does not matter). */
/** Decides, at the transaction's turn, whether its author may write these keys (e.g. permissions stored in the state itself). */
export type Authorize = (t: Txn, state: ReadonlyMap<string, Json>) => boolean;
export const PERMISSION = '(permission)';

export function merge(all: Iterable<Txn>, authorize?: Authorize): Merged {
  const byId = new Map<string, Txn>();
  for (const t of all) if (!byId.has(t.id)) byId.set(t.id, t);
  const order = [...byId.values()].sort(compareTxn);
  const versions = new Map<string, Version>();
  const state = new Map<string, Json>();
  const rejected: Rejected[] = [];
  const committed: Txn[] = [];
  for (const t of order) {
    const bad: string[] = [];
    const by: string[] = [];
    if (authorize && !authorize(t, state)) { rejected.push({ txn: t, keys: [PERMISSION], by: [] }); continue; }
    // later writes to the same key inside one transaction are one logical write: check the first base only
    const seen = new Set<string>();
    for (const w of t.writes) {
      if (seen.has(w.key)) continue;
      seen.add(w.key);
      const cur = versions.get(w.key)?.txn ?? null;
      if (cur !== w.base) { bad.push(w.key); if (cur) by.push(cur); }
    }
    if (bad.length) { rejected.push({ txn: t, keys: bad, by: [...new Set(by)] }); continue; }
    for (const w of t.writes) {
      versions.set(w.key, { txn: t.id, client: t.client, lamport: t.lamport, value: w.value });
      if (w.value === undefined) state.delete(w.key); else state.set(w.key, w.value);
    }
    committed.push(t);
  }
  return { state, versions, rejected, committed };
}

/** One participant. It keeps every transaction it knows (its own and received ones) and a Lamport clock. */
export class Replica {
  private txns = new Map<string, Txn>();
  private clock = 0;
  private seq = 0;
  private cache: Merged | null = null;
  constructor(readonly client: string, private authorize?: Authorize) {}

  /** all transactions known here, in no particular order */
  all(): Txn[] { return [...this.txns.values()]; }
  has(id: string): boolean { return this.txns.has(id); }

  view(): Merged {
    if (!this.cache) this.cache = merge(this.txns.values(), this.authorize);
    return this.cache;
  }
  get(key: string): Json | undefined { return this.view().state.get(key); }

  /** Starts a transaction that reads the current view. Nothing is stored until commit(). */
  begin(note?: string): Builder { return new Builder(this, note); }

  /** @internal */
  commitWrites(writes: Write[], note?: string): Txn {
    const t: Txn = { id: `${this.client}:${++this.seq}`, client: this.client, seq: this.seq, lamport: ++this.clock, writes, note, at: Date.now() };
    this.txns.set(t.id, t);
    this.cache = null;
    return t;
  }

  /** Takes in transactions from others; returns how many were new. The Lamport clock moves past everything seen. */
  receive(list: Iterable<Txn>): number {
    let n = 0;
    for (const t of list) {
      if (this.txns.has(t.id)) continue;
      this.txns.set(t.id, t);
      this.clock = Math.max(this.clock, t.lamport);
      if (t.client === this.client) this.seq = Math.max(this.seq, t.seq);
      n++;
    }
    if (n) this.cache = null;
    return n;
  }

  /** Own transactions that were aborted by a conflict (to tell the user and offer to re-apply). */
  myRejected(): Rejected[] { return this.view().rejected.filter((r) => r.txn.client === this.client); }
}

export class Builder {
  private writes = new Map<string, Write>();
  constructor(private r: Replica, private note?: string) {}
  /** value `undefined` deletes the key */
  set(key: string, value: Json | undefined): this {
    const prev = this.writes.get(key);
    this.writes.set(key, { key, value, base: prev ? prev.base : this.r.view().versions.get(key)?.txn ?? null });
    return this;
  }
  delete(key: string): this { return this.set(key, undefined); }
  get size(): number { return this.writes.size; }
  /** Stores the transaction and returns it for sending to the others (null when empty). */
  commit(): Txn | null { return this.writes.size ? this.r.commitWrites([...this.writes.values()], this.note) : null; }
}
