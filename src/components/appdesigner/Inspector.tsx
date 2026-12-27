import { ShapeProps } from '../ShapeView';
import { CodeEditor } from '../CodeEditor';
import type { CodeHint } from '../CodeEditor';

const APP_HINTS: CodeHint[] = [
  ['sources', 'app.sources()', 'list of {id, name, ref, cols, count}'], ['rows', 'app.rows("Source")', 'all rows as objects'], ['view', 'app.view("Source")', 'rows after filters / search'],
  ['selected', 'app.selected("Source")', 'selected row or null'], ['filter', 'app.filter("Source","col",v)', 'set a filter'], ['search', 'app.search("Source","text")', 'set the search text'],
  ['select', 'app.select("Source", row)', 'select a row'], ['reset', 'app.reset("Source")', 'clear filters'], ['insert', 'app.insert("Source",{col:v})', 'add a row'],
  ['update', 'app.update("Source",row,"col",v)', 'change a cell'], ['remove', 'app.remove("Source", row)', 'delete a row'], ['tables', 'app.tables()', 'project table names'],
  ['query', 'app.query("SELECT …")', 'run SQL'], ['goto', 'app.goto("pageId")', 'open a page'], ['toast', 'app.toast("msg")', 'show a message'],
  ['format', 'app.format(n)', 'format a number'], ['download', 'app.download("file.csv", data)', 'download a file'],
].map(([name, sig, doc]) => ({ name, sig, doc }));
import type { ShapeStyle } from '../../core/shapes';
import { DiagramEditor } from '../DiagramView';
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { BLOCK_INFO } from '../../core/appPage';
import type { AppData } from '../../core/appBuilder';
import type { AppDef, Block, BlockProps, Form } from '../../core/types';
import { useSx } from '../sheet/sxText';
import { shrinkImage } from './image';

type S = (en: string, fa: string) => string;
type Opt = [string, string, string];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ins-field">
      <span className="label">{label}</span>
      {children}
    </div>
  );
}

function Seg({ value, options, onChange, label }: { value: string; options: Opt[]; onChange: (v: string) => void; label: string }) {
  const s = useSx();
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, en, fa]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>{s(en, fa)}</button>
      ))}
    </div>
  );
}

function Chips({ all, value, onChange }: { all: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="ins-chips">
      {all.map((c) => {
        const on = value.includes(c);
        return <button key={c} className={on ? 'on' : ''} aria-pressed={on} dir="auto" onClick={() => onChange(on ? value.filter((x) => x !== c) : [...value, c])}>{c}</button>;
      })}
    </div>
  );
}

const ALIGN: Opt[] = [['start', 'Start', 'ابتدا'], ['center', 'Center', 'وسط'], ['end', 'End', 'انتها']];

export function Inspector({
  block,
  app,
  data,
  forms,
  onPatch,
}: {
  block: Block;
  app: AppDef;
  data: Record<string, AppData>;
  forms: Form[];
  onPatch: (patch: BlockProps) => void;
}) {
  const s: S = useSx();
  const p = block.p;
  const str = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : '');
  const num = (k: string, d = 0) => (typeof p[k] === 'number' ? (p[k] as number) : d);
  const arr = (k: string) => (Array.isArray(p[k]) ? (p[k] as string[]) : []);
  const fileRef = useRef<HTMLInputElement>(null);
  const t = block.type;
  const src = typeof p.source === 'string' ? p.source : '';
  const cols = data[src]?.cols ?? [];
  const text = (k: string, label: string, area = false) => (
    <Field label={label}>
      {area ? <textarea className="input" dir="auto" rows={4} value={str(k)} onChange={(e) => onPatch({ [k]: e.target.value })} /> : <input className="input" dir="auto" value={str(k)} onChange={(e) => onPatch({ [k]: e.target.value })} />}
    </Field>
  );
  const number = (k: string, label: string, min: number, max: number) => (
    <Field label={`${label}: ${num(k)}`}><input type="range" min={min} max={max} value={num(k)} aria-label={label} onChange={(e) => onPatch({ [k]: +e.target.value })} /></Field>
  );
  const seg = (k: string, label: string, options: Opt[]) => (
    <Field label={label}><Seg label={k} value={str(k)} options={options} onChange={(v) => onPatch({ [k]: v })} /></Field>
  );
  const numIn = (k: string, label: string) => (
    <Field label={label}><input className="input" type="number" value={num(k)} aria-label={label} onChange={(e) => onPatch({ [k]: +e.target.value })} /></Field>
  );
  const linkCols = data[str('linkSource')]?.cols ?? [];
  const linkSection = () => (
    <div className="ab-box">
      <div className="ins-head">{s('Related to a selected record', 'وابسته به رکورد انتخاب‌شده')}</div>
      <p className="ab-hint">{s('Show only rows whose column equals a column of the record selected in another list (e.g. the orders of the selected customer).', 'فقط ردیف‌هایی را نشان بده که ستونشان با ستونی از رکورد انتخاب‌شده در لیست دیگر برابر است (مثلاً سفارش‌های مشتری انتخاب‌شده).')}</p>
      <Field label={s('Selected record comes from', 'رکورد انتخاب‌شده از')}>
        <select className="select" dir="auto" data-testid="ins-link-source" aria-label={s('Master source', 'منبع اصلی')} value={str('linkSource')} onChange={(e) => onPatch({ linkSource: e.target.value, linkMaster: '' })}>
          <option value="">{s('— not linked —', '— بدون ارتباط —')}</option>
          {app.sources.filter((x) => x.id !== src).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </Field>
      {str('linkSource') && (
        <>
          <Field label={s('Column of the selected record', 'ستون رکورد انتخاب‌شده')}>
            <select className="select" dir="auto" data-testid="ins-link-master" aria-label={s('Master column', 'ستون اصلی')} value={str('linkMaster')} onChange={(e) => onPatch({ linkMaster: e.target.value })}>
              <option value="">{s('— choose —', '— انتخاب —')}</option>
              {linkCols.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          {colSel('linkCol', s('Equal to this column here', 'برابر با این ستون در اینجا'), false)}
        </>
      )}
    </div>
  );
  const macroEditor = (label: string) => (
    <Field label={label}>
      <CodeEditor value={str('macro')} onChange={(v) => onPatch({ macro: v })} rows={12} hints={APP_HINTS} prefix="app." testId="ins-macro" label={label} />
      <details className="ab-hint">
        <summary>{s('What can the code do? (app API)', 'کد چه کارهایی می‌تواند بکند؟ (API اپ)')}</summary>
        <pre dir="ltr" style={{ whiteSpace: 'pre-wrap', fontSize: 11, margin: '6px 0 0' }}>{`app.sources()                list of {id, name, ref (table name), cols, count}
app.rows("Source")           all rows as objects
app.view("Source")           rows after filters / search
app.selected("Source")       selected row or null
app.filter("Source","col",v) set a filter   · app.search("Source","text")
app.select("Source", row)    · app.reset("Source")
app.insert("Source",{col:v}) add a row      (inside DadePira)
app.update("Source",row,"col",v)            (inside DadePira)
app.remove("Source", row)                   (inside DadePira)
app.tables()                 project table names (inside DadePira)
app.query("SELECT …")        run SQL on project tables (inside DadePira)
app.goto("pageId") · app.toast("msg") · app.format(n)
app.download("file.csv", rowsOrText)
return a value / rows / text to show it under the button`}</pre>
        <p style={{ margin: '6px 0 0' }}>{s('The code runs inside the app only (isolated frame, no network). Source can be the data source name or id.', 'کد فقط داخل خود اپ اجرا می‌شود (قاب ایزوله، بدون شبکه). منبع داده را با نام یا شناسه بدهید.')}</p>
      </details>
    </Field>
  );
  const colSel = (k: string, label: string, optional = true) => (
    <Field label={label}>
      <select className="select" dir="auto" aria-label={label} value={str(k)} onChange={(e) => onPatch({ [k]: e.target.value })}>
        {optional && <option value="">{s('— none —', '— هیچ —')}</option>}
        {cols.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </Field>
  );
  const colChips = (k: string, label: string, hint?: string) => (
    <Field label={label}>
      {hint && <p className="ab-hint">{hint}</p>}
      <Chips all={cols} value={arr(k)} onChange={(v) => onPatch({ [k]: v })} />
    </Field>
  );
  const sourceSel = (tablesOnly = false) => (
    <Field label={s('Data source', 'منبع داده')}>
      <select className="select" dir="auto" data-testid="ins-source" aria-label={s('Data source', 'منبع داده')} value={src} onChange={(e) => onPatch({ source: e.target.value })}>
        <option value="">{s('— choose —', '— انتخاب —')}</option>
        {app.sources.filter((x) => !tablesOnly || x.kind === 'table').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </Field>
  );

  const pickImage = async (f: File | undefined) => {
    if (!f) return;
    try {
      onPatch({ src: await shrinkImage(f, 1400, 900) });
    } catch {
      /* unreadable image: ignore */
    }
  };

  return (
    <div className="ab-scroll" data-testid="inspector">
      <div className="ins-head">{s(BLOCK_INFO[t][0], BLOCK_INFO[t][1])}</div>

      {t === 'heading' && (<>{text('text', s('Text', 'متن'))}{seg('level', s('Size', 'اندازه'), [['h1', 'Large', 'بزرگ'], ['h2', 'Medium', 'متوسط'], ['h3', 'Small', 'کوچک']])}{seg('align', s('Align', 'چینش'), ALIGN)}</>)}
      {t === 'text' && (<>{text('text', s('Text', 'متن'), true)}{seg('size', s('Size', 'اندازه'), [['s', 'Small', 'کوچک'], ['m', 'Normal', 'عادی'], ['l', 'Large', 'بزرگ']])}{seg('align', s('Align', 'چینش'), ALIGN)}</>)}
      {t === 'image' && (
        <>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn sm" data-testid="ins-image" onClick={() => fileRef.current?.click()}>{str('src') ? s('Change image', 'تغییر تصویر') : s('Choose image', 'انتخاب تصویر')}</button>
            {str('src') && <button className="btn sm" onClick={() => onPatch({ src: '' })}>{s('Remove', 'حذف')}</button>}
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden data-testid="ins-image-file" onChange={(e) => { void pickImage(e.target.files?.[0]); e.target.value = ''; }} />
          {text('alt', s('Description', 'توضیح تصویر'))}
          {number('height', s('Height', 'ارتفاع'), 40, 600)}
          {number('round', s('Corner radius', 'گردی گوشه'), 0, 200)}
          {seg('fit', s('Fit', 'تناسب'), [['cover', 'Fill', 'پر کردن'], ['contain', 'Contain', 'کامل']])}
        </>
      )}
      {t === 'button' && (<>{text('label', s('Label', 'برچسب'))}{text('href', s('Link (https://…, #, #p=<page id>, mailto:, tel:)', 'پیوند (https://… ، # ، #p=<شناسهٔ صفحه> ، mailto: ، tel:)'))}{seg('variant', s('Style', 'سبک'), [['solid', 'Solid', 'توپر'], ['outline', 'Outline', 'توخالی']])}{seg('align', s('Align', 'چینش'), ALIGN)}{macroEditor(s('Macro on click (optional; replaces the link)', 'ماکرو هنگام کلیک (اختیاری؛ جای پیوند اجرا می‌شود)'))}</>)}
      {t === 'macro' && (<>{text('label', s('Button label', 'برچسب دکمه'))}{seg('variant', s('Style', 'سبک'), [['solid', 'Solid', 'توپر'], ['outline', 'Outline', 'توخالی']])}{seg('align', s('Align', 'چینش'), ALIGN)}{seg('run', s('Runs', 'زمان اجرا'), [['click', 'On click', 'با کلیک'], ['load', 'When opened', 'هنگام باز شدن'], ['both', 'Both', 'هر دو']])}{macroEditor(s('Macro code', 'کد ماکرو'))}</>)}
      {t === 'nav' && (<>
        <label className="check"><input type="checkbox" data-testid="nav-auto" checked={p.auto === true} onChange={(e) => onPatch({ auto: e.target.checked })} /><span>{s('Link to all pages of the app', 'پیوند به همهٔ صفحه‌های اپ')}</span></label>
        {p.auto !== true && text('items', s('Links: one per line as  Label|URL  (to open a page use  #p=<page id>, e.g. Sales|#p=p2)', 'پیوندها: هر خط به‌صورت  برچسب|آدرس  (برای باز کردن یک صفحه: #p=<شناسهٔ صفحه> مثل فروش|#p=p2)'), true)}
      </>)}
      {t === 'spacer' && number('h', s('Height', 'ارتفاع'), 4, 200)}
      {t === 'columns' && (<>{number('n', s('Columns', 'تعداد ستون'), 1, 4)}{number('gap', s('Gap', 'فاصله'), 0, 60)}
        <div className="ins-field"><span className="label">{s('Column widths (ratio)', 'عرض ستون‌ها (نسبت)')}</span>
          <div className="seg wrap" role="group" aria-label={s('Ratio presets', 'نسبت‌های آماده')}>
            {(Number(p.n) === 3 ? ['1:1:1', '1:2:1', '2:1:1', '1:1:2'] : Number(p.n) === 4 ? ['1:1:1:1', '2:1:1:1', '1:2:2:1'] : Number(p.n) === 2 ? ['1:1', '1:2', '2:1', '1:3', '3:1'] : []).map((r) => <button key={r} className={String(p.ratio || '') === r ? 'active' : ''} data-testid={`ratio-${r}`} onClick={() => onPatch({ ratio: r })}>{r}</button>)}
          </div>
          <input className="input" dir="ltr" placeholder="2:1" data-testid="ratio-input" value={String(p.ratio ?? '')} onChange={(e) => onPatch({ ratio: e.target.value.replace(/[^0-9:., ]/g, '') })} />
        </div>
        {seg('valign', s('Vertical alignment', 'چینش عمودی'), [['start', 'Top', 'بالا'], ['center', 'Middle', 'وسط'], ['end', 'Bottom', 'پایین'], ['stretch', 'Stretch', 'هم‌قد']])}
        {seg('flow', s('Blocks inside a column', 'بلوک‌های داخل ستون'), [['stack', 'Stacked', 'زیر هم'], ['row', 'Side by side (use block width)', 'کنار هم (با عرض بلوک)']])}
        {seg('panel', s('Column look', 'ظاهر ستون'), [['none', 'Plain', 'ساده'], ['soft', 'Soft', 'ملایم'], ['card', 'Card', 'کارت']])}
        <label className="check"><input type="checkbox" checked={p.mstack !== false} onChange={(e) => onPatch({ mstack: e.target.checked })} /><span>{s('Stack columns on phones', 'ستون‌ها در موبایل زیر هم شوند')}</span></label><p className="ab-hint">{s('Drag blocks into each column in the Layers tab.', 'در تب «لایه‌ها» بلوک‌ها را داخل هر ستون بکشید.')}</p></>)}
      {t === 'search' && (<>{sourceSel()}{text('placeholder', s('Placeholder', 'متن راهنما'))}{colChips('cols', s('Search in columns', 'جستجو در ستون‌ها'), s('None selected = all columns', 'هیچ‌کدام = همهٔ ستون‌ها'))}</>)}
      {t === 'filter' && (<>{sourceSel()}{colSel('col', s('Column', 'ستون'), false)}{text('label', s('Label (optional)', 'برچسب (اختیاری)'))}</>)}
      {t === 'stats' && (
        <>
          {sourceSel()}
          {seg('op', s('Calculation', 'محاسبه'), [['count', 'Count', 'تعداد'], ['sum', 'Sum', 'جمع'], ['avg', 'Average', 'میانگین'], ['min', 'Min', 'کمینه'], ['max', 'Max', 'بیشینه'], ['distinct', 'Distinct', 'یکتا']])}
          {str('op') !== 'count' && colSel('col', s('Column', 'ستون'), false)}
          {text('label', s('Label', 'برچسب'))}
          {text('prefix', s('Prefix (e.g. $)', 'پیشوند'))}
          {text('suffix', s('Suffix (e.g. Rial)', 'پسوند (مثلاً ریال)'))}
          {linkSection()}
          <p className="ab-hint">{s('Respects the search and filters of the same source.', 'با جستجو و فیلترهای همان منبع هماهنگ می‌شود.')}</p>
        </>
      )}
      {t === 'records' && (
        <>
          {sourceSel()}
          {seg('layout', s('Layout', 'چیدمان'), [['table', 'Table', 'جدول'], ['list', 'List', 'لیست'], ['cards', 'Cards', 'کارت'], ['gallery', 'Gallery', 'گالری']])}
          {str('layout') !== 'table' && colSel('titleCol', s('Title column', 'ستون عنوان'), false)}
          {str('layout') !== 'table' && colSel('subtitleCol', s('Subtitle column', 'ستون زیرعنوان'))}
          {str('layout') !== 'table' && colSel('imageCol', s('Image column (data URL)', 'ستون تصویر (data URL)'))}
          {colChips('cols', str('layout') === 'table' ? s('Columns shown', 'ستون‌های نمایشی') : s('Extra details', 'جزئیات اضافه'), s('None selected = all columns', 'هیچ‌کدام = همهٔ ستون‌ها'))}
          {seg('detail', s('On click', 'با کلیک'), [['fields', 'Pop-up', 'پنجره'], ['form', 'Form', 'فرم'], ['select', 'Select', 'انتخاب'], ['none', 'Nothing', 'هیچ']])}
          {str('detail') === 'fields' && colChips('detailCols', s('Fields in details', 'فیلدهای جزئیات'), s('None selected = all columns', 'هیچ‌کدام = همهٔ ستون‌ها'))}
          {str('detail') === 'form' && (
            <Field label={s('Form template', 'قالب فرم')}>
              <select className="select" dir="auto" aria-label={s('Form template', 'قالب فرم')} value={str('formId')} onChange={(e) => onPatch({ formId: e.target.value })}>
                <option value="">{s('— choose a form —', '— یک فرم انتخاب کنید —')}</option>
                {forms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </Field>
          )}
          {str('detail') === 'select' && <p className="ab-hint">{s('Clicking a row selects it: use a "Record detail" block or linked lists next to it.', 'کلیک روی ردیف آن را انتخاب می‌کند؛ کنارش بلوک «جزئیات رکورد» یا لیست‌های وابسته بگذارید.')}</p>}
          {colChips('badgeCols', s('Show as colored badges', 'نمایش به‌صورت برچسب رنگی'))}
          {colSel('sortCol', s('Sort by', 'مرتب‌سازی'))}
          {seg('sortDir', s('Direction', 'جهت'), [['asc', 'Ascending', 'صعودی'], ['desc', 'Descending', 'نزولی']])}
          {number('pageSize', s('Rows per page', 'ردیف در هر صفحه'), 5, 100)}
          <label className="check"><input type="checkbox" checked={p.canExport === true} onChange={(e) => onPatch({ canExport: e.target.checked })} /><span>{s('Show a CSV export button', 'دکمهٔ خروجی CSV')}</span></label>
          {linkSection()}
          {app.mode === 'live' && str('detail') === 'fields' && app.sources.find((x) => x.id === src)?.kind === 'table' && colChips('editCols', s('Columns that can be edited', 'ستون‌های قابل ویرایش'), s('A click on a row opens a form to change these.', 'با کلیک روی ردیف، فرمی برای تغییر این‌ها باز می‌شود.'))}
          {app.mode === 'live' && <label className="check"><input type="checkbox" checked={p.canDelete === true} onChange={(e) => onPatch({ canDelete: e.target.checked })} /><span>{s('Allow deleting rows (tables only)', 'اجازهٔ حذف ردیف (فقط جدول)')}</span></label>}
        </>
      )}
      {t === 'form' && (
        <>
          {app.mode !== 'live' && <p className="ab-hint">{s('Entry forms only work in live apps. Switch the app type in the Data tab.', 'فرم ثبت داده فقط در اپ «زنده» کار می‌کند. نوع اپ را در تب «داده» عوض کنید.')}</p>}
          {sourceSel(true)}
          {text('title', s('Title', 'عنوان'))}
          {colChips('cols', s('Fields', 'فیلدها'), s('None selected = all columns', 'هیچ‌کدام = همهٔ ستون‌ها'))}
          {colChips('required', s('Required fields', 'فیلدهای اجباری'))}
          {number('stepSize', s('Fields per step (0 = one page; 10+ fields are easier in steps)', 'تعداد فیلد در هر مرحله (۰ = یک صفحه؛ برای بیش از ۱۰ فیلد مرحله‌ای بهتر است)'), 0, 20)}
          {text('submitLabel', s('Button label', 'برچسب دکمه'))}
          {text('successText', s('Success message', 'پیام موفقیت'))}
        </>
      )}

      {t === 'shape' && (
        <>
          <ShapeProps st={p as unknown as ShapeStyle} onChange={(q) => onPatch(q as Parameters<typeof onPatch>[0])} />
          {number('width', s('Width (max)', 'عرض (حداکثر)'), 20, 1400)}
          {number('height', s('Height', 'ارتفاع'), 8, 1000)}
          {seg('align', s('Align', 'چینش'), [['start', 'Start', 'ابتدا'], ['center', 'Center', 'وسط'], ['end', 'End', 'انتها']])}
        </>
      )}
      {t === 'diagram' && (
        <>
          {text('title', s('Title', 'عنوان'))}
          <DiagramEditor code={str('code')} onCode={(code) => onPatch({ code })} />
          {seg('height', s('Height', 'ارتفاع'), [['260', 'Low', 'کم'], ['380', 'Medium', 'متوسط'], ['560', 'Tall', 'بلند']])}
        </>
      )}
      {t === 'callout' && (<>{text('title', s('Title', 'عنوان'))}{text('text', s('Text', 'متن'), true)}{seg('tone', s('Tone', 'نوع'), [['info', 'Info', 'اطلاع'], ['success', 'Success', 'موفق'], ['warn', 'Warning', 'هشدار'], ['danger', 'Danger', 'خطر']])}</>)}
      {t === 'iconbox' && (<>{text('icon', s('Icon (an emoji or a character)', 'آیکن (ایموجی یا نویسه)'))}{text('title', s('Title', 'عنوان'))}{text('text', s('Text', 'متن'), true)}{seg('align', s('Align', 'چینش'), ALIGN)}</>)}
      {t === 'accordion' && text('items', s('Items: one per line as  Question|Answer', 'موارد: هر خط  پرسش|پاسخ'), true)}
      {t === 'tabs' && (<>{text('titles', s('Tab titles: one per line', 'عنوان تب‌ها: هر خط یکی'), true)}<p className="ab-hint">{s('Drag blocks into each tab in the page structure.', 'بلوک‌ها را در «ساختار صفحه» داخل هر تب بکشید.')}</p></>)}
      {t === 'progress' && (
        <>
          {sourceSel()}
          {seg('op', s('Calculation', 'محاسبه'), [['count', 'Count', 'تعداد'], ['sum', 'Sum', 'جمع'], ['avg', 'Average', 'میانگین'], ['distinct', 'Distinct', 'یکتا']])}
          {str('op') !== 'count' && colSel('col', s('Column', 'ستون'), false)}
          {numIn('target', s('Target value', 'مقدار هدف'))}
          {text('label', s('Label', 'برچسب'))}
          {text('suffix', s('Suffix', 'پسوند'))}
          {linkSection()}
        </>
      )}
      {t === 'chart' && (
        <>
          {sourceSel()}
          {seg('kind', s('Type', 'نوع'), [['hbar', 'Bars ↔', 'میله‌ای افقی'], ['bar', 'Columns', 'ستونی'], ['line', 'Line', 'خطی'], ['area', 'Area', 'ناحیه‌ای'], ['pie', 'Pie', 'دایره'], ['donut', 'Donut', 'حلقه'], ['radar', 'Radar', 'راداری'], ['waterfall', 'Waterfall', 'آبشاری']])}
          {colSel('xCol', s('Group by (categories)', 'گروه‌بندی بر اساس'), false)}
          {colSel('yCol', s('Value column (empty = count rows)', 'ستون مقدار (خالی = شمارش ردیف)'))}
          {str('yCol') && seg('op', s('Calculation', 'محاسبه'), [['sum', 'Sum', 'جمع'], ['avg', 'Average', 'میانگین'], ['min', 'Min', 'کمینه'], ['max', 'Max', 'بیشینه']])}
          {['bar', 'hbar', 'line', 'area'].includes(str('kind')) && (<>
            {str('yCol') && colChips('yCols', s('More value columns (extra series)', 'ستون‌های مقدار بیشتر (سری‌های اضافه)'))}
            {!arr('yCols').length && colSel('seriesCol', s('Split into series by', 'تقسیم به سری بر اساس'))}
            {(arr('yCols').length > 0 || str('seriesCol') !== '') && seg('stack', s('Multiple series', 'چند سری'), [['none', 'Side by side', 'کنار هم'], ['stack', 'Stacked', 'انباشته'], ['percent', '100%', 'درصدی']])}
            {(arr('yCols').length > 0 || str('seriesCol') !== '') && <label className="check"><input type="checkbox" checked={p.legend !== false} onChange={(e) => onPatch({ legend: e.target.checked })} /><span>{s('Show legend (click to hide a series)', 'نمایش راهنما (کلیک = پنهان کردن سری)')}</span></label>}
            {(str('kind') === 'line' || str('kind') === 'area') && <label className="check"><input type="checkbox" checked={p.smooth === true} onChange={(e) => onPatch({ smooth: e.target.checked })} /><span>{s('Smooth curve', 'منحنی نرم')}</span></label>}
            <label className="check"><input type="checkbox" data-testid="chart-labels" checked={p.labels === true} onChange={(e) => onPatch({ labels: e.target.checked })} /><span>{s('Show value labels', 'نمایش مقدارها روی نمودار')}</span></label>
            {numIn('goal', s('Goal line (value)', 'خط هدف (مقدار)'))}
            {seg('fmt', s('Numbers on axes', 'عددها روی محور'), [['auto', 'Short (1.2K)', 'کوتاه (۱٫۲K)'], ['full', 'Full', 'کامل']])}
          </>)}
          {str('kind') !== 'pie' && str('kind') !== 'donut' && str('kind') !== 'radar' && str('kind') !== 'waterfall' && !arr('yCols').length && !str('seriesCol') && seg('colors', s('Colours', 'رنگ‌ها'), [['accent', 'Accent', 'رنگ اصلی'], ['multi', 'One per category', 'هر دسته یک رنگ']])}
          {seg('anim', s('Animation', 'انیمیشن'), [['none', 'None', 'بدون'], ['grow', 'Grow', 'رشد'], ['fade', 'Fade', 'ظاهر شدن'], ['rise', 'Rise', 'بالا آمدن'], ['draw', 'Draw', 'ترسیم'], ['pulse', 'Pulse', 'ضربان']])}
          {seg('fx', s('Effect', 'افکت'), [['flat', 'Flat', 'ساده'], ['shadow', 'Shadow', 'سایه'], ['glow', 'Glow', 'درخشش'], ['glass', 'Glass', 'شیشه‌ای']])}
          {seg('click', s('Click on a bar / slice', 'کلیک روی میله / قاچ'), [['off', 'Nothing', 'هیچ'], ['filter', 'Filter the other blocks', 'فیلتر بلوک‌های دیگر']])}
          {seg('sort', s('Order', 'ترتیب'), [['value', 'By value', 'مقدار'], ['label', 'By name', 'نام'], ['none', 'As in data', 'مثل داده']])}
          {number('top', s('Max categories', 'حداکثر دسته'), 3, 30)}
          {number('height', s('Height', 'ارتفاع'), 120, 500)}
          {text('title', s('Title', 'عنوان'))}
          {linkSection()}
        </>
      )}
      {t === 'kanban' && (
        <>
          {sourceSel()}
          {colSel('groupCol', s('Lanes by column', 'ستون‌ها بر اساس'), false)}
          {colSel('titleCol', s('Card title', 'عنوان کارت'))}
          {colSel('subtitleCol', s('Card subtitle', 'زیرعنوان کارت'))}
          {colChips('cols', s('Card details', 'جزئیات کارت'))}
          {app.mode === 'live' ? <label className="check"><input type="checkbox" checked={p.movable !== false} onChange={(e) => onPatch({ movable: e.target.checked })} /><span>{s('Move cards between lanes (changes the table)', 'جابه‌جایی کارت بین ستون‌ها (جدول را تغییر می‌دهد)')}</span></label> : <p className="ab-hint">{s('Moving cards works in live apps.', 'جابه‌جایی کارت در اپ زنده کار می‌کند.')}</p>}
          {linkSection()}
        </>
      )}
      {t === 'detail' && (<>{sourceSel()}{text('title', s('Title', 'عنوان'))}{colChips('cols', s('Fields', 'فیلدها'), s('None selected = all columns', 'هیچ‌کدام = همهٔ ستون‌ها'))}{text('emptyText', s('Text when nothing is selected', 'متن وقتی چیزی انتخاب نشده'))}</>)}

      {t !== 'divider' && t !== 'spacer' && (
        <>
          {seg('width', s('Width in the row', 'عرض در ردیف'), [['full', 'Full', 'کامل'], ['3/4', '¾', '¾'], ['2/3', '⅔', '⅔'], ['1/2', '½', '½'], ['1/3', '⅓', '⅓'], ['1/4', '¼', '¼'], ['auto', 'Fit', 'به اندازه'], ['fill', 'Share', 'تقسیم برابر']])}
          <p className="ab-hint">{s('Blocks that fit share a row: set two blocks to ½, or filters to “Fit”.', 'بلوک‌هایی که جا شوند در یک ردیف کنار هم می‌آیند: دو بلوک را روی ½ یا فیلترها را روی «به اندازه» بگذارید.')}</p>
          {seg('pad', s('Spacing', 'فاصله'), [['none', 'None', 'بدون'], ['s', 'S', 'کم'], ['m', 'M', 'متوسط'], ['l', 'L', 'زیاد']])}
          {seg('bg', s('Background', 'پس‌زمینه'), [['none', 'None', 'ندارد'], ['soft', 'Soft', 'ملایم'], ['card', 'Card', 'کارت'], ['accent', 'Accent', 'رنگی']])}
          <details className="ab-box" data-testid="ins-custom">
            <summary className="ins-head">{s('Custom look of this block', 'ظاهر سفارشی این بلوک')}</summary>
            {(['bgColor', 'color', 'accentColor'] as const).map((k) => {
              const lab = { bgColor: s('Background colour', 'رنگ پس‌زمینه'), color: s('Text colour', 'رنگ متن'), accentColor: s('Accent colour', 'رنگ اصلی') }[k];
              const v = str(k);
              return (
                <div className="row" key={k} style={{ gap: 8, alignItems: 'center', marginTop: 6 }}>
                  <input type="color" data-testid={`ins-${k}`} aria-label={lab} value={/^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff'} onChange={(e) => onPatch({ [k]: e.target.value })} />
                  <span className="grow">{lab}</span>
                  {v && <button className="btn sm ghost icon-only" aria-label={s('Reset', 'بازنشانی')} onClick={() => onPatch({ [k]: '' })}>×</button>}
                </div>
              );
            })}
            <Field label={`${s('Size', 'اندازه')}: ${num('fscale', 100)}%`}><input type="range" min={70} max={200} step={5} value={num('fscale', 100)} aria-label={s('Size', 'اندازه')} onChange={(e) => onPatch({ fscale: +e.target.value })} /></Field>
            <Field label={`${s('Corners', 'گوشه‌ها')}: ${typeof p.rad === 'number' ? p.rad + 'px' : s('page default', 'پیش‌فرض صفحه')}`}><input type="range" min={0} max={28} value={num('rad', 12)} aria-label={s('Corners', 'گوشه‌ها')} onChange={(e) => onPatch({ rad: +e.target.value })} /></Field>
          </details>
        </>
      )}
    </div>
  );
}
