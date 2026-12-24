import { ruleProblem } from '../core/designRule';
import { useMemo, useState } from 'react';
import { useSx } from './sheet/sxText';
import { Modal } from './ui';
import { setTableDesign, toast } from '../store/actions';
import { useStore } from '../store/store';
import { maskExample } from '../core/inputMask';
import { auditTable, describeError, normalizeDesign, PATTERN_PRESETS, patternOf, presetOf } from '../core/tableDesign';
import type { ColumnSpec } from '../core/tableDesign';
import type { Table } from '../core/types';

/** Access-style table design: primary key, autonumber, defaults, required/unique, limits, allowed list, lookup. */
export function TableDesignDialog({ table, onClose }: { table: Table; onClose: () => void }) {
  const s = useSx();
  const fa = useStore((x) => x.lang) === 'fa';
  const tables = useStore((x) => x.tables);
  const [pk, setPk] = useState<string[]>(table.pk ?? []);
  const [specs, setSpecs] = useState<Record<string, ColumnSpec>>(() => Object.fromEntries(table.columns.map((c) => [c.name, { ...(c.spec ?? {}) }])));
  const [trules, setTrules] = useState<NonNullable<Table['rules']>>(table.rules ?? []);
  const [sel, setSel] = useState(0);
  const col = table.columns[sel];
  const sp = specs[col.name] ?? {};
  const numeric = col.type === 'integer' || col.type === 'real';
  const set = (patch: Partial<ColumnSpec>) =>
    setSpecs((m) => {
      const n = { ...(m[col.name] ?? {}), ...patch } as Record<string, unknown>;
      for (const k of Object.keys(n)) if (n[k] === undefined || n[k] === '' || n[k] === false) delete n[k];
      return { ...m, [col.name]: n as ColumnSpec };
    });
  const num = (v: string): number | undefined => (v.trim() === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

  const draft = useMemo(() => {
    const t: Table = { ...table, pk, rules: trules, columns: table.columns.map((c) => { const { spec: _o, ...r } = c; const x = specs[c.name]; return x && Object.keys(x).length ? { ...r, spec: x } : r; }) };
    return normalizeDesign(t);
  }, [table, pk, specs, trules]);
  const issues = useMemo(() => auditTable(draft, tables.map((x) => (x.name === table.name ? draft : x))), [draft, tables, table.name]);
  const trProblem = (r: { rule: string }): string | null => (r.rule.trim() ? ruleProblem(draft, -1, r.rule) : null);
  const badPattern = trules.some((r) => !!trProblem(r)) || Object.values(specs).some((x) => x.pattern && !patternOf(x.pattern)) || table.columns.some((c, i) => !!specs[c.name]?.rule?.trim() && !!ruleProblem(draft, i, specs[c.name]!.rule!));
  const ruleErr = sp.rule?.trim() ? ruleProblem(draft, sel, sp.rule) : null;
  const otherTables = tables.filter((x) => x.name !== table.name || true);
  const lookupCols = tables.find((x) => x.name === sp.lookup?.table)?.columns ?? [];

  const save = () => {
    const out: Record<string, ColumnSpec | undefined> = {};
    for (const c of draft.columns) out[c.name] = c.spec;
    const bad = setTableDesign(table.name, draft.pk ?? [], out, draft.rules ?? []);
    toast(bad ? 'info' : 'success', bad ? s(`Design saved. ${bad} existing value(s) break the rules (not changed).`, `طراحی ذخیره شد. ${bad} مقدار موجود با قوانین نمی‌خواند (تغییر نکرد).`) : s('Table design saved.', 'طراحی جدول ذخیره شد.'), 5000);
    onClose();
  };
  const chk = (label: string, on: boolean, f: (v: boolean) => void, id: string, off = false) => (
    <label className="row" style={{ gap: 6, alignItems: 'center' }}>
      <input type="checkbox" data-testid={id} checked={on} disabled={off} onChange={(e) => f(e.target.checked)} />
      <span>{label}</span>
    </label>
  );

  return (
    <Modal wide title={`${s('Table design', 'طراحی جدول')} — ${table.name}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="design-save" disabled={badPattern} onClick={save}>{s('Save design', 'ذخیرهٔ طراحی')}</button></>}>
      <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
        <div style={{ minWidth: 150, maxHeight: 360, overflow: 'auto' }}>
          {table.columns.map((c, i) => (
            <button key={c.name} className={`btn sm${i === sel ? ' primary' : ''}`} style={{ display: 'block', width: '100%', marginBottom: 4, textAlign: 'start' }} data-testid={`design-col-${i}`} onClick={() => setSel(i)} dir="auto">
              {pk.includes(c.name) ? '🔑 ' : ''}{c.name}{specs[c.name]?.auto ? ' #' : ''}
            </button>
          ))}
        </div>
        <div style={{ flex: 1, display: 'grid', gap: 8 }}>
          {chk(s('Primary key (unique and required; several columns = composite key)', 'کلید اصلی (یکتا و الزامی؛ چند ستون = کلید ترکیبی)'), pk.includes(col.name), (v) => setPk((p) => (v ? [...p, col.name] : p.filter((n) => n !== col.name))), 'design-pk')}
          {chk(s('Autonumber (integer; fills itself with max + 1)', 'شماره‌گذار خودکار (صحیح؛ بزرگ‌ترین + ۱)'), !!sp.auto, (v) => set({ auto: v }), 'design-auto', col.type !== 'integer')}
          {chk(s('Indexed (faster searches, sorting and joins on big tables)', 'ایندکس‌شده (جست‌وجو، مرتب‌سازی و پیوند سریع‌تر در جدول‌های بزرگ)'), !!sp.indexed, (v) => set({ indexed: v }), 'design-indexed')}
          {chk(s('Required', 'الزامی'), !!sp.required, (v) => set({ required: v }), 'design-required')}
          {chk(s('Unique', 'یکتا'), !!sp.unique, (v) => set({ unique: v }), 'design-unique')}
          <div className="field"><label className="label">{s('Default (text, =today or =now)', 'مقدار پیش‌فرض (متن، =today یا =now)')}</label>
            <input className="input" dir="auto" data-testid="design-default" value={sp.default ?? ''} onChange={(e) => set({ default: e.target.value })} /></div>
          {numeric && <div className="row" style={{ gap: 8 }}>
            <input className="input" type="number" placeholder={s('Min', 'حداقل')} data-testid="design-min" value={sp.min ?? ''} onChange={(e) => set({ min: num(e.target.value) })} />
            <input className="input" type="number" placeholder={s('Max', 'حداکثر')} data-testid="design-max" value={sp.max ?? ''} onChange={(e) => set({ max: num(e.target.value) })} />
          </div>}
          {col.type === 'text' && <>
            <div className="row" style={{ gap: 8 }}>
              <input className="input" type="number" placeholder={s('Min length', 'حداقل طول')} data-testid="design-minlen" value={sp.minLen ?? ''} onChange={(e) => set({ minLen: num(e.target.value) })} />
              <input className="input" type="number" placeholder={s('Max length', 'حداکثر طول')} data-testid="design-maxlen" value={sp.maxLen ?? ''} onChange={(e) => set({ maxLen: num(e.target.value) })} />
            </div>
            <div className="field"><label className="label">{s('Ready-made format', 'قالب آماده')}</label>
              <select className="input" data-testid="design-preset" value={presetOf(sp.pattern, sp.check)?.id ?? ''} onChange={(e) => { const x = PATTERN_PRESETS.find((q) => q.id === e.target.value); if (x) set({ pattern: x.pattern, check: x.check, message: sp.message || s(x.msgEn, x.msgFa) }); else set({ pattern: undefined, check: undefined }); }}>
                <option value="">{s('— none / write my own below —', '— هیچ / خودم در پایین می‌نویسم —')}</option>
                {PATTERN_PRESETS.map((x) => <option key={x.id} value={x.id}>{s(x.en, x.fa)} — {x.example}</option>)}
              </select></div>
            {(!sp.check || sp.check === 'ir-national-id') && chk(s('Also check the Iranian national ID check digit (کد ملی)', 'رقم کنترل کد ملی ایران هم بررسی شود'), sp.check === 'ir-national-id', (v) => set({ check: v ? 'ir-national-id' : undefined }), 'design-check')}
            <div className="field"><label className="label">{s('Input mask (dashes and brackets appear while typing: 0 digit, 9 optional digit, L letter, A letter or digit, \\ literal)', 'ماسک ورودی (خط تیره و پرانتز هنگام تایپ خودکار می‌آید: 0 رقم، 9 رقم اختیاری، L حرف، A حرف یا رقم، \\ نویسهٔ ثابت)')}</label>
              <input className="input" dir="ltr" placeholder="(000) 000-0000" data-testid="design-mask" value={sp.mask ?? ''} onChange={(e) => set({ mask: e.target.value })} />
              {sp.mask && <div className="hint">{s('Looks like', 'شکل')}: <code dir="ltr">{maskExample(sp.mask)}</code></div>}</div>
            <div className="field"><label className="label">{s('Pattern (regular expression, whole text)', 'الگو (عبارت منظم، کل متن)')}</label>
              <input className="input" dir="ltr" data-testid="design-pattern" value={sp.pattern ?? ''} onChange={(e) => set({ pattern: e.target.value })} />
              {sp.pattern && !patternOf(sp.pattern) && <div className="hint" style={{ color: 'var(--danger, #c0392b)' }}>{s('Invalid expression.', 'عبارت نامعتبر است.')}</div>}</div>
          </>}
          <div className="field"><label className="label">{s('Validation rule (an expression; may use other columns, e.g. [End] >= [Start], >0, AND([Age]>=0,[Age]<=120))', 'قانون اعتبارسنجی (یک عبارت؛ می‌تواند ستون‌های دیگر را ببیند، مثل [پایان] >= [شروع] یا ‎>0‎ یا AND([سن]>=0,[سن]<=120))')}</label>
            <input className="input" dir="auto" data-testid="design-rule" value={sp.rule ?? ''} onChange={(e) => set({ rule: e.target.value })} />
            {ruleErr && <div className="hint" style={{ color: 'var(--danger, #c0392b)' }}>{s('The rule cannot be used', 'قانون قابل استفاده نیست')}: {ruleErr}</div>}</div>
          <div className="field"><label className="label">{s('Allowed values (one per line)', 'مقادیر مجاز (هر خط یکی)')}</label>
            <textarea className="input" rows={3} dir="auto" data-testid="design-list" value={(sp.list ?? []).join('\n')} onChange={(e) => { const l = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); set({ list: l.length ? l : undefined }); }} /></div>
          <div className="row" style={{ gap: 8 }}>
            <select className="input" data-testid="design-lk-table" value={sp.lookup?.table ?? ''} onChange={(e) => { const tn = e.target.value; if (!tn) set({ lookup: undefined }); else set({ lookup: { table: tn, column: tables.find((x) => x.name === tn)?.columns[0]?.name ?? '' } }); }}>
              <option value="">{s('No lookup', 'بدون جستجو در جدول دیگر')}</option>
              {otherTables.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
            </select>
            {sp.lookup && <select className="input" data-testid="design-lk-col" value={sp.lookup.column} onChange={(e) => set({ lookup: { table: sp.lookup!.table, column: e.target.value } })}>
              {lookupCols.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>}
          </div>
          {chk(s('Limits and pattern only warn (the value is accepted; the entry form asks “save anyway?”)', 'حدها و الگو فقط هشدار بدهند (مقدار پذیرفته می‌شود؛ فرم ثبت می‌پرسد «با این حال ذخیره شود؟»)'), !!sp.soft, (v) => set({ soft: v }), 'design-soft')}
          <div className="field"><label className="label">{s('Message when refused', 'پیام هنگام رد مقدار')}</label>
            <input className="input" dir="auto" data-testid="design-message" value={sp.message ?? ''} onChange={(e) => set({ message: e.target.value })} /></div>
          <div className="field"><label className="label">{s('Note', 'توضیح')}</label>
            <input className="input" dir="auto" value={sp.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></div>
        </div>
      </div>
      <div className="field" style={{ marginTop: 12 }} data-testid="design-trules">
        <label className="label">{s('Row rules (about the whole row, using [Column] names; e.g. [End] >= [Start])', 'قانون‌های سطر (دربارهٔ کل سطر، با نام ستون‌ها در [ ]؛ مثل [پایان] >= [شروع])')}</label>
        {trules.map((r, i) => (
          <div key={i} className="row" style={{ gap: 6, alignItems: 'center', marginBottom: 4 }}>
            <input className="input" dir="auto" style={{ flex: 2 }} placeholder="[End] >= [Start]" data-testid={`design-trule-${i}`} value={r.rule} onChange={(e) => setTrules((l) => l.map((x, j) => (j === i ? { ...x, rule: e.target.value } : x)))} />
            <input className="input" dir="auto" style={{ flex: 2 }} placeholder={s('Message when the rule is broken', 'پیام هنگام نقض قانون')} data-testid={`design-trule-msg-${i}`} value={r.message ?? ''} onChange={(e) => setTrules((l) => l.map((x, j) => (j === i ? { ...x, message: e.target.value } : x)))} />
            <button className="btn ghost sm" aria-label={s('Remove rule', 'حذف قانون')} data-testid={`design-trule-del-${i}`} onClick={() => setTrules((l) => l.filter((_, j) => j !== i))}>✕</button>
            {trProblem(r) && <span className="hint" style={{ color: 'var(--danger, #c0392b)' }}>{trProblem(r)}</span>}
          </div>
        ))}
        <button className="btn sm" data-testid="design-trule-add" onClick={() => setTrules((l) => [...l, { rule: '', message: '' }])}>+ {s('Add a row rule', 'افزودن قانون سطر')}</button>
        <div className="hint">{s('A row is not judged while a cell the rule reads is still empty.', 'تا وقتی خانه‌ای که قانون می‌خواند خالی است، سطر سنجیده نمی‌شود.')}</div>
      </div>
      {issues.length > 0 && <div className="hint" data-testid="design-issues" style={{ marginTop: 10, color: 'var(--danger, #c0392b)' }}>
        {s(`${issues.length} existing value(s) break these rules:`, `${issues.length} مقدار موجود با این قوانین نمی‌خواند:`)}
        <ul style={{ margin: '4px 0 0', paddingInlineStart: 18 }}>{issues.slice(0, 5).map((v, i) => <li key={i}>{s('Row', 'ردیف')} {v.row + 1}: {describeError(draft, v, fa)}</li>)}</ul>
      </div>}
    </Modal>
  );
}
