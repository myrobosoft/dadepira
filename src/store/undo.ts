import { useSyncExternalStore } from 'react';
import type { Relation, Table } from '../core/types';
import { getState, setState } from './store';
import { clearHistories } from './history';

interface Snap { tables: Table[]; relations: Relation[]; selectedTable: string | null }
const LIMIT = 50;
let past: Snap[] = [];
let future: Snap[] = [];
let version = 0;
const listeners = new Set<() => void>();
const bump = () => { version++; listeners.forEach((l) => l()); };

const take = (): Snap => { const s = getState(); return { tables: s.tables, relations: s.relations, selectedTable: s.selectedTable }; };

/** Remembers the current tables before a change. Called by every action that edits tables. */
export function recordUndo(): void {
  const snap = take();
  if (past.length && past[past.length - 1].tables === snap.tables && past[past.length - 1].relations === snap.relations) return;
  past.push(snap);
  if (past.length > LIMIT) past.shift();
  future = [];
  bump();
}

function restore(s: Snap): void {
  setState((cur) => ({ tables: s.tables, relations: s.relations, selectedTable: s.tables.some((t) => t.name === (s.selectedTable ?? cur.selectedTable)) ? (s.selectedTable ?? cur.selectedTable) : (s.tables[0]?.name ?? null), tablesVersion: cur.tablesVersion + 1 }));
}

export function undoData(): boolean {
  const prev = past.pop();
  if (!prev) return false;
  future.push(take());
  restore(prev);
  bump();
  return true;
}

export function redoData(): boolean {
  const next = future.pop();
  if (!next) return false;
  past.push(take());
  restore(next);
  bump();
  return true;
}

export function clearUndo(): void { past = []; future = []; bump(); clearHistories(); }

/** Re-renders when the number of undo/redo steps changes. */
export function useUndoDepth(): { undo: number; redo: number } {
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => version);
  return { undo: past.length, redo: future.length };
}
