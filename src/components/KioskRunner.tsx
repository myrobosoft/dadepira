import { useEffect } from 'react';
import { HOME } from '../core/appPage';
import type { AppSource } from '../core/types';
import { useAppData } from '../views/useAppData';
import { AppFrame } from './appdesigner/AppFrame';
import { DashboardView } from '../views/DashboardView';
import { FormView } from '../views/FormView';
import { exitKiosk } from '../store/actions';
import { useStore } from '../store/store';
import { useSx } from './sheet/sxText';

const NONE: AppSource[] = [];

function KioskApp() {
  const apps = useStore((x) => x.apps);
  const id = useStore((x) => x.activeAppId);
  const forms = useStore((x) => x.forms);
  const lang = useStore((x) => x.lang);
  const app = apps.find((a) => a.id === id) ?? apps[0] ?? null;
  const data = useAppData(app?.sources ?? NONE);
  if (!app) return null;
  return (
    <AppFrame
      input={{ app, data, forms, edit: false, live: app.mode === 'live', curPage: HOME }}
      frameKey={`${app.id}:kiosk:${lang}`}
      selected=""
      phone={false}
      onSelect={() => undefined}
      onUnlock={exitKiosk}
    />
  );
}

/** The opened item alone, filling the window. Shift+click anywhere (or #full in the address) opens the whole workspace. */
export function KioskRunner() {
  const s = useSx();
  const view = useStore((x) => x.view);
  const hydrated = useStore((x) => x.hydrated);
  const locked = useStore((x) => x.kioskLock);

  useEffect(() => {
    if (locked) return;
    const h = (e: MouseEvent) => {
      if (e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        exitKiosk();
      }
    };
    window.addEventListener('click', h, true);
    return () => window.removeEventListener('click', h, true);
  }, [locked]);

  const full = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  return (
    <div className="kiosk" data-testid="kiosk">
      <button className="kiosk-fs" type="button" onClick={full} title={locked ? s('Browser full screen (F11)', 'تمام‌صفحهٔ مرورگر (F11)') : s('Browser full screen (F11) · Shift+click anywhere opens the workspace', 'تمام‌صفحهٔ مرورگر (F11) · Shift+کلیک در هر جا محیط کامل را باز می‌کند')} aria-label={s('Full screen', 'تمام‌صفحه')}>⛶</button>
      {hydrated && (view === 'apps' ? <KioskApp /> : view === 'dashboard' ? <DashboardView /> : view === 'forms' ? <FormView /> : null)}
    </div>
  );
}
