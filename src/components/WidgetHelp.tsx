import { useState } from 'react';
import { widgetFacts } from '../core/dashInfo';
import type { Widget } from '../core/types';
import { useT } from '../i18n';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { Modal } from './ui';

/** The "?" button of a widget: says in plain words what the number is, where it comes from and (if the author wrote one) what it means. */
export function WidgetHelp({ widget, filterCount }: { widget: Widget; filterCount: number }) {
  const t = useT();
  const queries = useStore((s) => s.queries);
  const [open, setOpen] = useState(false);
  const facts = widgetFacts(widget, queries);
  if (!facts && !widget.help) return null;
  return (
    <>
      <button className="btn ghost icon-only sm" data-testid="widget-help" title={t('help.title')} aria-label={t('help.title')} onClick={() => setOpen(true)}>
        <Icon name="help" size={14} />
      </button>
      {open && (
        <Modal title={widget.title || t('help.title')} onClose={() => setOpen(false)} narrow>
          <dl className="widget-help" data-testid="widget-help-body">
            {widget.help && (<><dt>{t('help.meaning')}</dt><dd dir="auto" data-testid="help-text">{widget.help}</dd></>)}
            {facts && (
              <>
                <dt>{t('help.what')}</dt>
                <dd dir="auto">{facts.measure ? `${t(`chartAgg.${facts.agg}`)} · ${facts.measure}` : t(`chartAgg.${facts.agg}`)}{facts.by ? ` — ${t('help.by')} ${facts.by}` : ''}{facts.weight ? ` — ${t('help.weighted')} ${facts.weight}` : ''}</dd>
                {facts.query && (<><dt>{t('help.from')}</dt><dd dir="auto">{facts.query}</dd></>)}
                {filterCount > 0 && (<><dt>{t('help.filters')}</dt><dd>{filterCount}</dd></>)}
              </>
            )}
          </dl>
        </Modal>
      )}
    </>
  );
}
