import { useMemo, useState } from 'react';
import { useSx } from '../components/sheet/sxText';
import { DecisionTreePanel } from '../components/DecisionTreePanel';
import { Icon } from '../components/Icon';
import { RibbonBtn, RibbonGroup, RibbonTab } from '../components/AppRibbon';
import { downloadBytes } from '../core/exporters';
import { workbookToXlsx } from '../core/xlsx';
import { Workbook } from '../core/sheet';
import {
  DECISION_TEMPLATES, IMPORTANCE_SCALE, METHOD_INFO, RATING_SCALE, WEIGHT_INFO, blankDecision, decisionCharts, decisionReportHtml, decisionSheets, decisionTables,
  expertsFromTable, matrixFromTable, normalizeDecision, refreshFromSource, solveDecision,
} from '../core/mcdm';
import { sampleTree } from '../core/mcdm';
import type { DecisionDef, MethodId, WeightMethod } from '../core/mcdm';
import { addSheet, appendToActiveReport, createExpertSurvey, deleteDecision, newDecision, setActiveDecision, toast, updateDecision, upsertTable } from '../store/actions';
import { getState, setState, useStore } from '../store/store';

type Tab = 'matrix' | 'weights' | 'methods' | 'results' | 'robust' | 'fuzzy' | 'export';
const TABS: [Tab, string, string][] = [
  ['matrix', 'Matrix', 'ماتریس'], ['weights', 'Weights', 'وزن‌ها'], ['methods', 'Methods', 'روش‌ها'], ['results', 'Results', 'نتیجه'],
  ['robust', 'Robustness', 'پایداری'], ['fuzzy', 'Fuzzy', 'فازی'], ['export', 'Export', 'خروجی'],
];
const SAATY = [9, 8, 7, 6, 5, 4, 3, 2, 1, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 7, 1 / 8, 1 / 9];
const saatyLabel = (v: number) => (v >= 1 ? String(v) : `1/${Math.round(1 / v)}`);
const nearest = (v: number) => SAATY.reduce((b, x) => (Math.abs(Math.log(x / v)) < Math.abs(Math.log(b / v)) ? x : b), 1);
const r4 = (v: number) => (Number.isFinite(v) ? (+v.toFixed(4)).toString() : '–');

function Svg({ svg }: { svg: string }) {
  // our own generated SVG (all text escaped in core/mcdm/outputs.ts); shown on a white card in both themes
  return <div className="dc-chart" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function DecisionView() {
  const s = useSx();
  const lang = useStore((x) => x.lang);
  const decisions = useStore((x) => x.decisions);
  const activeId = useStore((x) => x.activeDecisionId);
  const tables = useStore((x) => x.tables);
  const d = decisions.find((x) => x.id === activeId) ?? decisions[0] ?? null;
  const [tab, setTab] = useState<Tab>('matrix');
  const [tpl, setTpl] = useState('');
  const L = (a: string, b: string) => (lang === 'fa' ? b : a);

  const heavy = tab === 'robust' || tab === 'export';
  const res = useMemo(() => (d ? solveDecision(d, { monteCarlo: heavy, sweeps: heavy }) : null), [d, heavy]);

  const patch = (p: Partial<DecisionDef>) => { if (d) { const { id: _id, ...rest } = normalizeDecision({ ...d, ...p }); updateDecision(d.id, rest); } };

  if (!d || !res) {
    return (
      <div className="dc-wrap">
        <div className="empty dc-empty" data-testid="dc-empty">
          <h2>{s('Multi-criteria decisions', 'تصمیم‌گیری چندمعیاره')}</h2>
          <p>{s('Rank alternatives (materials, equipment, contractors, sites, projects, risks…) on several criteria, with weighting (AHP, BWM, entropy, CRITIC), ranking (SAW, WASPAS, TOPSIS, VIKOR, PROMETHEE, ELECTRE) and a robustness check.', 'گزینه‌ها (مواد، تجهیز، پیمانکار، مکان، پروژه، ریسک …) را روی چند معیار رتبه‌بندی کنید؛ با وزن‌دهی (AHP، BWM، آنتروپی، CRITIC)، رتبه‌بندی (SAW، WASPAS، TOPSIS، VIKOR، PROMETHEE، ELECTRE) و بررسی پایداری نتیجه.')}</p>
          <div className="dc-tpls">
            {DECISION_TEMPLATES.map((t) => (
              <button key={t.id} className="card dc-tpl" data-testid={`dc-tpl-${t.id}`} onClick={() => { newDecision(t.build(lang)); setTab('matrix'); }}>
                <b>{t.title[lang === 'fa' ? 1 : 0]}</b><span className="hint">{t.blurb[lang === 'fa' ? 1 : 0]}</span>
              </button>
            ))}
          </div>
          <button className="btn primary" data-testid="dc-new" onClick={() => newDecision(blankDecision(s('New decision', 'تصمیم جدید')))}>{s('Start empty', 'شروع از صفر')}</button>
          <button className="btn" data-testid="dc-newtree-empty" onClick={() => newDecision({ ...blankDecision(s('Decision tree', 'درخت تصمیم')), tree: sampleTree(lang === 'fa') })}>{s('Decision tree (under risk)…', 'درخت تصمیم (در شرایط ریسک)…')}</button>
        </div>
      </div>
    );
  }

  const m = d.alts.length, n = d.crit.length;
  const setCell = (i: number, j: number, raw: string) => {
    const X = d.X.map((r) => r.slice());
    const t = raw.trim();
    X[i][j] = t === '' ? null : Number.isFinite(Number(t.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0)))) ? Number(t.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))) : X[i][j];
    patch({ X });
  };
  const addAlt = () => patch({ alts: [...d.alts, `${s('Alternative', 'گزینه')} ${m + 1}`], X: [...d.X, new Array(n).fill(null)] });
  const addCrit = () => patch({ crit: [...d.crit, { name: `${s('Criterion', 'معیار')} ${n + 1}`, dir: 'benefit' }], X: d.X.map((r) => [...r, null]) });
  const delAlt = (i: number) => m > 2 && patch({ alts: d.alts.filter((_, k) => k !== i), X: d.X.filter((_, k) => k !== i) });
  const delCrit = (j: number) => n > 2 && patch({ crit: d.crit.filter((_, k) => k !== j), X: d.X.map((r) => r.filter((_, k) => k !== j)), weighting: { ...d.weighting, ...(d.weighting.experts ? { experts: d.weighting.experts.map((e) => ({ ...e, ahp: e.ahp.filter((_, k) => k !== j).map((r) => r.filter((_, k) => k !== j)) })) } : {}), manual: d.weighting.manual.filter((_, k) => k !== j), ahp: d.weighting.ahp.filter((_, k) => k !== j).map((r) => r.filter((_, k) => k !== j)), bwm: { ...d.weighting.bwm, best: 0, worst: Math.min(1, n - 2), bo: d.weighting.bwm.bo.filter((_, k) => k !== j), ow: d.weighting.bwm.ow.filter((_, k) => k !== j) } } });

  // ------------------------------------------------------------ tabs
  const matrix = (
    <div data-testid="dc-matrix">
      <ImportFromTable d={d} tables={tables} onApply={patch} />
      {d.source && (() => {
        const rf = refreshFromSource(d, tables);
        return (
          <p className="hint" data-testid="dc-source">
            {s('Source table: ', 'جدول منبع: ')}<b>{d.source.table}</b>{' '}
            {!rf ? <span className="dc-warn">{s('(not found or columns missing)', '(پیدا نشد یا ستون‌ها کم‌اند)')}</span> : rf.changed ? <button className="btn" data-testid="dc-refresh" onClick={() => { const { id: _id, ...rest } = rf.next; updateDecision(d.id, rest); toast('success', s('Matrix refreshed from the table.', 'ماتریس از جدول به‌روز شد.')); }}>{s('Table changed — refresh the matrix', 'جدول تغییر کرده — ماتریس را به‌روز کن')}</button> : <span>{s('(up to date)', '(به‌روز است)')}</span>}
          </p>
        );
      })()}
      <div className="dc-scroll">
        <table className="dc-grid">
          <thead>
            <tr>
              <th>{s('Alternative', 'گزینه')}</th>
              {d.crit.map((c, j) => (
                <th key={j}>
                  <input aria-label={s('Criterion name', 'نام معیار')} value={c.name} onChange={(e) => patch({ crit: d.crit.map((x, k) => (k === j ? { ...x, name: e.target.value } : x)) })} />
                  <select aria-label={s('Direction', 'نوع')} value={c.dir} onChange={(e) => patch({ crit: d.crit.map((x, k) => (k === j ? { ...x, dir: e.target.value as 'benefit' | 'cost' } : x)) })}>
                    <option value="benefit">{s('benefit (more = better)', 'سود (بیشتر = بهتر)')}</option>
                    <option value="cost">{s('cost (less = better)', 'هزینه (کمتر = بهتر)')}</option>
                  </select>
                  <input className="dc-unit" placeholder={s('unit', 'واحد')} value={c.unit ?? ''} onChange={(e) => patch({ crit: d.crit.map((x, k) => (k === j ? { ...x, unit: e.target.value } : x)) })} />
                  <button className="btn icon-btn" title={s('Remove criterion', 'حذف معیار')} disabled={n <= 2} onClick={() => delCrit(j)}><Icon name="x" size={12} /></button>
                </th>
              ))}
              <th><button className="btn" data-testid="dc-add-crit" onClick={addCrit}><Icon name="plus" size={12} /> {s('Criterion', 'معیار')}</button></th>
            </tr>
          </thead>
          <tbody>
            {d.alts.map((a, i) => (
              <tr key={i}>
                <th><input aria-label={s('Alternative name', 'نام گزینه')} value={a} onChange={(e) => patch({ alts: d.alts.map((x, k) => (k === i ? e.target.value : x)) })} /></th>
                {d.crit.map((_, j) => <td key={j}><input inputMode="decimal" data-testid={`dc-c-${i}-${j}`} value={d.X[i]?.[j] ?? ''} onChange={(e) => setCell(i, j, e.target.value)} /></td>)}
                <td><button className="btn icon-btn" title={s('Remove alternative', 'حذف گزینه')} disabled={m <= 2} onClick={() => delAlt(i)}><Icon name="x" size={12} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn" data-testid="dc-add-alt" onClick={addAlt}><Icon name="plus" size={12} /> {s('Alternative', 'گزینه')}</button>
      <Issues res={res} />
    </div>
  );

  const wm = d.weighting.method;
  const setW = (w: Partial<DecisionDef['weighting']>) => patch({ weighting: { ...d.weighting, ...w } });
  const weights = (
    <div data-testid="dc-weights">
      <label className="dc-field">{s('Weighting method', 'روش وزن‌دهی')}
        <select data-testid="dc-wmethod" value={wm} onChange={(e) => { const mth = e.target.value as WeightMethod;
          if (mth === 'swara' && !d.weighting.swara) { setW({ method: mth, swara: { order: d.crit.map((_, j) => j), s: d.crit.map(() => 0.2) } }); return; }
          if (mth === 'roc' && !d.weighting.ranks) { setW({ method: mth, ranks: d.crit.map((_, j) => j + 1), rankKind: 'roc' }); return; }
          if (mth === 'dematel' && !d.weighting.dematel) { setW({ method: mth, dematel: d.crit.map(() => d.crit.map(() => 0)) }); return; }
          const idm = () => d.crit.map(() => d.crit.map(() => 1)); setW(mth === 'ahp-group' && (d.weighting.experts?.length ?? 0) < 2 ? { method: mth, experts: [{ name: s('Expert 1', 'خبره ۱'), weight: 1, ahp: d.weighting.ahp.length ? d.weighting.ahp.map((r) => r.slice()) : idm() }, { name: s('Expert 2', 'خبره ۲'), weight: 1, ahp: idm() }] } : { method: mth }); }}>
          {WEIGHT_INFO.map((w) => <option key={w.id} value={w.id}>{w.name[lang === 'fa' ? 1 : 0]}</option>)}
        </select>
      </label>
      <p className="hint">{WEIGHT_INFO.find((w) => w.id === wm)?.what[lang === 'fa' ? 1 : 0]}</p>
      {wm === 'manual' && (
        <div className="dc-row">{d.crit.map((c, j) => (
          <label key={j} className="dc-field">{c.name}<input inputMode="decimal" data-testid={`dc-w-${j}`} value={d.weighting.manual[j] ?? ''} onChange={(e) => { const v = Number(e.target.value); setW({ manual: d.weighting.manual.map((x, k) => (k === j ? (Number.isFinite(v) ? v : x) : x)) }); }} /></label>
        ))}</div>
      )}
      {wm === 'ahp-group' && (
        <div data-testid="dc-group">
          <p className="hint">{s('Add one block per expert; each fills the pairwise comparisons independently. The result is the weighted geometric mean of all matrices.', 'برای هر خبره یک بلوک اضافه کنید؛ هر کدام مستقل مقایسه‌های زوجی را پر می‌کنند. نتیجه میانگین هندسی وزنی همهٔ ماتریس‌هاست.')}</p>
          {(d.weighting.experts ?? []).map((e, k) => {
            const setE = (x: Partial<typeof e>) => setW({ experts: (d.weighting.experts ?? []).map((y, l) => (l === k ? { ...y, ...x } : y)) });
            const info = res.weights?.experts?.[k];
            return (
              <div key={k} className="card dc-method" data-testid={`dc-expert-${k}`}>
                <div className="dc-row">
                  <label className="dc-field">{s('Expert', 'خبره')}<input value={e.name} onChange={(ev) => setE({ name: ev.target.value })} /></label>
                  <label className="dc-field">{s('Weight of this expert', 'وزن این خبره')}<input inputMode="decimal" value={e.weight} onChange={(ev) => { const v = Number(ev.target.value); if (Number.isFinite(v) && v >= 0) setE({ weight: v }); }} /></label>
                  <button className="btn" disabled={(d.weighting.experts ?? []).length <= 2} onClick={() => setW({ experts: (d.weighting.experts ?? []).filter((_, l) => l !== k) })}><Icon name="trash" size={12} /> {s('Remove', 'حذف')}</button>
                </div>
                <PairGrid crit={d.crit} A={e.ahp} onChange={(A) => setE({ ahp: A })} testPrefix={`dc-ex${k}`} />
                {info && <p className={info.consistent ? 'hint' : 'dc-warn'}>CR = {r4(info.cr)}</p>}
              </div>
            );
          })}
          <ExpertSurveyBox d={d} tables={tables} lang={lang} onImport={(experts) => setW({ experts })} />
          <button className="btn" data-testid="dc-add-expert" onClick={() => setW({ experts: [...(d.weighting.experts ?? []), { name: `${s('Expert', 'خبره')} ${(d.weighting.experts ?? []).length + 1}`, weight: 1, ahp: d.crit.map(() => d.crit.map(() => 1)) }] })}><Icon name="plus" size={12} /> {s('Expert', 'خبره')}</button>
          {res.weights?.agreement !== undefined && <p className="hint" data-testid="dc-kw">{s('Agreement between experts (Kendall W, 0–1): ', 'هم‌نظری خبره‌ها (W کندال، ۰ تا ۱): ')}{r4(res.weights.agreement)}</p>}
        </div>
      )}
      {(wm === 'ahp' || wm === 'fuzzy-ahp') && (
        <div className="dc-scroll">
          <p className="hint">{s('For each pair choose how much more important the left criterion is than the right one (1 = equal, 9 = extremely more; 1/9 = the right one is extremely more important).', 'برای هر جفت، اهمیت معیار چپ را نسبت به راست انتخاب کنید (۱ = برابر، ۹ = بسیار بسیار مهم‌تر؛ 1/9 = راستی بسیار مهم‌تر است).')}</p>
          <PairGrid crit={d.crit} A={d.weighting.ahp} onChange={(A) => setW({ ahp: A })} testPrefix="dc-ahp" />
        </div>
      )}
      {wm === 'swara' && d.weighting.swara && (() => {
        const sw = d.weighting.swara;
        const setSw = (x: Partial<typeof sw>) => setW({ swara: { ...sw, ...x } });
        const move = (pos: number, to: number) => { if (to < 0 || to >= sw.order.length) return; const o = sw.order.slice(); [o[pos], o[to]] = [o[to], o[pos]]; setSw({ order: o }); };
        return (
          <div data-testid="dc-swara">
            <p className="hint">{s('Order the criteria from the most important (top) to the least important, then give how much less important each one is than the one above it: 0 = equally important, 0.25 = a quarter less.', 'معیارها را از مهم‌ترین (بالا) تا کم‌اهمیت‌ترین مرتب کنید و بگویید هر کدام چقدر از معیار بالایی کم‌اهمیت‌تر است: ۰ = هم‌اهمیت، ۰٫۲۵ = یک‌چهارم کمتر.')}</p>
            <table className="dc-grid"><thead><tr><th>#</th><th>{s('Criterion', 'معیار')}</th><th>{s('Less important by (s)', 'کم‌اهمیت‌تر به‌اندازهٔ (s)')}</th><th /></tr></thead>
              <tbody>{sw.order.map((j, pos) => (
                <tr key={j}><td>{pos + 1}</td><th>{d.crit[j]?.name}</th>
                  <td>{pos === 0 ? '—' : <input inputMode="decimal" data-testid={`dc-swara-s-${pos}`} value={sw.s[j] ?? ''} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 0 && v <= 1) setSw({ s: sw.s.map((x, k) => (k === j ? v : x)) }); }} />}</td>
                  <td><button className="btn" aria-label={s('Move up', 'بالا')} disabled={pos === 0} onClick={() => move(pos, pos - 1)}>↑</button> <button className="btn" aria-label={s('Move down', 'پایین')} disabled={pos === sw.order.length - 1} onClick={() => move(pos, pos + 1)}>↓</button></td></tr>
              ))}</tbody></table>
          </div>
        );
      })()}
      {wm === 'roc' && d.weighting.ranks && (
        <div data-testid="dc-roc">
          <label className="dc-field">{s('Rank formula', 'فرمول رتبه')}
            <select data-testid="dc-rankkind" value={d.weighting.rankKind ?? 'roc'} onChange={(e) => setW({ rankKind: e.target.value as 'roc' | 'rs' | 'rr' })}>
              <option value="roc">{s('Rank-order centroid (ROC)', 'مرکز ثقل رتبه‌ها (ROC)')}</option>
              <option value="rs">{s('Rank sum', 'مجموع رتبه‌ها')}</option>
              <option value="rr">{s('Rank reciprocal', 'معکوس رتبه‌ها')}</option>
            </select>
          </label>
          <div className="dc-row">{d.crit.map((c, j) => (
            <label key={j} className="dc-field">{c.name}<input inputMode="numeric" data-testid={`dc-rank-${j}`} value={d.weighting.ranks![j] ?? ''} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 1) setW({ ranks: d.weighting.ranks!.map((x, k) => (k === j ? v : x)) }); }} /></label>
          ))}</div>
          <p className="hint">{s('1 = most important. Equal ranks are allowed.', '۱ = مهم‌ترین. رتبهٔ برابر مجاز است.')}</p>
        </div>
      )}
      {wm === 'dematel' && d.weighting.dematel && (
        <div className="dc-scroll" data-testid="dc-dematel">
          <p className="hint">{s('Row influences column: 0 = none, 1 = low, 2 = medium, 3 = high, 4 = very high.', 'ردیف بر ستون اثر می‌گذارد: ۰ = هیچ، ۱ = کم، ۲ = متوسط، ۳ = زیاد، ۴ = خیلی زیاد.')}</p>
          <table className="dc-grid"><thead><tr><th />{d.crit.map((c, j) => <th key={j}>{c.name}</th>)}</tr></thead>
            <tbody>{d.crit.map((c, i) => (
              <tr key={i}><th>{c.name}</th>{d.crit.map((_, j) => (
                <td key={j}>{i === j ? '—' : <input inputMode="decimal" data-testid={`dc-dem-${i}-${j}`} value={d.weighting.dematel![i]?.[j] ?? 0} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 0) setW({ dematel: d.weighting.dematel!.map((r, a) => r.map((x, b) => (a === i && b === j ? v : x))) }); }} />}</td>
              ))}</tr>
            ))}</tbody></table>
          {res.weights?.dematel && (
            <table className="dc-grid" data-testid="dc-dem-roles"><thead><tr><th>{s('Criterion', 'معیار')}</th><th>r + c</th><th>r − c</th><th>{s('Role', 'نقش')}</th></tr></thead>
              <tbody>{d.crit.map((c, j) => (
                <tr key={j}><th>{c.name}</th><td>{r4(res.weights!.dematel!.prominence[j])}</td><td>{r4(res.weights!.dematel!.relation[j])}</td><td>{res.weights!.dematel!.relation[j] >= 0 ? s('cause', 'علت') : s('effect', 'معلول')}</td></tr>
              ))}</tbody></table>
          )}
        </div>
      )}
      {wm === 'bwm' && (
        <div className="dc-bwm">
          <p className="hint">{s('Pick the best (most important) and worst (least important) criterion, then rate the best against all others, and all others against the worst (1–9).', 'مهم‌ترین و کم‌اهمیت‌ترین معیار را انتخاب کنید؛ سپس مهم‌ترین را با بقیه و بقیه را با کم‌اهمیت‌ترین مقایسه کنید (۱ تا ۹).')}</p>
          <div className="dc-row">
            <label className="dc-field">{s('Best', 'بهترین')}<select data-testid="dc-bwm-best" value={d.weighting.bwm.best} onChange={(e) => setW({ bwm: { ...d.weighting.bwm, best: Number(e.target.value) } })}>{d.crit.map((c, j) => <option key={j} value={j}>{c.name}</option>)}</select></label>
            <label className="dc-field">{s('Worst', 'بدترین')}<select data-testid="dc-bwm-worst" value={d.weighting.bwm.worst} onChange={(e) => setW({ bwm: { ...d.weighting.bwm, worst: Number(e.target.value) } })}>{d.crit.map((c, j) => <option key={j} value={j}>{c.name}</option>)}</select></label>
          </div>
          <table className="dc-grid"><thead><tr><th>{s('Criterion', 'معیار')}</th><th>{s('Best over it', 'بهترین نسبت به آن')}</th><th>{s('It over worst', 'آن نسبت به بدترین')}</th></tr></thead>
            <tbody>{d.crit.map((c, j) => (
              <tr key={j}><th>{c.name}</th>
                <td><input inputMode="decimal" value={d.weighting.bwm.bo[j] ?? ''} onChange={(e) => setW({ bwm: { ...d.weighting.bwm, bo: d.weighting.bwm.bo.map((x, k) => (k === j ? Number(e.target.value) || 1 : x)) } })} /></td>
                <td><input inputMode="decimal" value={d.weighting.bwm.ow[j] ?? ''} onChange={(e) => setW({ bwm: { ...d.weighting.bwm, ow: d.weighting.bwm.ow.map((x, k) => (k === j ? Number(e.target.value) || 1 : x)) } })} /></td></tr>
            ))}</tbody></table>
        </div>
      )}
      {res.weights && (
        <div className="dc-wres" data-testid="dc-wres">
          {d.crit.map((c, j) => <div key={j} className="dc-bar"><span>{c.name}</span><i style={{ width: `${Math.round(res.weights!.w[j] * 100)}%` }} /><b>{r4(res.weights!.w[j])}</b></div>)}
          {res.weights.cr !== undefined && <p className={res.weights.consistent ? 'hint' : 'dc-warn'} data-testid="dc-cr">CR = {r4(res.weights.cr)} — {res.weights.consistent ? s('consistent (< 0.1)', 'سازگار (کمتر از ۰٫۱)') : s('too inconsistent: revise the comparisons', 'ناسازگار: مقایسه‌ها را بازنگری کنید')}</p>}
        </div>
      )}
      <Issues res={res} />
    </div>
  );

  const toggleMethod = (id: MethodId) => {
    const on = d.methods.includes(id);
    const methods = on ? d.methods.filter((x) => x !== id) : [...d.methods, id];
    if (!methods.length) return;
    patch({ methods, primary: methods.includes(d.primary) ? d.primary : methods[0] });
  };
  const methods = (
    <div data-testid="dc-methods">
      <p className="hint">{s('Tick the methods to compare; the “main” one drives the charts and the report headline. Different methods can disagree: check the Results page.', 'روش‌های مورد مقایسه را تیک بزنید؛ روش «اصلی» نمودارها و تیتر گزارش را می‌سازد. روش‌ها ممکن است هم‌نظر نباشند؛ صفحهٔ نتیجه را ببینید.')}</p>
      {METHOD_INFO.map((mi) => (
        <div key={mi.id} className="card dc-method">
          <label className="dc-check"><input type="checkbox" data-testid={`dc-m-${mi.id}`} checked={d.methods.includes(mi.id)} onChange={() => toggleMethod(mi.id)} /> <b>{mi.name[lang === 'fa' ? 1 : 0]}</b> <span className="hint">· {mi.group[lang === 'fa' ? 1 : 0]}</span></label>
          <p>{mi.what[lang === 'fa' ? 1 : 0]}</p>
          <p className="hint">{L('Best when: ', 'مناسب برای: ')}{mi.best[lang === 'fa' ? 1 : 0]} · {L('Settings: ', 'تنظیم: ')}{mi.params[lang === 'fa' ? 1 : 0]} · {mi.ref}</p>
          <label className="dc-check"><input type="radio" name="dc-primary" disabled={!d.methods.includes(mi.id)} checked={d.primary === mi.id} onChange={() => patch({ primary: mi.id })} /> {s('Main method', 'روش اصلی')}</label>
        </div>
      ))}
      <div className="dc-row">
        <label className="dc-field">WASPAS λ<input inputMode="decimal" value={d.params.lambda} onChange={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 1) patch({ params: { ...d.params, lambda: v } }); }} /></label>
        <label className="dc-field">VIKOR v<input inputMode="decimal" value={d.params.v} onChange={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 1) patch({ params: { ...d.params, v } }); }} /></label>
        <label className="dc-field" title={L('ELECTRE III: differences below q % of a criterion’s range are ignored', 'ELECTRE III: تفاوت کمتر از q٪ دامنهٔ معیار نادیده گرفته می‌شود')}>ELECTRE III q %<input inputMode="decimal" data-testid="dc-e3q" value={Math.round((d.params.e3q ?? 0.05) * 100)} onChange={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 100) patch({ params: { ...d.params, e3q: v / 100 } }); }} /></label>
        <label className="dc-field" title={L('differences above p % count fully', 'تفاوت بیشتر از p٪ کامل حساب می‌شود')}>p %<input inputMode="decimal" data-testid="dc-e3p" value={Math.round((d.params.e3p ?? 0.2) * 100)} onChange={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 100) patch({ params: { ...d.params, e3p: v / 100 } }); }} /></label>
        <label className="dc-field" title={L('a difference above veto % blocks an outranking; 0 = no veto', 'تفاوت بیشتر از وتو٪ برتری را مسدود می‌کند؛ ۰ = بدون وتو')}>{L('veto %', 'وتو ٪')}<input inputMode="decimal" data-testid="dc-e3v" value={Math.round((d.params.e3v ?? 0.6) * 100)} onChange={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 100) patch({ params: { ...d.params, e3v: v / 100 } }); }} /></label>
      </div>
    </div>
  );

  const charts = res.ok ? decisionCharts(d, res, lang) : null;
  const results = (
    <div data-testid="dc-results">
      <Issues res={res} />
      {res.ok && res.agreement && (
        <>
          <div className="dc-scroll">
            <table className="dc-grid dc-rank" data-testid="dc-rank">
              <thead><tr><th>#</th><th>{s('Alternative', 'گزینه')}</th><th>{s('Score', 'امتیاز')}</th>{res.agreement.methods.map((id) => <th key={id}>{METHOD_INFO.find((x) => x.id === id)?.name[lang === 'fa' ? 1 : 0]}</th>)}<th>{s('Consensus', 'اجماع')}</th><th>{s('Pareto', 'پارتو')}</th></tr></thead>
              <tbody>{res.rows.map((r) => (
                <tr key={r.index} className={r.rank === 1 ? 'dc-top' : ''}>
                  <td>{r.rank}</td><th>{r.name}</th><td>{r4(r.score)}</td>
                  {res.agreement!.ranks.map((rk, k) => <td key={k}>{rk[r.index]}</td>)}
                  <td>{r.consensusRank}</td><td>{r.pareto ? '✓' : ''}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {charts && <><Svg svg={charts.ranking} /><Svg svg={charts.weights} /><Svg svg={charts.radar} /></>}
          {(['promethee1', 'electre3'] as const).map((id) => {
            const r = res.results[id];
            const inc = (r?.extra.incomparable as [number, number][] | undefined) ?? [];
            if (!r) return null;
            return <p key={id} className="hint" data-testid={`dc-incomparable-${id}`}>{id === 'promethee1' ? 'PROMETHEE I' : 'ELECTRE III'}: {inc.length ? s('cannot be ranked against each other: ', 'قابل‌مقایسه نیستند: ') + inc.map(([a, b]) => `${d.alts[a]} ↔ ${d.alts[b]}`).join('، ') : s('all alternatives are comparable.', 'همهٔ گزینه‌ها قابل‌مقایسه‌اند.')}</p>;
          })}
          {res.results.vikor && (res.results.vikor.extra.compromise as number[] | undefined) && (
            <p className="hint" data-testid="dc-vikor">VIKOR: {(res.results.vikor.extra.compromise as number[]).map((k) => d.alts[k]).join(', ')}</p>
          )}
        </>
      )}
    </div>
  );

  const robust = (
    <div data-testid="dc-robust">
      <div className="dc-row">
        <label className="dc-field">{s('Runs', 'تعداد اجرا')}<input inputMode="numeric" value={d.sens.runs} onChange={(e) => { const v = Math.round(Number(e.target.value)); if (v >= 100 && v <= 20000) patch({ sens: { ...d.sens, runs: v } }); }} /></label>
        <label className="dc-field">{s('Weight uncertainty (σ)', 'عدم‌قطعیت وزن (σ)')}<input inputMode="decimal" value={d.sens.weightSd} onChange={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 1) patch({ sens: { ...d.sens, weightSd: v } }); }} /></label>
        <label className="dc-field">{s('Data uncertainty (σ, fraction)', 'عدم‌قطعیت داده (σ، کسری)')}<input inputMode="decimal" value={d.sens.dataSd} onChange={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 1) patch({ sens: { ...d.sens, dataSd: v } }); }} /></label>
        <label className="dc-field">{s('Seed', 'بذر')}<input inputMode="numeric" value={d.sens.seed} onChange={(e) => { const v = Math.round(Number(e.target.value)); if (Number.isFinite(v)) patch({ sens: { ...d.sens, seed: v } }); }} /></label>
      </div>
      {res.ok && res.mc && charts && (
        <>
          <p data-testid="dc-pbest">{res.rows.slice(0, 3).map((r) => `${r.name}: ${Math.round((r.pBest ?? 0) * 100)}%`).join(' · ')} <span className="hint">({s('chance of being first', 'احتمال اول شدن')})</span></p>
          {charts.rankProb && <Svg svg={charts.rankProb} />}
          {charts.sweep.map((c) => <Svg key={c.criterion} svg={c.svg} />)}
          {res.agreement && <p className="hint">{s('Lowest Spearman correlation between two methods: ', 'کمترین همبستگی اسپیرمن میان دو روش: ')}{r4(Math.min(...res.agreement.spearman.flat()))}</p>}
        </>
      )}
      <Issues res={res} />
    </div>
  );

  const hasFuzzy = !!d.fuzzy;
  const fuzzy = (
    <div data-testid="dc-fuzzy">
      <p className="hint">{s('For criteria you can only judge in words. Rate each alternative and weight each criterion with VL…VH; fuzzy TOPSIS gives an independent ranking.', 'برای معیارهایی که فقط با کلمه قابل ارزیابی‌اند. هر گزینه و هر معیار را با VL…VH ارزیابی کنید؛ TOPSIS فازی یک رتبه‌بندی مستقل می‌دهد.')}</p>
      {!hasFuzzy ? (
        <button className="btn primary" data-testid="dc-fuzzy-on" onClick={() => patch({ fuzzy: { ratings: d.alts.map(() => d.crit.map(() => 'M')), importance: d.crit.map(() => 'M') } })}>{s('Add linguistic ratings', 'افزودن ارزیابی کلامی')}</button>
      ) : (
        <>
          <div className="dc-scroll"><table className="dc-grid">
            <thead><tr><th>{s('Importance', 'اهمیت')}</th>{d.crit.map((c, j) => <th key={j}>{c.name}<br /><select value={d.fuzzy!.importance[j]} onChange={(e) => patch({ fuzzy: { ...d.fuzzy!, importance: d.fuzzy!.importance.map((x, k) => (k === j ? e.target.value : x)) } })}>{Object.keys(IMPORTANCE_SCALE).map((k) => <option key={k}>{k}</option>)}</select></th>)}</tr></thead>
            <tbody>{d.alts.map((a, i) => <tr key={i}><th>{a}</th>{d.crit.map((_, j) => <td key={j}><select value={d.fuzzy!.ratings[i][j]} onChange={(e) => patch({ fuzzy: { ...d.fuzzy!, ratings: d.fuzzy!.ratings.map((r, k) => (k === i ? r.map((x, l) => (l === j ? e.target.value : x)) : r)) } })}>{Object.keys(RATING_SCALE).map((k) => <option key={k}>{k}</option>)}</select></td>)}</tr>)}</tbody>
          </table></div>
          {res.fuzzy && (
            <table className="dc-grid" data-testid="dc-fuzzy-res"><thead><tr><th>#</th><th>{s('Alternative', 'گزینه')}</th><th>{s('Closeness', 'نزدیکی')}</th></tr></thead>
              <tbody>{d.alts.map((a, i) => ({ a, i })).sort((x, y) => res.fuzzy!.rank[x.i] - res.fuzzy!.rank[y.i]).map(({ a, i }) => <tr key={i}><td>{res.fuzzy!.rank[i]}</td><th>{a}</th><td>{r4(res.fuzzy!.score[i])}</td></tr>)}</tbody></table>
          )}
          <button className="btn" onClick={() => patch({ fuzzy: undefined })}>{s('Remove fuzzy ratings', 'حذف ارزیابی کلامی')}</button>
        </>
      )}
    </div>
  );

  const full = () => solveDecision(d, { monteCarlo: true, sweeps: true });
  const doReport = () => { const r = full(); if (!r.ok) return toast('error', s('Fix the problems in the matrix first.', 'ابتدا مشکل‌های ماتریس را رفع کنید.')); appendToActiveReport(decisionReportHtml(d, r, lang), d.name); toast('success', s('Added to the report.', 'به گزارش افزوده شد.')); };
  const doTables = () => { const r = full(); if (!r.ok) return toast('error', s('Fix the problems in the matrix first.', 'ابتدا مشکل‌های ماتریس را رفع کنید.')); decisionTables(d, r, lang).forEach((t) => upsertTable(t)); toast('success', s('Tables saved in Data.', 'جدول‌ها در بخش داده ذخیره شدند.')); };
  const doXlsx = () => { const r = full(); if (!r.ok) return toast('error', s('Fix the problems in the matrix first.', 'ابتدا مشکل‌های ماتریس را رفع کنید.')); const sh = decisionSheets(d, r, lang); downloadBytes(`${d.name || 'decision'}.xlsx`, workbookToXlsx(sh, new Workbook(sh), { calc: d.calc ?? 'auto' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); };
  const doSheets = () => {
    const r = full(); if (!r.ok) return toast('error', s('Fix the problems in the matrix first.', 'ابتدا مشکل‌های ماتریس را رفع کنید.'));
    const sh = decisionSheets(d, r, lang);
    const have = new Set(getState().sheets.map((x) => x.name.toLowerCase()));
    if (sh.some((x) => have.has(x.name.toLowerCase()))) return toast('error', s('Sheets named Matrix, SAW, TOPSIS, VIKOR, Results or Weights already exist. Rename them first (formulas refer to these names).', 'برگه‌هایی با نام Matrix، SAW، TOPSIS، VIKOR، Results یا Weights از قبل هست. نامشان را عوض کنید (فرمول‌ها به این نام‌ها ارجاع می‌دهند).'));
    sh.forEach((x, k) => addSheet(x, k === 0)); toast('success', s('Sheets added.', 'برگه‌ها افزوده شدند.'));
  };
  const exp = (
    <div data-testid="dc-export" className="dc-exp">
      <button className="btn primary" data-testid="dc-x-report" onClick={doReport}>{s('Insert into report (method, tables, charts)', 'درج در گزارش (روش، جدول‌ها، نمودارها)')}</button>
      <button className="btn" data-testid="dc-x-tables" onClick={doTables}>{s('Save matrix, weights and ranking as data tables', 'ذخیرهٔ ماتریس، وزن‌ها و رتبه‌بندی به‌صورت جدول داده')}</button>
      <label className="dc-field" data-testid="dc-calc">{s('Formulas in the Excel file', 'فرمول‌ها در فایل اکسل')}
        <select value={d.calc ?? 'auto'} onChange={(e) => patch({ calc: e.target.value as 'auto' | 'manual' })}>
          <option value="auto">{s('Automatic (recalculate on every change) — default', 'خودکار (با هر تغییر محاسبه شود) — پیش‌فرض')}</option>
          <option value="manual">{s('Manual (recalculate only with F9)', 'دستی (فقط با F9 محاسبه شود)')}</option>
        </select>
      </label>
      <button className="btn" data-testid="dc-x-xlsx" onClick={doXlsx}>{s('Download Excel with live formulas', 'دریافت اکسل با فرمول زنده')}</button>
      <button className="btn" data-testid="dc-x-sheets" onClick={doSheets}>{s('Add as sheets in the project (live formulas)', 'افزودن به‌صورت برگه به پروژه (فرمول زنده)')}</button>
      <p className="hint">{s('You can also use =MCDM("topsis", matrix, weights, types), =AHP_W(…), =ENTROPY_W(…) directly in any sheet.', 'می‌توانید =MCDM("topsis", ماتریس, وزن, نوع) و =AHP_W(…) و =ENTROPY_W(…) را مستقیم در هر برگه هم بنویسید.')}</p>
    </div>
  );

  const body = { matrix, weights, methods, results, robust, fuzzy, export: exp }[tab];
  return (
    <div className="dc-wrap">
      <RibbonTab id="dc-home" label={s('Decision', 'تصمیم')} order={10}>
        <RibbonGroup label={s('Current decision', 'تصمیم جاری')}>
          <div className="rb-fields">
            <select className="select" data-testid="dc-pick" value={d.id} onChange={(e) => setActiveDecision(e.target.value)}>{decisions.map((x) => <option key={x.id} value={x.id}>{x.name || '—'}</option>)}</select>
            <input className="input" data-testid="dc-name" aria-label={s('Decision name', 'نام تصمیم')} value={d.name} onChange={(e) => patch({ name: e.target.value })} />
          </div>
        </RibbonGroup>
        <RibbonGroup label={s('New', 'جدید')}>
          <RibbonBtn icon="plus" label={s('New', 'جدید')} data-testid="dc-new" onClick={() => { newDecision(blankDecision(s('New decision', 'تصمیم جدید'))); setTab('matrix'); }} />
          <RibbonBtn glyph="⑂" label={s('Decision tree', 'درخت تصمیم')} data-testid="dc-newtree" onClick={() => newDecision({ ...blankDecision(s('Decision tree', 'درخت تصمیم')), tree: sampleTree(lang === 'fa') })} />
          <select className="select" style={{ alignSelf: 'center', maxWidth: 200 }} aria-label={s('From template', 'از قالب')} data-testid="dc-tpl" value={tpl} onChange={(e) => { const t = DECISION_TEMPLATES.find((x) => x.id === e.target.value); setTpl(''); if (t) { newDecision(t.build(lang)); setTab('matrix'); } }}>
            <option value="">{s('From template…', 'از قالب…')}</option>
            {DECISION_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.title[lang === 'fa' ? 1 : 0]}</option>)}
          </select>
        </RibbonGroup>
        <RibbonGroup label={s('Manage', 'مدیریت')}>
          <RibbonBtn icon="trash" label={s('Delete', 'حذف')} data-testid="dc-del" onClick={() => setState({ confirm: { title: s('Delete this decision?', 'این تصمیم حذف شود؟'), message: d.name, confirmLabel: s('Delete', 'حذف'), danger: true, onConfirm: () => deleteDecision(d.id) } })} />
        </RibbonGroup>
      </RibbonTab>
      <textarea className="dc-note" rows={2} placeholder={s('Problem statement / notes', 'شرح مسئله / یادداشت')} value={d.note ?? ''} onChange={(e) => patch({ note: e.target.value })} />
      {d.tree ? null : <div className="seg dc-tabs" role="tablist">{TABS.map(([id, en, fa]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} data-testid={`dc-tab-${id}`} onClick={() => setTab(id)}>{s(en, fa)}</button>)}</div>}
      <div className="dc-body">{d.tree ? <DecisionTreePanel tree={d.tree} name={d.name} lang={lang === 'fa' ? 'fa' : 'en'} onChange={(tree) => patch({ tree })} /> : body}</div>
    </div>
  );
}

function Issues({ res }: { res: { issues: { level: string; msg: string }[] } }) {
  if (!res.issues.length) return null;
  return <ul className="dc-issues" data-testid="dc-issues">{res.issues.map((x, i) => <li key={i} className={x.level === 'error' ? 'dc-err' : 'dc-warn'}>{x.msg}</li>)}</ul>;
}

function ImportFromTable({ d, tables, onApply }: { d: DecisionDef; tables: { name: string; columns: { name: string }[]; rows: unknown[][] }[]; onApply: (p: Partial<DecisionDef>) => void }) {
  const s = useSx();
  const [open, setOpen] = useState(false);
  const [tn, setTn] = useState(d.source?.table ?? tables[0]?.name ?? '');
  const t = tables.find((x) => x.name === tn);
  const cols = t?.columns.map((c) => c.name) ?? [];
  const [alt, setAlt] = useState(d.source?.altCol ?? '');
  const [sel, setSel] = useState<string[]>(d.source?.critCols ?? []);
  if (!tables.length) return null;
  const apply = () => {
    if (!t) return;
    const altCol = alt && cols.includes(alt) ? alt : cols[0];
    const crit = sel.filter((c) => cols.includes(c) && c !== altCol);
    if (crit.length < 2) return toast('error', s('Choose at least two criteria columns.', 'دست‌کم دو ستون معیار انتخاب کنید.'));
    const r = matrixFromTable(cols, t.rows, altCol, crit);
    if (r.alts.length < 2) return toast('error', s('The table needs at least two named rows.', 'جدول دست‌کم دو ردیف نام‌دار لازم دارد.'));
    onApply({ alts: r.alts, crit: crit.map((c) => ({ name: c, dir: d.crit.find((x) => x.name === c)?.dir ?? 'benefit' })), X: r.X, source: { table: t.name, altCol, critCols: crit }, weighting: { ...d.weighting, manual: crit.map(() => 1), ahp: [], bwm: { best: 0, worst: 1, bo: [], ow: [] } } });
    toast('success', s(`${r.alts.length} alternatives imported. Check each criterion's direction (benefit / cost).`, `${r.alts.length} گزینه وارد شد. نوع هر معیار (سود / هزینه) را بررسی کنید.`));
    setOpen(false);
  };
  return (
    <div className="dc-import">
      <button className="btn" data-testid="dc-import-open" onClick={() => setOpen(!open)}>{s('Import from a data table…', 'ورود از جدول داده…')}</button>
      {open && (
        <div className="card dc-import-box">
          <label className="dc-field">{s('Table', 'جدول')}<select value={tn} onChange={(e) => { setTn(e.target.value); setAlt(''); setSel([]); }}>{tables.map((x) => <option key={x.name}>{x.name}</option>)}</select></label>
          <label className="dc-field">{s('Column with alternative names', 'ستون نام گزینه‌ها')}<select data-testid="dc-import-alt" value={alt || cols[0] || ''} onChange={(e) => setAlt(e.target.value)}>{cols.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="dc-field">{s('Criteria columns (Ctrl for several)', 'ستون‌های معیار (چندتا با Ctrl)')}<select multiple size={Math.min(8, Math.max(3, cols.length))} data-testid="dc-import-crit" value={sel} onChange={(e) => setSel([...e.target.selectedOptions].map((o) => o.value))}>{cols.map((c) => <option key={c}>{c}</option>)}</select></label>
          <button className="btn primary" data-testid="dc-import-go" onClick={apply}>{s('Import', 'ورود')}</button>
        </div>
      )}
    </div>
  );
}

function PairGrid({ crit, A, onChange, testPrefix }: { crit: { name: string }[]; A: number[][]; onChange: (A: number[][]) => void; testPrefix: string }) {
  return (
    <table className="dc-grid">
      <tbody>
        {crit.flatMap((a, i) => crit.slice(i + 1).map((b, k) => {
          const j = i + 1 + k;
          return (
            <tr key={`${i}-${j}`}>
              <th>{a.name}</th>
              <td><select data-testid={`${testPrefix}-${i}-${j}`} value={nearest(A[i]?.[j] ?? 1)} onChange={(e) => { const v = Number(e.target.value); const M = A.map((r) => r.slice()); M[i][j] = v; M[j][i] = 1 / v; onChange(M); }}>
                {SAATY.map((v) => <option key={v} value={v}>{saatyLabel(v)}</option>)}
              </select></td>
              <th>{b.name}</th>
            </tr>
          );
        }))}
      </tbody>
    </table>
  );
}

function ExpertSurveyBox({ d, tables, lang, onImport }: { d: DecisionDef; tables: { name: string; columns: { name: string }[]; rows: unknown[][] }[]; lang: 'en' | 'fa'; onImport: (e: NonNullable<DecisionDef['weighting']['experts']>) => void }) {
  const s = useSx();
  const [tn, setTn] = useState('');
  const pick = tn && tables.some((t) => t.name === tn) ? tn : tables.find((t) => /expert|خبرگان/i.test(t.name))?.name ?? tables[0]?.name ?? '';
  const doImport = () => {
    const t = tables.find((x) => x.name === pick);
    if (!t) return toast('error', s('Choose a table with the experts’ answers.', 'جدول پاسخ خبرگان را انتخاب کنید.'));
    const r = expertsFromTable(d, t as never, lang);
    if (r.experts.length < 2) return toast('error', r.issues[0] ?? s('Need at least two experts.', 'دست‌کم دو خبره لازم است.'));
    onImport(r.experts);
    toast(r.issues.length ? 'info' : 'success', s(`${r.experts.length} experts imported.`, `${r.experts.length} خبره وارد شد.`) + (r.issues.length ? ' ' + r.issues.slice(0, 3).join(' ') : ''));
  };
  return (
    <div className="card dc-import-box" data-testid="dc-expert-survey">
      <p className="hint">{s('Collect the comparisons with a survey (on paper or typed in): one question per pair of criteria, one respondent per expert. Then import the answers here.', 'مقایسه‌ها را با یک نظرسنجی (کاغذی یا تایپی) جمع کنید: یک پرسش برای هر جفت معیار، یک پاسخ‌دهنده برای هر خبره. سپس پاسخ‌ها را اینجا وارد کنید.')}</p>
      <button className="btn" data-testid="dc-expert-create" onClick={() => { const name = createExpertSurvey(d, lang); setTn(name); toast('success', s(`Survey and table “${name}” created: enter or print the forms in Surveys.`, `نظرسنجی و جدول «${name}» ساخته شد: فرم‌ها را در بخش نظرسنجی‌ها چاپ یا وارد کنید.`)); }}>{s('Create the expert survey', 'ساخت نظرسنجی خبرگان')}</button>
      {tables.length > 0 && (
        <div className="dc-row">
          <label className="dc-field">{s('Table with answers', 'جدول پاسخ‌ها')}<select data-testid="dc-expert-table" value={pick} onChange={(e) => setTn(e.target.value)}>{tables.map((t) => <option key={t.name}>{t.name}</option>)}</select></label>
          <button className="btn primary" data-testid="dc-expert-import" onClick={doImport}>{s('Import experts from the table', 'ورود خبره‌ها از جدول')}</button>
        </div>
      )}
    </div>
  );
}
