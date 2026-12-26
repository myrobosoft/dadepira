import { useEffect } from 'react';
import { keyOf } from './core/keys';
import { ErrorBoundary } from './components/ErrorScreen';
import { PanelToggle, usePanelClasses } from './components/PanelToggle';
import { PageTip } from './components/PageTip';
import { ConfirmDialog, DropZone, Sidebar, Toasts, Topbar } from './components/Shell';
import { Ribbon, RibbonProvider } from './components/AppRibbon';
import { PrintDeck } from './components/PrintDeck';
import { PrintForms } from './components/PrintForms';
import { PasswordModal } from './components/PasswordModal';
import { ImportModal } from './components/ImportModal';
import { quickSave } from './components/projectIO';
import { DashboardView } from './views/DashboardView';
import { ReportView } from './views/ReportView';
import { FormView } from './views/FormView';
import { SheetView } from './views/SheetView';
import { SurveyView } from './views/SurveyView';
import { AnalysisView } from './views/AnalysisView';
import { DecisionView } from './views/DecisionView';
import { AppView } from './views/AppView';
import { PresentationView } from './views/PresentationView';
import { DataView } from './views/DataView';
import { QueryView } from './views/QueryView';
import { RelationsView } from './views/RelationsView';
import { KioskRunner } from './components/KioskRunner';
import { KioskLogin } from './components/KioskLogin';
import { readEmbeddedStart } from './core/standalone';
import { getState, subscribe, useStore } from './store/store';
import { republishSurveys } from './store/actions';

const BOOT_KIOSK = (() => {
  const o = readEmbeddedStart();
  return !!o?.kiosk && (!!o.lock || location.hash !== '#full');
})();

export function App() {
  const pc = usePanelClasses(['nav']);
  const langNav = useStore((s) => s.lang);
  const view = useStore((s) => s.view);
  const hydrated = useStore((s) => s.hydrated);
  const kiosk = useStore((s) => s.kiosk);
  const prompt = useStore((s) => s.passwordPrompt);
  const loginText = prompt?.mode === 'decrypt' && prompt.login && !kiosk ? prompt.text : null;
  // a kiosk file must not flash the workspace while its data is still loading
  const booting = !hydrated && !!BOOT_KIOSK;

  // Published survey tables with automatic updates follow the responses and rules.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = subscribe(() => {
      if (!getState().surveys.some((x) => x.published?.auto)) return;
      clearTimeout(timer);
      timer = setTimeout(republishSurveys, 500);
    });
    return () => { off(); clearTimeout(timer); };
  }, []);

  // Ctrl/Cmd+S saves the project file instead of the browser's "save page" dialog.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && keyOf(e) === 's') {
        e.preventDefault();
        quickSave();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  return (
    <DropZone>
      {loginText ? <KioskLogin text={loginText} /> : booting ? <div className="kiosk" aria-busy="true" /> : kiosk ? <KioskRunner /> : (
      <div className={`app ${pc}`}>
        <PanelToggle id="nav" side="start" label={langNav === 'fa' ? 'جمع/باز کردن منوی کناری' : 'Toggle sidebar'} />
        <Sidebar />
        <RibbonProvider>
        <div className="main">
          <Topbar />
          <Ribbon />
          <PageTip />
          <main className="content">
            {/* keyed by view: going to another page leaves the error behind */}
            <ErrorBoundary key={view}>
            {hydrated && (view === 'data' ? <DataView /> : view === 'relations' ? <RelationsView /> : view === 'dashboard' ? <DashboardView /> : view === 'present' ? <PresentationView /> : view === 'report' ? <ReportView /> : view === 'forms' ? <FormView /> : view === 'apps' ? <AppView /> : view === 'sheets' ? <SheetView /> : view === 'surveys' ? <SurveyView /> : view === 'analysis' ? <AnalysisView /> : view === 'decision' ? <DecisionView /> : <QueryView />)}
            </ErrorBoundary>
          </main>
        </div>
        </RibbonProvider>
      </div>
      )}
      <ImportModal />
      <ConfirmDialog />
      <PasswordModal />
      <PrintDeck />
      <PrintForms />
      <Toasts />
    </DropZone>
  );
}
