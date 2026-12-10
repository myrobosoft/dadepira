import { useMemo, useState } from 'react';
import { exportPngPages, exportSvgPages, printPages } from './diagramFiles';
import { DIAGRAM_TEMPLATES, diagramFromProcess, diagramFromRows, diagramSvg } from '../core/diagram';
import { splitPages } from '../core/diagramPages';
import { DiagramDesigner } from './DiagramDesigner';
import { useStore } from '../store/store';
import { useSx } from './sheet/sxText';

const pageCode = (code: string, page: number) => { const p = splitPages(code); return (p[Math.min(Math.max(0, page), p.length - 1)] ?? p[0]).code; };

/** The chart drawn in the surrounding page's colours (CSS variables of the main app / a slide theme). */
export function DiagramBody({ code, page = 0 }: { code: string; page?: number }) {
  const tables = useStore((s) => s.tables);
  const out = useMemo(
    () => diagramSvg(pageCode(code, page), { node: 'var(--surface-2)', stroke: 'var(--border-strong)', text: 'var(--text)', line: 'var(--text-3)', accent: 'var(--accent)', bg: 'var(--surface)' }, 'var(--slide-font, inherit)', tables),
    [code, page, tables],
  );
  if (!out.svg) return <div className="slide-empty">…</div>;
  return <div className="slide-diagram" style={{ width: '100%', height: '100%' }} dangerouslySetInnerHTML={{ __html: out.svg }} />;
}

/** Text box + templates + build-from-table + export: everything needed to edit one flowchart. */
export function DiagramEditor({ code, onCode }: { code: string; onCode: (c: string) => void }) {
  const sx = useSx();
  const [design, setDesign] = useState(false);
  const errors = diagramSvg(code, { node: '', stroke: '', text: '', line: '', accent: '', bg: '' }).errors;
  return (
    <div className="field">
      <button className="btn sm primary" data-testid="dg-open-designer" style={{ marginBottom: 8 }} onClick={() => setDesign(true)}>✎ {sx('Design visually…', 'طراحی گرافیکی…')}</button>
      {design && <DiagramDesigner code={code} onClose={() => setDesign(false)} onApply={(c) => { onCode(c); setDesign(false); }} />}
      <label className="label" htmlFor="p-diagram">{sx('Flowchart text', 'متن فلوچارت')}</label>
      <textarea id="p-diagram" data-testid="p-diagram" className="input" dir="ltr" rows={10} style={{ fontFamily: 'monospace', fontSize: 12 }} value={code} onChange={(e) => onCode(e.target.value)} />
      {errors.length > 0 && <p className="hint" style={{ color: 'var(--danger, #dc2626)' }}>{sx('Could not read line(s): ', 'این خط‌ها خوانده نشد: ')}{errors.join(', ')}</p>}
      <DiagramTools code={code} onCode={onCode} />
      <p className="hint" dir="ltr" style={{ whiteSpace: 'pre-line' }}>{'A[box] --> B{decision}\nB -->|yes| C(round) --> D((circle))\nB -.->|no| E([pill])\nA <--> B   A --o B   A --x B   A ~~~ B (hidden)\nsubgraph Title ... end   ·   class A ok   ·   click A "https://…"\nlinkStyle 0 stroke:#e11d48,stroke-width:3px\nflowchart LR   (TD · LR · RL · BT)'}</p>
    </div>
  );
}


/** Templates, "build from a table" (org chart from an id/parent pair of columns) and SVG / PNG export. */
export function DiagramTools({ code, onCode }: { code: string; onCode: (c: string) => void }) {
  const sx = useSx();
  const tables = useStore((s) => s.tables);
  const [open, setOpen] = useState(false);
  const [tn, setTn] = useState('');
  const tb = tables.find((x) => x.name === tn) ?? tables[0];
  const [idc, setIdc] = useState('');
  const [pc, setPc] = useState('');
  const [lc, setLc] = useState('');
  const [dir, setDir] = useState<'TD' | 'LR'>('TD');
  const [mode, setMode] = useState<'org' | 'flow'>('org');
  const [nc, setNc] = useState('');
  const [shc, setShc] = useState('');
  const [lkc, setLkc] = useState('');
  const [lac, setLac] = useState('');
  const [warn, setWarn] = useState<string[]>([]);
  const colIdx = (name: string, fallback: number) => {
    const i = tb?.columns.findIndex((c) => c.name === name) ?? -1;
    return i >= 0 ? i : Math.min(fallback, (tb?.columns.length ?? 1) - 1);
  };
  const optIdx = (name: string) => { const i = tb?.columns.findIndex((c) => c.name === name) ?? -1; return i >= 0 ? i : undefined; };
  const lang = useStore((s) => s.lang);
  const exportSvg = () => exportSvgPages(code, lang === 'fa', tables);
  const exportPng = () => exportPngPages(code, lang === 'fa', tables);
  return (
    <div className="col" style={{ gap: 6, margin: '6px 0' }}>
      <select className="select sm" data-testid="p-diagram-tpl" value="" onChange={(e) => { const t = DIAGRAM_TEMPLATES.find((x) => x.id === e.target.value); if (t) onCode(t.code); }}>
        <option value="">{sx('Start from a template…', 'شروع از یک الگو…')}</option>
        {DIAGRAM_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{lang === 'fa' ? t.fa : t.en}</option>)}
      </select>
      <button className="btn sm" style={{ whiteSpace: 'normal', height: 'auto', minHeight: 30, textAlign: 'center', lineHeight: 1.35, paddingBlock: 5 }} data-testid="p-diagram-fromtable" disabled={tables.length === 0} onClick={() => setOpen(!open)}>{sx('Build from a table (org chart / flowchart)…', 'ساخت از جدول (چارت سازمانی / فلوچارت)…')}</button>
      {open && tb && (
        <div className="col" style={{ gap: 4 }} data-testid="p-diagram-tablebox">
          <select className="select sm" value={tb.name} onChange={(e) => { setTn(e.target.value); setIdc(''); setPc(''); setLc(''); setNc(''); setShc(''); setLkc(''); setLac(''); }} aria-label="table">
            {tables.map((x) => <option key={x.name}>{x.name}</option>)}
          </select>
          <select className="select sm" value={mode} onChange={(e) => setMode(e.target.value as 'org' | 'flow')} aria-label="kind" data-testid="p-diagram-kind">
            <option value="org">{sx('Org chart: each row points to its boss', 'چارت سازمانی: هر ردیف به مدیرش اشاره می‌کند')}</option>
            <option value="flow">{sx('Flowchart: each row is a step with its next step(s)', 'فلوچارت: هر ردیف یک مرحله با مرحلهٔ بعدی')}</option>
          </select>
          {mode === 'org' ? (
            ([[sx('Id column', 'ستون شناسه'), idc, setIdc, 0], [sx('Parent (boss) column', 'ستون والد (مدیر)'), pc, setPc, 1], [sx('Label column', 'ستون عنوان'), lc, setLc, 2]] as const).map(([lab, val, set, fb]) => (
              <label key={lab} className="label" style={{ display: 'grid', gap: 2 }}>{lab}
                <select className="select sm" value={tb.columns[colIdx(val, fb)]?.name} onChange={(e) => set(e.target.value)}>
                  {tb.columns.map((c) => <option key={c.name}>{c.name}</option>)}
                </select>
              </label>
            ))
          ) : (
            <>
              {([[sx('Step id column', 'ستون شناسهٔ مرحله'), idc, setIdc, 0], [sx('Description column', 'ستون شرح مرحله'), lc, setLc, 1], [sx('Next step id(s) column (comma between several)', 'ستون مرحلهٔ بعد (با ویرگول برای چند مرحله)'), nc, setNc, 2]] as const).map(([lab, val, set, fb]) => (
                <label key={lab} className="label" style={{ display: 'grid', gap: 2 }}>{lab}
                  <select className="select sm" value={tb.columns[colIdx(val, fb)]?.name} onChange={(e) => set(e.target.value)}>
                    {tb.columns.map((c) => <option key={c.name}>{c.name}</option>)}
                  </select>
                </label>
              ))}
              {([[sx('Shape column (optional: start, end, decision, data…)', 'ستون شکل (اختیاری: شروع، پایان، تصمیم، داده…)'), shc, setShc], [sx('Arrow label column (optional)', 'ستون برچسب پیکان (اختیاری)'), lkc, setLkc], [sx('Lane column (optional: department / role)', 'ستون مسیر شنا (اختیاری: بخش / نقش)'), lac, setLac]] as const).map(([lab, val, set]) => (
                <label key={lab} className="label" style={{ display: 'grid', gap: 2 }}>{lab}
                  <select className="select sm" value={val} onChange={(e) => set(e.target.value)}>
                    <option value="">—</option>
                    {tb.columns.map((c) => <option key={c.name}>{c.name}</option>)}
                  </select>
                </label>
              ))}
            </>
          )}
          <select className="select sm" value={dir} onChange={(e) => setDir(e.target.value as 'TD' | 'LR')} aria-label="direction">
            <option value="TD">{sx('Top → down', 'بالا به پایین')}</option>
            <option value="LR">{sx('Left → right', 'چپ به راست')}</option>
          </select>
          <button className="btn sm primary" data-testid="p-diagram-build" onClick={() => {
            if (mode === 'org') { onCode(diagramFromRows(tb.rows, { id: colIdx(idc, 0), parent: colIdx(pc, 1), label: colIdx(lc, 2) }, dir)); setWarn([]); }
            else {
              const r = diagramFromProcess(tb.rows, { id: colIdx(idc, 0), label: colIdx(lc, 1), next: colIdx(nc, 2), shape: optIdx(shc), link: optIdx(lkc), lane: optIdx(lac) }, dir);
              onCode(r.code); setWarn(r.warnings);
            }
            setOpen(false);
          }}>{sx('Build', 'ساخت')}</button>
        </div>
      )}
      {warn.length > 0 && (
        <ul className="hint" data-testid="p-diagram-warn" style={{ margin: 0, paddingInlineStart: 18 }}>{warn.slice(0, 5).map((w, i) => <li key={i}>{w}</li>)}</ul>
      )}
      <div className="row" style={{ gap: 6 }}>
        <button className="btn sm" data-testid="p-diagram-svg" onClick={exportSvg}>SVG</button>
        <button className="btn sm" data-testid="p-diagram-png" onClick={exportPng}>PNG</button>
        <button className="btn sm" data-testid="p-diagram-pdf" onClick={() => printPages(code, lang === 'fa', tables)}>PDF</button>
      </div>
    </div>
  );
}
