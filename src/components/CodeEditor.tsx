// Small code editor for macros and functions: line numbers, Tab indents, Ctrl+Enter runs, the failing line is marked and
// typing "DD." (or another prefix) offers the available calls.
import { useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

export interface CodeHint { name: string; sig: string; doc: string }

export const DD_HINTS: CodeHint[] = [
  { name: 'tables', sig: 'await DD.tables()', doc: 'table names' },
  { name: 'columns', sig: 'await DD.columns("T")', doc: 'column names' },
  { name: 'table', sig: 'await DD.table("T")', doc: 'rows as objects' },
  { name: 'query', sig: 'await DD.query("SELECT …")', doc: 'SQL → rows as objects' },
  { name: 'runQuery', sig: 'await DD.runQuery("Saved query", { region: "N" })', doc: 'run a saved query (with :name parameters) → rows as objects' },
  { name: 'sheets', sig: 'await DD.sheets()', doc: 'sheet names' },
  { name: 'sheet', sig: 'await DD.sheet("Sheet1")', doc: 'values of a sheet (2-D)' },
  { name: 'range', sig: 'await DD.range("Sheet1!A1:C9")', doc: 'values of a range (2-D)' },
  { name: 'num', sig: 'DD.num(x)', doc: 'text/Persian digits → number or null' },
  { name: 'addRows', sig: 'DD.addRows("T", [{col: v}, …])', doc: 'MACRO: append rows' },
  { name: 'setTable', sig: 'DD.setTable("T", rows)', doc: 'MACRO: replace rows / create table' },
  { name: 'setCell', sig: 'DD.setCell("Sheet1!B2", v)', doc: 'MACRO: write a cell' },
  { name: 'at', sig: 'DD.at(rowOffset, colOffset[, rowOffset2, colOffset2])', doc: 'MACRO: address relative to the cell that is active in Sheets when the macro runs, e.g. DD.setCell(DD.at(0, 1), 5) writes one cell to the right (also ctx.active)' },
  { name: 'insertRows', sig: 'DD.insertRows("Sheet1", 3, 2)', doc: 'MACRO: insert 2 rows before row 3 (formulas follow)' },
  { name: 'deleteRows', sig: 'DD.deleteRows("Sheet1", 3, 2)', doc: 'MACRO: delete 2 rows starting at row 3' },
  { name: 'insertCols', sig: 'DD.insertCols("Sheet1", "C", 1)', doc: 'MACRO: insert a column before C' },
  { name: 'deleteCols', sig: 'DD.deleteCols("Sheet1", "C", 1)', doc: 'MACRO: delete columns starting at C' },
  { name: 'setFormat', sig: 'DD.setFormat("Sheet1!A1:C1", {b: true, bg: "#ffeeaa"})', doc: 'MACRO: format cells (b i u s al va bg fg bd wrap fs ind ff nf dec sep cur code; null removes)' },
  { name: 'setRange', sig: 'DD.setRange("Sheet1!A1", [[…],[…]])', doc: 'MACRO: write a block' },
  { name: 'toast', sig: 'DD.toast("text", "success")', doc: 'MACRO: show a message' },
  { name: 'log', sig: 'DD.log(x, …)', doc: 'print to the console below' },
];

const LH = 19;
const mono = 'ui-monospace, Menlo, Consolas, monospace';

export function CodeEditor({ value, onChange, onRun, errorLine, rows = 14, hints = DD_HINTS, prefix = 'DD.', testId, label }: {
  value: string; onChange: (v: string) => void; onRun?: () => void; errorLine?: number | null; rows?: number; hints?: CodeHint[]; prefix?: string; testId?: string; label?: string;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const gut = useRef<HTMLDivElement>(null);
  const [caret, setCaret] = useState(0);
  const [sel, setSel] = useState(0);
  const [open, setOpen] = useState(true);
  const lines = useMemo(() => value.split('\n').length, [value]);

  const word = useMemo(() => {
    const before = value.slice(0, caret);
    const m = new RegExp(prefix.replace(/[.]/g, '\\.') + '([A-Za-z]*)$').exec(before);
    return m ? m[1] : null;
  }, [value, caret, prefix]);
  const matches = useMemo(() => (word === null ? [] : hints.filter((h) => h.name.toLowerCase().startsWith(word.toLowerCase()) && h.name !== word)), [word, hints]);
  const showPop = open && matches.length > 0;

  const edit = (next: string, pos: number) => {
    onChange(next);
    requestAnimationFrame(() => { const t = ta.current; if (t) { t.selectionStart = t.selectionEnd = pos; setCaret(pos); } });
  };
  const accept = (h: CodeHint) => {
    const start = caret - (word?.length ?? 0);
    edit(value.slice(0, start) + h.name + value.slice(caret), start + h.name.length);
    setOpen(false);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (showPop) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((sel + 1) % matches.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSel((sel + matches.length - 1) % matches.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); accept(matches[Math.min(sel, matches.length - 1)]); return; }
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false); return; }
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); onRun?.(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      const t = e.currentTarget, a = t.selectionStart, b = t.selectionEnd;
      edit(value.slice(0, a) + '  ' + value.slice(b), a + 2);
      return;
    }
    if (e.key === 'Enter') {
      // keep the indentation of the current line
      const t = e.currentTarget, a = t.selectionStart;
      const ls = value.lastIndexOf('\n', a - 1) + 1;
      const indent = /^[ \t]*/.exec(value.slice(ls, a))?.[0] ?? '';
      const extra = /[{([]\s*$/.test(value.slice(ls, a)) ? '  ' : '';
      if (indent || extra) { e.preventDefault(); const ins = '\n' + indent + extra; edit(value.slice(0, a) + ins + value.slice(t.selectionEnd), a + ins.length); }
    }
  };

  return (
    <div className="code-ed" dir="ltr" style={{ position: 'relative', display: 'flex', border: '1px solid var(--border, #d1d5db)', borderRadius: 8, overflow: 'hidden', background: 'var(--surface, #fff)' }}>
      <div ref={gut} aria-hidden style={{ fontFamily: mono, fontSize: 12, lineHeight: LH + 'px', padding: '8px 6px', textAlign: 'right', color: '#9ca3af', background: 'rgba(127,127,127,.08)', userSelect: 'none', overflow: 'hidden', height: rows * LH + 16, minWidth: 34 }}>
        {Array.from({ length: lines }, (_, i) => <div key={i} style={i + 1 === errorLine ? { color: '#dc2626', fontWeight: 700 } : undefined}>{i + 1}</div>)}
      </div>
      <div style={{ position: 'relative', flex: 1 }}>
        {errorLine ? <div aria-hidden style={{ position: 'absolute', left: 0, right: 0, top: 8 + (errorLine - 1) * LH - (ta.current?.scrollTop ?? 0), height: LH, background: 'rgba(220,38,38,.14)', pointerEvents: 'none' }} /> : null}
        <textarea
          ref={ta}
          className="code-ed-ta"
          data-testid={testId}
          aria-label={label}
          spellCheck={false}
          wrap="off"
          value={value}
          onChange={(e) => { onChange(e.target.value); setCaret(e.target.selectionStart); setOpen(true); setSel(0); }}
          onKeyDown={onKey}
          onKeyUp={(e) => setCaret(e.currentTarget.selectionStart)}
          onClick={(e) => setCaret(e.currentTarget.selectionStart)}
          onScroll={(e) => { if (gut.current) gut.current.scrollTop = e.currentTarget.scrollTop; }}
          style={{ width: '100%', height: rows * LH + 16, resize: 'vertical', border: 0, outline: 'none', background: 'transparent', fontFamily: mono, fontSize: 12, lineHeight: LH + 'px', padding: 8, whiteSpace: 'pre', overflow: 'auto', tabSize: 2, color: 'inherit', position: 'relative' }}
        />
        {showPop && (
          <ul role="listbox" data-testid="code-hints" style={{ position: 'absolute', left: 12, top: 8 + Math.min(lines, rows) * LH, zIndex: 5, margin: 0, padding: 4, listStyle: 'none', background: 'var(--surface, #fff)', border: '1px solid var(--border, #d1d5db)', borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,.18)', maxHeight: 200, overflow: 'auto', fontSize: 12 }}>
            {matches.map((h, i) => (
              <li key={h.name} role="option" aria-selected={i === sel} onMouseDown={(e) => { e.preventDefault(); accept(h); }} style={{ padding: '3px 8px', borderRadius: 4, cursor: 'pointer', background: i === sel ? 'rgba(37,99,235,.15)' : undefined, fontFamily: mono }}>
                <b>{h.name}</b> <span style={{ opacity: 0.7 }}>{h.sig}</span> <span style={{ opacity: 0.55, fontFamily: 'inherit' }}>— {h.doc}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
