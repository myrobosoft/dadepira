// Editor configuration for DadePira's own use of the rich-text editor (see docs/word/config-fa.md).

type Lang = 'fa' | 'en';
const L = (lang: Lang, fa: string, en: string) => (lang === 'fa' ? fa : en);

/** Work environments offered in View ▸ Workspace of the report editor; each starts an empty document from a template. */
export function reportWorkspaces(lang: Lang) {
  return [
    { id: 'report', label: 'گزارش', labelEn: 'Report', icon: '📊' },
    {
      id: 'letter', label: 'نامهٔ اداری', labelEn: 'Official letter', icon: '✉',
      template: { html: `<p style="text-align:${lang === 'fa' ? 'left' : 'right'}">${L(lang, 'تاریخ: ', 'Date: ')}</p><p>${L(lang, 'شمارهٔ نامه: ', 'Ref. no.: ')}</p><h3>${L(lang, 'موضوع: ', 'Subject: ')}</h3><p>${L(lang, 'با سلام و احترام،', 'Dear Sir or Madam,')}</p><p></p><p>${L(lang, 'با تشکر', 'Kind regards,')}</p><p></p>`, when: 'empty' },
    },
    {
      id: 'minutes', label: 'صورت‌جلسه', labelEn: 'Meeting minutes', icon: '📝',
      template: { html: `<h2>${L(lang, 'صورت‌جلسه', 'Meeting minutes')}</h2><p>${L(lang, 'تاریخ و مکان: ', 'Date and place: ')}</p><p>${L(lang, 'حاضران: ', 'Attendees: ')}</p><h3>${L(lang, 'دستور جلسه', 'Agenda')}</h3><ol><li></li></ol><h3>${L(lang, 'مصوبات', 'Decisions')}</h3><ol><li></li></ol><h3>${L(lang, 'اقدامات و مسئولان', 'Actions and owners')}</h3><ol><li></li></ol>`, when: 'empty' },
    },
  ];
}

/** The editor options shared by reports and forms: DadePira saves documents itself, and mailings are not used. */
export function baseConfig(): Record<string, unknown> {
  // The undo/redo buttons live in DadePira's own bar (like every other section), so the editor's ribbon copies are hidden;
  // Ctrl+Z / Ctrl+Y inside the page keep working (physical keys, so they also work on the Persian layout).
  return { storagePrefix: 'dd_', features: { autosave: false }, history: { limit: 100, mergeMs: 700, ui: { ribbonButtons: false, quickAccess: false } } };
}

/** What the report page lets the editor ribbon trigger (the dialogs live in React). */
export interface ReportActions {
  insertFromDashboard(): void;
  analyze(): void;
}

/** A "DadePira" tab inside the editor's own ribbon, so the app's tools sit next to the editor's. */
export function reportConfig(lang: Lang, actions: ReportActions): Record<string, unknown> {
  const tab = {
    id: 'dadepira',
    label: 'DadePira',
    groups: [
      {
        label: L(lang, 'داده', 'Data'),
        buttons: [
          { id: 'dd-insert', label: L(lang, 'درج از داشبورد', 'From dashboard'), icon: '📊', big: true, run: () => actions.insertFromDashboard() },
          { id: 'dd-analyze', label: L(lang, 'تحلیل داده', 'Analyze data'), icon: '📈', big: true, run: () => actions.analyze() },
        ],
      },
    ],
  };
  return { ...baseConfig(), workspaces: reportWorkspaces(lang), tabs: [tab] };
}

export function formConfig(): Record<string, unknown> {
  return { ...baseConfig(), ui: { hideTabs: ['mail'] } };
}
