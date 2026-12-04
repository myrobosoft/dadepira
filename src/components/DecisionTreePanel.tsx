import { useMemo, useState } from 'react';
import type { JSX } from 'react';
import { useSx } from './sheet/sxText';
import { allNodes, cloneTree, findNode, newTreeId, solveTree, sweepProbability, treeEvpi, treeOutcomesTable, treeReportHtml, treeSvg } from '../core/mcdm/decisionTree';
import { appendToActiveReport, toast, upsertTable } from '../store/actions';
import { tableFromResult } from '../core/importers';
import type { TreeDef, TreeNode } from '../core/mcdm/decisionTree';

const num = (v: string): number | undefined => (v.trim() === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));
const f = (x: number) => (Number.isFinite(x) ? String(+x.toFixed(3)) : '–');
const KINDS: TreeNode['kind'][] = ['decision', 'chance', 'end'];

/** Editor + results of a decision tree (EMV roll-back, risk profile, probability sweep). */
export function DecisionTreePanel({ tree, name, lang, onChange }: { tree: TreeDef; name: string; lang: 'en' | 'fa'; onChange: (t: TreeDef) => void }) {
  const s = useSx();
  const sol = useMemo(() => solveTree(tree), [tree]);
  const edit = (fn: (c: TreeDef) => void) => { const c = cloneTree(tree); fn(c); onChange(c); };
  const evpi = useMemo(() => treeEvpi(tree), [tree]);
  const ok = !sol.issues.some((i) => i.level === 'error');
  const toReport = () => { if (!ok) return toast('error', s('Fix the problems in the tree first.', 'ابتدا مشکل‌های درخت را رفع کنید.')); appendToActiveReport(treeReportHtml(name, tree, sol, lang === 'fa'), name); toast('success', s('Added to the report.', 'به گزارش افزوده شد.'), 3000); };
  const toTable = () => { if (!ok) return toast('error', s('Fix the problems in the tree first.', 'ابتدا مشکل‌های درخت را رفع کنید.')); const o = treeOutcomesTable(`${name} – ${s('outcomes', 'پیامدها')}`, sol, lang === 'fa'); upsertTable(tableFromResult(o.name, o.columns.map((c) => c.name), o.rows)); toast('success', s('Saved as a data table.', 'به‌صورت جدول داده ذخیره شد.'), 3000); };
  const unit = tree.unit ? ` ${tree.unit}` : '';
  const chances = allNodes(tree.root).filter((n) => n.kind === 'chance' && n.edges.length > 1);
  const [sw, setSw] = useState<{ node: string; edge: string } | null>(null);
  const swNode = sw ? findNode(tree.root, sw.node) : null;
  const sweep = useMemo(() => (sw && swNode && swNode.edges.some((e) => e.id === sw.edge) ? sweepProbability(tree, sw.node, sw.edge, 20) : null), [tree, sw, swNode]);
  const nameOf = (id: string) => { for (const n of allNodes(tree.root)) for (const e of n.edges) if (e.id === id) return e.label; return id; };
  const msg = (m: string): string => {
    if (m === 'no-branches') return s('A decision / chance node has no branches.', 'یک گرهٔ تصمیم یا شانس شاخه ندارد.');
    if (m === 'no-payoff') return s('An end node has no payoff (counted as 0).', 'یک گرهٔ پایانی سود/هزینه ندارد (صفر حساب شد).');
    if (m === 'bad-probability') return s('A chance branch has a missing or invalid probability.', 'احتمال یک شاخهٔ شانس خالی یا نامعتبر است.');
    if (m === 'zero-probability') return s('The probabilities of a chance node are all zero.', 'احتمال‌های یک گرهٔ شانس همه صفرند.');
    if (m.startsWith('sum:')) return s(`Probabilities add up to ${m.slice(4)}, not 1 (they were scaled to 1).`, `مجموع احتمال‌ها ${m.slice(4)} است نه ۱ (به ۱ مقیاس شد).`);
    return m;
  };

  // a plain function (not a component): inner components would be re-created on every keystroke and lose focus
  const nodeEd = (n: TreeNode, depth: number): JSX.Element => (
    <div style={{ marginInlineStart: depth ? 18 : 0, borderInlineStart: depth ? '2px solid var(--border, #ccc)' : 'none', paddingInlineStart: depth ? 8 : 0, marginTop: 4 }}>
      <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <select className="input sm" aria-label={s('Node type', 'نوع گره')} data-testid={`tr-kind-${n.id}`} value={n.kind}
          onChange={(e) => edit((c) => { const x = findNode(c.root, n.id)!; x.kind = e.target.value as TreeNode['kind']; if (x.kind === 'end') x.edges = []; else if (!x.edges.length) x.edges = [{ id: newTreeId(), label: s('Option', 'گزینه'), to: { id: newTreeId(), kind: 'end', label: s('End', 'پایان'), payoff: 0, edges: [] } }]; })}>
          {KINDS.map((k) => <option key={k} value={k}>{k === 'decision' ? s('■ Decision', '■ تصمیم') : k === 'chance' ? s('● Chance', '● شانس') : s('▶ End', '▶ پایان')}</option>)}
        </select>
        <input className="input sm" dir="auto" value={n.label} aria-label={s('Node name', 'نام گره')} onChange={(e) => edit((c) => { findNode(c.root, n.id)!.label = e.target.value; })} />
        {n.kind === 'end' && <input className="input sm" style={{ width: 110 }} type="number" placeholder={s('Payoff', 'سود/هزینه')} data-testid={`tr-payoff-${n.id}`} value={n.payoff ?? ''} onChange={(e) => edit((c) => { findNode(c.root, n.id)!.payoff = num(e.target.value); })} />}
        {n.kind !== 'end' && <button className="btn sm" data-testid={`tr-add-${n.id}`} onClick={() => edit((c) => { findNode(c.root, n.id)!.edges.push({ id: newTreeId(), label: s('Branch', 'شاخه'), p: n.kind === 'chance' ? 0 : undefined, to: { id: newTreeId(), kind: 'end', label: s('End', 'پایان'), payoff: 0, edges: [] } }); })}>＋ {s('Branch', 'شاخه')}</button>}
      </div>
      {n.edges.map((e) => (
        <div key={e.id} style={{ marginTop: 4 }}>
          <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="hint">↳</span>
            <input className="input sm" dir="auto" value={e.label} aria-label={s('Branch name', 'نام شاخه')} onChange={(ev) => edit((c) => { const x = findNode(c.root, n.id)!.edges.find((y) => y.id === e.id)!; x.label = ev.target.value; })} />
            {n.kind === 'chance' && <input className="input sm" style={{ width: 80 }} type="number" step="0.01" min="0" max="1" placeholder="p" data-testid={`tr-p-${e.id}`} value={e.p ?? ''} onChange={(ev) => edit((c) => { findNode(c.root, n.id)!.edges.find((y) => y.id === e.id)!.p = num(ev.target.value) ?? null; })} />}
            <input className="input sm" style={{ width: 100 }} type="number" placeholder={s('Cost/gain', 'هزینه/عایدی')} title={s('Cash flow of taking this branch (cost negative for goal “max”)', 'جریان نقدی همین شاخه (برای هدف «بیشینه» هزینه منفی)')} value={e.value ?? ''} onChange={(ev) => edit((c) => { findNode(c.root, n.id)!.edges.find((y) => y.id === e.id)!.value = num(ev.target.value); })} />
            <button className="btn ghost sm danger" aria-label={s('Delete branch', 'حذف شاخه')} onClick={() => edit((c) => { const x = findNode(c.root, n.id)!; x.edges = x.edges.filter((y) => y.id !== e.id); })}>✕</button>
          </div>
          {nodeEd(e.to, depth + 1)}
        </div>
      ))}
    </div>
  );

  const rootVal = sol.value.get(tree.root.id);
  const rootBest = sol.best.get(tree.root.id) ?? [];
  const risky = tree.risk && tree.risk > 0;
  return (
    <div style={{ display: 'grid', gap: 12 }} data-testid="tree-panel">
      <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <label className="row" style={{ gap: 4 }}>{s('Goal', 'هدف')}
          <select className="input sm" data-testid="tr-goal" value={tree.goal} onChange={(e) => edit((c) => { c.goal = e.target.value as 'max' | 'min'; })}>
            <option value="max">{s('Maximise (profit)', 'بیشینه (سود)')}</option><option value="min">{s('Minimise (cost)', 'کمینه (هزینه)')}</option>
          </select></label>
        <label className="row" style={{ gap: 4 }}>{s('Unit', 'واحد')}
          <input className="input sm" style={{ width: 90 }} dir="auto" value={tree.unit ?? ''} onChange={(e) => edit((c) => { c.unit = e.target.value; })} /></label>
        <label className="row" style={{ gap: 4 }} title={s('Exponential risk tolerance R in payoff units. Empty = risk neutral (plain expected value). Smaller R = more cautious.', 'تحمل ریسک نمایی R به واحد سود. خالی = بی‌تفاوت به ریسک (امید ریاضی ساده). R کوچک‌تر = محتاط‌تر.')}>{s('Risk tolerance R', 'تحمل ریسک R')}
          <input className="input sm" style={{ width: 90 }} type="number" min="0" data-testid="tr-risk" value={tree.risk ?? ''} onChange={(e) => edit((c) => { const v = num(e.target.value); c.risk = v && v > 0 ? v : null; })} /></label>
      </div>

      <div className="card" style={{ padding: 10 }} data-testid="tr-result">
        <div><strong>{s('Best first choice', 'بهترین انتخاب اول')}:</strong> {rootBest.length ? rootBest.map(nameOf).join(` ${s('or', 'یا')} `) : '–'}</div>
        <div><strong>{risky ? s('Certainty equivalent', 'معادل قطعی') : s('Expected value (EMV)', 'امید ریاضی (EMV)')}:</strong> <span data-testid="tr-rootvalue">{rootVal === undefined ? '–' : f(rootVal)}</span>{unit}</div>
        {evpi && <div data-testid="tr-evpi" title={s('How much the best policy would gain if every uncertain event were known before deciding. Chance nodes with the same name, branch names and probabilities count as one event.', 'اگر پیش از تصمیم همهٔ رویدادهای نامعلوم معلوم بودند بهترین راهبرد چقدر بهتر می‌شد. گره‌های شانس هم‌نام با شاخه‌ها و احتمال‌های یکسان یک رویداد حساب می‌شوند.')}><strong>{s('Value of perfect information (EVPI)', 'ارزش اطلاعات کامل (EVPI)')}:</strong> {f(evpi.evpi)}{unit}</div>}
        {sol.stats && (
          <div className="hint" dir="auto" data-testid="tr-stats">
            {s('Risk profile of the best policy', 'نیمرخ ریسک بهترین راهبرد')}: {s('mean', 'میانگین')} {f(sol.stats.mean)} · {s('std. dev.', 'انحراف معیار')} {f(sol.stats.sd)} · {s('worst', 'بدترین')} {f(tree.goal === 'max' ? sol.stats.min : sol.stats.max)} · {s('best', 'بهترین')} {f(tree.goal === 'max' ? sol.stats.max : sol.stats.min)} · {tree.goal === 'max' ? s('chance of a loss', 'احتمال زیان') : s('chance of a positive cost', 'احتمال هزینهٔ مثبت')} {f(sol.stats.pBad * 100)}%
          </div>
        )}
        {sol.issues.map((i, k) => <div key={k} className="hint" style={{ color: i.level === 'error' ? 'var(--danger, #c0392b)' : undefined }}>{i.level === 'error' ? '⚠ ' : '• '}{msg(i.msg)}</div>)}
      </div>

      <div className="row" style={{ gap: 8 }}>
        <button className="btn sm" data-testid="tr-report" onClick={toReport}>{s('Insert into report', 'درج در گزارش')}</button>
        <button className="btn sm" data-testid="tr-table" onClick={toTable}>{s('Outcomes → data table', 'پیامدها ← جدول داده')}</button>
      </div>

      <div className="dc-chart" style={{ overflow: 'auto', background: '#fff', borderRadius: 8, padding: 6 }} data-testid="tr-svg" dangerouslySetInnerHTML={{ __html: treeSvg(tree, sol) }} />

      <div>
        <strong>{s('Edit the tree', 'ویرایش درخت')}</strong>
        {nodeEd(tree.root, 0)}
      </div>

      {sol.outcomes.length > 0 && (
        <details>
          <summary>{s('All outcomes of the best policy', 'همهٔ پیامدهای بهترین راهبرد')} ({sol.outcomes.length}{sol.truncated ? '+' : ''})</summary>
          <table className="sheet" style={{ width: '100%' }}>
            <thead><tr><th>{s('Path', 'مسیر')}</th><th>{s('Probability', 'احتمال')}</th><th>{s('Payoff', 'سود/هزینه')}</th></tr></thead>
            <tbody>{sol.outcomes.slice(0, 40).map((o, i) => <tr key={i}><td dir="auto">{o.path.join(' → ')}</td><td>{f(o.prob)}</td><td>{f(o.payoff)}</td></tr>)}</tbody>
          </table>
        </details>
      )}

      {chances.length > 0 && (
        <details>
          <summary>{s('Sensitivity to a probability', 'حساسیت به یک احتمال')}</summary>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
            <select className="input sm" data-testid="tr-sw-node" value={sw?.node ?? ''} onChange={(e) => { const n = chances.find((x) => x.id === e.target.value); setSw(n ? { node: n.id, edge: n.edges[0].id } : null); }}>
              <option value="">{s('Choose a chance node…', 'یک گرهٔ شانس انتخاب کنید…')}</option>
              {chances.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
            </select>
            {swNode && <select className="input sm" data-testid="tr-sw-edge" value={sw!.edge} onChange={(e) => setSw({ node: sw!.node, edge: e.target.value })}>{swNode.edges.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</select>}
          </div>
          {sweep && (
            <>
              <div data-testid="tr-sw-switch">{sweep.switches.length ? s(`The best first choice changes at p = ${sweep.switches.map((x) => f(x)).join(', ')}.`, `بهترین انتخاب اول در p = ${sweep.switches.map((x) => f(x)).join('، ')} عوض می‌شود.`) : s('The best first choice does not change for any p.', 'بهترین انتخاب اول با هیچ p عوض نمی‌شود.')}</div>
              <table className="sheet" style={{ width: '100%' }}>
                <thead><tr><th>p</th><th>{s('Value', 'مقدار')}</th><th>{s('Best choice', 'بهترین انتخاب')}</th></tr></thead>
                <tbody>{sweep.points.filter((_, i) => i % 2 === 0).map((pt) => <tr key={pt.p}><td>{f(pt.p)}</td><td>{f(pt.value)}</td><td dir="auto">{pt.choice.map(nameOf).join(' / ')}</td></tr>)}</tbody>
              </table>
            </>
          )}
        </details>
      )}
    </div>
  );
}
