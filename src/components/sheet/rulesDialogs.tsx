import { useState } from 'react';
import { cellName, parseRangeText } from '../../core/a1';
import type { Rect } from '../../core/a1';
import { uid } from '../../core/ids';
import { CF_OPS, DV_KINDS, DV_OPS, ICON_SETS, defaultIconThresholds, describeCf, iconSetOf, rectLabel } from '../../core/sheetRules';
import type { CfCase, CfCond, CfLeaf, CfOp, CfRule, DvKind, DvOp, DvRule, IconSetId } from '../../core/sheetRules';
import { Modal } from '../ui';
import { useSx } from './sxText';
import { RangeInput } from './rangePick';

const CF_LABEL: Record<CfOp, [string, string]> = {
  gt: ['Greater than', 'بزرگ‌تر از'],
  lt: ['Less than', 'کوچک‌تر از'],
  ge: ['Greater or equal', 'بزرگ‌تر یا مساوی'],
  le: ['Less or equal', 'کوچک‌تر یا مساوی'],
  eq: ['Equal to', 'برابر با'],
  ne: ['Not equal to', 'مخالف'],
  between: ['Between', 'بین'],
  text: ['Text contains', 'متن شامل'],
  begins: ['Text begins with', 'متن شروع با'],
  ends: ['Text ends with', 'متن پایان با'],
  empty: ['Is empty', 'خالی'],
  notempty: ['Is not empty', 'غیرخالی'],
  dup: ['Duplicate values', 'مقدارهای تکراری'],
  uniq: ['Unique values', 'مقدارهای یکتا'],
  top: ['Top N values', 'N مقدار بالا'],
  bottom: ['Bottom N values', 'N مقدار پایین'],
  above: ['Above average', 'بالاتر از میانگین'],
  below: ['Below average', 'پایین‌تر از میانگین'],
  formula: ['Custom formula', 'فرمول دلخواه'],
};

const PRESETS: { en: string; fa: string; bg: string; fg: string }[] = [
  { en: 'Light red', fa: 'قرمز', bg: '#ffc7ce', fg: '#9c0006' },
  { en: 'Yellow', fa: 'زرد', bg: '#ffeb9c', fg: '#9c5700' },
  { en: 'Green', fa: 'سبز', bg: '#c6efce', fg: '#006100' },
  { en: 'Blue', fa: 'آبی', bg: '#bdd7ee', fg: '#1f4e79' },
  { en: 'Dark red', fa: 'قرمز تیره', bg: '#c00000', fg: '#ffffff' },
];

const needsA = (op: CfOp) => ['gt', 'lt', 'ge', 'le', 'eq', 'ne', 'between', 'text', 'begins', 'ends', 'formula'].includes(op);

type Kind = CfOp | 'scale' | 'scale3' | 'bar' | 'cond' | 'switch' | 'icons';

// ------------------------------------------------------------------ nested conditions & switch-case

const leafNeedsA = (op: CfOp) => needsA(op);
const emptyLeaf = (): CfLeaf => ({ op: 'gt', a: '' });
const isGroup = (c: CfCond): c is { all: CfCond[] } | { any: CfCond[] } => 'all' in c || 'any' in c;

/** Recursive editor of one condition: a test, or a group (AND / OR) of conditions, or NOT of one — nested without limit. */
function CondNode({ node, onChange, onRemove, s, depth = 0 }: { node: CfCond; onChange: (n: CfCond) => void; onRemove?: () => void; s: (e: string, f: string) => string; depth?: number }) {
  const box = { marginInlineStart: depth ? 14 : 0, borderInlineStart: depth ? '2px solid var(--border)' : undefined, paddingInlineStart: depth ? 8 : 0, marginTop: 4 } as const;
  const rm = onRemove && <button className="btn ghost sm icon-only" aria-label={s('Delete', 'حذف')} onClick={onRemove}>×</button>;
  if ('not' in node) {
    return (
      <div style={box} data-testid="cond-not">
        <div className="row" style={{ gap: 6 }}><b>{s('NOT', 'نه')}</b>{rm}</div>
        <CondNode node={node.not} s={s} depth={depth + 1} onChange={(n) => onChange({ not: n })} />
      </div>
    );
  }
  if (isGroup(node)) {
    const mode = 'all' in node ? 'all' : 'any';
    const items = 'all' in node ? node.all : node.any;
    const set = (its: CfCond[], m = mode) => onChange(m === 'all' ? { all: its } : { any: its });
    return (
      <div style={box} data-testid="cond-group">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <select className="select" data-testid="cond-mode" value={mode} onChange={(e) => set(items, e.target.value as 'all' | 'any')}>
            <option value="all">{s('All of (AND)', 'همه (و)')}</option>
            <option value="any">{s('Any of (OR)', 'هرکدام (یا)')}</option>
          </select>
          <button className="btn sm" data-testid="cond-add" onClick={() => set([...items, emptyLeaf()])}>{s('+ test', '+ شرط')}</button>
          <button className="btn sm" onClick={() => set([...items, { all: [emptyLeaf()] }])}>{s('+ group', '+ گروه')}</button>
          <button className="btn sm" onClick={() => set([...items, { not: emptyLeaf() }])}>{s('+ NOT', '+ نه')}</button>
          {rm}
        </div>
        {items.map((it, i) => (
          <CondNode key={i} node={it} s={s} depth={depth + 1} onChange={(n) => set(items.map((x, j) => (j === i ? n : x)))} onRemove={() => set(items.filter((_, j) => j !== i))} />
        ))}
      </div>
    );
  }
  const leaf = node as CfLeaf;
  const up = (patch: Partial<CfLeaf>) => onChange({ ...leaf, ...patch });
  return (
    <div style={box} className="row" data-testid="cond-leaf">
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <select className="select" data-testid="cond-op" value={leaf.op} onChange={(e) => up({ op: e.target.value as CfOp })}>
          {CF_OPS.map((o) => <option key={o} value={o}>{s(CF_LABEL[o][0], CF_LABEL[o][1])}</option>)}
        </select>
        {leafNeedsA(leaf.op) && <input className="input" dir="auto" data-testid="cond-a" value={leaf.a ?? ''} onChange={(e) => up({ a: e.target.value })} />}
        {leaf.op === 'between' && <input className="input" dir="auto" placeholder={s('and', 'و')} value={leaf.b ?? ''} onChange={(e) => up({ b: e.target.value })} />}
        {(leaf.op === 'top' || leaf.op === 'bottom') && <input className="input" type="number" min={1} dir="ltr" style={{ width: 70 }} value={leaf.n ?? 10} onChange={(e) => up({ n: Math.max(1, Number(e.target.value) || 1) })} />}
        {rm}
      </div>
    </div>
  );
}

function StylePick({ v, onChange, s }: { v: { bg?: string; fg?: string; bold?: boolean }; onChange: (v: { bg?: string; fg?: string; bold?: boolean }) => void; s: (e: string, f: string) => string }) {
  return (
    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
      <span className="rules-presets">
        {PRESETS.map((p) => <button key={p.bg} style={{ background: p.bg, color: p.fg }} onClick={() => onChange({ ...v, bg: p.bg, fg: p.fg })}>{s(p.en, p.fa)}</button>)}
      </span>
      <label className="check"><input type="checkbox" checked={!!v.bold} onChange={(e) => onChange({ ...v, bold: e.target.checked })} /><span>{s('Bold', 'پررنگ')}</span></label>
    </div>
  );
}

/** Conditional formatting: the rules of the sheet plus a form to add a new one. */
export function CfDialog({ rules, defaultRange, rows, cols, fa, onClose, onApply }: { rules: CfRule[]; defaultRange: Rect; rows: number; cols: number; fa: boolean; onClose: () => void; onApply: (r: CfRule[]) => void }) {
  const s = useSx();
  const [list, setList] = useState<CfRule[]>(rules);
  const [range, setRange] = useState(rectLabel(defaultRange));
  const [kind, setKind] = useState<Kind>('gt');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [n, setN] = useState(10);
  const [bg, setBg] = useState(PRESETS[0].bg);
  const [fg, setFg] = useState(PRESETS[0].fg);
  const [bold, setBold] = useState(false);
  const [c1, setC1] = useState('#f8696b');
  const [c2, setC2] = useState('#ffeb84');
  const [c3, setC3] = useState('#63be7b');
  const [bar, setBar] = useState('#638ec6');
  const [err, setErr] = useState('');
  const [cond, setCond] = useState<CfCond>({ all: [emptyLeaf()] });
  const [cases, setCases] = useState<CfCase[]>([{ when: { op: 'gt', a: '' }, bg: PRESETS[2].bg, fg: PRESETS[2].fg }]);
  const [useDflt, setUseDflt] = useState(false);
  const [dflt, setDflt] = useState<{ bg?: string; fg?: string; bold?: boolean }>({ bg: PRESETS[0].bg, fg: PRESETS[0].fg });
  const [on, setOn] = useState('');
  const [iset, setIset] = useState<IconSetId>('arrows3');
  const [imode, setImode] = useState<'percent' | 'number' | 'percentile'>('percent');
  const [ith, setIth] = useState<string[]>([]);
  const [irev, setIrev] = useState(false);
  const [ionly, setIonly] = useState(false);

  const add = () => {
    const rc = parseRangeText(range.trim(), rows, cols);
    if (!rc) return setErr(s('Not a valid range, e.g. B2:D20', 'محدودهٔ معتبر نیست؛ مثلاً B2:D20'));
    if (kind !== 'scale' && kind !== 'scale3' && kind !== 'bar' && kind !== 'cond' && kind !== 'switch' && kind !== 'icons' && needsA(kind) && a.trim() === '') return setErr(s('Enter a value', 'یک مقدار وارد کنید'));
    if (kind === 'between' && b.trim() === '') return setErr(s('Enter both values', 'هر دو مقدار را وارد کنید'));
    setErr('');
    const base = { id: uid('cf'), rect: rc };
    let rule: CfRule;
    if (kind === 'scale') rule = { ...base, kind: 'scale', colors: [c1, c3] };
    else if (kind === 'scale3') rule = { ...base, kind: 'scale', colors: [c1, c2, c3] };
    else if (kind === 'bar') rule = { ...base, kind: 'bar', colors: [bar] };
    else if (kind === 'icons') {
      const n = iconSetOf(iset).n;
      const given = ith.slice(0, n - 1).map((x) => Number(x));
      const custom = given.length === n - 1 && given.every((x) => Number.isFinite(x));
      if (custom && given.some((x, i) => i > 0 && x < given[i - 1])) return setErr(s('Thresholds must go up from left to right', 'آستانه‌ها باید از چپ به راست زیاد شوند'));
      rule = { ...base, kind: 'icons', iset, imode, ith: custom ? given : undefined, irev: irev || undefined, ionly: ionly || undefined };
    }
    else if (kind === 'cond') rule = { ...base, kind: 'cond', cond, bg, fg, bold };
    else if (kind === 'switch') {
      if (cases.length === 0) return setErr(s('Add at least one case', 'دست‌کم یک حالت اضافه کنید'));
      rule = { ...base, kind: 'switch', cases, dflt: useDflt ? dflt : undefined, on: on.trim() || undefined };
    }
    else rule = { ...base, kind: 'cell', op: kind, a: a.trim(), b: b.trim(), n, bg, fg, bold };
    setList([...list, rule]);
  };

  return (
    <Modal title={s('Conditional formatting', 'قالب‌بندی شرطی')} onClose={onClose} wide footer={
      <>
        <button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button>
        <button className="btn danger" disabled={list.length === 0} onClick={() => setList([])}>{s('Clear all rules', 'پاک‌کردن همهٔ قانون‌ها')}</button>
        <button className="btn primary" data-testid="cf-ok" onClick={() => onApply(list)}>{s('OK', 'تأیید')}</button>
      </>
    }>
      <div className="rules-list" data-testid="cf-list">
        {list.length === 0 && <span className="hint">{s('No rules yet. Add one below.', 'هنوز قانونی نیست. پایین یکی اضافه کنید.')}</span>}
        {list.map((r) => (
          <div className="rules-item" key={r.id} data-testid="cf-item">
            <span className="sw" style={{ background: r.kind === 'scale' ? `linear-gradient(90deg, ${r.colors?.join(',')})` : r.kind === 'bar' ? r.colors?.[0] : r.kind === 'icons' ? iconSetOf(r.iset).colors[iconSetOf(r.iset).n - 1] : r.kind === 'switch' ? (r.cases?.[0]?.bg ?? r.dflt?.bg) : r.bg }} />
            <span className="grow" dir="auto"><b dir="ltr">{rectLabel(r.rect)}</b> — {describeCf(r, fa)}</span>
            <button className="btn ghost sm icon-only" aria-label={s('Delete', 'حذف')} onClick={() => setList(list.filter((x) => x.id !== r.id))}>×</button>
          </div>
        ))}
      </div>
      <div className="rules-form">
        <label className="field"><span className="label">{s('Apply to range', 'محدوده')}</span><RangeInput testId="cf-range" value={range} onChange={setRange} /></label>
        <label className="field"><span className="label">{s('Rule', 'قانون')}</span>
          <select className="select" data-testid="cf-kind" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            {CF_OPS.map((o) => <option key={o} value={o}>{s(CF_LABEL[o][0], CF_LABEL[o][1])}</option>)}
            <option value="scale">{s('Color scale (2 colours)', 'طیف رنگی (دو رنگ)')}</option>
            <option value="scale3">{s('Color scale (3 colours)', 'طیف رنگی (سه رنگ)')}</option>
            <option value="bar">{s('Data bars', 'نوار داده')}</option>
            <option value="icons">{s('Icon set (arrows, lights, stars…)', 'مجموعهٔ آیکون (فلش، چراغ، ستاره…)')}</option>
            <option value="cond">{s('Nested conditions (AND / OR / NOT)', 'شرط‌های تو در تو (و / یا / نه)')}</option>
            <option value="switch">{s('Switch – first matching case', 'سوئیچ – اولین حالت منطبق')}</option>
          </select>
        </label>
        {kind !== 'scale' && kind !== 'scale3' && kind !== 'bar' && kind !== 'cond' && kind !== 'switch' && kind !== 'icons' && needsA(kind) && (
          <label className="field wide"><span className="label">{kind === 'formula' ? s('Formula (relative to the first cell, e.g. =$B2>100)', 'فرمول (نسبت به اولین سلول، مثل =$B2>100)') : s('Value', 'مقدار')}</span>
            <div className="row" style={{ gap: 6 }}>
              <input className="input" dir="auto" data-testid="cf-a" value={a} onChange={(e) => setA(e.target.value)} />
              {kind === 'between' && <input className="input" dir="auto" data-testid="cf-b" placeholder={s('and', 'و')} value={b} onChange={(e) => setB(e.target.value)} />}
            </div>
          </label>
        )}
        {(kind === 'top' || kind === 'bottom') && <label className="field"><span className="label">N</span><input className="input" type="number" min={1} dir="ltr" value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} /></label>}
        {kind === 'cond' ? (
          <div className="field wide" data-testid="cf-cond">
            <span className="label">{s('Conditions', 'شرط‌ها')}</span>
            <CondNode node={cond} onChange={setCond} s={s} />
            <span className="label" style={{ marginTop: 8 }}>{s('Format when true', 'قالب در صورت برقراری')}</span>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="rules-presets">
                {PRESETS.map((p) => <button key={p.bg} style={{ background: p.bg, color: p.fg }} onClick={() => { setBg(p.bg); setFg(p.fg); }}>{s(p.en, p.fa)}</button>)}
              </span>
              <label className="check"><input type="checkbox" checked={bold} onChange={(e) => setBold(e.target.checked)} /><span>{s('Bold', 'پررنگ')}</span></label>
            </div>
          </div>
        ) : kind === 'switch' ? (
          <div className="field wide" data-testid="cf-switch">
            <span className="label">{s('Switch on a formula (optional, relative to the first cell, e.g. =$C2) — empty = the cell itself', 'سوئیچ روی فرمول (اختیاری، نسبت به اولین سلول، مثل =$C2) — خالی = خود سلول')}</span>
            <input className="input" dir="ltr" data-testid="cf-on" value={on} onChange={(e) => setOn(e.target.value)} />
            {cases.map((k, i) => (
              <div key={i} data-testid="cf-case" style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 8, marginTop: 6 }}>
                <div className="row" style={{ gap: 6 }}>
                  <b>{s('Case', 'حالت')} {i + 1}</b>
                  <span className="grow" />
                  <button className="btn ghost sm" disabled={i === 0} aria-label="up" onClick={() => setCases(cases.map((x, j) => (j === i - 1 ? k : j === i ? cases[i - 1] : x)))}>↑</button>
                  <button className="btn ghost sm" disabled={i === cases.length - 1} aria-label="down" onClick={() => setCases(cases.map((x, j) => (j === i + 1 ? k : j === i ? cases[i + 1] : x)))}>↓</button>
                  <button className="btn ghost sm icon-only" aria-label={s('Delete', 'حذف')} onClick={() => setCases(cases.filter((_, j) => j !== i))}>×</button>
                </div>
                <CondNode node={k.when} s={s} onChange={(n) => setCases(cases.map((x, j) => (j === i ? { ...x, when: n } : x)))} />
                <StylePick v={k} s={s} onChange={(v) => setCases(cases.map((x, j) => (j === i ? { ...x, ...v } : x)))} />
              </div>
            ))}
            <div className="row" style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
              <button className="btn sm" data-testid="cf-case-add" onClick={() => setCases([...cases, { when: emptyLeaf(), bg: PRESETS[1].bg, fg: PRESETS[1].fg }])}>{s('+ case', '+ حالت')}</button>
              <label className="check"><input type="checkbox" checked={useDflt} onChange={(e) => setUseDflt(e.target.checked)} /><span>{s('Default (when no case matches)', 'پیش‌فرض (اگر هیچ حالتی نخورد)')}</span></label>
            </div>
            {useDflt && <StylePick v={dflt} s={s} onChange={setDflt} />}
          </div>
        ) : kind === 'scale' || kind === 'scale3' ? (
          <div className="field wide">
            <span className="label">{s('Colours (low → high)', 'رنگ‌ها (کم ← زیاد)')}</span>
            <div className="row" style={{ gap: 8 }}>
              <input type="color" value={c1} onChange={(e) => setC1(e.target.value)} aria-label="low" />
              {kind === 'scale3' && <input type="color" value={c2} onChange={(e) => setC2(e.target.value)} aria-label="mid" />}
              <input type="color" value={c3} onChange={(e) => setC3(e.target.value)} aria-label="high" />
              <span className="rules-presets">
                <button onClick={() => { setC1('#f8696b'); setC2('#ffeb84'); setC3('#63be7b'); }}>{s('Red–Green', 'قرمز–سبز')}</button>
                <button onClick={() => { setC1('#ffffff'); setC2('#9ec5e8'); setC3('#2f6fb3'); }}>{s('White–Blue', 'سفید–آبی')}</button>
              </span>
            </div>
          </div>
        ) : kind === 'icons' ? (
          <div className="field wide" data-testid="cf-icons">
            <span className="label">{s('Icons (lowest → highest value)', 'آیکون‌ها (کمترین ← بیشترین مقدار)')}</span>
            <div className="rules-presets" style={{ flexWrap: 'wrap' }}>
              {ICON_SETS.map((ic) => (
                <button key={ic.id} type="button" data-testid={`cf-iset-${ic.id}`} aria-pressed={iset === ic.id} style={{ outline: iset === ic.id ? '2px solid var(--accent)' : undefined }} onClick={() => { setIset(ic.id); setIth([]); }} title={s(ic.en, ic.fa)}>
                  {ic.glyphs.map((g, i) => <span key={i} style={{ color: ic.colors[i], marginInlineEnd: 2 }}>{g}</span>)}
                </button>
              ))}
            </div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
              <select className="select sm" data-testid="cf-imode" value={imode} onChange={(e) => { setImode(e.target.value as 'percent' | 'number' | 'percentile'); setIth([]); }}>
                <option value="percent">{s('Thresholds: percent of the range', 'آستانه: درصد بازه (کمترین تا بیشترین)')}</option>
                <option value="percentile">{s('Thresholds: percentile', 'آستانه: صدک')}</option>
                <option value="number">{s('Thresholds: numbers', 'آستانه: عدد')}</option>
              </select>
              {Array.from({ length: iconSetOf(iset).n - 1 }, (_, i) => (
                <input key={i} className="input sm" style={{ width: 70 }} type="number" data-testid={`cf-ith-${i}`} aria-label={`threshold ${i + 1}`} placeholder={imode === 'number' ? '' : String(defaultIconThresholds(iconSetOf(iset).n)[i])} value={ith[i] ?? ''} onChange={(e) => { const v = [...ith]; while (v.length < iconSetOf(iset).n - 1) v.push(''); v[i] = e.target.value; setIth(v); }} />
              ))}
            </div>
            <div className="row" style={{ gap: 12, marginTop: 6 }}>
              <label className="check"><input type="checkbox" data-testid="cf-irev" checked={irev} onChange={(e) => setIrev(e.target.checked)} /><span>{s('Reverse order (low = good)', 'معکوس (کم = خوب)')}</span></label>
              <label className="check"><input type="checkbox" data-testid="cf-ionly" checked={ionly} onChange={(e) => setIonly(e.target.checked)} /><span>{s('Show the icon only', 'فقط آیکون (بدون عدد)')}</span></label>
            </div>
            <p className="hint">{s('Leave the thresholds empty for equal parts. A cell gets the icon of the highest threshold it reaches.', 'آستانه‌ها را خالی بگذار تا بازه به بخش‌های مساوی تقسیم شود. هر سلول آیکون بالاترین آستانه‌ای را می‌گیرد که به آن رسیده است.')}</p>
          </div>
        ) : kind === 'bar' ? (
          <div className="field"><span className="label">{s('Bar colour', 'رنگ نوار')}</span><input type="color" value={bar} onChange={(e) => setBar(e.target.value)} aria-label="bar" /></div>
        ) : (
          <div className="field wide">
            <span className="label">{s('Format', 'قالب')}</span>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="rules-presets">
                {PRESETS.map((p) => <button key={p.bg} style={{ background: p.bg, color: p.fg }} onClick={() => { setBg(p.bg); setFg(p.fg); }}>{s(p.en, p.fa)}</button>)}
              </span>
              <label className="row" style={{ gap: 4 }}><input type="color" value={bg} onChange={(e) => setBg(e.target.value)} aria-label="fill" /> {s('Fill', 'پس‌زمینه')}</label>
              <label className="row" style={{ gap: 4 }}><input type="color" value={fg} onChange={(e) => setFg(e.target.value)} aria-label="text" /> {s('Text', 'متن')}</label>
              <label className="check"><input type="checkbox" checked={bold} onChange={(e) => setBold(e.target.checked)} /><span>{s('Bold', 'پررنگ')}</span></label>
            </div>
          </div>
        )}
      </div>
      {err && <p className="hint" style={{ color: 'var(--danger)' }}>{err}</p>}
      <div style={{ marginTop: 10 }}><button className="btn" data-testid="cf-add" onClick={add}>{s('+ Add rule', '+ افزودن قانون')}</button></div>
    </Modal>
  );
}

// ------------------------------------------------------------------ data validation

const DV_LABEL: Record<DvKind, [string, string]> = {
  list: ['List', 'فهرست'],
  whole: ['Whole number', 'عدد صحیح'],
  decimal: ['Decimal', 'عدد اعشاری'],
  date: ['Date', 'تاریخ'],
  length: ['Text length', 'طول متن'],
  custom: ['Custom formula', 'فرمول دلخواه'],
};
const OP_LABEL: Record<DvOp, [string, string]> = {
  between: ['between', 'بین'],
  notBetween: ['not between', 'خارج از'],
  eq: ['equal to', 'برابر با'],
  ne: ['not equal to', 'مخالف'],
  gt: ['greater than', 'بزرگ‌تر از'],
  lt: ['less than', 'کوچک‌تر از'],
  ge: ['greater or equal', 'بزرگ‌تر یا مساوی'],
  le: ['less or equal', 'کوچک‌تر یا مساوی'],
};

/** Ready-made custom rules. `at` is the first cell of the range (the formula is relative to it). There is no worldwide national ID: each country gets its own named rule. */
const DV_PRESETS: { id: string; en: string; fa: string; msgEn: string; msgFa: string; formula: (at: string) => string }[] = [
  { id: 'ir-id', en: 'Iranian national ID (check digit)', fa: 'کد ملی ایران (با رقم کنترل)', msgEn: 'Enter a valid Iranian national ID.', msgFa: 'یک کد ملی معتبر ایران وارد کنید.', formula: (c) => `=IRNATIONALID(${c})` },
  { id: 'tr-kimlik', en: 'Turkish ID number (TC Kimlik)', fa: 'شمارهٔ ملی ترکیه (TC Kimlik)', msgEn: 'Enter a valid Turkish ID number.', msgFa: 'یک شمارهٔ ملی معتبر ترکیه وارد کنید.', formula: (c) => `=TRKIMLIK(${c})` },
  { id: 'us-ssn', en: 'US Social Security number (SSN)', fa: 'شمارهٔ تأمین اجتماعی آمریکا (SSN)', msgEn: 'Enter a valid US Social Security number, like 123-45-6789.', msgFa: 'یک شمارهٔ معتبر SSN آمریکا وارد کنید، مثل 123-45-6789.', formula: (c) => `=USSSN(${c})` },
  { id: 'in-aadhaar', en: 'Indian Aadhaar number', fa: 'شمارهٔ آدهار هند', msgEn: 'Enter a valid Aadhaar number (12 digits).', msgFa: 'یک شمارهٔ آدهار معتبر (۱۲ رقم) وارد کنید.', formula: (c) => `=INAADHAAR(${c})` },
  { id: 'br-cpf', en: 'Brazilian CPF', fa: 'CPF برزیل', msgEn: 'Enter a valid CPF like 529.982.247-25.', msgFa: 'یک CPF معتبر مثل 529.982.247-25 وارد کنید.', formula: (c) => `=BRCPF(${c})` },
  { id: 'ir-mobile', en: 'Iranian mobile number (09…)', fa: 'موبایل ایران (09…)', msgEn: 'Mobile numbers look like 09121234567.', msgFa: 'شمارهٔ موبایل مثل 09121234567 است.', formula: (c) => `=AND(LEN(${c})=11,LEFT(${c},2)="09",ISNUMBER(VALUE(${c})))` },
  { id: 'email', en: 'Email address', fa: 'نشانی ایمیل', msgEn: 'Enter a valid email address.', msgFa: 'یک نشانی ایمیل معتبر وارد کنید.', formula: (c) => `=AND(ISNUMBER(FIND("@",${c})),ISNUMBER(FIND(".",${c},FIND("@",${c}))),ISERROR(FIND(" ",${c})),FIND("@",${c})>1)` },
  { id: 'unique', en: 'No duplicates in the range', fa: 'بدون تکرار در محدوده', msgEn: 'This value is already used.', msgFa: 'این مقدار قبلاً استفاده شده است.', formula: (c) => `=COUNTIF($${c.replace(/[0-9]+/, '')}:$${c.replace(/[0-9]+/, '')},${c})=1` },
];

export function DvDialog({ rules, sel, rows, cols, onClose, onApply }: { rules: DvRule[]; sel: Rect; rows: number; cols: number; onClose: () => void; onApply: (r: DvRule[]) => void }) {
  const s = useSx();
  const existing = rules.find((r) => r.rect.r1 <= sel.r1 && r.rect.r2 >= sel.r2 && r.rect.c1 <= sel.c1 && r.rect.c2 >= sel.c2);
  const [range, setRange] = useState(rectLabel(existing?.rect ?? sel));
  const [kind, setKind] = useState<DvKind>(existing?.kind ?? 'list');
  const [op, setOp] = useState<DvOp>(existing?.op ?? 'between');
  const [a, setA] = useState(existing?.a ?? '');
  const [b, setB] = useState(existing?.b ?? '');
  const [list, setList] = useState(existing?.list ?? '');
  const [blank, setBlank] = useState(existing?.blank ?? true);
  const [alert, setAlert] = useState<'stop' | 'warn'>(existing?.alert ?? 'stop');
  const [msg, setMsg] = useState(existing?.msg ?? '');
  const [err, setErr] = useState('');

  const overlaps = (x: Rect, y: Rect) => x.r1 <= y.r2 && x.r2 >= y.r1 && x.c1 <= y.c2 && x.c2 >= y.c1;
  const apply = () => {
    const rc = parseRangeText(range.trim(), rows, cols);
    if (!rc) return setErr(s('Not a valid range, e.g. B2:B50', 'محدودهٔ معتبر نیست؛ مثلاً B2:B50'));
    if (kind === 'list' && list.trim() === '') return setErr(s('Enter the items (comma separated) or a range such as =D1:D9', 'گزینه‌ها را (با ویرگول) یا محدوده‌ای مثل =D1:D9 وارد کنید'));
    if (kind !== 'list' && a.trim() === '') return setErr(kind === 'custom' ? s('Enter a formula', 'یک فرمول وارد کنید') : s('Enter a value', 'یک مقدار وارد کنید'));
    if ((op === 'between' || op === 'notBetween') && kind !== 'list' && kind !== 'custom' && b.trim() === '') return setErr(s('Enter both values', 'هر دو مقدار را وارد کنید'));
    const rule: DvRule = { id: existing?.id ?? uid('dv'), rect: rc, kind, op, a: a.trim(), b: b.trim(), list: list.trim(), blank, alert, msg: msg.trim() };
    onApply([...rules.filter((r) => !overlaps(r.rect, rc)), rule]);
  };
  const betweenOp = op === 'between' || op === 'notBetween';

  return (
    <Modal title={s('Data validation', 'اعتبارسنجی داده')} onClose={onClose} wide footer={
      <>
        <button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button>
        <button className="btn danger" data-testid="dv-clear" onClick={() => { const rc = parseRangeText(range.trim(), rows, cols) ?? sel; onApply(rules.filter((r) => !overlaps(r.rect, rc))); }}>{s('Clear validation', 'حذف اعتبارسنجی')}</button>
        <button className="btn primary" data-testid="dv-ok" onClick={apply}>{s('OK', 'تأیید')}</button>
      </>
    }>
      <div className="rules-form">
        <label className="field"><span className="label">{s('Apply to range', 'محدوده')}</span><RangeInput testId="dv-range" value={range} onChange={setRange} /></label>
        <label className="field"><span className="label">{s('Allow', 'مجاز')}</span>
          <select className="select" data-testid="dv-kind" value={kind} onChange={(e) => setKind(e.target.value as DvKind)}>
            {DV_KINDS.map((k) => <option key={k} value={k}>{s(DV_LABEL[k][0], DV_LABEL[k][1])}</option>)}
          </select>
        </label>
        {kind === 'list' && (
          <label className="field wide"><span className="label">{s('Items (comma separated) or a range such as =D1:D9 or =Sheet2!A1:A20', 'گزینه‌ها (با ویرگول جدا کنید) یا محدوده مثل =D1:D9 یا =Sheet2!A1:A20')}</span>
            <textarea className="input" rows={3} dir="auto" data-testid="dv-list" value={list} onChange={(e) => setList(e.target.value)} />
          </label>
        )}
        {kind !== 'list' && kind !== 'custom' && (
          <>
            <label className="field"><span className="label">{s('Condition', 'شرط')}</span>
              <select className="select" data-testid="dv-op" value={op} onChange={(e) => setOp(e.target.value as DvOp)}>
                {DV_OPS.map((o) => <option key={o} value={o}>{s(OP_LABEL[o][0], OP_LABEL[o][1])}</option>)}
              </select>
            </label>
            <div className="field"><span className="label">{betweenOp ? s('From / To', 'از / تا') : s('Value', 'مقدار')}</span>
              <div className="row" style={{ gap: 6 }}>
                <input className="input" dir="auto" data-testid="dv-a" value={a} onChange={(e) => setA(e.target.value)} />
                {betweenOp && <input className="input" dir="auto" data-testid="dv-b" value={b} onChange={(e) => setB(e.target.value)} />}
              </div>
            </div>
          </>
        )}
        {kind === 'custom' && (
          <label className="field wide"><span className="label">{s('Ready-made check (fills the formula and message below)', 'بررسی آماده (فرمول و پیام را پر می‌کند)')}</span>
            <select className="select" data-testid="dv-preset" value="" onChange={(e) => { const x = DV_PRESETS.find((q) => q.id === e.target.value); if (!x) return; const first = parseRangeText(range.trim(), rows, cols) ?? sel; setA(x.formula(cellName(first.r1, first.c1))); if (!msg.trim()) setMsg(s(x.msgEn, x.msgFa)); }}>
              <option value="">{s('— choose —', '— انتخاب —')}</option>
              {DV_PRESETS.map((x) => <option key={x.id} value={x.id}>{s(x.en, x.fa)}</option>)}
            </select>
          </label>
        )}
        {kind === 'custom' && (
          <label className="field wide"><span className="label">{s('Formula that must be TRUE (relative to the first cell), e.g. =COUNTIF($A:$A,A2)=1', 'فرمولی که باید TRUE شود (نسبت به اولین سلول)، مثل =COUNTIF($A:$A,A2)=1')}</span>
            <input className="input" dir="ltr" data-testid="dv-a" value={a} onChange={(e) => setA(e.target.value)} />
          </label>
        )}
        <label className="check wide"><input type="checkbox" checked={blank} onChange={(e) => setBlank(e.target.checked)} /><span>{s('Allow empty cells', 'سلول خالی مجاز است')}</span></label>
        <label className="field"><span className="label">{s('When a value is not allowed', 'اگر مقدار مجاز نبود')}</span>
          <select className="select" value={alert} onChange={(e) => setAlert(e.target.value as 'stop' | 'warn')}>
            <option value="stop">{s('Reject it', 'رد شود')}</option>
            <option value="warn">{s('Warn but accept', 'هشدار بده ولی بپذیر')}</option>
          </select>
        </label>
        <label className="field"><span className="label">{s('Message (optional)', 'پیام (اختیاری)')}</span><input className="input" dir="auto" value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
      </div>
      {err && <p className="hint" style={{ color: 'var(--danger)' }}>{err}</p>}
    </Modal>
  );
}
