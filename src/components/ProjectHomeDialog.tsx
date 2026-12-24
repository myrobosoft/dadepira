import { useMemo } from 'react';
import { homeGroups } from '../core/home';
import type { HomeKind } from '../core/home';
import { selectTable, setActiveApp, setActiveDashboard, setActiveDecision, setActiveForm, setActivePresentation, setActiveQuery, setActiveReport, setActiveSheet, setActiveSurvey, setView } from '../store/actions';
import { useStore } from '../store/store';
import { useFmt } from '../i18n';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';

const OPEN: Record<HomeKind, (id: string) => void> = {
  table: selectTable, sheet: setActiveSheet, query: setActiveQuery, form: setActiveForm, app: setActiveApp, dashboard: setActiveDashboard,
  report: setActiveReport, present: setActivePresentation, survey: setActiveSurvey, decision: setActiveDecision,
};

/** The project's start page: everything in it in one place; a click opens that item on its own page. */
export function ProjectHomeDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const lang = useStore((x) => x.lang);
  const name = useStore((x) => x.projectName);
  const tables = useStore((x) => x.tables);
  const sheets = useStore((x) => x.sheets);
  const queries = useStore((x) => x.queries);
  const forms = useStore((x) => x.forms);
  const apps = useStore((x) => x.apps);
  const dashboards = useStore((x) => x.dashboards);
  const reports = useStore((x) => x.reports);
  const presentations = useStore((x) => x.presentations);
  const surveys = useStore((x) => x.surveys);
  const decisions = useStore((x) => x.decisions);
  const groups = useMemo(() => homeGroups({ tables, sheets, queries, forms, apps, dashboards, reports, presentations, surveys, decisions }), [tables, sheets, queries, forms, apps, dashboards, reports, presentations, surveys, decisions]);
  const go = (kind: HomeKind, view: Parameters<typeof setView>[0], id: string) => { OPEN[kind](id); setView(view); onClose(); };
  return (
    <Modal title={`${s('Project home', 'صفحهٔ اصلی پروژه')}${name ? ` — ${name}` : ''}`} onClose={onClose}>
      <div data-testid="home">
        {groups.length === 0 ? (
          <p className="hint" data-testid="home-empty">{s('The project is empty. Import a file or start a table, and it will appear here.', 'پروژه خالی است. یک فایل را وارد کنید یا جدولی بسازید تا اینجا دیده شود.')}</p>
        ) : (
          <>
            <p className="hint">{s('Everything in this project. Click one to open it.', 'همهٔ چیزهای این پروژه. روی هر کدام بزنید تا باز شود.')}</p>
            {groups.map((g) => (
              <section key={g.kind} data-testid={`home-group-${g.kind}`} style={{ marginBottom: 12 }}>
                <div className="label">{lang === 'fa' ? g.fa : g.en} · {fmt(g.items.length)}</div>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {g.items.map((it) => (
                    <button key={it.id} className="btn" data-testid="home-item" data-kind={g.kind} onClick={() => go(g.kind, g.view, it.id)}>
                      <span dir="auto">{it.name}</span>
                      {it.note && <span className="hint" style={{ marginInlineStart: 6 }}>{fmt(it.note.n)} {lang === 'fa' ? it.note.fa : it.note.en}</span>}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </div>
    </Modal>
  );
}
