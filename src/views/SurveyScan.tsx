// Entry helpers: a viewer for scanned forms next to the entry form, and the "entered vs collected" counter.
import { useEffect, useRef, useState } from 'react';
import { useSx } from '../components/sheet/sxText';
import { normalizeDigits } from '../core/typeDetect';
import { useFmt } from '../i18n';

export interface Scan { name: string; url: string; num: number | null }

/** The form number in a file name ("form_012.jpg" → 12), or null. */
export function numOfName(name: string): number | null {
  const m = normalizeDigits(name.replace(/\.[^.]+$/, '')).match(/\d+/g);
  return m ? Number(m[m.length - 1]) : null;
}

export function scansFromFiles(files: File[]): Scan[] {
  return files
    .filter((f) => f.type.startsWith('image/'))
    .map((f) => ({ name: f.name, url: URL.createObjectURL(f), num: numOfName(f.name) }))
    .sort((a, b) => (a.num ?? Infinity) - (b.num ?? Infinity) || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Scanned forms, shown beside the entry form. Images stay in this browser session (they are not saved in the project). */
export function ScanViewer({ scans, index, follow, onIndex, onFollow, onClear }: { scans: Scan[]; index: number; follow: boolean; onIndex: (i: number) => void; onFollow: (b: boolean) => void; onClear: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const [zoom, setZoom] = useState(100);
  const [rot, setRot] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const cur = scans[Math.min(Math.max(index, 0), scans.length - 1)];
  useEffect(() => { setRot(0); box.current?.scrollTo(0, 0); }, [cur?.url]);
  if (!cur) return null;
  const go = (d: number) => onIndex(Math.min(scans.length - 1, Math.max(0, index + d)));
  const sideways = rot % 180 !== 0;
  return (
    <aside className="sv-scan card" data-testid="scan-viewer" aria-label={s('Scanned form', 'فرم اسکن‌شده')}>
      <header className="sv-scan-bar">
        <button className="btn ghost sm" data-testid="scan-prev" disabled={index <= 0} onClick={() => go(-1)} aria-label={s('Previous scan', 'اسکن قبلی')}>‹</button>
        <span data-testid="scan-pos">{fmt(index + 1)} / {fmt(scans.length)}</span>
        <button className="btn ghost sm" data-testid="scan-next" disabled={index >= scans.length - 1} onClick={() => go(1)} aria-label={s('Next scan', 'اسکن بعدی')}>›</button>
        <span className="spacer" />
        <button className="btn ghost sm" onClick={() => setZoom((z) => Math.max(40, z - 20))} aria-label={s('Zoom out', 'کوچک‌نمایی')}>−</button>
        <span>{fmt(zoom)}%</span>
        <button className="btn ghost sm" onClick={() => setZoom((z) => Math.min(300, z + 20))} aria-label={s('Zoom in', 'بزرگ‌نمایی')}>+</button>
        <button className="btn ghost sm" onClick={() => setRot((r) => (r + 90) % 360)} aria-label={s('Rotate', 'چرخاندن')}>⟳</button>
        <button className="btn ghost sm" onClick={onClear} aria-label={s('Close scans', 'بستن اسکن‌ها')}>✕</button>
      </header>
      <div className="sv-scan-name" dir="auto" title={cur.name}>{cur.name}</div>
      <label className="sv-check1"><input type="checkbox" checked={follow} onChange={(e) => onFollow(e.target.checked)} /> {s('Show the scan whose file name has the form number I am typing', 'اسکنی را نشان بده که شمارهٔ فرمش در نام فایل همان شمارهٔ در حال تایپ است')}</label>
      <div className="sv-scan-box" ref={box}>
        <img src={cur.url} alt={cur.name} style={{ width: `${zoom}%`, transform: `rotate(${rot}deg)`, margin: sideways ? `${zoom / 4}% 0` : undefined }} draggable={false} />
      </div>
    </aside>
  );
}

/** Forms entered against forms collected, with the missing form numbers when the form number is known. */
export function CollectedBar({ entered, collected, onCollected, missing, onPick }: { entered: number; collected: number | undefined; onCollected: (n: number | undefined) => void; missing: number[] | null; onPick: (n: number) => void }) {
  const s = useSx();
  const fmt = useFmt();
  const total = collected && collected > 0 ? collected : 0;
  const pct = total ? Math.min(100, (entered / total) * 100) : 0;
  return (
    <div className="sv-collected" data-testid="collected">
      <label>{s('Forms collected', 'فرم‌های جمع‌شده')}
        <input className="input" type="number" min={0} dir="ltr" style={{ width: 90 }} data-testid="collected-in" value={collected ?? ''} onChange={(e) => onCollected(e.target.value === '' ? undefined : Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
      </label>
      {total > 0 && (
        <>
          <div className="sv-prog" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={entered}><i style={{ width: `${pct}%` }} /></div>
          <span data-testid="collected-text">{fmt(entered)} / {fmt(total)} · {entered >= total ? s('all entered', 'همه وارد شد') : s(`${total - entered} left`, `${fmt(total - entered)} فرم مانده`)}</span>
        </>
      )}
      {missing && missing.length > 0 && (
        <div className="sv-missing" data-testid="missing">
          <span>{s('Not entered yet (form no.):', 'هنوز وارد نشده (شمارهٔ فرم):')}</span>
          {missing.slice(0, 40).map((n) => <button key={n} className="chip sv-chip" onClick={() => onPick(n)}>{fmt(n)}</button>)}
          {missing.length > 40 && <span>… +{fmt(missing.length - 40)}</span>}
        </div>
      )}
    </div>
  );
}
