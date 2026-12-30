import { ProjectHealthDialog } from './ProjectHealthDialog';
import { ProjectHomeDialog } from './ProjectHomeDialog';
import { ShareDialog } from './sheet/shareDialog';
import { undoData } from '../store/undo';
import { isTauri, isAndroidApp } from '../core/tauri';
import { onlineOn, setOnline } from '../core/online';
import { csvSafe, setCsvSafe } from '../core/exporters';
import { AiSettings } from './AiSettings';
import { APP_VERSION, type UpdateResult } from '../core/version';
import { autoUpdateEnabled, runUpdateCheck, setAutoUpdate, reloadForUpdate, updateConfigured } from '../store/updates';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ThemeId } from '../core/types';
import { THEMES } from '../core/types';
import { useFmt, useT } from '../i18n';
import type { Key } from '../i18n';
import { closeConfirm, dismissToast, openPasswordPrompt, setLang, setProjectName, setSimple, setTheme, setView } from '../store/actions';
import type { View } from '../store/store';
import { setState, useStore } from '../store/store';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { GuideDialog, openGuide } from './GuideDialog';
import { SqlExportDialog } from './SqlExportDialog';
import { canSaveStandalone } from '../core/standalone';
import { PrivacyDialog } from './PrivacyDialog';
import { BackupReminder } from './BackupReminder';
import { VersionsDialog } from './VersionsDialog';
import { AccessDialog } from './AccessDialog';
import { MergeDialog } from './MergeDialog';
import { importFiles, openProjectText, quickSave, saveProjectFile, saveStandaloneHtml, startNewProject } from './projectIO';
import { Modal, useClickOutside } from './ui';
import { FunctionsDialog } from './FunctionsDialog';
import { MacroDialog } from './MacroDialog';
import { StandaloneDialog } from './StandaloneDialog';
import { LightCopyDialog } from './LightCopyDialog';
import { RibbonBtn, RibbonGroup, RibbonTab } from './AppRibbon';
import { BehindPlanDialog } from './BehindPlanDialog';
import { MonthlyReportDialog } from './MonthlyReportDialog';
import { monthlyMonths } from '../core/monthlyReport';
import { behindPlan, hasBehindTables } from '../core/behindPlan';
import { inMenu } from '../core/simpleMode';
import { useSx } from './sheet/sxText';

const THEME_SWATCH: Record<ThemeId, [string, string]> = {
  light: ['#ffffff', '#4f46e5'],
  sand: ['#fffaf0', '#b4540a'],
  dark: ['#161922', '#8b95ff'],
  midnight: ['#0f1b31', '#38bdf8'],
  forest: ['#12201a', '#34d399'],
};

function UpdateBox() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<UpdateResult | null>(null);
  const [auto, setAuto] = useState(autoUpdateEnabled());
  if (isAndroidApp()) return <p className="update-privacy" data-testid="update-android">{t('update.android')}</p>;
  if (!updateConfigured()) return null;
  const run = () => {
    setBusy(true);
    void runUpdateCheck().then((r) => { setRes(r); setBusy(false); });
  };
  return (
    <div className="update-box" data-testid="update-box">
      <button type="button" className="btn" data-testid="update-check" disabled={busy} onClick={run}>{busy ? t('update.checking') : t('update.check')}</button>
      {res && (
        <p className={`update-msg ${res.state}`} data-testid="update-result" role="status">
          {res.state === 'current' && t('update.current', { v: res.latest })}
          {res.state === 'new' && <>{t('update.new', { v: res.latest })} <a href={res.url} target="_blank" rel="noopener noreferrer">{t('update.download')}</a>{isTauri() && <> <code dir="ltr" className="update-url">{res.url}</code></>}</>}
          {res.state === 'none' && t('update.none')}
          {res.state === 'error' && t('update.error', { msg: res.message })}
          {res.state === 'unconfigured' && t('update.unconfigured')}
        </p>
      )}
      <label className="update-auto"><input type="checkbox" data-testid="update-auto" checked={auto} onChange={(e) => { setAuto(e.target.checked); setAutoUpdate(e.target.checked); }} /> {t('update.auto')}</label>
      <p className="update-privacy">{t('update.privacy')}</p>
    </div>
  );
}

function AboutDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [net, setNet] = useState(onlineOn());
  const [csvOn, setCsvOn] = useState(csvSafe());
  const simple = useStore((s) => s.simple);
  return (
    <Modal title={t('about.title')} narrow onClose={onClose} footer={<button className="btn" onClick={onClose}>{t('about.close')}</button>}>
      <div className="about" data-testid="about">
        <p>{t('about.desc')}</p>
        <label className="about-net" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '8px 0' }}>
          <input type="checkbox" data-testid="about-simple" checked={simple} onChange={(e) => setSimple(e.target.checked)} />
          <span><b>{t('about.simple')}</b><br /><span className="hint">{t('about.simpleHint')}</span></span>
        </label>
        <label className="about-net" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '8px 0' }}>
          <input type="checkbox" data-testid="about-online" checked={net} onChange={(e) => { setNet(e.target.checked); setOnline(e.target.checked); }} />
          <span><b>{t('about.online')}</b><br /><span className="hint">{t('about.onlineHint')}</span></span>
        </label>
        <label className="about-net" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '8px 0' }}>
          <input type="checkbox" data-testid="about-csvsafe" checked={csvOn} onChange={(e) => { setCsvOn(e.target.checked); setCsvSafe(e.target.checked); }} />
          <span><b>{t('about.csvSafe')}</b><br /><span className="hint">{t('about.csvSafeHint')}</span></span>
        </label>
        <AiSettings />
        <dl>
          <dt>{t('about.version')}</dt>
          <dd dir="ltr" data-testid="about-version">{APP_VERSION}</dd>
          <dt>{t('about.makers')}</dt>
          <dd dir="ltr">Hamid Haseli</dd>
          <dt>{t('about.contact')}</dt>
          <dd dir="ltr"><a href="mailto:Myrobosoft@gmail.com">Myrobosoft@gmail.com</a></dd>
          <dt>{t('about.github')}</dt>
          <dd dir="ltr"><a href="https://github.com/myrobosoft/dadepira" target="_blank" rel="noopener noreferrer" data-testid="about-github">github.com/myrobosoft/dadepira</a></dd>
        </dl>
        <UpdateBox />
        <details className="about-notices" data-testid="about-notices">
          <summary>{t('about.notices')}</summary>
          <pre dir="ltr">{__THIRD_PARTY__}</pre>
        </details>
      </div>
    </Modal>
  );
}

export function Sidebar() {
  const t = useT();
  const fmt = useFmt();
  const view = useStore((s) => s.view);
  const simple = useStore((s) => s.simple);
  const lightViews = useStore((s) => s.lightViews);
  const [about, setAbout] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [guide, setGuide] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const h = (e: Event) => setGuide((e as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('dd-guide', h);
    return () => window.removeEventListener('dd-guide', h);
  }, []);
  const nTables = useStore((s) => s.tables.length);
  const nRel = useStore((s) => s.relations.length);
  const nQueries = useStore((s) => s.queries.length);
  const nDash = useStore((s) => s.dashboards.length);
  const nPres = useStore((s) => s.presentations.length);
  const nReports = useStore((s) => s.reports.length);
  const nForms = useStore((s) => s.forms.length);
  const nApps = useStore((s) => s.apps.length);
  const nSurveys = useStore((s) => s.surveys.length);
  const nDecisions = useStore((s) => s.decisions.length);
  const nSheets = useStore((s) => s.sheets.length);

  const item = (v: View, icon: IconName, label: Key, count: number) => inMenu(v, simple, view, lightViews) && (
    <button className={`nav-item${view === v ? ' active' : ''}`} onClick={() => setView(v)} aria-current={view === v ? 'page' : undefined}>
      <Icon name={icon} />
      <span>{t(label)}</span>
      {count > 0 && <span className="count">{fmt(count)}</span>}
    </button>
  );

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">
          <span>
            <i style={{ width: '100%' }} />
            <i style={{ width: '70%' }} />
            <i style={{ width: '85%' }} />
          </span>
        </div>
        <span className="brand-name">DadePira</span>
      </div>

      <nav aria-label={t('nav.workspace')} style={{ display: 'contents' }}>
      <div className="nav-label">{t('nav.workspace')}</div>
      {item('data', 'database', 'nav.data', nTables)}
      {item('sheets', 'sheet', 'nav.sheets', nSheets)}
      {item('relations', 'relations', 'nav.relations', nRel)}
      {item('query', 'query', 'nav.query', nQueries)}

      {item('dashboard', 'dashboard', 'nav.dashboards', nDash)}

      {item('present', 'present', 'nav.present', nPres)}
      {item('report', 'file', 'nav.reports', nReports)}
      {item('forms', 'form', 'nav.forms', nForms)}
      {item('surveys', 'chartBar', 'nav.surveys', nSurveys)}
      {item('analysis', 'flask', 'nav.analysis', 0)}
      {item('decision', 'kpi', 'nav.decision', nDecisions)}
      {item('apps', 'app', 'nav.apps', nApps)}
      </nav>

      <div className="sidebar-foot">
        {t('sidebar.foot')}
        {(simple || lightViews) && <button type="button" className="about-link" data-testid="simple-off" title={t('simple.showAll')} aria-label={t('simple.showAll')} onClick={() => { setSimple(false); setState({ lightViews: null }); }}>{t('simple.showAll')}</button>}
        <button type="button" className="about-link" data-testid="guide-open" title={t('guide.link')} onClick={() => openGuide()}>{t('guide.link')}</button>
        <button type="button" className="about-link" data-testid="privacy-open" title={t('privacy.link')} onClick={() => setPrivacy(true)}>{t('privacy.link')}</button>
        <button type="button" className="about-link" data-testid="about-open" title={t('about.link')} onClick={() => setAbout(true)}>{t('about.link')}</button>
      </div>
      {privacy && <PrivacyDialog onClose={() => setPrivacy(false)} />}
      {about && <AboutDialog onClose={() => setAbout(false)} />}
      {guide !== undefined && <GuideDialog start={guide} onClose={() => setGuide(undefined)} />}
    </aside>
  );
}

export function Topbar() {
  const t = useT();
  const sx = useSx();
  const name = useStore((s) => s.projectName);
  const status = useStore((s) => s.saveStatus);
  const autoOn = useStore((s) => s.autosaveOn);
  const lang = useStore((s) => s.lang);
  const fileRef = useRef<HTMLInputElement>(null);
  const [fnOpen, setFnOpen] = useState(false);
  const [mcOpen, setMcOpen] = useState(false);
  const [mgOpen, setMgOpen] = useState(false);
  const [shOpen, setShOpen] = useState(false);
  const [acOpen, setAcOpen] = useState(false);
  const [hcOpen, setHcOpen] = useState(false);
  const [hmOpen, setHmOpen] = useState(false);
  const [bhOpen, setBhOpen] = useState(false);
  const [mrOpen, setMrOpen] = useState(false);
  const allTables = useStore((s) => s.tables);
  const behind = useMemo(() => (hasBehindTables(allTables) ? behindPlan(allTables) : null), [allTables]);
  const hasMonthly = useMemo(() => monthlyMonths(allTables).months.length > 0, [allTables]);
  const [sqlOpen, setSqlOpen] = useState(false);
  const [verOpen, setVerOpen] = useState(false);
  const [saOpen, setSaOpen] = useState(false);
  const [lcOpen, setLcOpen] = useState(false);
  const accessLevel = useStore((s) => s.accessLevel);
  const hasAccess = useStore((s) => !!s.accessConfig);
  const nFns = useStore((s) => s.functions.filter((f) => !f.kind || f.kind === 'fn').length);
  const nMacros = useStore((s) => s.functions.filter((f) => f.kind === 'macro').length);
  const standalone = canSaveStandalone();
  const noHtml = standalone ? undefined : t('standalone.unavailable');

  const onOpen = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    openProjectText(await f.text());
    if (fileRef.current) fileRef.current.value = '';
  };
  const levelLabel = accessLevel === 'viewer' ? sx('Read-only', 'فقط‌خواندنی') : accessLevel === 'entry' ? sx('Data entry', 'ورود داده') : sx('Admin', 'مدیر');

  return (
    <>
      <header className="topbar">
        <input
          className="project-name"
          dir="auto"
          value={name}
          placeholder={t('project.untitled')}
          onChange={(e) => setProjectName(e.target.value)}
          aria-label={t('project.name')}
        />
        <FileSquare />
        <span className={`save-pill ${autoOn ? status : 'idle off'}`} role="status" title={autoOn ? t(`save.${status}`) : t('save.off')}>
          {autoOn ? t(`save.${status}`) : t('save.off')}
        </span>
        <span className="spacer" />
        <div className="seg" role="group" aria-label={t('lang.label')}>
          <button className={lang === 'fa' ? 'active' : ''} onClick={() => setLang('fa')}>
            فارسی
          </button>
          <button className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>
            English
          </button>
        </div>
        <ThemeMenu />
        <BackupReminder />
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => onOpen(e.target.files)} />
      </header>

      <RibbonTab id="file" label={sx('Project', 'پروژه')} order={100}>
        <RibbonGroup label={sx('Project', 'پروژه')}>
          <RibbonBtn icon="plus" label={t('project.new')} data-testid="project-new" onClick={() => startNewProject(false)} />
          <RibbonBtn icon="folder" label={t('project.open')} data-testid="project-open" onClick={() => fileRef.current?.click()} />
          <RibbonBtn icon="x" label={sx('Close', 'بستن')} title={t('project.close')} data-testid="project-close" onClick={() => startNewProject(true)} />
          <RibbonBtn icon="folder" label={sx('Project home', 'صفحهٔ اصلی')} title={sx('Everything in this project in one list; click to open', 'همهٔ چیزهای این پروژه در یک فهرست؛ برای باز کردن کلیک کنید')} data-testid="home-open" onClick={() => setHmOpen(true)} />
          <RibbonBtn icon="globe" label={sx('Share', 'همکاری')} title={sx('Several people work on this project through a shared folder', 'چند نفر از طریق یک پوشهٔ مشترک روی این پروژه کار کنند')} data-testid="share-open" disabled={accessLevel !== 'admin'} onClick={() => setShOpen(true)} />
        </RibbonGroup>
        <RibbonGroup label={sx('Save a file', 'ذخیرهٔ فایل')}>
          <RibbonBtn icon="save" label={t('project.save')} data-testid="save-project" className="primary" onClick={() => void saveProjectFile()} />
          <RibbonBtn icon="save" small label={sx('Save as…', 'ذخیره با نام…')} title={t('save.json')} data-testid="save-json" onClick={() => void saveProjectFile(true)} />
          <RibbonBtn icon="lock" small label={sx('With password', 'با رمز')} title={t('save.jsonEnc')} data-testid="save-encrypted" onClick={() => openPasswordPrompt({ mode: 'encrypt', as: 'json' })} />
        </RibbonGroup>
        <RibbonGroup label={sx('Single file (web page)', 'فایل یکتا (صفحهٔ وب)')}>
          <RibbonBtn icon="globe" small label={sx('Web page', 'صفحهٔ وب')} data-testid="save-html" disabled={!standalone} title={noHtml ?? t('save.html')} onClick={() => void saveStandaloneHtml(undefined, undefined, true)} />
          <RibbonBtn icon="lock" small label={sx('With password', 'با رمز')} data-testid="save-html-encrypted" disabled={!standalone} title={noHtml ?? t('save.htmlEnc')} onClick={() => openPasswordPrompt({ mode: 'encrypt', as: 'html' })} />
          <RibbonBtn icon="globe" small label={sx('Light copy', 'نسخهٔ سبک')} data-testid="save-html-light" disabled={!standalone} title={noHtml ?? sx('A second, smaller file with only the parts you choose; this one stays as it is', 'یک فایل دوم و کم‌حجم‌تر فقط با بخش‌های دلخواه؛ همین فایل دست نمی‌خورد')} onClick={() => setLcOpen(true)} />
          <RibbonBtn icon="globe" small label={sx('Start options', 'گزینه‌های شروع')} data-testid="save-html-opts" disabled={!standalone} title={noHtml ?? t('save.htmlOpts')} onClick={() => setSaOpen(true)} />
        </RibbonGroup>
        <RibbonGroup label={sx('More', 'بیشتر')}>
          <RibbonBtn icon="clock" label={sx('Versions', 'نسخه‌ها')} data-testid="project-versions" title={sx('Project versions…', 'نسخه‌های پروژه…')} onClick={() => setVerOpen(true)} />
          <RibbonBtn icon="table" label="SQL" title={t('sql.menu')} data-testid="save-sql" onClick={() => setSqlOpen(true)} />
          <RibbonBtn icon="folder" label={sx('Merge', 'ادغام')} data-testid="merge-open" title={sx('Merge another project file', 'ادغام یک فایل پروژهٔ دیگر')} onClick={() => setMgOpen(true)} />
        </RibbonGroup>
      </RibbonTab>

      <RibbonTab id="tools" label={sx('Tools', 'ابزارها')} order={110}>
        <RibbonGroup label={sx('Check', 'بررسی')}>
          {behind && (
            <RibbonBtn icon="alert" label={sx('Behind plan', 'عقب‌مانده‌ها')} data-testid="behind-open" title={sx('What is late or off track: plan items, project tasks, key results, budget months', 'چه چیزی عقب است: قلم‌های برنامه، کارهای پروژه، نتایج کلیدی، ماه‌های بودجه')} onClick={() => setBhOpen(true)}>
              {behind.length > 0 && <span className="badge" data-testid="behind-count" data-red={behind.filter((x) => x.level === 'red').length}>{behind.length}</span>}
            </RibbonBtn>
          )}
          {hasMonthly && <RibbonBtn icon="file" label={sx('Monthly report', 'گزارش ماهانه')} data-testid="monthly-open" title={sx('A ready-to-print report of one month: plan, budget, income', 'گزارش آمادهٔ چاپ یک ماه: برنامه، بودجه، درآمد')} onClick={() => setMrOpen(true)} />}
          <RibbonBtn icon="check" label={sx('Check project', 'بررسی پروژه')} data-testid="health-open" title={sx('Check the whole project: formulas, tables, relations, queries', 'بررسی همهٔ پروژه: فرمول‌ها، جدول‌ها، رابطه‌ها، پرسمان‌ها')} onClick={() => setHcOpen(true)} />
        </RibbonGroup>
        <RibbonGroup label={sx('Extend', 'گسترش')}>
          <RibbonBtn glyph="ƒ" label={`${sx('Functions', 'توابع')}${nFns > 0 ? ` ${nFns}` : ''}`} data-testid="fn-open" title={sx('Custom functions (JavaScript)', 'توابع سفارشی (جاوااسکریپت)')} onClick={() => setFnOpen(true)} />
          <RibbonBtn icon="play" label={`${sx('Macros', 'ماکرو')}${nMacros > 0 ? ` ${nMacros}` : ''}`} data-testid="mc-open" title={sx('Macros and shared library', 'ماکروها و کتابخانهٔ مشترک')} onClick={() => setMcOpen(true)} />
        </RibbonGroup>
        <RibbonGroup label={sx('Protect', 'محافظت')}>
          <RibbonBtn icon="lock" label={hasAccess ? levelLabel : sx('Access', 'دسترسی')} data-testid="access-open" data-level={accessLevel} title={sx('Access level and lock', 'سطح دسترسی و قفل')} onClick={() => setAcOpen(true)} />
        </RibbonGroup>
      </RibbonTab>

      {fnOpen && <FunctionsDialog onClose={() => setFnOpen(false)} />}
      {hcOpen && <ProjectHealthDialog onClose={() => setHcOpen(false)} />}
      {hmOpen && <ProjectHomeDialog onClose={() => setHmOpen(false)} />}
      {shOpen && <ShareDialog onClose={() => setShOpen(false)} />}
      {bhOpen && <BehindPlanDialog onClose={() => setBhOpen(false)} />}
      {mrOpen && <MonthlyReportDialog onClose={() => setMrOpen(false)} />}
      {acOpen && <AccessDialog onClose={() => setAcOpen(false)} />}
      {mgOpen && <MergeDialog onClose={() => setMgOpen(false)} />}
      {mcOpen && <MacroDialog onClose={() => setMcOpen(false)} />}
      {verOpen && <VersionsDialog onClose={() => setVerOpen(false)} />}
      {sqlOpen && <SqlExportDialog onClose={() => setSqlOpen(false)} />}
      {saOpen && <StandaloneDialog onClose={() => setSaOpen(false)} />}
      {lcOpen && <LightCopyDialog onClose={() => setLcOpen(false)} />}
    </>
  );
}

/** Yellow while there are changes that are not in a saved file, green after saving; click to save (overwrites the same file). */
function FileSquare() {
  const t = useT();
  const dirty = useStore((s) => s.fileDirty);
  const file = useStore((s) => s.fileName);
  const label = dirty ? t('file.dirty') : file ? t('file.cleanNamed', { file }) : t('file.clean');
  return (
    <button type="button" className={`file-square ${dirty ? 'dirty' : 'clean'}`} onClick={quickSave} title={label} aria-label={label} data-testid="file-square" data-state={dirty ? 'dirty' : 'clean'} />
  );
}

function ThemeMenu() {
  const t = useT();
  const theme = useStore((s) => s.theme);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useClickOutside<HTMLDivElement>(close, open);
  return (
    <div className="menu-wrap" ref={ref}>
      <button className="btn" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <Icon name="palette" size={16} />
        <span className="tb-label">{t('theme.label')}</span>
      </button>
      {open && (
        <div className="menu" role="menu">
          {THEMES.map((id) => (
            <button
              key={id}
              role="menuitemradio"
              aria-checked={theme === id}
              className={`menu-item${theme === id ? ' active' : ''}`}
              onClick={() => {
                setTheme(id);
                close();
              }}
            >
              <span className="swatch" style={{ background: `linear-gradient(135deg, ${THEME_SWATCH[id][0]} 50%, ${THEME_SWATCH[id][1]} 50%)` }} />
              {t(`theme.${id}`)}
              {theme === id && <Icon name="check" size={15} className="grow-end" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const progress = useStore((s) => s.progress);
  const lang = useStore((s) => s.lang);
  return (
    <div className="toasts" aria-live="polite">
      {progress && (
        <div className="toast progress" role="progressbar" aria-valuenow={Math.round(progress.pct * 100)} aria-valuemin={0} aria-valuemax={100} data-testid="progress">
          <span dir="auto">{lang === 'fa' ? 'در حال پردازش' : 'Processing'}: {progress.label} — {Math.round(progress.pct * 100)}%</span>
          <div className="pbar"><div style={{ width: `${Math.round(progress.pct * 100)}%` }} /></div>
        </div>
      )}
      {toasts.map((x) => (
        <div key={x.id} className={`toast ${x.kind}`} onClick={() => dismissToast(x.id)}>
          <span dir="auto">{x.text}</span>
          {x.undo && <button className="toast-undo" data-testid="toast-undo" onClick={(e) => { e.stopPropagation(); undoData(); dismissToast(x.id); }}>{lang === 'fa' ? 'برگردان' : 'Undo'}</button>}
          {x.reload && <button className="toast-undo" data-testid="toast-reload" onClick={(e) => { e.stopPropagation(); reloadForUpdate(lang === 'fa'); }}>{lang === 'fa' ? 'بارگذاری دوباره' : 'Reload'}</button>}
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog() {
  const t = useT();
  const req = useStore((s) => s.confirm);
  if (!req) return null;
  return (
    <Modal
      title={req.title}
      narrow
      onClose={closeConfirm}
      footer={
        <>
          <button className="btn" onClick={closeConfirm}>
            {t('common.cancel')}
          </button>
          <button className={`btn ${req.danger ? 'danger solid' : 'primary'}`} onClick={() => { closeConfirm(); req.onConfirm(); }} autoFocus>
            {req.confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ margin: 0, lineHeight: 1.7 }}>{req.message}</p>
    </Modal>
  );
}

/** Full-window drop target: dropping CSV/JSON/project files anywhere imports them. */
export function DropZone({ children }: { children: ReactNode }) {
  const t = useT();
  const [over, setOver] = useState(false);

  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setOver(false);
    };
    const overH = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      void importFiles(Array.from(e.dataTransfer?.files ?? []));
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', overH);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', overH);
      window.removeEventListener('drop', drop);
    };
  }, []);

  return (
    <>
      {children}
      {over && (
        <div className="drop-overlay">
          <div>
            <Icon name="upload" size={40} />
            <div>{t('drop.title')}</div>
            <div style={{ fontSize: 14, fontWeight: 500, opacity: 0.8, marginTop: 4 }}>{t('drop.sub')}</div>
          </div>
        </div>
      )}
    </>
  );
}
