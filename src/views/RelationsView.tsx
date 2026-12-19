import { UndoBar } from '../components/UndoBar';
import { RibbonBtn, RibbonGroup, RibbonTab } from '../components/AppRibbon';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanelToggle, usePanelClasses } from '../components/PanelToggle';
import type { PointerEvent as RPointerEvent } from 'react';
import { Icon } from '../components/Icon';
import { isUnique, relationStats } from '../core/relations';
import type { JoinType, Relation, Table, TablePos } from '../core/types';
import { JOIN_TYPES } from '../core/types';
import { useFmt, useT } from '../i18n';
import { auditIntegrity, ends } from '../core/integrity';
import { createMasterDetailForm, addRelation, deleteRelation, detectRelations, flipRelation, resetLayout, setLayout, setTablePos, toast, setView, updateRelation } from '../store/actions';
import { useStore } from '../store/store';

const W = 220;
const HEAD = 38;
const ROW = 30;
const GAP_X = 64;
const GAP_Y = 50;
const PAD = 40;

function tableHeight(t: Table): number {
  return HEAD + Math.max(1, t.columns.length) * ROW;
}

/**
 * Lays tables out in rows of three. The most-connected table of each row goes in the middle,
 * so related tables sit next to each other and lines rarely cross a third table.
 */
function autoLayout(tables: Table[], relations: Relation[]): Record<string, TablePos> {
  const degree = (n: string) => relations.filter((r) => r.fromTable === n || r.toTable === n).length;
  const sorted = tables.map((t, i) => ({ t, i })).sort((a, b) => degree(b.t.name) - degree(a.t.name) || a.i - b.i).map((x) => x.t);
  const out: Record<string, TablePos> = {};
  let y = PAD;
  for (let i = 0; i < sorted.length; i += 3) {
    const c = sorted.slice(i, i + 3);
    const rowTables = c.length === 3 ? [c[1], c[0], c[2]] : c;
    rowTables.forEach((t, k) => {
      out[t.name] = { x: PAD + k * (W + GAP_X), y };
    });
    y += Math.max(...rowTables.map(tableHeight)) + GAP_Y;
  }
  return out;
}

/** Positions for tables that have none yet: a full auto layout, or a new row under tables already placed. */
function placeMissing(tables: Table[], relations: Relation[], stored: Record<string, TablePos>): Record<string, TablePos> {
  const missing = tables.filter((t) => !stored[t.name]);
  if (missing.length === 0) return {};
  const placed = tables.filter((t) => stored[t.name]);
  if (placed.length === 0) return autoLayout(tables, relations);
  let y = Math.max(...placed.map((t) => stored[t.name].y + tableHeight(t))) + GAP_Y;
  const out: Record<string, TablePos> = {};
  missing.forEach((t, i) => {
    const k = i % 3;
    out[t.name] = { x: PAD + k * (W + GAP_X), y };
    if (k === 2) y += tableHeight(t) + GAP_Y;
  });
  return out;
}

interface DragLink {
  table: string;
  col: number;
  x: number;
  y: number;
}

export function RelationsView() {
  const pc = usePanelClasses(['rel']);
  const lang = useStore((s) => s.lang);
  const t = useT();
  const fmt = useFmt();
  const tables = useStore((s) => s.tables);
  const relations = useStore((s) => s.relations);
  const stored = useStore((s) => s.layout);

  // Freeze auto-placed positions into the project, so tables never jump around when relations change.
  const missing = useMemo(() => placeMissing(tables, relations, stored), [tables, relations, stored]);
  const pos = useMemo(() => ({ ...missing, ...stored }), [missing, stored]);
  useEffect(() => {
    if (Object.keys(missing).length > 0) setLayout({ ...stored, ...missing });
  }, [missing, stored]);

  const [hot, setHot] = useState<string | null>(null);
  const [link, setLink] = useState<DragLink | null>(null);
  const [target, setTarget] = useState<{ table: string; col: number } | null>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const sx = (en: string, fa: string) => (lang === 'fa' ? fa : en);
  const [zoom, setZoom] = useState(1);
  const [selTable, setSelTable] = useState<string | null>(null);
  const [openRel, setOpenRel] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showTypes, setShowTypes] = useState(false);
  const [nw, setNw] = useState({ ft: '', fc: '', tt: '', tc: '' });

  if (tables.length === 0) {
    return (
      <div className="empty">
        <div className="empty-inner">
          <Icon name="relations" size={44} />
          <h2>{t('rel.emptyTitle')}</h2>
          <p>{t('rel.emptyText')}</p>
          <div className="empty-actions">
            <button className="btn primary" onClick={() => setView('data')}>
              {t('nav.data')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const colIndex = (tb: string, col: string) => tables.find((x) => x.name === tb)?.columns.findIndex((c) => c.name === col) ?? -1;

  /** Anchor point of a column on the side of its table that faces the other end. */
  const anchor = (tb: string, col: string, other: string): { x: number; y: number; dir: 1 | -1 } | null => {
    const p = pos[tb];
    const o = pos[other];
    const ci = colIndex(tb, col);
    if (!p || !o || ci < 0) return null;
    const y = p.y + HEAD + ci * ROW + ROW / 2;
    if (p.x + W + 20 <= o.x) return { x: p.x + W, y, dir: 1 };
    if (o.x + W + 20 <= p.x) return { x: p.x, y, dir: -1 };
    return { x: p.x + W, y, dir: 1 };
  };

  const pathFor = (r: Relation): string | null => {
    const a = anchor(r.fromTable, r.fromColumn, r.toTable);
    const b = anchor(r.toTable, r.toColumn, r.fromTable);
    if (!a || !b) return null;
    const loop = a.dir === b.dir;
    const k = loop ? 70 : Math.max(50, Math.abs(b.x - a.x) / 2);
    return `M ${a.x} ${a.y} C ${a.x + a.dir * k} ${a.y}, ${b.x + b.dir * k} ${b.y}, ${b.x} ${b.y}`;
  };

  const width = Math.max(...tables.map((tb) => pos[tb.name].x + W)) + 220;
  const height = Math.max(...tables.map((tb) => pos[tb.name].y + tableHeight(tb))) + 160;

  const toCanvas = (e: { clientX: number; clientY: number }) => {
    const r = innerRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  };

  // ---- dragging a table by its header
  const onHeadDown = (e: RPointerEvent<HTMLDivElement>, name: string) => {
    if (e.button !== 0) return;
    const start = toCanvas(e);
    const origin = pos[name];
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const p = toCanvas(ev);
      setTablePos(name, Math.max(8, Math.round(origin.x + p.x - start.x)), Math.max(8, Math.round(origin.y + p.y - start.y)));
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  // ---- dragging a link from a column port
  const onPortDown = (e: RPointerEvent<HTMLSpanElement>, table: string, col: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const p0 = toCanvas(e);
    setLink({ table, col, x: p0.x, y: p0.y });
    const hit = (ev: PointerEvent) => {
      const node = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-col]');
      if (!node) return null;
      const tb = node.dataset.table!;
      const ci = Number(node.dataset.col);
      return tb === table ? null : { table: tb, col: ci };
    };
    const move = (ev: PointerEvent) => {
      const p = toCanvas(ev);
      setLink({ table, col, x: p.x, y: p.y });
      setTarget(hit(ev));
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      const h = ev.type === 'pointerup' ? hit(ev) : null;
      setLink(null);
      setTarget(null);
      if (!h) return;
      const a = tables.find((x) => x.name === table)!;
      const b = tables.find((x) => x.name === h.table)!;
      // Many-to-one: the side whose column identifies rows (is unique) becomes the "to" end.
      const aUnique = isUnique(a, col);
      const bUnique = isUnique(b, h.col);
      const flip = aUnique && !bUnique;
      const [from, to] = flip
        ? [{ tb: b.name, c: b.columns[h.col].name }, { tb: a.name, c: a.columns[col].name }]
        : [{ tb: a.name, c: a.columns[col].name }, { tb: b.name, c: b.columns[h.col].name }];
      if (addRelation(from.tb, from.c, to.tb, to.c)) toast('success', t('rel.added'));
      else toast('info', t('rel.exists'));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const onDetect = () => {
    const n = detectRelations();
    toast(n > 0 ? 'success' : 'info', n > 0 ? t('rel.detected', { n: fmt(n) }) : t('rel.noneFound'));
  };

  const linkedCols = new Set<string>();
  for (const r of relations) {
    linkedCols.add(`${r.fromTable}\t${r.fromColumn}`);
    linkedCols.add(`${r.toTable}\t${r.toColumn}`);
  }
  const hotRel = relations.find((r) => r.id === hot);

  const draft = (() => {
    if (!link) return null;
    const tb = tables.find((x) => x.name === link.table);
    const p = pos[link.table];
    if (!tb || !p) return null;
    const y = p.y + HEAD + link.col * ROW + ROW / 2;
    const dir = link.x >= p.x + W / 2 ? 1 : -1;
    const x = dir === 1 ? p.x + W : p.x;
    const k = Math.max(40, Math.abs(link.x - x) / 2);
    return `M ${x} ${y} C ${x + dir * k} ${y}, ${link.x - dir * k} ${link.y}, ${link.x} ${link.y}`;
  })();

  return (
    <div className={`rel-layout ${pc}`}>
      <PanelToggle id="rel" side="end" label={lang === 'fa' ? 'جمع/باز کردن پنل کناری' : 'Toggle side panel'} />
      <RibbonTab id="rel-home" label={sx('Relationships', 'رابطه‌ها')} order={10}>
        <RibbonGroup label={sx('Relationships', 'رابطه‌ها')}>
          <RibbonBtn icon="sparkle" label={t('rel.detect')} data-testid="rel-detect" onClick={onDetect} />
          <RibbonBtn icon="reset" label={t('rel.reset')} data-testid="rel-reset" onClick={resetLayout} />
        </RibbonGroup>
      </RibbonTab>
      <RibbonTab id="rel-view" label={sx('View', 'نما')} order={20}>
        <RibbonGroup label={sx('Find and show', 'جست‌وجو و نمایش')}>
          <input className="input sm" style={{ width: 150, alignSelf: 'center' }} placeholder={sx('Find table…', 'جست‌وجوی جدول…')} value={search} onChange={(e) => setSearch(e.target.value)} data-testid="rel-search" aria-label={sx('Find table', 'جست‌وجوی جدول')} />
          <label className="sx-chk" style={{ fontSize: 12.5, alignSelf: 'center' }}><input type="checkbox" checked={showTypes} onChange={(e) => setShowTypes(e.target.checked)} data-testid="rel-types" /> {sx('Types', 'نوع ستون')}</label>
        </RibbonGroup>
        <RibbonGroup label={sx('Zoom', 'بزرگ‌نمایی')}>
          <RibbonBtn glyph="−" label={sx('Zoom out', 'کوچک‌نمایی')} data-testid="rel-zoom-out" onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.1).toFixed(2)))} />
          <RibbonBtn glyph={`${Math.round(zoom * 100)}%`} label={sx('Reset zoom', 'اندازهٔ اصلی')} data-testid="rel-zoom-reset" onClick={() => setZoom(1)} />
          <RibbonBtn glyph="+" label={sx('Zoom in', 'بزرگ‌نمایی')} data-testid="rel-zoom-in" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2)))} />
          <RibbonBtn glyph="⤢" label={sx('Fit', 'جاگیری')} data-testid="rel-fit" onClick={() => { const c = innerRef.current?.parentElement; if (c) setZoom(Math.max(0.4, Math.min(1.2, +Math.min(c.clientWidth / width, c.clientHeight / height).toFixed(2)))); }} />
        </RibbonGroup>
      </RibbonTab>
      <div className="rel-main">
        <div className="sheet-toolbar">
          <h3>{t('rel.title')}</h3>
          <span className="hint">{t('rel.hint')}</span>
          <span className="spacer" />
          <UndoBar section="relations" />
        </div>
        <div className="rel-canvas">
          <div className="rel-inner" ref={innerRef} style={{ width, height, transform: zoom === 1 ? undefined : `scale(${zoom})`, transformOrigin: '0 0' }}>
            <svg className="rel-svg" width={width} height={height}>
              {relations.map((r) => {
                const d = pathFor(r);
                if (!d) return null;
                const a = anchor(r.fromTable, r.fromColumn, r.toTable)!;
                const b = anchor(r.toTable, r.toColumn, r.fromTable)!;
                const touches = selTable !== null && (r.fromTable === selTable || r.toTable === selTable);
                const cls = hot ? (hot === r.id ? 'hot' : 'dim') : selTable !== null ? (touches ? 'hot' : 'dim') : r.off ? 'dim' : '';
                return (
                  <g key={r.id}>
                    <path className={`rel-line ${cls}`} d={d} />
                    {/* crow's-foot style: dot on the "many" end, bar on the "one" end */}
                    <circle className="rel-end" cx={a.x} cy={a.y} r={4} />
                    <rect className="rel-end" x={b.x - 2} y={b.y - 7} width={4} height={14} rx={1} />
                  </g>
                );
              })}
              {draft && <path className="rel-line draft" d={draft} />}
            </svg>

            {tables.map((tb) => {
              const p = pos[tb.name];
              return (
                <div key={tb.name} className={`rel-table${selTable === tb.name ? ' sel' : ''}${search && !tb.name.toLowerCase().includes(search.toLowerCase()) ? ' faded' : ''}`} style={{ left: p.x, top: p.y }}>
                  <div className="rel-head" onPointerDown={(e) => { setSelTable((x) => (x === tb.name && e.detail > 1 ? null : tb.name)); onHeadDown(e, tb.name); }}>
                    <Icon name="table" size={16} />
                    <span className="truncate" dir="auto">
                      {tb.name}
                    </span>
                  </div>
                  {tb.columns.map((c, ci) => {
                    const linked = linkedCols.has(`${tb.name}\t${c.name}`);
                    const isTarget = target?.table === tb.name && target.col === ci;
                    const isHot =
                      hotRel &&
                      ((hotRel.fromTable === tb.name && hotRel.fromColumn === c.name) ||
                        (hotRel.toTable === tb.name && hotRel.toColumn === c.name));
                    return (
                      <div
                        key={ci}
                        className={`rel-col${linked ? ' linked' : ''}${isTarget || isHot ? ' target' : ''}`}
                        data-table={tb.name}
                        data-col={ci}
                        style={{ ['--chip' as string]: `var(--t-${c.type})` }}
                      >
                        <span className="port l" onPointerDown={(e) => onPortDown(e, tb.name, ci)} />
                        <span className="tdot" />
                        <span className="truncate grow" dir="auto">
                          {c.name}
                        </span>
                        {showTypes && <span className="hint" style={{ fontSize: 10 }}>{c.type}</span>}
                        <span className="port r" onPointerDown={(e) => onPortDown(e, tb.name, ci)} />
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <aside className="rel-side">
        <div style={{ fontWeight: 650 }}>{t('rel.list', { n: fmt(relations.length) })}</div>
        {relations.length === 0 && <div className="hint">{t('rel.none')}</div>}
        {relations.map((r) => {
          const open = openRel === r.id;
          const st = open ? relationStats(tables, r) : null;
          return (
            <div key={r.id} className={`rel-item col${r.off ? ' off' : ''}`} style={{ flexDirection: 'column', alignItems: 'stretch' }} onMouseEnter={() => setHot(r.id)} onMouseLeave={() => setHot(null)} data-testid="rel-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }} onClick={() => setOpenRel(open ? null : r.id)}>
                <div className="path grow">
                  <span className="truncate" dir="auto">
                    {r.fromTable}.<b>{r.fromColumn}</b>
                  </span>
                  <span className="arrow">{t('rel.refers')}</span>
                  <span className="truncate" dir="auto">
                    {r.toTable}.<b>{r.toColumn}</b>
                  </span>
                </div>
                <button className="btn ghost danger icon-only sm" onClick={(e) => { e.stopPropagation(); deleteRelation(r.id); }} aria-label={t('common.delete')} title={t('common.delete')}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
              {open && (
                <div className="rel-opts" data-testid="rel-opts" style={{ display: 'grid', gap: 6, paddingTop: 6 }}>
                  <label className="field"><span className="label">{sx('Relationship', 'نوع رابطه')}</span>
                    <select className="input sm" value={r.card ?? 'N:1'} onChange={(e) => updateRelation(r.id, { card: e.target.value as Relation['card'] })} data-testid="rel-card">
                      <option value="N:1">{sx('Many to one (N:1)', 'چند به یک (N:1)')}</option>
                      <option value="1:1">{sx('One to one (1:1)', 'یک به یک (1:1)')}</option>
                      <option value="1:N">{sx('One to many (1:N)', 'یک به چند (1:N)')}</option>
                      <option value="N:N">{sx('Many to many (N:N)', 'چند به چند (N:N)')}</option>
                    </select></label>
                  <label className="field"><span className="label">{sx('Default join in queries', 'نوع join پیش‌فرض در کوئری')}</span>
                    <select className="input sm" value={r.join ?? 'INNER'} onChange={(e) => updateRelation(r.id, { join: e.target.value as JoinType })} data-testid="rel-join">
                      {JOIN_TYPES.map((j) => <option key={j} value={j}>{j}</option>)}
                    </select></label>
                  <label className="sx-chk"><input type="checkbox" checked={!r.off} onChange={(e) => updateRelation(r.id, { off: e.target.checked ? undefined : true })} data-testid="rel-active" /> {sx('Active (used for join suggestions)', 'فعال (برای پیشنهاد join)')}</label>
                  <IntegrityBox r={r} />
                  {r.card !== 'N:N' && <button className="btn sm" data-testid="rel-mdform" onClick={() => createMasterDetailForm(r.id)}>{sx('Create master–detail form', 'ساخت فرم اصلی–جزئی')}</button>}
                  <input className="input sm" placeholder={sx('Note…', 'یادداشت…')} value={r.note ?? ''} onChange={(e) => updateRelation(r.id, { note: e.target.value || undefined })} />
                  <button className="btn sm" onClick={() => flipRelation(r.id)} data-testid="rel-flip">{sx('Swap direction', 'جابه‌جایی جهت')}</button>
                  {st && (
                    <div className="hint" data-testid="rel-stats" style={{ lineHeight: 1.6 }}>
                      <div>{sx('Data cardinality', 'رابطهٔ واقعی داده‌ها')}: <b dir="ltr">{st.actual}</b>{r.card && r.card !== st.actual ? ` ⚠ ${sx('differs from declared', 'با رابطهٔ تعریف‌شده فرق دارد')}` : ''}</div>
                      <div>{st.orphans === 0 ? `✓ ${sx('No broken references', 'مرجع بدون مقصد وجود ندارد')}` : `⚠ ${st.orphans} / ${st.fromRows} ${sx('values have no match in', 'مقدار در')} ${r.toTable} ${sx('', 'پیدا نشد')}: ${st.samples.join(', ')}`}</div>
                      {st.toDuplicates && <div>⚠ {sx('The “to” column has duplicate values', 'ستون مقصد مقدار تکراری دارد')}</div>}
                      <div>{st.unusedTo} {sx('rows of', 'ردیف از')} {r.toTable} {sx('are never referenced', 'هیچ‌جا ارجاع داده نشده‌اند')}</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <details style={{ marginTop: 8 }} data-testid="rel-new">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{sx('New relation…', 'رابطهٔ جدید…')}</summary>
          <div style={{ display: 'grid', gap: 6, paddingTop: 6 }}>
            {(['f', 't'] as const).map((k) => {
              const tn = k === 'f' ? nw.ft : nw.tt;
              const tb = tables.find((x) => x.name === tn);
              return (
                <div key={k} style={{ display: 'flex', gap: 4 }}>
                  <select className="input sm" style={{ flex: 1 }} value={tn} onChange={(e) => setNw(k === 'f' ? { ...nw, ft: e.target.value, fc: '' } : { ...nw, tt: e.target.value, tc: '' })} data-testid={`rel-new-${k}t`}>
                    <option value="">{k === 'f' ? sx('From table', 'جدول مبدأ') : sx('To table', 'جدول مقصد')}</option>
                    {tables.map((x) => <option key={x.name}>{x.name}</option>)}
                  </select>
                  <select className="input sm" style={{ flex: 1 }} value={k === 'f' ? nw.fc : nw.tc} onChange={(e) => setNw(k === 'f' ? { ...nw, fc: e.target.value } : { ...nw, tc: e.target.value })} data-testid={`rel-new-${k}c`}>
                    <option value="">{sx('Column', 'ستون')}</option>
                    {tb?.columns.map((c) => <option key={c.name}>{c.name}</option>)}
                  </select>
                </div>
              );
            })}
            <button className="btn sm primary" disabled={!nw.ft || !nw.fc || !nw.tt || !nw.tc || nw.ft === nw.tt} data-testid="rel-new-add" onClick={() => { if (addRelation(nw.ft, nw.fc, nw.tt, nw.tc)) { toast('success', t('rel.added')); setNw({ ft: '', fc: '', tt: '', tc: '' }); } else toast('info', t('rel.exists')); }}>{sx('Add', 'افزودن')}</button>
          </div>
        </details>
        <div className="hint" style={{ marginTop: 'auto' }}>
          {t('rel.legend')}
        </div>
      </aside>
    </div>
  );
}


/** Referential-integrity rules of one relation (like Access “Enforce referential integrity”). */
function IntegrityBox({ r }: { r: Relation }) {
  const lang = useStore((x) => x.lang);
  const sx = (en: string, fa: string) => (lang === 'fa' ? fa : en);
  const tables = useStore((x) => x.tables);
  const relations = useStore((x) => x.relations);
  const ig = r.integrity ?? {};
  const set = (patch: Partial<NonNullable<Relation['integrity']>>) => updateRelation(r.id, { integrity: { ...ig, ...patch } });
  const e = ends(r);
  if (!e) return <div className="hint">{sx('Many-to-many relations have no integrity rules.', 'رابطهٔ چند به چند قانون یکپارچگی ندارد.')}</div>;
  const orphans = ig.enforce ? auditIntegrity(tables, relations.filter((x) => x.id === r.id)) : [];
  return (
    <div className="field" data-testid="rel-integrity" style={{ display: 'grid', gap: 4 }}>
      <label className="sx-chk"><input type="checkbox" data-testid="rel-enforce" checked={!!ig.enforce} onChange={(ev) => set({ enforce: ev.target.checked })} /> {sx('Enforce referential integrity', 'اعمال یکپارچگی ارجاعی')}</label>
      <div className="hint">{sx(`Parent: ${e.parent.table}.${e.parent.column} · child: ${e.child.table}.${e.child.column}. A child value must exist in the parent.`, `والد: ${e.parent.table}.${e.parent.column} · فرزند: ${e.child.table}.${e.child.column}. مقدار فرزند باید در والد باشد.`)}</div>
      {ig.enforce && (
        <>
          <label className="field"><span className="label">{sx('When a parent row is deleted', 'هنگام حذف ردیف والد')}</span>
            <select className="input sm" data-testid="rel-ondelete" value={ig.onDelete ?? 'restrict'} onChange={(ev) => set({ onDelete: ev.target.value as 'restrict' | 'cascade' | 'setnull' })}>
              <option value="restrict">{sx('Refuse while children exist', 'ممنوع تا وقتی فرزند دارد')}</option>
              <option value="cascade">{sx('Delete the children too (cascade)', 'فرزندها هم حذف شوند (آبشاری)')}</option>
              <option value="setnull">{sx('Empty the children’s key', 'کلید فرزندها خالی شود')}</option>
            </select></label>
          <label className="field"><span className="label">{sx('When a parent key is changed', 'هنگام تغییر کلید والد')}</span>
            <select className="input sm" data-testid="rel-onupdate" value={ig.onUpdate ?? 'restrict'} onChange={(ev) => set({ onUpdate: ev.target.value as 'restrict' | 'cascade' })}>
              <option value="restrict">{sx('Refuse while children exist', 'ممنوع تا وقتی فرزند دارد')}</option>
              <option value="cascade">{sx('Change the children too (cascade)', 'فرزندها هم عوض شوند (آبشاری)')}</option>
            </select></label>
          {orphans.length > 0
            ? <div className="hint" data-testid="rel-orphans" style={{ color: 'var(--danger, #c0392b)' }}>⚠ {sx(`${orphans.length} existing child value(s) have no parent (not changed). First: row ${orphans[0].row + 1} “${String(orphans[0].value)}”.`, `${orphans.length} مقدار موجود بی‌والد است (تغییر نکرد). اولین: ردیف ${orphans[0].row + 1} «${String(orphans[0].value)}».`)}</div>
            : <div className="hint">✓ {sx('No orphans in existing data.', 'در داده‌های موجود رکورد بی‌والد نیست.')}</div>}
        </>
      )}
    </div>
  );
}
