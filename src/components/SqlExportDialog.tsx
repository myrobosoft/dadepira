import { useState } from 'react';
import { useT } from '../i18n';
import { SQL_DIALECTS } from '../core/sqlExport';
import type { SqlDialect } from '../core/sqlExport';
import { useStore } from '../store/store';
import { Modal } from './ui';
import { saveSqlFile } from './projectIO';

/** Choose dialect / data / views, then download a .sql script of the project's tables. `only` limits it to one table. */
export function SqlExportDialog({ onClose, only }: { onClose: () => void; only?: string }) {
  const t = useT();
  const nQueries = useStore((s) => s.queries.length);
  const [dialect, setDialect] = useState<SqlDialect>('sqlite');
  const [data, setData] = useState(true);
  const [views, setViews] = useState(!only);
  const go = () => {
    saveSqlFile({ dialect, data, views: views && !only }, only ? [only] : undefined);
    onClose();
  };
  return (
    <Modal title={t('sql.title')} narrow onClose={onClose} footer={<><button className="btn" onClick={onClose}>{t('common.cancel')}</button><button className="btn primary" data-testid="sql-go" onClick={go}>{t('sql.download')}</button></>}>
      <div className="form-col" data-testid="sql-dialog">
        <label className="label" htmlFor="sql-dialect">{t('sql.dialect')}</label>
        <select id="sql-dialect" className="select" data-testid="sql-dialect" value={dialect} onChange={(e) => setDialect(e.target.value as SqlDialect)}>
          {SQL_DIALECTS.map((d) => <option key={d} value={d}>{d === 'sqlite' ? 'SQLite' : d === 'postgres' ? 'PostgreSQL' : 'MySQL / MariaDB'}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={data} onChange={(e) => setData(e.target.checked)} /> {t('sql.data')}</label>
        {!only && <label className="check"><input type="checkbox" checked={views} disabled={nQueries === 0} onChange={(e) => setViews(e.target.checked)} /> {t('sql.views')}</label>}
      </div>
    </Modal>
  );
}
