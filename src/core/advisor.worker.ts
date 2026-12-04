// Runs the analysis advisor off the main thread, so the screen stays responsive during heavy steps
// (permutation tests, clustering scans, regression on many rows). Bundled inline: works in the single-file page too.
import { analyzeSteps, plainEvent, plainReport } from './advisor';
import type { AdvisorEvent, Report, Spec } from './advisor';
import type { Table } from './types';

type In = { type: 'start'; table: Table; spec: Spec; auto: boolean } | { type: 'next' } | { type: 'rest' };
export type WorkerOut = { type: 'event'; ev: AdvisorEvent } | { type: 'done'; report: Report } | { type: 'error'; message: string };

let gen: ReturnType<typeof analyzeSteps> | null = null;
const post = (m: WorkerOut): void => (self as unknown as { postMessage(m: WorkerOut): void }).postMessage(m);

function step(): boolean {
  if (!gen) return false;
  try {
    const r = gen.next();
    if (r.done) { post({ type: 'done', report: plainReport(r.value) }); gen = null; return false; }
    post({ type: 'event', ev: plainEvent(r.value) });
    return true;
  } catch (e) {
    post({ type: 'error', message: String((e as Error).message ?? e) });
    gen = null;
    return false;
  }
}

(self as unknown as { onmessage: (e: MessageEvent<In>) => void }).onmessage = (e) => {
  const m = e.data;
  if (m.type === 'start') {
    gen = analyzeSteps(m.table, m.spec);
    step(); // the first plan
    if (m.auto) while (step());
  } else if (m.type === 'next') step();
  else if (m.type === 'rest') while (step());
};
