import { useEffect, useMemo, useRef, useState } from 'react';
import { tokenize } from '../core/sqlHighlight';
import { complete } from '../core/sqlComplete';
import type { CompleteResult, CompleteSchema } from '../core/sqlComplete';
import { docOfCustom } from '../core/udf';
import { useStore } from '../store/store';
import { GROUPS } from './SqlHelp';

/**
 * A plain <textarea> with a syntax-highlighted <pre> rendered underneath it.
 * Both share identical metrics, so the caret, selection, undo and IME all stay native.
 */
export function SqlEditor({
  value,
  onChange,
  onRun,
  placeholder,
  handle,
}: {
  value: string;
  onChange: (v: string) => void;
  onRun: () => void;
  placeholder?: string;
  /** gives the parent an `insert(text)` that types at the caret (keeps the native undo stack) */
  handle?: { current: { insert: (text: string) => void } | null };
}) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const mirrorRef = useRef<HTMLPreElement>(null);
  const tables = useStore((x) => x.tables);
  const allFns = useStore((x) => x.functions);
  const customFns = useMemo(() => allFns.filter((f) => !f.kind || f.kind === 'fn'), [allFns]);
  const schema = useMemo<CompleteSchema>(() => {
    const fns = GROUPS.flatMap((g) => g.items).map((i) => ({ name: i.sig.split('(')[0].trim(), sig: i.sig })).filter((f) => /^[A-Za-z_]\w*$/.test(f.name));
    const seen = new Set<string>();
    const all = [...customFns.map((f) => ({ name: f.name.toUpperCase(), sig: docOfCustom(f).sig })), ...fns].filter((f) => !seen.has(f.name.toLowerCase()) && !!seen.add(f.name.toLowerCase()));
    return { tables: tables.map((t) => ({ name: t.name, columns: t.columns.map((c) => ({ name: c.name, type: c.type })) })), fns: all };
  }, [tables, customFns]);
  const [comp, setComp] = useState<{ res: CompleteResult; idx: number; x: number; y: number } | null>(null);
  /** recompute the suggestions for the caret; `explicit` (Ctrl+Space) also suggests with nothing typed */
  const refresh = (explicit = false) => {
    const el = taRef.current;
    const mir = mirrorRef.current;
    if (!el || !mir || el.selectionStart !== el.selectionEnd) return setComp(null);
    const res = complete(el.value, el.selectionStart, schema, explicit);
    if (!res) return setComp(null);
    // pixel position of the word start: render the text before it in an identical hidden <pre>
    mir.textContent = el.value.slice(0, res.from);
    const mark = document.createElement('span');
    mark.textContent = '\u200b';
    mir.appendChild(mark);
    const x = Math.min(mark.offsetLeft - el.scrollLeft, Math.max(0, el.clientWidth - 260));
    const y = mark.offsetTop - el.scrollTop + 22;
    setComp((o) => ({ res, idx: o && o.res.from === res.from ? Math.min(o.idx, res.items.length - 1) : 0, x: Math.max(0, x), y }));
  };
  useEffect(() => { if (comp && taRef.current !== document.activeElement) setComp(null); }, [comp]);
  const accept = (i: number) => {
    const el = taRef.current;
    if (!el || !comp) return;
    const it = comp.res.items[i];
    el.focus();
    el.setSelectionRange(comp.res.from, comp.res.to);
    if (!document.execCommand('insertText', false, it.insert)) {
      onChange(el.value.slice(0, comp.res.from) + it.insert + el.value.slice(comp.res.to));
    }
    setComp(null);
  };
  const toks = useMemo(() => tokenize(value), [value]);
  if (handle)
    handle.current = {
      insert(text) {
        const el = taRef.current;
        if (!el) return onChange(value + text);
        el.focus();
        if (!document.execCommand('insertText', false, text)) {
          const { selectionStart: a, selectionEnd: b } = el;
          onChange(value.slice(0, a) + text + value.slice(b));
        }
      },
    };

  return (
    <div className="sql-editor">
      <pre className="sql-hl" ref={preRef} aria-hidden="true">
        {toks.map((tk, i) => (tk.kind === 'txt' ? tk.text : <span key={i} className={`tok-${tk.kind}`}>{tk.text}</span>))}
        {'\n'}
      </pre>
      <pre className="sql-hl sql-mirror" ref={mirrorRef} aria-hidden="true" style={{ visibility: 'hidden' }} />
      {comp && (
        <ul className="sql-comp" role="listbox" data-testid="sql-comp" style={{ left: comp.x, top: comp.y }} onMouseDown={(e) => e.preventDefault()}>
          {comp.res.items.map((it, i) => (
            <li key={`${it.kind}-${it.label}`} role="option" aria-selected={i === comp.idx} className={i === comp.idx ? 'on' : ''} data-testid="sql-comp-item" onClick={() => accept(i)} onMouseEnter={() => setComp((o) => (o ? { ...o, idx: i } : o))}>
              <span className={`ck ck-${it.kind}`}>{it.kind === 'table' ? 'T' : it.kind === 'column' ? 'c' : it.kind === 'fn' ? 'ƒ' : 'k'}</span>
              <span className="cl">{it.label}</span>
              {it.detail && <span className="cd">{it.detail}</span>}
            </li>
          ))}
        </ul>
      )}
      <textarea
        ref={taRef}
        className="sql-input"
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        dir="ltr"
        aria-label="SQL"
        onChange={(e) => { onChange(e.target.value); requestAnimationFrame(() => refresh()); }}
        onClick={() => setComp(null)}
        onBlur={() => setTimeout(() => setComp(null), 120)}
        onScroll={(e) => {
          if (comp) setComp(null);
          if (preRef.current) {
            preRef.current.scrollTop = e.currentTarget.scrollTop;
            preRef.current.scrollLeft = e.currentTarget.scrollLeft;
          }
        }}
        onKeyDown={(e) => {
          if (comp && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const n = comp.res.items.length;
            if (e.key === 'ArrowDown') { e.preventDefault(); return setComp({ ...comp, idx: (comp.idx + 1) % n }); }
            if (e.key === 'ArrowUp') { e.preventDefault(); return setComp({ ...comp, idx: (comp.idx - 1 + n) % n }); }
            if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); return accept(comp.idx); }
            if (e.key === 'Escape') { e.preventDefault(); return setComp(null); }
          }
          if ((e.ctrlKey || e.metaKey) && (e.code === 'Space' || e.key === ' ')) { e.preventDefault(); return refresh(true); }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            onRun();
          } else if (e.key === 'Tab' && !e.shiftKey) {
            e.preventDefault();
            const el = e.currentTarget;
            const { selectionStart: a, selectionEnd: b } = el;
            // execCommand keeps the browser's undo stack intact.
            if (!document.execCommand('insertText', false, '  ')) {
              onChange(value.slice(0, a) + '  ' + value.slice(b));
              requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
            }
          }
        }}
      />
    </div>
  );
}
