import { useEffect, useMemo } from 'react';
import { fillTemplate } from '../core/forms';
import { useFormData } from '../views/useFormData';
import { useStore } from '../store/store';
import { useUdfVersion } from '../store/useUdf';
import { setPrintForm } from '../store/actions';
import { FormPaper, pageSetup } from './FormPaper';

/** Print / "Save as PDF" for forms: one page per record, laid out in the form's own page size. Hidden on screen. */
export function PrintForms() {
  const job = useStore((s) => s.printForm);
  const form = useStore((s) => s.forms.find((f) => f.id === s.printForm?.formId));
  const lang = useStore((s) => s.lang);
  const fd = useFormData(form);
  const udfVer = useUdfVersion();
  const st = fd.main;
  const ready = st?.status === 'ok' && !fd.loading;

  const pages = useMemo(() => {
    if (!job || !form || st?.status !== 'ok') return [];
    const date = new Date().toLocaleDateString(lang === 'fa' ? 'fa-IR' : 'en-GB');
    const total = job.rows.length;
    return job.rows
      .filter((i) => st.result.rows[i])
      .map((ri, n) => fillTemplate(form.html, st.result.columns, st.result.rows[ri], { index: n, total, date, sources: fd.sourcesFor(st.result.columns, st.result.rows[ri]) }));
  }, [job, form, st, lang, fd, udfVer]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!job || !ready) return;
    const done = () => setPrintForm(null);
    window.addEventListener('afterprint', done);
    const timer = setTimeout(() => {
      try {
        window.print();
      } catch {
        done();
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('afterprint', done);
    };
  }, [job, ready]);

  if (!job || !form) return null;
  const setup = pageSetup(form.page, lang === 'fa' ? 'rtl' : 'ltr');
  return (
    <div className="print-forms" data-testid="print-forms">
      <style>{`@page forms { size: ${setup.w}mm ${setup.h}mm; margin: 0 }`}</style>
      {pages.map((h, i) => (
        <div className="print-form-page" key={i} style={{ width: `${setup.w}mm`, height: `${setup.h}mm` }}>
          <FormPaper html={h} setup={setup} print />
        </div>
      ))}
    </div>
  );
}
