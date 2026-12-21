import { useCollab } from '../../store/collab';
import { ShapeGallery } from '../ShapeView';
import type { ShapeType } from '../../core/shapes';
import { CHART_LABEL } from './chartUi';
import { TABLE_STYLES } from '../../core/tables';
import { CELL_STYLES } from '../../core/sheet';
import { RibbonAside, RibbonTab } from '../AppRibbon';
import { FONT_FAMILIES } from './formatDialog';
import { Children, Fragment, cloneElement, isValidElement, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { FUNCTION_GROUPS } from '../../core/formula';
import type { NumFmt } from '../../core/numfmt';
import type { SheetFmt } from '../../core/sheet';
import { SxIcon } from './SxIcon';
import type { SxIconName } from './SxIcon';
import { useSx } from './sxText';

export interface MenuItem {
  label: string;
  onClick?: () => void;
  checked?: boolean;
  sep?: boolean;
  disabled?: boolean;
  hint?: string;
}

export interface RibbonApi {
  fmt: SheetFmt;
  canUndo: boolean;
  canRedo: boolean;
  painting: boolean;
  hasFilter: boolean;
  showGrid: boolean;
  showFormulas: boolean;
  showRoles: boolean;
  rtl: boolean;
  faDigits: boolean;
  freezeOn: boolean;
  protectOn: boolean;
  recording: boolean;
  recordedCount: number;
  zoom: number;
  multi: boolean;
  act: (name: string, arg?: string | number) => void;
}


const SWATCH = ['#000000', '#434343', '#666666', '#999999', '#cccccc', '#ffffff', '#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#16a085', '#2980b9', '#8e44ad', '#fadbd8', '#fdebd0', '#fcf3cf', '#d5f5e3', '#d6eaf8', '#e8daef', '#d5dbe3'];

function Popup({ anchor, onClose, children, width }: { anchor: HTMLElement; onClose: () => void; children: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: -9999, top: 0 });
  useLayoutEffect(() => {
    const b = anchor.getBoundingClientRect();
    const el = ref.current;
    const w = el?.offsetWidth ?? 180;
    const h = el?.offsetHeight ?? 200;
    const rtl = getComputedStyle(anchor).direction === 'rtl';
    let left = rtl ? b.right - w : b.left;
    left = Math.max(6, Math.min(window.innerWidth - w - 6, left));
    const top = b.bottom + h > window.innerHeight - 6 ? Math.max(6, b.top - h) : b.bottom;
    setPos({ left, top });
  }, [anchor]);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
    };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [anchor, onClose]);
  return (
    <div ref={ref} className="sx-pop" style={{ left: pos.left, top: pos.top, width }} onMouseDown={(e) => e.preventDefault()}>
      {children}
    </div>
  );
}

function Btn({ icon, label, onClick, active, disabled, title, big, text, showLabel, onDouble }: { icon?: SxIconName; label?: string; onClick: () => void; active?: boolean; disabled?: boolean; title?: string; big?: boolean; text?: ReactNode; showLabel?: boolean; onDouble?: () => void }) {
  return (
    <button type="button" className={`sx-rb${big ? ' big' : ''}${showLabel ? ' lab' : ''}${active ? ' on' : ''}`} onDoubleClick={onDouble} disabled={disabled} title={title ?? label} aria-label={title ?? label} aria-pressed={active} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {icon && <SxIcon name={icon} size={big ? 22 : 16} />}
      {text}
      {label && big && <span className="sx-rl">{label}</span>}
      {label && showLabel && !big && <span className="sx-rl-inline">{label}</span>}
    </button>
  );
}

function GalleryDrop({ label, onPick }: { label: string; onPick: (t: ShapeType) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} type="button" className="sx-rb drop big" title={label} aria-label={label} data-testid="sx-shapes" aria-haspopup="menu" aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((v) => !v)}>
        <span style={{ fontSize: 20 }}>◇</span>
        <span className="sx-rl">{label} ▾</span>
      </button>
      {open && ref.current && (
        <Popup anchor={ref.current} onClose={() => setOpen(false)} width={330}>
          <div style={{ padding: 8, width: 310 }}><ShapeGallery onPick={(t) => { setOpen(false); onPick(t); }} /></div>
        </Popup>
      )}
    </>
  );
}

function Drop({ icon, label, big, items, title, text, active }: { icon?: SxIconName; label?: string; big?: boolean; items: MenuItem[]; title?: string; text?: ReactNode; active?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} type="button" className={`sx-rb drop${big ? ' big' : ''}${active ? ' on' : ''}`} title={title ?? label} aria-label={title ?? label} aria-haspopup="menu" aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((v) => !v)}>
        {icon && <SxIcon name={icon} size={big ? 22 : 16} />}
        {text}
        {label && big && <span className="sx-rl">{label} ▾</span>}
        {!big && <span className="sx-caret">▾</span>}
      </button>
      {open && ref.current && (
        <Popup anchor={ref.current} onClose={() => setOpen(false)}>
          <MenuList items={items} onDone={() => setOpen(false)} />
        </Popup>
      )}
    </>
  );
}

export function MenuList({ items, onDone }: { items: MenuItem[]; onDone: () => void }) {
  return (
    <div role="menu" className="sx-menu">
      {items.map((it, i) =>
        it.sep ? (
          <hr key={i} />
        ) : (
          <button key={i} type="button" role="menuitem" className="sx-mi" disabled={it.disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => { onDone(); it.onClick?.(); }}>
            <span className="sx-mck">{it.checked ? '✓' : ''}</span>
            <span className="sx-ml">{it.label}</span>
            {it.hint && <span className="sx-mh">{it.hint}</span>}
          </button>
        ),
      )}
    </div>
  );
}

function ColorDrop({ icon, title, color, onPick, noneLabel }: { icon: SxIconName; title: string; color?: string; onPick: (c: string | undefined) => void; noneLabel: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} type="button" className="sx-rb drop color" title={title} aria-label={title} aria-haspopup="true" aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((v) => !v)}>
        <SxIcon name={icon} />
        <i className="sx-cbar" style={{ background: color ?? 'transparent', borderColor: color ? 'transparent' : 'var(--border-strong)' }} />
        <span className="sx-caret">▾</span>
      </button>
      {open && ref.current && (
        <Popup anchor={ref.current} onClose={() => setOpen(false)} width={196}>
          <div className="sx-swatches">
            {SWATCH.map((c) => (
              <button key={c} type="button" className="sx-sw" style={{ background: c }} aria-label={c} onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); onPick(c); }} />
            ))}
          </div>
          <button type="button" className="sx-mi" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); onPick(undefined); }}>
            <span className="sx-ml">{noneLabel}</span>
          </button>
          <label className="sx-mi custom">
            <span className="sx-ml">#</span>
            <input type="color" value={color && /^#[0-9a-f]{6}$/i.test(color) ? color : '#4f46e5'} onChange={(e) => onPick(e.target.value)} />
          </label>
        </Popup>
      )}
    </>
  );
}

function Group({ label, children, cols, collapsed }: { label: string; children: ReactNode; cols?: boolean; collapsed?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  if (collapsed) {
    // like Office: a group that does not fit becomes one button that opens the group
    return (
      <div className="sx-group collapsed" role="group" aria-label={label}>
        <button ref={ref} type="button" className={`sx-rb big sx-gcol${open ? ' on' : ''}`} data-testid="sx-group-collapsed" aria-haspopup="true" aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((v) => !v)}>
          <span className="sx-gcol-ic" aria-hidden>▤</span>
          <span className="sx-rl">{label} ▾</span>
        </button>
        {open && ref.current && (
          <Popup anchor={ref.current} onClose={() => setOpen(false)}>
            <div className={`sx-gbody sx-gpop${cols ? ' cols' : ''}`} onClick={(e) => { const b = (e.target as HTMLElement).closest('button'); if (b && !b.hasAttribute('aria-haspopup')) setOpen(false); }}>{children}</div>
          </Popup>
        )}
      </div>
    );
  }
  return (
    <div className="sx-group" role="group" aria-label={label}>
      <div className={`sx-gbody${cols ? ' cols' : ''}`}>{children}</div>
      <div className="sx-glabel">{label}</div>
    </div>
  );
}

const flatChildren = (children: ReactNode): ReactElement[] => {
  const out: ReactElement[] = [];
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    if (c.type === Fragment) out.push(...flatChildren((c.props as { children?: ReactNode }).children));
    else out.push(c);
  });
  return out;
};

/** The ribbon body: when the groups do not fit the width, the last ones collapse into popup buttons (instead of scrolling sideways). */
function RibbonPanel({ resetKey, children }: { resetKey: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(0);
  const [w, setW] = useState(0);
  const items = flatChildren(children);
  const groupCount = items.filter((x) => x.type === Group).length;
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  // a new width or tab starts again from the fully expanded ribbon, then collapses group by group until it fits
  useLayoutEffect(() => { setN(0); }, [w, resetKey]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.scrollWidth > el.clientWidth + 1 && n < groupCount) setN(n + 1);
  });
  let gi = -1;
  return (
    <div ref={ref} className="sx-panel" role="tabpanel">
      {items.map((el, i) => {
        if (el.type !== Group) return cloneElement(el, { key: i });
        gi++;
        return cloneElement(el as ReactElement<{ collapsed?: boolean }>, { key: i, collapsed: gi >= groupCount - n });
      })}
    </div>
  );
}

const NUM_LABELS: Record<NumFmt, [string, string]> = {
  custom: ['Custom…', 'سفارشی…'],
  general: ['General', 'عمومی'],
  number: ['Number', 'عدد'],
  currency: ['Currency', 'پول'],
  percent: ['Percent', 'درصد'],
  date: ['Date (Gregorian)', 'تاریخ میلادی'],
  jdate: ['Date (Jalali)', 'تاریخ شمسی'],
  time: ['Time', 'زمان'],
  sci: ['Scientific', 'علمی'],
  text: ['Text', 'متن'],
};

export function Ribbon({ api }: { api: RibbonApi }) {
  const s = useSx();
  const collab = useCollab();
    const a = api.act;
  const f = api.fmt;
  const curItems: MenuItem[] = [
    { label: '$  USD', onClick: () => a('cur', '$') },
    { label: '€  EUR', onClick: () => a('cur', '€') },
    { label: '£  GBP', onClick: () => a('cur', '£') },
    { label: '﷼  ' + s('Rial', 'ریال'), onClick: () => a('cur', '﷼') },
    { label: s('Toman', 'تومان'), onClick: () => a('cur', 'تومان') },
  ];
  const clearItems: MenuItem[] = [
    { label: s('Clear all', 'پاک کردن همه'), onClick: () => a('clear', 'all') },
    { label: s('Clear formats', 'پاک کردن قالب'), onClick: () => a('clear', 'formats') },
    { label: s('Clear contents', 'پاک کردن محتوا'), hint: 'Del', onClick: () => a('clear', 'contents') },
  ];
  const sumItems: MenuItem[] = [
    { label: s('Sum', 'جمع'), hint: 'Alt+=', onClick: () => a('autosum', 'SUM') },
    { label: s('Average', 'میانگین'), onClick: () => a('autosum', 'AVERAGE') },
    { label: s('Count numbers', 'شمارش اعداد'), onClick: () => a('autosum', 'COUNT') },
    { label: s('Max', 'بیشینه'), onClick: () => a('autosum', 'MAX') },
    { label: s('Min', 'کمینه'), onClick: () => a('autosum', 'MIN') },
  ];
  const freezeItems: MenuItem[] = [
    { label: s('Freeze panes at selection', 'ثابت کردن تا انتخاب'), onClick: () => a('freeze', 'sel') },
    { label: s('Freeze top row', 'ثابت کردن ردیف اول'), onClick: () => a('freeze', 'row') },
    { label: s('Freeze first column', 'ثابت کردن ستون اول'), onClick: () => a('freeze', 'col') },
    { label: s('Unfreeze', 'برداشتن ثابت‌سازی'), disabled: !api.freezeOn, onClick: () => a('freeze', 'off') },
  ];
  const sortItems: MenuItem[] = [
    { label: s('Sort A → Z (ascending)', 'مرتب‌سازی صعودی'), onClick: () => a('sort', 'asc') },
    { label: s('Sort Z → A (descending)', 'مرتب‌سازی نزولی'), onClick: () => a('sort', 'desc') },
    { label: s('Custom sort…', 'مرتب‌سازی سفارشی…'), onClick: () => a('sortDialog') },
    { sep: true, label: '' },
    { label: s('Filter', 'فیلتر'), checked: api.hasFilter, hint: 'Ctrl+Shift+L', onClick: () => a('filter') },
  ];
  const fillItems: MenuItem[] = [
    { label: s('Down', 'به پایین'), hint: 'Ctrl+D', onClick: () => a('fill', 'down') },
    { label: s('Right', 'به راست'), hint: 'Ctrl+R', onClick: () => a('fill', 'right') },
  ];
  const insertItems: MenuItem[] = [
    { label: s('Insert row above', 'درج ردیف بالا'), onClick: () => a('insertRows', 'before') },
    { label: s('Insert row below', 'درج ردیف پایین'), onClick: () => a('insertRows', 'after') },
    { label: s('Insert column left', 'درج ستون چپ'), onClick: () => a('insertCols', 'before') },
    { label: s('Insert column right', 'درج ستون راست'), onClick: () => a('insertCols', 'after') },
  ];
  const deleteItems: MenuItem[] = [
    { label: s('Delete rows', 'حذف ردیف‌ها'), onClick: () => a('deleteRows') },
    { label: s('Delete columns', 'حذف ستون‌ها'), onClick: () => a('deleteCols') },
  ];
  const formatItems: MenuItem[] = [
    { label: s('Column width…', 'عرض ستون…'), onClick: () => a('sizeDialog', 'col') },
    { label: s('Row height…', 'ارتفاع ردیف…'), onClick: () => a('sizeDialog', 'row') },
    { label: s('AutoFit column width', 'تنظیم خودکار عرض'), onClick: () => a('autofit') },
    { label: s('AutoFit row height', 'تنظیم خودکار ارتفاع'), onClick: () => a('autofitRows') },
    { sep: true, label: '' },
    { label: s('Hide rows', 'پنهان کردن ردیف‌ها'), onClick: () => a('hide', 'rows') },
    { label: s('Hide columns', 'پنهان کردن ستون‌ها'), onClick: () => a('hide', 'cols') },
    { label: s('Unhide rows', 'نمایش ردیف‌ها'), onClick: () => a('unhide', 'rows') },
    { label: s('Unhide columns', 'نمایش ستون‌ها'), onClick: () => a('unhide', 'cols') },
  ];
  const pasteItems: MenuItem[] = [
    { label: s('Paste', 'چسباندن'), hint: 'Ctrl+V', onClick: () => a('paste', 'all') },
    { label: s('Paste values only', 'فقط مقدارها'), onClick: () => a('paste', 'values') },
    { label: s('Paste special…', 'چسباندن ویژه…'), hint: 'Ctrl+Alt+V', onClick: () => a('pasteSpecial') },
    { label: s('Paste formatting only', 'فقط قالب'), onClick: () => a('paste', 'formats') },
    { label: s('Paste transposed', 'چسباندن جابه‌جاشده (سطر↔ستون)'), onClick: () => a('paste', 'transpose') },
  ];
  const sizes = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36];

  return (
    <div className="sx-ribbon" data-testid="sheet-ribbon">
      <RibbonAside>
        <Btn icon="undo" label={s('Undo', 'واگرد')} title={s('Undo (Ctrl+Z)', 'واگرد (Ctrl+Z)')} disabled={!api.canUndo} onClick={() => a('undo')} />
        <Btn icon="redo" label={s('Redo', 'ازنو')} title={s('Redo (Ctrl+Y)', 'ازنو (Ctrl+Y)')} disabled={!api.canRedo} onClick={() => a('redo')} />
      </RibbonAside>
        <RibbonTab id="sx-file" label={s('Workbook', 'کارپوشه')} order={60} fit>
          <RibbonPanel resetKey="file">
          <>
            <Group label={s('Sheet', 'برگه')}>
              <Btn big icon="newsheet" label={s('New sheet', 'برگهٔ جدید')} onClick={() => a('newSheet')} />
              <Btn big icon="dup" label={s('Duplicate', 'تکثیر برگه')} onClick={() => a('dupSheet')} />
            </Group>
            <Group label={s('Open', 'باز کردن')}>
              <Btn big icon="upload" label={s('Import CSV / Excel…', 'ورود CSV / اکسل…')} onClick={() => a('importCsv')} />
              <Btn big icon="table" label={s('Open a table…', 'باز کردن جدول…')} onClick={() => a('openTable')} />
            </Group>
            <Group label={s('Save & export', 'ذخیره و خروجی')}>
              <Btn big icon="table" label={s('Save to table…', 'ذخیره در جدول…')} onClick={() => a('saveTable')} />
              <Drop big text={<span>⊞</span>} label={s('Export Excel', 'خروجی اکسل')} items={[
                { label: s('This sheet (.xlsx)', 'همین برگه (.xlsx)'), onClick: () => a('exportXlsx', 'sheet') },
                { label: s('All sheets (.xlsx)', 'همهٔ برگه‌ها (.xlsx)'), onClick: () => a('exportXlsx', 'all') },
              ]} />
              <Drop big icon="csv" label={s('Export CSV', 'خروجی CSV')} items={[
                { label: s('Whole sheet (values)', 'کل برگه (مقدارها)'), onClick: () => a('exportCsv', 'values') },
                { label: s('Whole sheet (as displayed)', 'کل برگه (همان‌طور که دیده می‌شود)'), onClick: () => a('exportCsv', 'shown') },
                { label: s('Selection only', 'فقط انتخاب'), disabled: !api.multi, onClick: () => a('exportCsv', 'selection') },
                { label: s('Semicolon-separated (;)', 'جداکنندهٔ نقطه‌ویرگول (;)'), onClick: () => a('exportCsv', 'semicolon') },
                { label: s('Tab-separated (TSV)', 'جداکنندهٔ تب (TSV)'), onClick: () => a('exportCsv', 'tab') },
              ]} />
              <Drop big icon="print" label={s('Print', 'چاپ')} items={[
                { label: s('Print…', 'چاپ…'), onClick: () => a('print') },
                { label: s('Print selection', 'چاپ انتخاب'), disabled: !api.multi, onClick: () => a('print', 'selection') },
                { label: s('Page setup…', 'تنظیم صفحه…'), onClick: () => a('pageSetup') },
                { sep: true, label: '' },
                { label: s('Repeat selected rows on every page', 'تکرار ردیف‌های انتخابی در هر صفحه'), onClick: () => a('printTitles', 'rows') },
                { label: s('Repeat selected columns on every page', 'تکرار ستون‌های انتخابی در هر صفحه'), onClick: () => a('printTitles', 'cols') },
                { label: s('Clear repeated rows / columns', 'حذف تکرار ردیف / ستون'), onClick: () => a('printTitles', 'clear') },
                { sep: true, label: '' },
                { label: s('No scaling', 'بدون تغییر مقیاس'), onClick: () => a('printFit', '') },
                { label: s('Fit sheet on one page', 'کل برگه در یک صفحه'), onClick: () => a('printFit', '11') },
                { label: s('Fit all columns on one page', 'همهٔ ستون‌ها در یک صفحه'), onClick: () => a('printFit', '10') },
                { label: s('Fit all rows on one page', 'همهٔ ردیف‌ها در یک صفحه'), onClick: () => a('printFit', '01') },
                { sep: true, label: '' },
                { label: s('Set print area (selection)', 'تعیین ناحیهٔ چاپ (انتخاب)'), onClick: () => a('printArea', 'set') },
                { label: s('Clear print area', 'پاک کردن ناحیهٔ چاپ'), onClick: () => a('printArea', 'clear') },
                { label: s('Page break at this row (toggle)', 'شکست صفحه در این ردیف (تغییر)'), onClick: () => a('pageBreak') },
                { label: s('Remove all page breaks', 'حذف همهٔ شکست‌های صفحه'), onClick: () => a('pageBreak', 'clear') },
              ]} />
            </Group>
          </>
          </RibbonPanel>
        </RibbonTab>
        <RibbonTab id="sx-home" label={s('Home', 'خانه')} order={10} fit>
          <RibbonPanel resetKey="home">
          <>
            <Group label={s('Clipboard', 'کلیپ‌بورد')}>
              <div className="sx-big-split">
                <Btn big icon="paste" label={s('Paste', 'چسباندن')} onClick={() => a('paste', 'all')} />
                <Drop items={pasteItems} title={s('Paste options', 'گزینه‌های چسباندن')} />
              </div>
              <div className="sx-col">
                <Btn showLabel icon="cut" label={s('Cut', 'برش')} title={s('Cut (Ctrl+X)', 'برش (Ctrl+X)')} onClick={() => a('cut')} />
                <Btn showLabel icon="copy" label={s('Copy', 'کپی')} title={s('Copy (Ctrl+C)', 'کپی (Ctrl+C)')} onClick={() => a('copy')} />
                <Btn showLabel icon="brush" label={s('Format painter', 'قلم‌مو')} title={s('Format painter: click, then click or drag the target. Double-click to paint several places (Esc to stop)', 'قلم‌مو (کپی قالب): کلیک کنید، سپس روی مقصد کلیک یا درگ کنید. دابل‌کلیک برای چند مقصد (توقف با Esc)')} active={api.painting} onClick={() => a('painter')} onDouble={() => a('painter', 'sticky')} />
              </div>
            </Group>
            <Group label={s('Font', 'قلم')}>
              <div className="sx-col wide">
                <div className="sx-row">
                  <select className="sx-sel" aria-label={s('Font', 'فونت')} value={f.ff ?? ''} onChange={(e) => a('font', e.target.value)}>
                    {FONT_FAMILIES.map((x) => <option key={x} value={x}>{x || s('Default font', 'فونت پیش‌فرض')}</option>)}
                  </select>
                  <select className="sx-sel" aria-label={s('Font size', 'اندازهٔ قلم')} value={f.fs ?? 13} onChange={(e) => a('fs', +e.target.value)}>
                    {sizes.map((z) => <option key={z} value={z}>{z}</option>)}
                  </select>
                </div>
                <div className="sx-row">
                  <Btn text={<b>B</b>} label={s('Bold', 'پررنگ')} title={s('Bold (Ctrl+B)', 'پررنگ (Ctrl+B)')} active={!!f.b} onClick={() => a('toggle', 'b')} />
                  <Btn text={<i>I</i>} label={s('Italic', 'مورب')} title={s('Italic (Ctrl+I)', 'مورب (Ctrl+I)')} active={!!f.i} onClick={() => a('toggle', 'i')} />
                  <Btn text={<u>U</u>} label={s('Underline', 'زیرخط')} title={s('Underline (Ctrl+U)', 'زیرخط (Ctrl+U)')} active={!!f.u} onClick={() => a('toggle', 'u')} />
                  <Btn text={<s>S</s>} label={s('Strikethrough', 'خط‌خورده')} title={s('Strikethrough (Ctrl+5)', 'خط‌خورده (Ctrl+5)')} active={!!f.s} onClick={() => a('toggle', 's')} />
                  <Drop icon="border" title={s('Borders', 'خطوط کناره')} items={[
                    { label: s('All borders', 'همهٔ خطوط'), onClick: () => a('border', 'all') },
                    { label: s('Outside borders', 'خطوط دور'), onClick: () => a('border', 'outside') },
                    { label: s('Thick outside border', 'خط دور ضخیم'), onClick: () => a('border', 'outside:3') },
                    { label: s('Inside borders', 'خطوط داخل'), onClick: () => a('border', 'inside') },
                    { label: s('Bottom border', 'خط پایین'), onClick: () => a('border', 'bottom') },
                    { label: s('Top border', 'خط بالا'), onClick: () => a('border', 'top') },
                    { label: s('Left border', 'خط چپ'), onClick: () => a('border', 'left') },
                    { label: s('Right border', 'خط راست'), onClick: () => a('border', 'right') },
                    { label: s('No border', 'بدون خط'), onClick: () => a('border', 'none') },
                    { label: s('More… (Format cells)', 'بیشتر… (قالب‌بندی سلول‌ها)'), onClick: () => a('formatCells') },
                  ]} />
                  <ColorDrop icon="fill" title={s('Fill color', 'رنگ پس‌زمینه')} color={f.bg} noneLabel={s('No fill', 'بدون رنگ')} onPick={(c) => a('bg', c ?? '')} />
                  <ColorDrop icon="fontcolor" title={s('Font color', 'رنگ نوشته')} color={f.fg} noneLabel={s('Automatic', 'خودکار')} onPick={(c) => a('fg', c ?? '')} />
                </div>
              </div>
            </Group>
            <Group label={s('Alignment', 'تراز')}>
              <div className="sx-col wide">
                <div className="sx-row">
                  <Btn icon="left" label={s('Align left', 'چپ‌چین')} active={f.al === 'l'} onClick={() => a('align', 'l')} />
                  <Btn icon="center" label={s('Center', 'وسط‌چین')} active={f.al === 'c'} onClick={() => a('align', 'c')} />
                  <Btn icon="right" label={s('Align right', 'راست‌چین')} active={f.al === 'r'} onClick={() => a('align', 'r')} />
                  <Btn text="⤒" label={s('Align top', 'بالا')} active={f.va === 't'} onClick={() => a('valign', 't')} />
                  <Btn text="↕" label={s('Align middle', 'وسط (عمودی)')} active={f.va === 'm'} onClick={() => a('valign', 'm')} />
                  <Btn text="⤓" label={s('Align bottom', 'پایین')} active={f.va === 'b'} onClick={() => a('valign', 'b')} />
                  <Btn text="⇤" label={s('Decrease indent', 'کاهش تورفتگی')} onClick={() => a('indent', 'less')} />
                  <Btn text="⇥" label={s('Increase indent', 'افزایش تورفتگی')} onClick={() => a('indent', 'more')} />
                </div>
                <div className="sx-row">
                  <Btn icon="wrap" label={s('Wrap text', 'شکستن متن')} active={!!f.wrap} onClick={() => a('toggle', 'wrap')} />
                  <Drop icon="merge" title={s('Merge cells', 'ادغام سلول‌ها')} items={[
                    { label: s('Merge cells', 'ادغام سلول‌ها'), onClick: () => a('merge', 'all') },
                    { label: s('Merge & center', 'ادغام و وسط‌چین'), onClick: () => a('merge', 'center') },
                    { label: s('Merge across', 'ادغام هر ردیف'), onClick: () => a('merge', 'across') },
                    { label: s('Unmerge cells', 'جدا کردن سلول‌ها'), onClick: () => a('merge', 'off') },
                  ]} />
                  <Btn icon="note" label={s('Cell note', 'یادداشت سلول')} onClick={() => a('note')} />
                  <Drop text={<span>▦▾</span>} title={s('Format as table', 'قالب‌بندی به‌صورت جدول')} items={[
                    ...TABLE_STYLES.map((x) => ({ label: s(`Table — ${x.en}`, `جدول — ${x.fa}`), onClick: () => a('asTable', x.id) })),
                    { sep: true, label: '' },
                    { label: s('Table properties…', 'ویژگی‌های جدول…'), onClick: () => a('tableProps') },
                    { label: s('Convert to range', 'تبدیل به محدوده'), onClick: () => a('tableToRange') },
                  ]} />
                  <Drop text={<span>Aa▾</span>} title={s('Cell styles', 'سبک سلول')} items={CELL_STYLES.map((x) => ({ label: s(x.en, x.fa), onClick: () => a('cellStyle', x.id) }))} />
                  <Btn text="🔗" label={s('Link (Ctrl+K)', 'پیوند (Ctrl+K)')} onClick={() => a('link')} />
                  <Btn text="⚙" label={s('Format cells (Ctrl+1)', 'قالب‌بندی سلول‌ها (Ctrl+1)')} onClick={() => a('formatCells')} />
                </div>
              </div>
            </Group>
            <Group label={s('Number', 'عدد')}>
              <div className="sx-col wide">
                <div className="sx-row">
                  <select className="sx-sel wide" aria-label={s('Number format', 'قالب عدد')} data-testid="sx-numfmt" value={f.nf ?? 'general'} onChange={(e) => a('numfmt', e.target.value)}>
                    {(Object.keys(NUM_LABELS) as NumFmt[]).map((k) => <option key={k} value={k}>{s(NUM_LABELS[k][0], NUM_LABELS[k][1])}</option>)}
                  </select>
                </div>
                <div className="sx-row">
                  <Drop icon="currency" title={s('Currency', 'پول')} items={curItems} />
                  <Btn icon="percent" label={s('Percent style', 'درصد')} onClick={() => a('numfmt', 'percent')} />
                  <Btn icon="comma" label={s('Comma style', 'جداکنندهٔ هزارگان')} onClick={() => a('numfmt', 'number')} />
                  <Btn icon="decUp" label={s('Increase decimals', 'افزایش اعشار')} onClick={() => a('decimals', 1)} />
                  <Btn icon="decDown" label={s('Decrease decimals', 'کاهش اعشار')} onClick={() => a('decimals', -1)} />
                </div>
              </div>
            </Group>
            <Group label={s('Cells', 'سلول‌ها')}>
              <Drop big icon="plusRow" label={s('Insert', 'درج')} items={insertItems} />
              <Drop big icon="delRow" label={s('Delete', 'حذف')} items={deleteItems} />
              <Drop big icon="table" label={s('Format', 'قالب')} items={formatItems} />
            </Group>
            <Group label={s('Styles', 'سبک‌ها')}>
              <Btn big text={<span>▤</span>} label={s('Conditional formatting', 'قالب‌بندی شرطی')} data-testid="sx-cf" onClick={() => a('cfDialog')} />
            </Group>
            <Group label={s('Editing', 'ویرایش')}>
              <Drop big icon="sum" label={s('AutoSum', 'جمع خودکار')} items={sumItems} />
              <div className="sx-col">
                <Drop icon="fill" text={<span className="sx-t">{s('Fill', 'پر کردن')}</span>} items={fillItems} />
                <Drop icon="clear" text={<span className="sx-t">{s('Clear', 'پاک')}</span>} items={clearItems} />
              </div>
              <Drop big icon="sort" label={s('Sort & Filter', 'مرتب‌سازی و فیلتر')} items={sortItems} />
              <Drop big icon="find" label={s('Find', 'یافتن')} items={[
                { label: s('Find…', 'یافتن…'), hint: 'Ctrl+F', onClick: () => a('find', 'find') },
                { label: s('Replace…', 'جایگزینی…'), hint: 'Ctrl+H', onClick: () => a('find', 'replace') },
                { label: s('Go To Special…', 'رفتن به ویژه…'), onClick: () => a('special') },
              ]} />
            </Group>
          </>
          </RibbonPanel>
        </RibbonTab>
        <RibbonTab id="sx-insert" label={s('Insert', 'درج')} order={20} fit>
          <RibbonPanel resetKey="insert">
          <>
            <Group label={s('Cells', 'سلول‌ها')}>
              <Btn big icon="plusRow" label={s('Row above', 'ردیف بالا')} onClick={() => a('insertRows', 'before')} />
              <Btn big icon="plusRow" label={s('Row below', 'ردیف پایین')} onClick={() => a('insertRows', 'after')} />
              <Btn big icon="plusCol" label={s('Column left', 'ستون چپ')} onClick={() => a('insertCols', 'before')} />
              <Btn big icon="plusCol" label={s('Column right', 'ستون راست')} onClick={() => a('insertCols', 'after')} />
            </Group>
            <Group label={s('Tables', 'جدول‌ها')}>
              <Btn big icon="table" label={s('PivotTable', 'جدول محوری')} onClick={() => a('pivot')} />
              <Drop big text={<span>▦</span>} label={s('Table', 'جدول')} items={[
                ...TABLE_STYLES.map((x) => ({ label: s(`Table — ${x.en}`, `جدول — ${x.fa}`), onClick: () => a('asTable', x.id) })),
                { sep: true, label: '' },
                { label: s('Convert to range', 'تبدیل به محدوده'), onClick: () => a('tableToRange') },
              ]} />
            </Group>
            <Group label={s('Sparklines', 'نمودار کوچک')}>
              <Btn big icon="spark" label={s('Line', 'خطی')} onClick={() => a('sparkline', 'line')} />
              <Btn big icon="spark" label={s('Column', 'ستونی')} onClick={() => a('sparkline', 'column')} />
              <Btn big icon="spark" label={s('Win/Loss', 'برد/باخت')} onClick={() => a('sparkline', 'winloss')} />
            </Group>
            <Group label={s('Functions', 'توابع')}>
              <Btn big icon="fx" label={s('Insert function', 'درج تابع')} onClick={() => a('functionDialog')} />
              <Drop big icon="sum" label={s('AutoSum', 'جمع خودکار')} items={sumItems} />
            </Group>
            <Group label={s('Date & time', 'تاریخ و زمان')}>
              <Btn big icon="today" label={s("Today's date", 'تاریخ امروز')} title="Ctrl+;" onClick={() => a('today', 'date')} />
              <Btn big icon="today" label={s('Jalali today', 'امروز (شمسی)')} onClick={() => a('today', 'jdate')} />
              <Btn big icon="today" label={s('Current time', 'ساعت اکنون')} onClick={() => a('today', 'time')} />
            </Group>
            <Group label={s('Illustrations', 'تصویرسازی')}>
              <GalleryDrop label={s('Shapes', 'شکل‌ها')} onPick={(t) => a('insertShape', t)} />
            </Group>
            <Group label={s('Charts', 'نمودار')}>
              <Drop big icon="chart" label={s('Chart', 'نمودار')} items={(['column', 'bar', 'line', 'area', 'pie', 'scatter'] as const).map((k) => ({ label: s(CHART_LABEL[k][0], CHART_LABEL[k][1]), onClick: () => a('insertChart', k) }))} />
            </Group>
            <Group label={s('Sheets', 'برگه‌ها')}>
              <Btn big icon="newsheet" label={s('New sheet', 'برگهٔ جدید')} onClick={() => a('newSheet')} />
            </Group>
          </>
          </RibbonPanel>
        </RibbonTab>
        <RibbonTab id="sx-formulas" label={s('Formulas', 'فرمول‌ها')} order={30} fit>
          <RibbonPanel resetKey="formulas">
          <>
            <Group label={s('Function library', 'کتابخانهٔ توابع')}>
              <Btn big icon="fx" label={s('Insert function', 'درج تابع')} onClick={() => a('functionDialog')} />
              <Drop big icon="sum" label={s('AutoSum', 'جمع خودکار')} items={sumItems} />
              {FUNCTION_GROUPS.map((g) => (
                <Drop
                  key={g.id}
                  big
                  icon="fx"
                  label={{ math: s('Math', 'ریاضی'), stat: s('Statistical', 'آماری'), logic: s('Logical', 'منطقی'), text: s('Text', 'متنی'), date: s('Date & Time', 'تاریخ'), lookup: s('Lookup', 'جست‌وجو'), fin: s('Financial', 'مالی'), mcdm: s('Decision (MCDM)', 'تصمیم‌گیری') }[g.id] ?? g.id}
                  items={g.names.map((n) => ({ label: n, onClick: () => a('insertFn', n) }))}
                />
              ))}
            </Group>
            <Group label={s('Defined names', 'نام‌ها')}>
              <Btn big icon="note" label={s('Name manager', 'مدیریت نام‌ها')} onClick={() => a('names')} />
              <Btn big icon="fx" label={s('Custom functions', 'توابع سفارشی')} onClick={() => a('functionsJs')} />
            </Group>
            <Group label={s('Auditing', 'بررسی')}>
              <Btn big icon="eye" label={s('Show formulas', 'نمایش فرمول‌ها')} active={api.showFormulas} onClick={() => a('view', 'formulas')} />
              <Btn big text={<span>⇠</span>} label={s('Trace precedents', 'ردیابی پیشینه‌ها')} onClick={() => a('trace', 'prec')} />
              <Btn big text={<span>⇢</span>} label={s('Trace dependents', 'ردیابی وابسته‌ها')} onClick={() => a('trace', 'dep')} />
              <Btn big text={<span>✕</span>} label={s('Remove arrows', 'حذف ردیاب‌ها')} onClick={() => a('trace', 'clear')} />
              <Btn big text={<span>🕸</span>} label={s('Dependency map', 'نقشهٔ وابستگی')} onClick={() => a('depmap')} />
              <Btn big text={<span>◎</span>} label={s('Go To Special', 'رفتن به ویژه')} onClick={() => a('special')} />
              <Btn big text={<span>⚠</span>} label={s('Error checking', 'بررسی خطاها')} onClick={() => a('errorCheck')} />
              <Btn big text={<span>ƒ</span>} label={s('Evaluate formula', 'ارزیابی فرمول')} onClick={() => a('evalFormula')} />
            </Group>
          </>
          </RibbonPanel>
        </RibbonTab>
        <RibbonTab id="sx-data" label={s('Data', 'داده')} order={40} fit>
          <RibbonPanel resetKey="data">
          <>
            <Group label={s('Get data', 'دریافت داده')}>
              <Btn big icon="upload" label={s('From CSV', 'از CSV')} onClick={() => a('importCsv')} />
              <Btn big icon="table" label={s('From a table', 'از جدول')} onClick={() => a('openTable')} />
              <Btn big text={<span>🌐</span>} label={s('From the web', 'از وب')} onClick={() => a('importUrl')} />
              <Btn big text={<span>⚡</span>} label={s('Quick analysis', 'تحلیل سریع')} onClick={() => a('quick')} />
            </Group>
            <Group label={s('Forecast', 'پیش‌بینی')}>
              <Btn big text={<span>🎯</span>} label={s('Goal seek', 'جست‌وجوی هدف')} onClick={() => a('goalSeek')} />
              <Btn big text={<span>⚖</span>} label={s('Solver', 'سالور')} onClick={() => a('solver')} />
              <Btn big text={<span>▦</span>} label={s('Data table', 'جدول داده')} onClick={() => a('dataTable')} />
              <Btn big text={<span>🗂</span>} label={s('Scenarios', 'سناریوها')} onClick={() => a('scenarios')} />
            </Group>
            <Group label={s('Outline', 'ساختار')}>
              <Drop big text={<span>⊟</span>} label={s('Group', 'گروه‌بندی')} items={[
                { label: s('Group rows', 'گروه‌بندی ردیف‌ها'), onClick: () => a('group', 'rows') },
                { label: s('Group columns', 'گروه‌بندی ستون‌ها'), onClick: () => a('group', 'cols') },
              ]} />
              <Drop big text={<span>⊞</span>} label={s('Ungroup', 'لغو گروه')} items={[
                { label: s('Ungroup rows', 'لغو گروه ردیف‌ها'), onClick: () => a('ungroup', 'rows') },
                { label: s('Ungroup columns', 'لغو گروه ستون‌ها'), onClick: () => a('ungroup', 'cols') },
              ]} />
              <Btn big text={<span>−</span>} label={s('Collapse all', 'جمع کردن همه')} onClick={() => a('collapseAll', 'rows')} />
              <Btn big text={<span>+</span>} label={s('Expand all', 'باز کردن همه')} onClick={() => a('expandAll', 'rows')} />
            </Group>
            <Group label={s('Sort & Filter', 'مرتب‌سازی و فیلتر')}>
              <Btn big icon="sort" label={s('Sort A→Z', 'صعودی')} onClick={() => a('sort', 'asc')} />
              <Btn big icon="sort" label={s('Sort Z→A', 'نزولی')} onClick={() => a('sort', 'desc')} />
              <Btn big icon="sort" label={s('Custom sort', 'مرتب‌سازی سفارشی')} onClick={() => a('sortDialog')} />
              <Btn big icon="filter" label={s('Filter', 'فیلتر')} active={api.hasFilter} onClick={() => a('filter')} />
              <Btn big text={<span>▤</span>} label={s('Slicer', 'برش‌دهنده')} onClick={() => a('slicer')} />
            </Group>
            <Group label={s('Data tools', 'ابزار داده')}>
              <Btn big icon="split" label={s('Text to columns', 'متن به ستون')} onClick={() => a('splitDialog')} />
              <Btn big icon="dedupe" label={s('Remove duplicates', 'حذف تکراری')} onClick={() => a('dedupeDialog')} />
              <Btn big text={<span>⚡</span>} label={s('Flash Fill (Ctrl+E)', 'پر کردن فلش (Ctrl+E)')} onClick={() => a('flashFill')} />
              <Btn big text={<span>Σ</span>} label={s('Subtotal', 'جمع جزء')} onClick={() => a('subtotal')} />
              <Btn big text={<span>⧉</span>} label={s('Consolidate', 'تجمیع')} onClick={() => a('consolidate')} />
              <Btn big text={<span>⇄</span>} label={s('Compare sheets', 'مقایسهٔ برگه‌ها')} onClick={() => a('compare')} />
              <Btn big text={<span>⇆</span>} label={s('Compare ranges', 'مقایسهٔ محدوده‌ها')} onClick={() => a('rangeCompare')} />
              <Btn big icon="table" label={s('Pivot table', 'جدول محوری')} onClick={() => a('pivot')} />
              <Btn big icon="find" label={s('Find & replace', 'یافتن و جایگزینی')} onClick={() => a('find', 'replace')} />
              <Btn big text={<span>☑</span>} label={s('Data validation', 'اعتبارسنجی')} onClick={() => a('dvDialog')} />
            </Group>
            <Group label={s('Output', 'خروجی')}>
              <Btn big icon="table" label={s('Save to table', 'ذخیره در جدول')} onClick={() => a('saveTable')} />
              <Btn big icon="csv" label={s('Export CSV', 'خروجی CSV')} onClick={() => a('exportCsv', 'values')} />
              <Btn big text={<span>⊞</span>} label={s('Export Excel', 'خروجی اکسل')} onClick={() => a('exportXlsx', 'all')} />
            </Group>
          </>
          </RibbonPanel>
        </RibbonTab>
        <RibbonTab id="sx-view" label={s('View', 'نما')} order={50} fit>
          <RibbonPanel resetKey="view">
          <>
            <Group label={s('Window', 'پنجره')}>
              <Drop big icon="freeze" label={s('Freeze panes', 'ثابت‌سازی')} items={freezeItems} active={api.freezeOn} />
              <Btn big text={<span>👁</span>} label={s('Custom views', 'نماهای سفارشی')} onClick={() => a('views')} />
            </Group>
            <Group label={s('Show', 'نمایش')}>
              <Btn big icon="grid" label={s('Gridlines', 'خطوط شبکه')} active={api.showGrid} onClick={() => a('view', 'grid')} />
              <Btn big icon="eye" label={s('Formulas', 'فرمول‌ها')} active={api.showFormulas} onClick={() => a('view', 'formulas')} />
              <Btn big text={<span>🎨</span>} label={s('Cell roles', 'نقش سلول‌ها')} active={api.showRoles} onClick={() => a('view', 'roles')} />
              <Btn big icon="rtl" label={s('Right-to-left', 'راست‌به‌چپ')} active={api.rtl} onClick={() => a('view', 'rtl')} />
              <Btn big text={<span className="sx-digits">۱۲۳</span>} label={s('Persian digits', 'ارقام فارسی')} active={api.faDigits} onClick={() => a('view', 'digits')} />
            </Group>
            <Group label={s('Zoom', 'بزرگ‌نمایی')}>
              <Btn big icon="zoomin" label={s('Zoom in', 'بزرگ‌تر')} onClick={() => a('zoom', 10)} />
              <Btn big icon="zoomout" label={s('Zoom out', 'کوچک‌تر')} onClick={() => a('zoom', -10)} />
              <Btn big text={<span className="sx-digits">{api.zoom}%</span>} label={s('100%', '۱۰۰٪')} onClick={() => a('zoom', 0)} />
            </Group>
            <Group label={s('Protection', 'حفاظت')}>
              <Btn big text={<span>{api.protectOn ? '🔓' : '🔒'}</span>} label={api.protectOn ? s('Unprotect sheet', 'برداشتن حفاظت') : s('Protect sheet', 'حفاظت برگه')} active={api.protectOn} onClick={() => a('protect')} />
            </Group>
            <Group label={s('Macro', 'ماکرو')}>
              <Btn big text={<span>{api.recording ? '■' : '●'}</span>} label={api.recording ? s(`Stop & save (${api.recordedCount})`, `توقف و ذخیره (${api.recordedCount})`) : s('Record macro', 'ضبط ماکرو')} onClick={() => a('record')} />
              {!api.recording && <Btn big text={<span>⌖</span>} label={s('Record relative', 'ضبط نسبی')} onClick={() => a('record', 'relative')} />}
            </Group>
            <Group label={s('Share', 'اشتراک')}>
              <Btn big text={<span data-testid="share-pill">{collab.active ? (collab.status === 'error' ? '⚠' : collab.status === 'sending' ? '⇅' : '👥✓') : '👥'}{collab.rejected.length > 0 ? '!' : ''}{collab.here.length > 0 ? ' ' + collab.here.length : ''}</span>} label={s('Share project', 'اشتراک پروژه')} onClick={() => a('share')} />
            </Group>
            <Group label={s('History', 'تاریخچه')}>
              <Btn big text={<span>🕘</span>} label={s('Cell history', 'تاریخچهٔ سلول')} onClick={() => a('history')} />
            </Group>
            <Group label={s('Help', 'راهنما')}>
              <Btn big text={<span>⌨</span>} label={s('Shortcuts (F1)', 'میان‌برها (F1)')} onClick={() => a('keys')} />
            </Group>
            <Group label={s('Rows & columns', 'ردیف و ستون')}>
              <Drop big icon="table" label={s('Hide / Unhide', 'پنهان / نمایش')} items={formatItems.slice(4)} />
            </Group>
          </>
          </RibbonPanel>
        </RibbonTab>
    </div>
  );
}
