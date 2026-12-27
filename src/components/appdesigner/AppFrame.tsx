import { useEffect, useMemo, useRef } from 'react';
import { appEditRow, appInsertRow, updateCell } from '../../store/actions';
import { engine } from '../../core/appEngine';
import { getState } from '../../store/store';
import { buildAppHtml, buildConfig } from '../../core/appBuilder';
import type { BuildInput } from '../../core/appBuilder';
import { deleteRow } from '../../store/actions';
import type { AppDef } from '../../core/types';

/**
 * The app itself, running in a sandboxed iframe. The page is built once; later edits are sent with postMessage so the
 * scroll position and the search state survive while you design. Messages from the app: select / insert / delete.
 */
export function AppFrame({
  input,
  frameKey,
  selected,
  phone,
  onSelect,
  onPage,
  onAdd,
  onMove,
  onUnlock,
}: {
  input: BuildInput;
  frameKey: string;
  selected: string;
  phone: boolean;
  onSelect: (id: string) => void;
  onPage?: (id: string) => void;
  onAdd?: (a: { type: string; parent?: string; col?: number; region?: string; index?: number }) => void;
  /** A block was dragged to a new place inside the preview */
  onMove?: (a: { id: string; parent?: string; col?: number; region?: string; index?: number }) => void;
  /** Shift+click inside the app (used by the full-screen runner to open the workspace) */
  onUnlock?: () => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const latest = useRef(input);
  latest.current = input;
  const selRef = useRef(selected);
  selRef.current = selected;
  const ready = useRef(false);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const srcDoc = useMemo(() => buildAppHtml(latest.current), [frameKey]);

  const send = () => {
    const w = ref.current?.contentWindow;
    if (!w || !ready.current) return;
    w.postMessage({ dd: 'cfg', cfg: buildConfig(latest.current) }, '*');
    w.postMessage({ dd: 'sel', id: selRef.current }, '*');
  };

  useEffect(() => {
    ready.current = false;
  }, [frameKey]);

  useEffect(() => {
    const id = setTimeout(send, 90);
    return () => clearTimeout(id);
  }, [input.app, input.data, input.forms, input.edit, input.live, input.curPage]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    ref.current?.contentWindow?.postMessage({ dd: 'sel', id: selected }, '*');
  }, [selected]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      const d = e.data as { sql?: string; dd?: string; id?: string; rid?: number; source?: string; values?: string[] | Record<string, string>; row?: number; col?: string; value?: string; before?: Record<string, string> };
      if (!d || typeof d !== 'object') return;
      const reply = (r: { ok: boolean; error?: string; fields?: string[]; warn?: boolean; columns?: string[]; rows?: unknown[][] }) => ref.current?.contentWindow?.postMessage({ dd: 'result', rid: d.rid, ...r }, '*');
      const app: AppDef = latest.current.app;
      const src = app.sources.find((s) => s.id === d.source);
      if (d.dd === 'ready') {
        ready.current = true;
        send();
      } else if (d.dd === 'unlock') onUnlock?.();
      else if (d.dd === 'select' && typeof d.id === 'string') onSelect(d.id);
      else if (d.dd === 'page' && typeof d.id === 'string') onPage?.(d.id);
      else if (d.dd === 'add' && typeof (d as { type?: string }).type === 'string') onAdd?.(d as { type: string; parent?: string; col?: number; region?: string; index?: number });
      else if (d.dd === 'move' && typeof d.id === 'string') onMove?.(d as unknown as { id: string; parent?: string; col?: number; region?: string; index?: number });
      else if (d.dd === 'insert' && latest.current.live) {
        if (!src || src.kind !== 'table') return reply({ ok: false, error: 'Only tables can receive new rows.' });
        reply(appInsertRow(src.ref, Array.isArray(d.values) ? d.values.map(String) : [], (d as { force?: boolean }).force === true));
      } else if (d.dd === 'update' && latest.current.live) {
        const data = latest.current.data[d.source ?? ''];
        const ci = data ? data.cols.indexOf(d.col ?? '') : -1;
        if (src?.kind !== 'table' || ci < 0 || typeof d.row !== 'number') return reply({ ok: false, error: 'Only table rows can be changed.' });
        reply({ ok: updateCell(src.ref, d.row, ci, String(d.value ?? '')) });
      } else if (d.dd === 'edit' && latest.current.live) {
        if (src?.kind !== 'table' || typeof d.row !== 'number' || !d.values || Array.isArray(d.values)) return reply({ ok: false, error: 'Only table rows can be changed.' });
        reply(appEditRow(src.ref, d.row, d.values, d.before ?? {}, (d as { force?: boolean }).force === true));
      } else if (d.dd === 'tables' && latest.current.live) {
        reply({ ok: true, columns: ['name'], rows: getState().tables.map((t) => [t.name]) });
      } else if (d.dd === 'query' && latest.current.live) {
        // read-only SQL for macros (the engine rejects anything but a single SELECT)
        const st = getState();
        engine.run(String(d.sql ?? ''), st.tables, st.tablesVersion, 50_000).then(
          (r) => reply({ ok: true, columns: r.columns, rows: r.rows }),
          (er) => reply({ ok: false, error: er instanceof Error ? er.message : String(er) }),
        );
      } else if (d.dd === 'delete' && latest.current.live) {
        if (src?.kind === 'table' && typeof d.row === 'number') deleteRow(src.ref, d.row);
        reply({ ok: true });
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }); // re-bound every render so it always sees fresh callbacks

  return (
    <iframe
      key={frameKey}
      ref={ref}
      className={`ab-frame${phone ? ' phone' : ''}`}
      data-testid="app-frame"
      title="app"
      sandbox="allow-scripts allow-downloads"
      srcDoc={srcDoc}
    />
  );
}
