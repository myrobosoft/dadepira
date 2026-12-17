import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Modal } from './ui';
import { docShape, readShape, shapeImgHtml, writeShape } from '../core/shapeImg';
import { FILL_FX, FILL_FX_NAMES, METALS, METAL_NAMES, shapeBody, SHAPE_GROUPS, SHAPE_NAMES, dashArray, isLine, lineHeads, shapePath } from '../core/shapes';
import type { ArrangeOp, FillFx, MergeOp, MetalKind, ShapeStyle, ShapeType } from '../core/shapes';
import { useSx } from './sheet/sxText';
import { RibbonBtn } from './AppRibbon';

/** A shape drawn as SVG filling its box. */
export function ShapeView({ st, w, h }: { st: ShapeStyle; w: number; h: number }) {
  const line = isLine(st.type);
  const sw = line ? Math.max(1, st.strokeW) : st.strokeW;
  const da = dashArray(st.dash, sw);
  const W = Math.max(1, w);
  const H = Math.max(1, h);
  const rich = !line && (!!st.parts || (!!st.fx && st.fx !== 'solid') || (st.fillAlpha !== undefined && st.fillAlpha < 1));
  const inner = useMemo(() => (rich ? shapeBody(st, W, H) : ''), [st, W, H, rich]);
  return (
    <svg className="shape-svg" width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" overflow="visible" style={{ display: 'block', overflow: 'visible', filter: st.shadow ? 'drop-shadow(0 6px 8px rgba(0,0,0,.28))' : undefined }} data-testid="shape-svg" aria-hidden>
      <g opacity={st.opacity} transform={`rotate(${st.rotate ?? 0} ${W / 2} ${H / 2})`}>
        {rich ? <g dangerouslySetInnerHTML={{ __html: inner }} /> : <path d={shapePath(st.type, W, H)} fill={line ? 'none' : st.fill} stroke={st.stroke} strokeWidth={sw} strokeDasharray={da} strokeLinejoin="round" strokeLinecap="round" />}
        {lineHeads(st.type, W, H, sw).map((d, i) => <path key={i} d={d} fill={st.stroke} />)}
      </g>
      {st.text && (
        <text x={W / 2} y={H / 2} textAnchor="middle" dominantBaseline="central" fontSize={st.textSize ?? 24} fontWeight={st.bold ? 700 : 400} fill={st.textColor ?? '#fff'} style={{ pointerEvents: 'none' }}>{st.text}</text>
      )}
    </svg>
  );
}

/** A shape that fills its widget box, drawn at the box's real pixel size so strokes and text keep their proportions. */
export function ShapeWidgetBody({ st }: { st: ShapeStyle }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 200, h: 120 });
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setSize({ w: Math.max(20, el.clientWidth - 8), h: Math.max(20, el.clientHeight - 8) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="widget-shape" data-testid="widget-shape" style={{ width: '100%', height: '100%', padding: 4, boxSizing: 'border-box' }}>
      <ShapeView st={st} w={size.w} h={size.h} />
    </div>
  );
}

const COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#6250d6', '#e34948', '#111827', '#ffffff', '#9aa0ad'];

/** The picker (grouped gallery) used by Slides and Sheets. */
export function ShapeGallery({ onPick }: { onPick: (t: ShapeType) => void }) {
  const s = useSx();
  return (
    <div className="shape-gal" data-testid="shape-gallery">
      {SHAPE_GROUPS.map((g) => (
        <div key={g.en}>
          <div className="shape-gal-h">{s(g.en, g.fa)}</div>
          <div className="shape-gal-row">
            {g.types.map((t) => (
              <button key={t} type="button" className="shape-gal-btn" data-testid={`shape-${t}`} title={s(...SHAPE_NAMES[t])} aria-label={s(...SHAPE_NAMES[t])} onClick={() => onPick(t)}>
                <svg viewBox="0 0 40 28" width={34} height={24}>
                  <g transform="translate(3 2)"><path d={shapePath(t, 34, 24)} fill={isLine(t) ? 'none' : 'currentColor'} fillOpacity={0.85} stroke="currentColor" strokeWidth={isLine(t) ? 2 : 1} />
                    {lineHeads(t, 34, 24, 1.5).map((d, i) => <path key={i} d={d} fill="currentColor" />)}</g>
                </svg>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Fill, outline, text, rotation… of a shape. */
export function ShapeProps({ st, onChange }: { st: ShapeStyle; onChange: (p: Partial<ShapeStyle>) => void }) {
  const s = useSx();
  const line = isLine(st.type);
  const swatches = (cur: string, key: 'fill' | 'fill2' | 'stroke' | 'textColor', none?: boolean) => (
    <div className="shape-sw">
      {none && <button type="button" className={`shape-swb${cur === 'none' ? ' on' : ''}`} title={s('None', 'بدون')} onClick={() => onChange({ [key]: 'none' })}>⊘</button>}
      {COLORS.map((c) => <button key={c} type="button" className={`shape-swb${cur === c ? ' on' : ''}`} style={{ background: c }} aria-label={c} data-testid={`shape-${key}-${c}`} onClick={() => onChange({ [key]: c })} />)}
      <input type="color" aria-label={s('Custom colour', 'رنگ دلخواه')} value={/^#[0-9a-f]{6}$/i.test(cur) ? cur : '#2a78d6'} onChange={(e) => onChange({ [key]: e.target.value })} />
    </div>
  );
  return (
    <div className="col" style={{ gap: 10 }} data-testid="shape-props">
      {!st.parts && <div className="field">
        <label className="label" htmlFor="sh-type">{s('Shape', 'شکل')}</label>
        <select id="sh-type" className="select" data-testid="sh-type" value={st.type} onChange={(e) => onChange({ type: e.target.value as ShapeType })}>
          {SHAPE_GROUPS.map((g) => <optgroup key={g.en} label={s(g.en, g.fa)}>{g.types.map((t) => <option key={t} value={t}>{s(...SHAPE_NAMES[t])}</option>)}</optgroup>)}
        </select>
      </div>}
      {!line && <div className="field"><span className="label">{s('Fill', 'پر کردن')}</span>{swatches(st.fill, 'fill', true)}</div>}
      {!line && !st.parts?.length && (
        <div className="field">
          <label className="label" htmlFor="sh-fx">{s('Fill effect', 'افکت پر کردن')}</label>
          <select id="sh-fx" className="select" data-testid="sh-fx" value={st.fx ?? 'solid'} onChange={(e) => onChange({ fx: e.target.value as FillFx })}>
            {FILL_FX.map((k) => <option key={k} value={k}>{s(...FILL_FX_NAMES[k])}</option>)}
          </select>
        </div>
      )}
      {!line && !!st.parts?.length && (
        <div className="field">
          <label className="label" htmlFor="sh-fx">{s('Fill effect', 'افکت پر کردن')}</label>
          <select id="sh-fx" className="select" data-testid="sh-fx" value={st.fx ?? 'solid'} onChange={(e) => onChange({ fx: e.target.value as FillFx })}>
            {(['solid', 'linear', 'radial', 'metal'] as FillFx[]).map((k) => <option key={k} value={k}>{s(...FILL_FX_NAMES[k])}</option>)}
          </select>
        </div>
      )}
      {!line && (st.fx === 'linear' || st.fx === 'radial' || st.fx === 'glossy') && <div className="field"><span className="label">{s('Second colour', 'رنگ دوم')}</span>{swatches(st.fill2 ?? '#ffffff', 'fill2')}</div>}
      {!line && st.fx === 'metal' && (
        <div className="field"><label className="label" htmlFor="sh-metal">{s('Metal', 'نوع فلز')}</label>
          <select id="sh-metal" className="select" data-testid="sh-metal" value={st.metal ?? 'gold'} onChange={(e) => onChange({ metal: e.target.value as MetalKind })}>{METALS.map((k) => <option key={k} value={k}>{s(...METAL_NAMES[k])}</option>)}</select></div>
      )}
      {!line && (st.fx === 'linear' || st.fx === 'metal' || st.fx === 'frosted') && (
        <div className="field"><label className="label" htmlFor="sh-ang">{s('Angle', 'زاویه')}: {st.angle ?? (st.fx === 'metal' ? 135 : 90)}°</label><input id="sh-ang" data-testid="sh-ang" type="range" min={0} max={359} value={st.angle ?? (st.fx === 'metal' ? 135 : 90)} onChange={(e) => onChange({ angle: Number(e.target.value) })} /></div>
      )}
      {!line && (
        <div className="field"><label className="label" htmlFor="sh-fa">{s('Fill transparency', 'شفافیت پر شدن')}: {Math.round((1 - (st.fillAlpha ?? 1)) * 100)}%</label><input id="sh-fa" data-testid="sh-fa" type="range" min={0} max={95} value={Math.round((1 - (st.fillAlpha ?? 1)) * 100)} onChange={(e) => onChange({ fillAlpha: 1 - Number(e.target.value) / 100 })} /></div>
      )}
      <div className="field"><span className="label">{line ? s('Colour', 'رنگ') : s('Outline', 'خط دور')}</span>{swatches(st.stroke, 'stroke', !line)}</div>
      <div className="row" style={{ gap: 8 }}>
        <div style={{ flex: 1 }}><label className="label" htmlFor="sh-w">{s('Weight', 'ضخامت')}</label><input id="sh-w" data-testid="sh-w" className="input" type="number" min={0} max={40} dir="ltr" value={st.strokeW} onChange={(e) => onChange({ strokeW: Math.max(0, Math.min(40, Number(e.target.value) || 0)) })} /></div>
        <div style={{ flex: 1 }}><label className="label" htmlFor="sh-dash">{s('Style', 'سبک')}</label>
          <select id="sh-dash" className="select" value={st.dash ?? 'solid'} onChange={(e) => onChange({ dash: e.target.value as ShapeStyle['dash'] })}>
            <option value="solid">{s('Solid', 'ساده')}</option><option value="dashed">{s('Dashed', 'خط‌چین')}</option><option value="dotted">{s('Dotted', 'نقطه‌چین')}</option>
          </select></div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <div style={{ flex: 1 }}><label className="label" htmlFor="sh-op">{s('Opacity', 'شفافیت')}: {Math.round(st.opacity * 100)}%</label><input id="sh-op" data-testid="sh-op" type="range" min={5} max={100} value={Math.round(st.opacity * 100)} onChange={(e) => onChange({ opacity: Number(e.target.value) / 100 })} /></div>
        <div style={{ flex: 1 }}><label className="label" htmlFor="sh-rot">{s('Rotate', 'چرخش')}: {st.rotate ?? 0}°</label><input id="sh-rot" data-testid="sh-rot" type="range" min={0} max={359} value={st.rotate ?? 0} onChange={(e) => onChange({ rotate: Number(e.target.value) })} /></div>
      </div>
      <label className="check"><input type="checkbox" checked={!!st.shadow} onChange={(e) => onChange({ shadow: e.target.checked })} />{s('Shadow', 'سایه')}</label>
      {!line && (
        <>
          <div className="field"><label className="label" htmlFor="sh-text">{s('Text in shape', 'متن داخل شکل')}</label><input id="sh-text" data-testid="sh-text" className="input" dir="auto" value={st.text ?? ''} onChange={(e) => onChange({ text: e.target.value })} /></div>
          {!!st.text && (
            <>
              <div className="row" style={{ gap: 8 }}>
                <div style={{ flex: 1 }}><label className="label" htmlFor="sh-ts">{s('Text size', 'اندازه متن')}</label><input id="sh-ts" className="input" type="number" min={8} max={200} dir="ltr" value={st.textSize ?? 24} onChange={(e) => onChange({ textSize: Math.max(8, Math.min(200, Number(e.target.value) || 24)) })} /></div>
                <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={!!st.bold} onChange={(e) => onChange({ bold: e.target.checked })} />{s('Bold', 'پررنگ')}</label>
              </div>
              <div className="field"><span className="label">{s('Text colour', 'رنگ متن')}</span>{swatches(st.textColor ?? '#ffffff', 'textColor')}</div>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Layer order, merge and break-apart buttons (callbacks supplied by the host: slide, sheet…). */
export function ShapeArrange({ onArrange, canMergeNow, onMerge, onBreak, merged }: { onArrange: (op: ArrangeOp) => void; canMergeNow: boolean; onMerge: (op: MergeOp) => void; onBreak?: () => void; merged: boolean }) {
  const s = useSx();
  return (
    <div className="col" style={{ gap: 6 }} data-testid="shape-arrange">
      <span className="label">{s('Order', 'ترتیب لایه‌ها')}</span>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        <button className="btn sm" data-testid="arr-front" onClick={() => onArrange('front')}>{s('Bring to front', 'به جلو')}</button>
        <button className="btn sm" data-testid="arr-forward" onClick={() => onArrange('forward')}>{s('Forward', 'یک لایه جلو')}</button>
        <button className="btn sm" data-testid="arr-backward" onClick={() => onArrange('backward')}>{s('Backward', 'یک لایه عقب')}</button>
        <button className="btn sm" data-testid="arr-back" onClick={() => onArrange('back')}>{s('Send to back', 'به عقب')}</button>
      </div>
      <span className="label">{s('Merge with overlapping shapes', 'ادغام با شکل‌های هم‌پوشان')}</span>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        {(['union', 'combine', 'intersect', 'subtract'] as MergeOp[]).map((op) => (
          <button key={op} className="btn sm" disabled={!canMergeNow} data-testid={`merge-${op}`} onClick={() => onMerge(op)}>
            {op === 'union' ? s('Union', 'اجتماع') : op === 'combine' ? s('Combine', 'ترکیب') : op === 'intersect' ? s('Intersect', 'اشتراک') : s('Subtract', 'تفریق')}
          </button>
        ))}
        {merged && onBreak && <button className="btn sm" data-testid="merge-break" onClick={onBreak}>{s('Break apart', 'جداسازی')}</button>}
      </div>
      {!canMergeNow && !merged && <span className="hint">{s('Place another shape over this one to merge them.', 'برای ادغام، شکل دیگری را روی این شکل بگذارید.')}</span>}
    </div>
  );
}

/** Shape button for rich-text editors (reports, forms): inserts at the cursor, double-click on a shape edits it. */
export function ShapeTools({ host, getEditor, onSaved, disabled, testId, ribbon }: { ribbon?: boolean; host: RefObject<HTMLElement | null>; getEditor: () => { getHtml(): string; setHtml(h: string): void } | null; onSaved: () => void; disabled?: boolean; testId: string }) {
  const s = useSx();
  const [menu, setMenu] = useState(false);
  const [pop, setPop] = useState<{ top: number; start: number } | null>(null);
  const [edit, setEdit] = useState<{ img: HTMLImageElement; st: ShapeStyle } | null>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const onDbl = (e: MouseEvent) => {
      const img = (e.target as HTMLElement | null)?.closest?.('img[data-shape]') as HTMLImageElement | null;
      const st = img ? readShape(img) : null;
      if (img && st) { e.preventDefault(); setEdit({ img, st }); }
    };
    el.addEventListener('dblclick', onDbl);
    return () => el.removeEventListener('dblclick', onDbl);
  });
  const insert = (type: ShapeType) => {
    setMenu(false);
    setPop(null);
    const ed = getEditor();
    if (!ed) return;
    const html = shapeImgHtml(docShape(type));
    const sel = window.getSelection();
    if (!(sel && sel.rangeCount > 0 && host.current?.contains(sel.anchorNode) && document.execCommand('insertHTML', false, html))) ed.setHtml(ed.getHtml() + `<p>${html}</p>`);
    onSaved();
  };
  const change = (p: Partial<ShapeStyle>) => setEdit((cur) => { if (!cur) return cur; const st = { ...cur.st, ...p }; writeShape(cur.img, st); return { ...cur, st }; });
  return (
    <>
      {ribbon ? (
        <>
          <RibbonBtn glyph="◇" label={s('Shapes', 'شکل‌ها')} data-testid={testId} disabled={disabled} aria-expanded={!!pop} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { if (pop) { setPop(null); return; } const r = e.currentTarget.getBoundingClientRect(); const rtl = document.documentElement.dir === 'rtl'; setPop({ top: r.bottom + 6, start: Math.max(8, Math.min(rtl ? window.innerWidth - r.right : r.left, window.innerWidth - 340)) }); }} />
          {pop && (
            <>
              <div className="shape-veil" onMouseDown={(e) => { e.preventDefault(); setPop(null); }} />
              <div className="shape-pop fixed" style={{ top: pop.top, insetInlineStart: pop.start }}><ShapeGallery onPick={insert} /></div>
            </>
          )}
        </>
      ) : (
      <span className="shape-menu-wrap">
        <button className="btn" data-testid={testId} disabled={disabled} aria-expanded={menu} onMouseDown={(e) => e.preventDefault()} onClick={() => setMenu((v) => !v)}>◇ {s('Shapes', 'شکل‌ها')}</button>
        {menu && <div className="shape-pop"><ShapeGallery onPick={insert} /></div>}
      </span>
      )}
      {edit && (
        <Modal title={s('Format shape', 'قالب‌بندی شکل')} onClose={() => { setEdit(null); onSaved(); }} footer={<>
          <button className="btn danger" data-testid="docshape-del" onClick={() => { edit.img.remove(); setEdit(null); onSaved(); }}>{s('Delete', 'حذف')}</button>
          <button className="btn primary" data-testid="docshape-close" onClick={() => { setEdit(null); onSaved(); }}>{s('Close', 'بستن')}</button></>}>
          <div className="sx-fc-body"><ShapeProps st={edit.st} onChange={change} /></div>
        </Modal>
      )}
    </>
  );
}
