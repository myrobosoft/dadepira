import { useMemo, useState } from 'react';
import { Modal } from '../components/ui';
import { TEMPLATES, templatePage } from '../core/appTemplates';
import type { RelationLink, TemplateKind } from '../core/appTemplates';
import type { AppMode, AppSource } from '../core/types';
import { addApp } from '../store/actions';
import { useStore } from '../store/store';
import { useSx } from '../components/sheet/sxText';
import { useT } from '../i18n';
import { emptyApp } from '../core/appBuilder';
import { pickableTables } from '../core/surveyIo';
import { useAppData } from './useAppData';

/** Choose a template, the mode and the main data; related tables (from project relations) are added for master-detail. */
export function NewAppDialog({ initialMode, onClose, onCreated }: { initialMode: AppMode; onClose: () => void; onCreated: () => void }) {
  const s = useSx();
  const t = useT();
  const lang = useStore((x) => x.lang);
  const allTables = useStore((x) => x.tables);
  const surveys = useStore((x) => x.surveys);
  const tables = useMemo(() => pickableTables(allTables, surveys), [allTables, surveys]);
  const queries = useStore((x) => x.queries);
  const relations = useStore((x) => x.relations);
  const apps = useStore((x) => x.apps);
  const [kind, setKind] = useState<TemplateKind>('browser');
  const [mode, setMode] = useState<AppMode>(initialMode);
  const opts = useMemo(() => [
    ...tables.map((x) => ({ v: `table:${x.name}`, kind: 'table' as const, ref: x.name, name: x.name })),
    ...queries.map((q) => ({ v: `query:${q.id}`, kind: 'query' as const, ref: q.id, name: q.name })),
  ], [tables, queries]);
  const [main, setMain] = useState(opts[0]?.v ?? '');
  const info = TEMPLATES.find((x) => x.kind === kind)!;
  const eff: AppMode = info.live ? 'live' : mode;

  const { sources, links } = useMemo(() => {
    const o = opts.find((x) => x.v === main);
    const srcs: AppSource[] = o ? [{ id: 's1', name: o.name, kind: o.kind, ref: o.ref }] : [];
    const lk: RelationLink[] = [];
    if (o && o.kind === 'table' && kind === 'master') {
      for (const r of relations.filter((x) => x.toTable === o.ref && x.fromTable !== o.ref)) {
        if (!tables.some((x) => x.name === r.fromTable)) continue;
        const id = `s${srcs.length + 1}`;
        srcs.push({ id, name: r.fromTable, kind: 'table', ref: r.fromTable });
        lk.push({ childId: id, childCol: r.fromColumn, masterId: 's1', masterCol: r.toColumn });
        if (srcs.length >= 3) break;
      }
    }
    return { sources: srcs, links: lk };
  }, [opts, main, kind, relations, tables]);
  const data = useAppData(sources);
  const needMain = info.needsData && sources.length === 0;
  const waiting = info.needsData && sources.length > 0 && !data.s1;

  const create = () => {
    const name = t('app.defaultName', { n: apps.length + 1 });
    const app = emptyApp(`app_${Date.now().toString(36)}`, name, lang, eff, sources[0]);
    app.sources = sources;
    app.page = templatePage({ kind, lang, title: name, mode: eff, sources, data, links });
    addApp(app);
    onCreated();
  };

  return (
    <Modal title={s('New app', 'اپ جدید')} onClose={onClose} wide footer={
      <>
        <button className="btn" onClick={onClose}>{t('common.cancel')}</button>
        <button className="btn primary" data-testid="na-create" disabled={needMain || waiting} onClick={create}>{s('Create app', 'ساخت اپ')}</button>
      </>
    }>
      <div className="label">{s('Template', 'قالب')}</div>
      <div className="tpl-grid">
        {TEMPLATES.map((x) => (
          <button key={x.kind} className={`tpl-card${kind === x.kind ? ' on' : ''}`} data-testid={`na-tpl-${x.kind}`} onClick={() => setKind(x.kind)}>
            <span className="tg">{x.glyph}</span>
            <b>{s(x.en[0], x.fa[0])}</b>
            <span>{s(x.en[1], x.fa[1])}</span>
          </button>
        ))}
      </div>
      {info.needsData && (
        <div className="ins-field" style={{ marginTop: 12 }}>
          <span className="label">{s('Main data', 'دادهٔ اصلی')}</span>
          <select className="select" data-testid="na-source" value={main} onChange={(e) => setMain(e.target.value)}>
            {opts.length === 0 && <option value="">{s('No tables or queries yet', 'هنوز جدول یا کوئری‌ای نیست')}</option>}
            {opts.map((o) => <option key={o.v} value={o.v}>{(o.kind === 'table' ? '▦ ' : '⌘ ') + o.name}</option>)}
          </select>
          {kind === 'master' && links.length > 0 && <p className="ab-hint">{s('Related tables found from relations: ', 'جدول‌های مرتبط (از روابط): ')}{sources.slice(1).map((x) => x.name).join('، ')}</p>}
          {kind === 'master' && links.length === 0 && <p className="ab-hint">{s('Tip: define a relation pointing at this table to show related rows next to each record.', 'نکته: اگر رابطه‌ای به این جدول تعریف کنید، ردیف‌های مرتبط کنار هر رکورد نمایش داده می‌شود.')}</p>}
        </div>
      )}
      <div className="ins-field" style={{ marginTop: 12 }}>
        <span className="label">{s('App type', 'نوع اپ')}</span>
        <div className="seg" role="radiogroup">
          <button role="radio" aria-checked={eff === 'static'} disabled={!!info.live} className={eff === 'static' ? 'active' : ''} data-testid="na-static" onClick={() => setMode('static')}>{s('Offline file', 'فایل آفلاین')}</button>
          <button role="radio" aria-checked={eff === 'live'} className={eff === 'live' ? 'active' : ''} data-testid="na-live" onClick={() => setMode('live')}>{s('Live', 'زنده')}</button>
        </div>
        {info.live && <p className="ab-hint">{s('Data entry needs a live app (it writes into your tables).', 'ثبت داده به اپ زنده نیاز دارد (مستقیم در جدول‌ها می‌نویسد).')}</p>}
      </div>
    </Modal>
  );
}
