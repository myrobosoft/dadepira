// The in-app user guide: a table of contents, a search box and the text of every section.
import { useMemo, useState } from 'react';
import { GUIDE } from '../core/guide';
import type { GuideBlock, GuideSection, Tx } from '../core/guide';
import { useStore } from '../store/store';
import { Modal } from './ui';

/** Opens the guide (optionally at a section) from anywhere. */
export function openGuide(section?: string): void {
  window.dispatchEvent(new CustomEvent('dd-guide', { detail: section ?? null }));
}

const blockText = (b: GuideBlock, i: 0 | 1): string => {
  if ('h' in b) return b.h[i];
  if ('p' in b) return b.p[i];
  return ('ul' in b ? b.ul : b.ol).map((x) => x[i]).join(' ');
};

function Block({ b, i }: { b: GuideBlock; i: 0 | 1 }) {
  if ('h' in b) return <h4>{b.h[i]}</h4>;
  if ('p' in b) return <p>{b.p[i]}</p>;
  if ('ul' in b) return <ul>{b.ul.map((x: Tx, k) => <li key={k}>{x[i]}</li>)}</ul>;
  return <ol>{b.ol.map((x: Tx, k) => <li key={k}>{x[i]}</li>)}</ol>;
}

export function GuideDialog({ onClose, start }: { onClose: () => void; start?: string | null }) {
  const lang = useStore((x) => x.lang);
  const i: 0 | 1 = lang === 'fa' ? 1 : 0;
  const [q, setQ] = useState('');
  const [cur, setCur] = useState(start && GUIDE.some((x) => x.id === start) ? start : GUIDE[0].id);
  const hits = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return null;
    return GUIDE.filter((s: GuideSection) => (s.title[i] + ' ' + s.blocks.map((b) => blockText(b, i)).join(' ')).toLowerCase().includes(k));
  }, [q, i]);
  const list = hits ?? GUIDE.filter((x) => x.id === cur);
  return (
    <Modal wide title={i ? 'راهنمای داده‌پیرا' : 'DadePira guide'} onClose={onClose}>
      <div className="guide" data-testid="guide">
        <nav className="guide-toc" aria-label={i ? 'فهرست راهنما' : 'Guide contents'}>
          <input className="input" type="search" dir="auto" data-testid="guide-search" placeholder={i ? 'جستجو در راهنما…' : 'Search the guide…'} value={q} onChange={(e) => setQ(e.target.value)} />
          {GUIDE.map((s) => (
            <button key={s.id} type="button" data-testid={`guide-${s.id}`} className={`guide-item${!hits && cur === s.id ? ' active' : ''}${hits && !hits.includes(s) ? ' dim' : ''}`} onClick={() => { setQ(''); setCur(s.id); }}>{s.title[i]}</button>
          ))}
        </nav>
        <article className="guide-body" dir={i ? 'rtl' : 'ltr'}>
          {hits && <p className="hint" data-testid="guide-count">{i ? `${hits.length} بخش یافت شد` : `${hits.length} section(s) found`}</p>}
          {list.map((s) => (
            <section key={s.id}>
              <h3>{s.title[i]}</h3>
              {s.blocks.map((b, k) => <Block key={k} b={b} i={i} />)}
            </section>
          ))}
          {list.length === 0 && <p className="hint">{i ? 'چیزی پیدا نشد.' : 'Nothing found.'}</p>}
        </article>
      </div>
    </Modal>
  );
}
