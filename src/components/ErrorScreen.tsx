import { Component } from 'react';
import type { ReactNode } from 'react';
import { useT } from '../i18n';
import { useStore } from '../store/store';
import { quickSave } from './projectIO';

/** What the person sees instead of a blank page when drawing the screen fails. */
function ErrorScreen({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useT();
  const hydrated = useStore((s) => s.hydrated);
  const autosaveOn = useStore((s) => s.autosaveOn);
  // a locked-down runner must not offer the whole project as a file
  const kiosk = useStore((s) => s.kiosk);
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return (
    <div className="error-screen" role="alert" data-testid="error-screen">
      <h2>{t('crash.title')}</h2>
      <p>{t(kiosk ? 'crash.kiosk' : autosaveOn ? 'crash.kept' : 'crash.notKept')}</p>
      <div className="error-actions">
        {/* nothing to save before the project is loaded: saving then would write an empty file */}
        {hydrated && !kiosk && <button className="btn primary" data-testid="error-save" onClick={() => quickSave()}>{t('crash.save')}</button>}
        <button className="btn" data-testid="error-retry" onClick={onRetry}>{t('crash.retry')}</button>
        <button className="btn" data-testid="error-reload" onClick={() => location.reload()}>{t('crash.reload')}</button>
      </div>
      <details>
        <summary>{t('crash.details')}</summary>
        <pre dir="ltr">{detail}</pre>
      </details>
    </div>
  );
}

/** Catches errors thrown while drawing what is inside, so the rest of the app stays usable. */
export class ErrorBoundary extends Component<{ children: ReactNode; extra?: ReactNode }, { failed: boolean; error: unknown }> {
  state = { failed: false, error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, error };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <>
        <ErrorScreen error={this.state.error} onRetry={() => this.setState({ failed: false, error: null })} />
        {this.props.extra}
      </>
    );
  }
}
