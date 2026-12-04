// Starts an analysis in a Web Worker (falls back to the main thread when workers are not available or fail to start).
import { analyzeSteps } from './advisor';
import type { AdvisorEvent, Report, Spec } from './advisor';
import type { WorkerOut } from './advisor.worker';
import type { Table } from './types';

export interface Session {
  /** guided mode: produce the next event */
  next(): void;
  /** run everything that is left */
  rest(): void;
  cancel(): void;
  readonly where: 'worker' | 'main';
}
export interface Handlers {
  onEvent(ev: AdvisorEvent): void;
  onDone(report: Report): void;
  onError(message: string): void;
}

/** Only the columns an analysis can touch are sent to the worker (all of them when exploring). */
export function slimTable(t: Table, spec: Spec): Table {
  const names = new Set<string>([...(spec.outcome ? [spec.outcome] : []), ...spec.predictors, ...spec.repeated, ...(spec.time ? [spec.time] : []), ...(spec.event ? [spec.event] : [])]);
  if (names.size === 0) return t;
  const keep = t.columns.map((c, i) => [c, i] as const).filter(([c]) => names.has(c.name));
  return { ...t, columns: keep.map(([c]) => c), rows: t.rows.map((r) => keep.map(([, i]) => r[i])) };
}

export function startAnalysis(table: Table, spec: Spec, auto: boolean, h: Handlers, opts: { useWorker?: boolean } = {}): Session {
  const slim = slimTable(table, spec);
  if (opts.useWorker !== false && typeof Worker !== 'undefined') {
    let worker: Worker | null = null;
    let alive = true;
    let started = false;
    const fallback = (): Session => startMain(slim, spec, auto, h);
    let inner: Session | null = null;
    void import('./advisorWorkerFactory')
      .then((f) => {
        if (!alive) return;
        worker = f.makeAdvisorWorker();
        worker.onmessage = (e: MessageEvent<WorkerOut>) => {
          started = true;
          const m = e.data;
          if (m.type === 'event') h.onEvent(m.ev);
          else if (m.type === 'done') { h.onDone(m.report); worker?.terminate(); worker = null; }
          else h.onError(m.message);
        };
        worker.onerror = () => {
          // the worker could not start (blocked, old browser…): run here instead, once
          worker?.terminate();
          worker = null;
          if (alive && !started) inner = fallback();
        };
        worker.postMessage({ type: 'start', table: slim, spec, auto });
      })
      .catch(() => { if (alive) inner = fallback(); });
    return {
      where: 'worker',
      next: () => (inner ? inner.next() : worker?.postMessage({ type: 'next' })),
      rest: () => (inner ? inner.rest() : worker?.postMessage({ type: 'rest' })),
      cancel: () => { alive = false; inner?.cancel(); worker?.terminate(); worker = null; },
    };
  }
  return startMain(slim, spec, auto, h);
}

/** Same protocol on the main thread; in auto mode it yields to the browser between steps. */
function startMain(table: Table, spec: Spec, auto: boolean, h: Handlers): Session {
  const gen = analyzeSteps(table, spec);
  let alive = true;
  let finished = false;
  const one = (): boolean => {
    if (!alive || finished) return false;
    try {
      const r = gen.next();
      if (r.done) { finished = true; h.onDone(r.value); return false; }
      h.onEvent(r.value);
      return true;
    } catch (e) {
      finished = true;
      h.onError(String((e as Error).message ?? e));
      return false;
    }
  };
  const pump = (): void => { if (one()) setTimeout(pump, 0); };
  setTimeout(() => { one(); if (auto) pump(); }, 0);
  return {
    where: 'main',
    next: () => { one(); },
    rest: () => pump(),
    cancel: () => { alive = false; },
  };
}
