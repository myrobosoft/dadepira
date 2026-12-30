import { addRisk, applyRiskUpdates } from '../core/riskRegister';
import type { NewRisk, RiskUpdate } from '../core/riskRegister';
import { insertColumn } from '../core/dateTools';
import { applyClusters } from '../core/fuzzy';
import type { Cluster } from '../core/fuzzy';
import { recordMonth } from '../core/planMonth';
import { applyGrid } from '../core/planGrid';
import { addPlanMoney } from '../core/planMoney';
import type { GridEdit } from '../core/planGrid';
import { addPlanItem, findPlanTables } from '../core/planItem';
import { addCheckin } from '../core/okr';
import type { DataCf } from '../core/condFormat';
import { applyActuals } from '../core/budgetActual';
import { applyTaskUpdates, setAsOf } from '../core/projectTasks';
import type { TaskUpdate } from '../core/projectTasks';
import type { PlanItemInput } from '../core/planItem';
import { mergeIncoming } from '../core/appendTable';
import { applyRecipe, recorder } from '../core/recipe';
import type { Step, StepResult } from '../core/recipe';
import { addTransformed } from '../core/transforms';
import type { TransformKind } from '../core/transforms';
import { mergeColumns, splitColumn } from '../core/colOps';
import type { MergeOptions, SplitOptions } from '../core/colOps';
import { findOutliers, imputeColumn, treatOutliers } from '../core/dataPrep';
import type { ImputeMethod, OutlierAction, OutlierMethod } from '../core/dataPrep';
import { surveyDashboard } from '../core/surveyDash';
import { surveyReportHtml } from '../core/surveyReport';
import { monthName, monthlyMonths, monthlyReportHtml } from '../core/monthlyReport';
import { monthlyDeck, planApp, planDashboard, planEntryApp } from '../core/planViews';
import { editRow } from '../core/rowEdit';
import { buildResultTables, resultLabels, sameTable } from '../core/surveyIo';
import { uid, uniqueName } from '../core/ids';
import { coerce } from '../core/typeDetect';
import { linkSteps, unlink } from '../core/refresh';
import type { AccessConfig, Level } from '../core/access';
import { addFiles, removeFile, gcFiles } from '../core/attachments';
import type { NewFile, AttachError } from '../core/attachments';
import { emptyQuery } from '../core/sqlBuilder';
import { chartEl, makeSlide } from '../core/slides';
import { suggestRelations } from '../core/relations';
import { buildMasterDetailForm } from '../core/masterDetail';
import { hasIntegrity, orphanErrors, planDelete, planKeyChange } from '../core/integrity';
import { admitRows, auditTable, checkRow, checkTableRules, checkValue, describeError, dropFromDesign, fillRow, hardErrors, hasDesign, normalizeDesign, renameColumnInDesign, renameTableInDesign, summarizeRefused, type DesignError } from '../core/tableDesign';
import { appendPasted, cleanColumn, dedupeRows, deleteColumnIn, duplicateColumnIn, moveColumnIn, renameColumnIn, replaceIn } from '../core/dataTools';
import type { CleanOp, FindOpts } from '../core/dataTools';
import type { ProjectSnapshot } from '../core/storage';
import type { Survey } from '../core/survey';
import { setUdfTrusted, udfTrusted, runMacroRaw, MACRO_TIMEOUT_MS } from '../core/udf';
import { planMacroOps } from '../core/macroOps';
import { sheetActive } from './sheetActive';
import { cellName } from '../core/a1';
import { diffCells, recordChanges } from '../core/sheetHistory';
import { matchChanges, parseTrigger, triggerCtx } from '../core/macroTrigger';
import type { CellChange } from '../core/macroTrigger';
import { sheetUndo } from './sheetUndo';
import { fixLetters } from '../core/persianLetters';
import type { CustomFn } from '../core/udf';
import { emptyApp, migrateApp } from '../core/appBuilder';
import type { Sheet } from '../core/sheet';
import type { Cell, ColType, Column, AppDef, AppMode, DeckTheme, Dashboard, Form, Lang, Presentation, QueryDef, Relation, Report, Slide, SlideEl, Table, TablePos, ThemeId } from '../core/types';
import type { DecisionDef } from '../core/mcdm/decision';
import { expertSurveyFor } from '../core/mcdm/expertSurvey';
import { tr } from '../i18n';
import { getState, onAccessBlocked, setState } from './store';
import { clearUndo, recordUndo } from './undo';
import type { ConfirmRequest, PasswordPrompt, View } from './store';

// ------------------------------------------------------------------ toasts

let toastSeq = 0;

export function toast(kind: 'info' | 'success' | 'error', text: string, ms = 3600, undo = false, reload = false): void {
  const id = ++toastSeq;
  setState((s) => ({ toasts: [...s.toasts, { id, kind, text, ...(undo ? { undo: true } : {}), ...(reload ? { reload: true } : {}) }] }));
  setTimeout(() => dismissToast(id), ms);
}

/** After a risky change to the tables: a message with an Undo button, kept on screen long enough to react. */
export function toastUndoable(en: string, fa: string): void {
  toast('success', getState().lang === 'fa' ? fa : en, 9000, true);
}

export function dismissToast(id: number): void {
  setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

export function askConfirm(req: ConfirmRequest): void {
  setState({ confirm: req });
}

export function openPasswordPrompt(p: PasswordPrompt): void {
  setState({ passwordPrompt: p });
}

export function setPrintForm(job: { formId: string; rows: number[] } | null): void {
  setState({ printForm: job });
}

export function setPrintPresentation(id: string | null, layout: 'slides' | 'notes' | 'lines' = 'slides'): void {
  setState({ printPresentationId: id, printLayout: layout });
}

export function closePasswordPrompt(): void {
  setState({ passwordPrompt: null });
}

export function closeConfirm(): void {
  setState({ confirm: null });
}

// ---------------------------------------------------------- preferences

export function setLang(lang: Lang): void {
  setState({ lang });
  try {
    localStorage.setItem('dadepira.lang', lang);
  } catch {
    /* storage unavailable */
  }
}

export function setTheme(theme: ThemeId): void {
  setState({ theme });
  try {
    localStorage.setItem('dadepira.theme', theme);
  } catch {
    /* storage unavailable */
  }
}

export function setSimple(simple: boolean): void {
  setState({ simple });
  try {
    localStorage.setItem('dadepira.simple', simple ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
}

export function setView(view: View): void {
  setState({ view });
}

export function setProjectName(name: string): void {
  setState({ projectName: name });
}

// ------------------------------------------------------------------ tables

function touchTables(tables: Table[]): { tables: Table[]; tablesVersion: number } {
  recordUndo();
  return { tables, tablesVersion: getState().tablesVersion + 1 };
}

/** Adds tables, renaming on clashes. Returns the names actually used. */
export function addTables(newTables: Table[]): string[] {
  const names: string[] = [];
  setState((s) => {
    const taken = s.tables.map((t) => t.name);
    const added = newTables.map((t) => {
      const name = uniqueName(t.name, taken);
      taken.push(name);
      names.push(name);
      return { ...t, name };
    });
    return {
      ...touchTables([...s.tables, ...added]),
      selectedTable: names[0] ?? s.selectedTable,
    };
  });
  return names;
}

export function selectTable(name: string | null): void {
  setState({ selectedTable: name });
}

/** Removes one table and everything that points at it. */
export function deleteTable(name: string): void {
  setState((s) => {
    const tables = dropFromDesign(s.tables.filter((t) => t.name !== name), name);
    const layout = { ...s.layout };
    delete layout[name];
    const queries = s.queries.map((q) => purgeTable(q, name));
    return {
      ...touchTables(tables),
      relations: s.relations.filter((r) => r.fromTable !== name && r.toTable !== name),
      queries,
      layout,
      selectedTable: s.selectedTable === name ? (tables[0]?.name ?? null) : s.selectedTable,
    };
  });
  toastUndoable(`Table “${name}” deleted.`, `جدول «${name}» حذف شد.`);
}

function purgeTable(q: QueryDef, name: string): QueryDef {
  if (q.base === name) {
    return { ...q, base: null, joins: [], fields: [], filters: [], orders: [], manualSql: q.manualSql };
  }
  const gone = new Set([name, ...q.joins.filter((j) => j.source === name).map((j) => j.table)]);
  const fields = q.fields.filter((f) => !gone.has(f.table));
  const fieldIds = new Set(fields.map((f) => f.id));
  return {
    ...q,
    joins: q.joins.filter((j) => j.table !== name && j.leftTable !== name && j.source !== name),
    fields,
    filters: q.filters.filter((f) => !gone.has(f.table)),
    orders: q.orders.filter((o) => fieldIds.has(o.fieldId)),
  };
}

function mapTable(name: string, fn: (t: Table) => Table): void {
  setState((s) => ({ ...touchTables(s.tables.map((t) => (t.name === name ? fn(t) : t))) }));
}

/** admitRows plus referential integrity: rows whose key has no parent are refused too (reported in one toast). */
/**
 * Bulk edits of existing cells (find & replace, clean, fill gaps, outliers) obey the table rules like typing a value does:
 * a change that would break a rule (or point at a missing parent row) is left out, and the user is told how many.
 */
function guardEdits(t: Table, rows: Cell[][]): { rows: Cell[][]; skipped: number } {
  const st = getState();
  const rel = st.relations;
  const guardRel = hasIntegrity(rel);
  if (!hasDesign(t) && !guardRel) return { rows, skipped: 0 };
  const fa = st.lang === 'fa';
  const fk = new Set(rel.filter((r) => r.fromTable === t.name).map((r) => r.fromColumn));
  const out = rows.map((r) => r.slice());
  let skipped = 0;
  for (let i = 0; i < out.length; i++) {
    for (let j = 0; j < t.columns.length; j++) {
      const old = t.rows[i]?.[j] ?? null;
      const nv = out[i][j];
      if (nv === old) continue;
      let bad = hardErrors(checkValue(t, j, nv, i, st.tables, out)).length > 0;
      if (!bad && guardRel && fk.has(t.columns[j].name)) bad = orphanErrors(st.tables, rel, t.name, out[i], fa).length > 0;
      if (bad) { out[i][j] = old; skipped++; }
    }
  }
  if (skipped) toast('error', fa ? `${skipped} تغییر اعمال نشد چون قواعد جدول را می‌شکست.` : `${skipped} change(s) were not applied because they would break the table's rules.`, 6000);
  return { rows: out, skipped };
}

function admitChecked(t: Table, incoming: Cell[][]): ReturnType<typeof admitRows> {
  const adm = admitRows(t, incoming, getState().tables);
  const rel = getState().relations;
  if (!hasIntegrity(rel)) return adm;
  const fa = getState().lang === 'fa';
  const all = getState().tables;
  let bad = 0; let first = '';
  const rows = adm.rows.filter((r) => {
    const e = orphanErrors(all, rel, t.name, r, fa);
    if (e.length) { bad++; first ||= e[0]; return false; }
    return true;
  });
  if (bad) toast('error', fa ? `${bad} سطر رد شد (بی‌والد): ${first}` : `${bad} row(s) refused (no parent): ${first}`, 6000);
  return { ...adm, rows };
}

/** Commits tables produced by the integrity planner as one change. */
function commitPlanned(next: Table[]): void {
  setState(touchTables(next));
}

/** What the table design says against putting `value` into this cell (autonumbers cannot be typed over). */
function cellProblems(t: Table, row: number, col: number, value: Cell): DesignError[] {
  if (t.columns[col].spec?.auto && t.rows[row][col] !== null) return [{ code: 'auto', col }];
  if (!t.columns[col].spec && !t.pk?.includes(t.columns[col].name) && !t.rules?.length) return [];
  const cell = hardErrors(checkValue(t, col, value, row, getState().tables));
  if (!t.rules?.length) return cell;
  const now = t.rows[row].slice();
  now[col] = value;
  return [...cell, ...checkTableRules(t, now, col)];
}

/** The message that explains why `text` cannot go into this cell because of the table design, or null when it can. */
export function cellProblem(table: string, row: number, col: number, text: string): string | null {
  const t = getState().tables.find((x) => x.name === table);
  if (!t || !t.rows[row]) return null;
  const value = coerce(text, t.columns[col].type);
  if (value === undefined) return null; // the type check reports its own message
  if (t.rows[row][col] === value) return null;
  const e = cellProblems(t, row, col, value);
  return e.length ? describeError(t, e[0], getState().lang === 'fa') : null;
}

/** Edits one cell. Returns false (and changes nothing) if the text is not valid for the column type. */
export function updateCell(table: string, row: number, col: number, text: string): boolean {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return false;
  const value = coerce(text, t.columns[col].type);
  if (value === undefined) return false;
  if (t.rows[row][col] === value) return true;
  if (cellProblems(t, row, col, value).length) return false;
  const rel = getState().relations;
  if (hasIntegrity(rel)) {
    const fa = getState().lang === 'fa';
    const probe = t.rows[row].map((v, i) => (i === col ? value : v));
    const orphan = orphanErrors(getState().tables, rel, table, probe, fa);
    if (orphan.length) { toast('error', orphan[0], 6000); return false; }
    const kp = planKeyChange(getState().tables, rel, table, row, col, value, fa);
    if (kp.blocked) { toast('error', kp.blocked, 6000); return false; }
    if (kp.updated) {
      commitPlanned(kp.tables.map((x) => (x.name === table ? { ...x, rows: x.rows.map((r, i) => (i === row ? r.map((v, c) => (c === col ? value : v)) : r)) } : x)));
      toast('info', fa ? `${kp.updated} ردیف وابسته هم به‌روز شد.` : `${kp.updated} dependent row(s) updated too.`, 4000);
      return true;
    }
  }
  mapTable(table, (tb) => {
    const rows = tb.rows.slice();
    const r = rows[row].slice();
    r[col] = value;
    rows[row] = r;
    return { ...tb, rows };
  });
  return true;
}

/** Appends ready-made rows (already in the table's column order) as one undo step. Returns how many were added. */
export function appendRows(table: string, rows: Cell[][]): number {
  if (!rows.length || !getState().tables.some((x) => x.name === table)) return 0;
  const t0 = getState().tables.find((x) => x.name === table)!;
  const typed = rows.map((r) => t0.columns.map((c, i) => { const v = coerce(r[i] ?? null, c.type); return v === undefined ? (r[i] ?? null) : v; }));
  const adm = admitChecked(t0, typed);
  if (adm.refused.length) toast('error', summarizeRefused(t0, adm.refused, getState().lang === 'fa'), 6000);
  if (!adm.rows.length) return 0;
  mapTable(table, (tb) => ({ ...tb, rows: [...tb.rows, ...adm.rows] }));
  return adm.rows.length;
}

/** Adds the table, or replaces the columns and rows of an existing table with the same name (so dashboards built on it keep working). Returns the name. */
export function upsertTable(t: Table): string {
  if (!getState().tables.some((x) => x.name === t.name)) return addTables([t])[0];
  mapTable(t.name, (tb) => ({ ...tb, columns: t.columns, rows: t.rows }));
  return t.name;
}

/** Whether a survey answer row may be saved: the table's own rules (required, unique, limits…) and the relations. Returns the reason in the current language, or null when it is fine. Soft ("only warn") limits do not stop a paper form being entered. */
export function checkSurveyRow(table: string, index: number | null, cells: Cell[]): string | null {
  const st = getState();
  const t = st.tables.find((x) => x.name === table);
  if (!t) return null;
  const fa = st.lang === 'fa';
  const row = t.columns.map((c, i) => {
    const v = coerce(cells[i] === undefined ? null : cells[i], c.type);
    return v === undefined ? (cells[i] ?? null) : v;
  });
  const editing = index !== null && index >= 0 && index < t.rows.length;
  if (!editing) {
    const adm = admitRows(t, [row], st.tables);
    if (adm.refused.length) return adm.refused[0].errors.filter((e) => !e.soft).map((e) => describeError(t, e, fa)).join(' · ') || null;
    if (hasIntegrity(st.relations)) {
      const orphan = orphanErrors(st.tables, st.relations, table, adm.rows[0], fa);
      if (orphan.length) return orphan.join(' · ');
    }
    return null;
  }
  const errs = hardErrors(checkRow(t, row, index, st.tables));
  return errs.length ? errs.map((e) => describeError(t, e, fa)).join(' · ') : null;
}

/** Saves one survey answer row (new when `index` is null). Returns the row number, or -1 when the table's rules refuse it (callers check with checkSurveyRow first to show the reason). */
export function saveSurveyRow(table: string, index: number | null, cells: Cell[]): number {
  if (checkSurveyRow(table, index, cells)) return -1;
  let at = 0;
  let isNew = false;
  mapTable(table, (tb) => {
    const row = tb.columns.map((c, i) => {
      const v = coerce(cells[i] === undefined ? null : cells[i], c.type);
      return v === undefined ? (cells[i] ?? null) : v;
    });
    if (index !== null && index >= 0 && index < tb.rows.length) {
      at = index;
      return { ...tb, rows: tb.rows.map((r, i) => (i === index ? row : r)) };
    }
    at = tb.rows.length;
    isNew = true;
    // defaults and autonumbers of the table design are filled in, as when typing into the table
    const adm = admitRows(tb, [row], getState().tables);
    return { ...tb, rows: [...tb.rows, adm.rows[0] ?? row] };
  });
  if (isNew) void afterRecordAdded(table, getState().tables.find((x) => x.name === table)?.rows[at] ?? []);
  return at;
}

export function addRow(table: string): number {
  let index = 0;
  mapTable(table, (tb) => {
    index = tb.rows.length;
    return { ...tb, rows: [...tb.rows, fillRow(tb, tb.columns.map(() => null as Cell))] };
  });
  return index;
}

/** Adds an empty column at the end. Returns false when the name is empty or already used (case-insensitive). */
export function addColumn(table: string, name: string, type: ColType): boolean {
  const n = name.trim();
  const t = getState().tables.find((x) => x.name === table);
  if (!t || !n || t.columns.some((c) => c.name.toLowerCase() === n.toLowerCase())) return false;
  mapTable(table, (tb) => ({ ...tb, columns: [...tb.columns, { name: n, type }], rows: tb.rows.map((r) => [...r, null as Cell]) }));
  return true;
}

/** Adds a column and fills it from {row index → value} (used for cluster numbers). Returns false when the name is taken. */
export function addColumnWithValues(table: string, name: string, type: ColType, values: Map<number, Cell>): boolean {
  if (!addColumn(table, name, type)) return false;
  mapTable(table, (tb) => ({ ...tb, rows: tb.rows.map((r, i) => { const v = values.get(i); return v === undefined ? r : [...r.slice(0, -1), v]; }) }));
  return true;
}

export function deleteRow(table: string, row: number): void {
  deleteRows(table, [row]);
}

// ---- Data page tools ----
export function deleteRows(table: string, rows: number[]): boolean {
  const rel = getState().relations;
  if (hasIntegrity(rel)) {
    const fa = getState().lang === 'fa';
    const p = planDelete(getState().tables, rel, table, rows, fa);
    if (p.blocked) { toast('error', p.blocked, 6000); return false; }
    const more = Object.entries(p.cascaded).map(([n, c]) => `${n}: ${c}`).join('، ');
    if (more || p.nulled) toast('info', fa ? `حذف آبشاری — ${more}${p.nulled ? ` · ${p.nulled} مقدار خالی شد` : ''}` : `Cascade — ${more}${p.nulled ? ` · ${p.nulled} value(s) emptied` : ''}`, 5000);
    commitPlanned(p.tables);
    toastUndoable(`${rows.length} row(s) deleted.`, `${rows.length} سطر حذف شد.`);
    return true;
  }
  const gone = new Set(rows);
  mapTable(table, (tb) => gcFiles({ ...tb, rows: tb.rows.filter((_, i) => !gone.has(i)) }));
  toastUndoable(`${rows.length} row(s) deleted.`, `${rows.length} سطر حذف شد.`);
  return true;
}

/** Attaches files to a cell of a 'file' column; returns the refusal reason, or null on success. */
export function attachFiles(table: string, row: number, col: number, files: NewFile[]): AttachError | null {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return 'bad_cell';
  const r = addFiles(t, row, col, files);
  if (!r.ok) return r.error;
  mapTable(table, () => r.table);
  return null;
}

export function detachFile(table: string, row: number, col: number, name: string): void {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return;
  const nt = removeFile(t, row, col, name);
  mapTable(table, () => nt);
}

export function duplicateRows(table: string, rows: number[]): void {
  const pick = new Set(rows);
  const t0 = getState().tables.find((x) => x.name === table);
  if (!t0) return;
  const copies = t0.rows.filter((_, i) => pick.has(i)).map((r) => r.map((v, i) => (t0.columns[i].spec?.auto ? null : v)));
  const adm = admitChecked(t0, copies);
  if (adm.refused.length) toast('error', summarizeRefused(t0, adm.refused, getState().lang === 'fa'), 6000);
  if (adm.rows.length) mapTable(table, (tb) => ({ ...tb, rows: [...tb.rows, ...adm.rows] }));
}

/** Renames a column and keeps relations that point at it. Returns false when the name is empty or taken. */
export function renameColumn(table: string, col: number, name: string): boolean {
  const t = getState().tables.find((x) => x.name === table);
  const next = t && renameColumnIn(t, col, name);
  if (!t || !next) return false;
  const old = t.columns[col].name;
  setState((s) => ({
    ...touchTables(renameColumnInDesign(s.tables.map((x) => (x.name === table ? next : x)), table, old, name.trim())),
    relations: s.relations.map((r) => ({ ...r, fromColumn: r.fromTable === table && r.fromColumn === old ? name.trim() : r.fromColumn, toColumn: r.toTable === table && r.toColumn === old ? name.trim() : r.toColumn })),
  }));
  return true;
}

export function deleteColumn(table: string, col: number): boolean {
  const t = getState().tables.find((x) => x.name === table);
  const next = t && deleteColumnIn(t, col);
  if (!t || !next) return false;
  const gone = t.columns[col].name;
  // one state change = one undo step (it used to take two presses of Undo to bring the column back)
  setState((s) => {
    const cols = new Set(next.columns.map((c) => c.name));
    const tables = dropFromDesign(s.tables.map((x) => (x.name === table ? gcFiles(next) : x)), table, gone);
    const relations = s.relations.filter((r) => (r.fromTable !== table || cols.has(r.fromColumn)) && (r.toTable !== table || cols.has(r.toColumn)));
    return { ...touchTables(tables), relations, selectedTable: table };
  });
  toastUndoable(`Column “${gone}” deleted.`, `ستون «${gone}» حذف شد.`);
  return true;
}

export function moveColumn(table: string, col: number, to: number): void {
  mapTable(table, (tb) => moveColumnIn(tb, col, to));
}

export function duplicateColumn(table: string, col: number): void {
  mapTable(table, (tb) => duplicateColumnIn(tb, col));
}

export function cleanColumnAction(table: string, col: number, op: CleanOp): number {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return 0;
  const r = cleanColumn(t, col, op);
  const g = r.changed ? guardEdits(t, r.rows) : { rows: r.rows, skipped: 0 };
  if (r.changed && g.skipped < r.changed) mapTable(table, (tb) => ({ ...tb, rows: g.rows }));
  recorder.push({ k: 'clean', col: t.columns[col].name, op });
  return r.changed - g.skipped;
}

export function imputeColumnAction(table: string, col: number, method: ImputeMethod, constant?: Cell): { changed: number } | { error: string } {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return { error: 'no_table' };
  const r = imputeColumn(t, col, method, constant);
  if ('error' in r) return r;
  const g = r.changed ? guardEdits(t, r.rows) : { rows: r.rows, skipped: 0 };
  if (r.changed && g.skipped < r.changed) mapTable(table, (tb) => ({ ...tb, rows: g.rows }));
  recorder.push({ k: 'impute', col: t.columns[col].name, method, constant: constant === undefined ? null : constant });
  return { changed: r.changed - g.skipped };
}

export function treatOutliersAction(table: string, col: number, method: OutlierMethod, k: number, action: OutlierAction): number {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return 0;
  const info = findOutliers(t, col, method, k);
  if (!info || !info.indices.length) return 0;
  const r = treatOutliers(t, col, info, action);
  // removing rows is not a cell edit; only the replace-by-value actions are guarded
  const g = r.rows.length === t.rows.length ? guardEdits(t, r.rows) : { rows: r.rows, skipped: 0 };
  mapTable(table, (tb) => ({ ...tb, rows: g.rows }));
  recorder.push({ k: 'outliers', col: t.columns[col].name, method, kk: k, action });
  return r.changed - g.skipped;
}

export function splitColumnAction(table: string, col: number, o: SplitOptions): { parts: number } | { error: string } {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return { error: 'no_table' };
  const r = splitColumn(t, col, o);
  if ('error' in r) return r;
  mapTable(table, () => r.table);
  recorder.push({ k: 'split', col: t.columns[col].name, o });
  return { parts: r.parts };
}

export function mergeColumnsAction(table: string, o: MergeOptions): { ok: true } | { error: string } {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return { error: 'no_table' };
  const r = mergeColumns(t, o);
  if ('error' in r) return r;
  mapTable(table, () => r.table);
  recorder.push({ k: 'merge', cols: o.cols.map((c) => t.columns[c].name), sep: o.sep, name: o.name.trim(), keepOriginals: o.keepOriginals !== false });
  return { ok: true };
}

/** Adds the rows of an imported table to an existing one (columns matched by name). One undo step. */
export function appendImported(table: string, incoming: Table): { added: number; bad: number; missing: string[]; extra: string[] } | null {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return null;
  const r = mergeIncoming(t, incoming);
  if (r.plan.matched === 0) return null;
  const adm = admitChecked(t, r.rows.slice(t.rows.length));
  if (adm.refused.length) toast('error', summarizeRefused(t, adm.refused, getState().lang === 'fa'), 6000);
  mapTable(table, (tb) => ({ ...tb, rows: [...tb.rows, ...adm.rows] }));
  return { added: adm.rows.length, bad: r.bad + adm.refused.length, missing: r.plan.missing, extra: r.plan.extra };
}

export function addDateColumnAction(table: string, col: number, r: { column: Column; values: Cell[] }): { ok: true } | { error: string } {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return { error: 'no_table' };
  const x = insertColumn(t, col, r);
  if ('error' in x) return x;
  mapTable(table, () => x.table);
  return { ok: true };
}

export function applyClustersAction(table: string, col: number, clusters: Cluster[]): number {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return 0;
  const r = applyClusters(t, col, clusters);
  if (r.changed) mapTable(table, (tb) => ({ ...tb, rows: r.rows }));
  const map: Record<string, string> = {};
  for (const c of clusters) for (const m of c.members) if (m.value !== c.canonical) map[m.value] = c.canonical;
  recorder.push({ k: 'unify', col: t.columns[col].name, map });
  return r.changed;
}

/** Copies a table under a new name (`<name>_v1`, `_v2`…) so a later state can be compared with it. */
export function snapshotTable(table: string): string | null {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return null;
  const base = table.replace(/_v\d+$/, '');
  const name = addTables([{ ...t, name: `${base}_v1` }])[0];
  selectTable(table);
  return name;
}

/** Adds an item (one row + twelve monthly rows) to a plan-vs-actual project. */
export function addPlanItemAction(itemsName: string, planName: string, o: PlanItemInput): { ok: true } | { error: string } {
  const st = getState();
  const items = st.tables.find((x) => x.name === itemsName), plan = st.tables.find((x) => x.name === planName);
  if (!items || !plan) return { error: 'bad_tables' };
  const r = addPlanItem(items, plan, o);
  if ('error' in r) return r;
  mapTable(itemsName, () => r.items);
  mapTable(planName, () => r.plan);
  return { ok: true };
}

/** Saves the typed results of one month; `values` is keyed by row index of the plan table. */
export function recordResultsAction(planName: string, values: Record<number, number | null>, weights: Record<number, number> = {}, costs: Record<number, number | null> = {}): number {
  const t = getState().tables.find((x) => x.name === planName);
  if (!t) return 0;
  const r = recordMonth(t, values, weights, costs);
  if (r.changed) mapTable(planName, (tb) => ({ ...tb, rows: r.rows }));
  return r.changed;
}

/** Gives a plan table monthly budget and cost columns (budget prefilled from the items' yearly budget). One undoable change. */
export function addPlanMoneyAction(planName: string): void {
  const st = getState();
  const t = st.tables.find((x) => x.name === planName);
  if (!t) return;
  const fa = st.lang === 'fa';
  const next = addPlanMoney(t, findPlanTables(st.tables).items, fa ? { weight: 'وزن ثبت', budget: 'بودجه', cost: 'هزینه' } : { weight: 'Record weight', budget: 'Budget', cost: 'Cost' });
  if (next !== t) mapTable(planName, () => next);
}

/** Saves the year grid (plan and results of many months) as one change. */
export function saveYearGridAction(planName: string, edits: GridEdit[]): number {
  const t = getState().tables.find((x) => x.name === planName);
  if (!t) return 0;
  const r = applyGrid(t, edits);
  if (r.changed) mapTable(planName, (tb) => ({ ...tb, rows: r.rows }));
  return r.changed;
}

/** Adds one OKR check-in (a row per key result that got a value) as one undoable change. */
export function addCheckinAction(table: string, values: Record<string, number>, label: string, notes: Record<string, string>): number | { error: string } {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return { error: 'bad_tables' };
  const r = addCheckin(t, values, label, notes);
  if ('error' in r) return r;
  mapTable(table, () => r.table);
  return r.added;
}

/** Saves quick progress changes of project tasks (keyed by row index) and optionally a new as-of date, as one undoable step per table. */
export function updateTasksAction(tasksName: string, updates: Record<number, TaskUpdate>, infoName?: string, asOf?: string): number | { error: string } {
  const st = getState();
  const t = st.tables.find((x) => x.name === tasksName);
  if (!t) return { error: 'bad_tables' };
  let info = null as ReturnType<typeof setAsOf>;
  if (infoName && asOf !== undefined) {
    const it = st.tables.find((x) => x.name === infoName);
    info = it ? setAsOf(it, asOf) : null;
    if (!info) return { error: 'bad_date' };
  }
  const r = applyTaskUpdates(t, updates);
  if ('error' in r) return r;
  if (r.changed) mapTable(tasksName, (tb) => ({ ...tb, rows: r.rows }));
  let n = r.changed;
  if (info && infoName) {
    const cur = st.tables.find((x) => x.name === infoName)!;
    if (cur.rows[0]?.[1] !== info.rows[0][1]) { mapTable(infoName, () => info!); n++; }
  }
  return n;
}

/** Saves quick risk edits (keyed by row index) as one undoable change; returns how many risks changed. */
export function updateRisksAction(table: string, updates: Record<number, RiskUpdate>): number | { error: string } {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return { error: 'bad_tables' };
  const r = applyRiskUpdates(t, updates);
  if ('error' in r) return r;
  if (r.changed) mapTable(table, (tb) => ({ ...tb, rows: r.rows }));
  return r.changed;
}

/** Adds one risk to the register as one undoable change; returns its new ID. */
export function addRiskAction(table: string, n: NewRisk): string | { error: string } {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return { error: 'bad_tables' };
  const r = addRisk(t, n);
  if ('error' in r) return r;
  mapTable(table, () => r.table);
  return r.id;
}

/** Saves one month's budget actuals (row index → value) as one undoable change; returns how many values changed. */
export function recordBudgetAction(table: string, values: Record<number, number>): number {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return 0;
  const r = applyActuals(t, values);
  if (r.changed) mapTable(table, (tb) => ({ ...tb, rows: r.rows }));
  return r.changed;
}

/** Stores the Data page cell colours inside the table (so they are saved with the project and follow a rename). Undoable. */
export function setTableCf(table: string, cf: DataCf): void {
  mapTable(table, (tb) => {
    const { cf: _old, ...rest } = tb;
    return cf.rules.length || cf.scales.length ? { ...rest, cf } : rest;
  });
}

/** Sets the 0/1 value of a settings table (plan template: count a zero result as reported). */
export function setPlanSettingAction(table: string, value: 0 | 1): void {
  mapTable(table, (tb) => ({ ...tb, rows: tb.rows.map((r) => [r[0], value]) }));
}

/** Replays recorded steps on a table as ONE undoable change. */
export function applyRecipeAction(table: string, steps: Step[]): StepResult[] {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return [];
  const r = applyRecipe(t, steps);
  if (r.results.some((x) => x.ok && x.changed > 0)) mapTable(table, () => ({ ...r.table, name: t.name }));
  return r.results;
}

/** Stores the cleaning steps with the table (null removes them) so the import can be re-run on a newer file. */
export function setTableLink(table: string, steps: Step[] | null): void {
  mapTable(table, (tb) => (steps ? linkSteps(tb, steps) : unlink(tb)));
}

/** Replaces a table by its refreshed version as ONE undoable change. */
export function commitRefresh(table: string, next: Table): void {
  mapTable(table, () => ({ ...next, name: table }));
}

/** Adds a reshaped table (a new table; the source is untouched) and selects it. */
export function addReshaped(t: Table): string { return addTables([t])[0]; }

export function transformColumnAction(table: string, col: number, kind: TransformKind, bins: number): { note?: string } | { error: string } {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return { error: 'no_table' };
  const r = addTransformed(t, col, kind, bins);
  if ('error' in r) return r;
  mapTable(table, () => r.table);
  recorder.push({ k: 'transform', col: t.columns[col].name, kind, bins });
  return { note: r.note };
}

export function removeDuplicateRows(table: string, cols?: number[]): number {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return 0;
  const r = dedupeRows(t, cols);
  if (r.removed) mapTable(table, (tb) => ({ ...tb, rows: r.rows }));
  recorder.push({ k: 'dedupe', cols: cols && cols.length ? cols.map((c) => t.columns[c].name) : undefined });
  return r.removed;
}

export function findReplace(table: string, o: FindOpts): number {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return 0;
  const r = replaceIn(t, o);
  if (!r.changed) return 0;
  const g = guardEdits(t, r.rows);
  if (g.skipped < r.changed) mapTable(table, (tb) => ({ ...tb, rows: g.rows }));
  return r.changed - g.skipped;
}

export function pasteRows(table: string, grid: string[][]): { added: number; bad: number } {
  const t = getState().tables.find((x) => x.name === table);
  if (!t) return { added: 0, bad: 0 };
  const r = appendPasted(t, grid);
  const adm = admitChecked(t, r.rows.slice(t.rows.length));
  if (adm.refused.length) toast('error', summarizeRefused(t, adm.refused, getState().lang === 'fa'), 6000);
  mapTable(table, (tb) => ({ ...tb, rows: [...tb.rows, ...adm.rows] }));
  return { added: adm.rows.length, bad: r.bad + adm.refused.length };
}

export function renameTable(oldName: string, name: string): boolean {
  const n = name.trim();
  if (!n || (n.toLowerCase() !== oldName.toLowerCase() && getState().tables.some((t) => t.name.toLowerCase() === n.toLowerCase()))) return false;
  setState((s) => ({
    ...touchTables(renameTableInDesign(s.tables.map((t) => (t.name === oldName ? { ...t, name: n } : t)), oldName, n)),
    selectedTable: s.selectedTable === oldName ? n : s.selectedTable,
    relations: s.relations.map((r) => ({ ...r, fromTable: r.fromTable === oldName ? n : r.fromTable, toTable: r.toTable === oldName ? n : r.toTable })),
  }));
  return true;
}

export function duplicateTable(name: string): string | null {
  const t = getState().tables.find((x) => x.name === name);
  if (!t) return null;
  const copy = uniqueName(`${name}_copy`, getState().tables.map((x) => x.name));
  replaceTable({ ...t, name: copy, columns: t.columns.map((c) => ({ ...c })), rows: t.rows.map((r) => r.slice()) });
  return copy;
}

/** Converts a column to a new type. Returns how many non-empty values could not be converted (they become empty). */
export function changeColumnType(table: string, col: number, type: ColType): number {
  let lost = 0;
  mapTable(table, (tb) => {
    const rows = tb.rows.map((r) => {
      const v = r[col];
      if (v === null) return r;
      const out = coerce(v, type);
      if (out === undefined) lost++;
      const copy = r.slice();
      copy[col] = out === undefined ? null : out;
      return copy;
    });
    return normalizeDesign({ ...tb, columns: tb.columns.map((c, i) => (i === col ? { ...c, type } : c)), rows });
  });
  return lost;
}

// --------------------------------------------------------------- relations

/** Saves the table design: primary key and the per-column rules. Returns the problems of the data already in the table (nothing is changed or removed). */
export function setTableDesign(table: string, pk: string[], specs: Record<string, Column['spec'] | undefined>, rules?: Table['rules']): number {
  mapTable(table, (tb) => normalizeDesign({ ...tb, pk, ...(rules ? { rules } : {}), columns: tb.columns.map((c) => { const { spec: _s, ...rest } = c; const sp = specs[c.name]; return sp ? { ...rest, spec: sp } : rest; }) }));
  const t = getState().tables.find((x) => x.name === table);
  return t ? auditTable(t, getState().tables).length : 0;
}

/** Puts the rows of an action-query plan into the project. Refuses when the plan has violations or the table changed since it was planned. */
export function applyActionPlan(plan: import('../core/actionQuery').ActionPlan): { ok: boolean; reason?: 'violations' | 'stale' | 'exists' } {
  if (plan.violations.length) return { ok: false, reason: 'violations' };
  const cur = getState().tables.find((t) => t.name === plan.table);
  if (plan.kind === 'make') {
    if (cur) return { ok: false, reason: 'exists' };
    addTables([plan.after]);
    return { ok: true };
  }
  if (cur !== plan.before) return { ok: false, reason: 'stale' };
  if (plan.cascade) {
    const now = getState().tables;
    if (now.length !== plan.cascade.base.length || now.some((x, i) => x !== plan.cascade!.base[i])) return { ok: false, reason: 'stale' };
    commitPlanned(plan.cascade.tables);
    return { ok: true };
  }
  mapTable(plan.table, (tb) => ({ ...tb, rows: plan.after.rows }));
  return { ok: true };
}

export function addRelation(
  fromTable: string,
  fromColumn: string,
  toTable: string,
  toColumn: string,
): boolean {
  if (fromTable === toTable) return false;
  const s = getState();
  const dup = s.relations.some(
    (r) =>
      (r.fromTable === fromTable && r.fromColumn === fromColumn && r.toTable === toTable && r.toColumn === toColumn) ||
      (r.fromTable === toTable && r.fromColumn === toColumn && r.toTable === fromTable && r.toColumn === fromColumn),
  );
  if (dup) return false;
  setState({ relations: [...s.relations, { id: uid('rel'), fromTable, fromColumn, toTable, toColumn }] });
  return true;
}

export function updateRelation(id: string, patch: Partial<Omit<Relation, 'id'>>): void {
  setState((s) => ({ relations: s.relations.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
}

/** Swaps the "from" and "to" ends of a relation (and the join type's side). */
export function flipRelation(id: string): void {
  setState((s) => ({
    relations: s.relations.map((r) => (r.id === id ? { ...r, fromTable: r.toTable, fromColumn: r.toColumn, toTable: r.fromTable, toColumn: r.fromColumn, join: r.join === 'LEFT' ? 'RIGHT' : r.join === 'RIGHT' ? 'LEFT' : r.join, card: r.card === 'N:1' ? '1:N' : r.card === '1:N' ? 'N:1' : r.card } : r)),
  }));
}

export function deleteRelation(id: string): void {
  setState((s) => ({ relations: s.relations.filter((r) => r.id !== id) }));
}

/** Detects relations automatically and adds them. Returns how many were added. */
export function detectRelations(): number {
  const s = getState();
  const found = suggestRelations(s.tables, s.relations);
  if (found.length > 0) setState({ relations: [...s.relations, ...found] });
  return found.length;
}

export function setTablePos(name: string, x: number, y: number): void {
  setState((s) => ({ layout: { ...s.layout, [name]: { x, y } } }));
}

export function setLayout(layout: Record<string, TablePos>): void {
  setState({ layout });
}

export function resetLayout(): void {
  setState({ layout: {} });
}

// ----------------------------------------------------------------- queries

export function newQuery(name: string, base: string | null = null): string {
  const q = { ...emptyQuery(uid('q'), name), base };
  setState((s) => ({ queries: [...s.queries, q], activeQueryId: q.id }));
  return q.id;
}

export function updateQuery(id: string, fn: (q: QueryDef) => QueryDef): void {
  setState((s) => ({ queries: s.queries.map((q) => (q.id === id ? fn(q) : q)) }));
}

export function deleteQuery(id: string): void {
  setState((s) => {
    const queries = s.queries.filter((q) => q.id !== id);
    return {
      queries,
      // widgets keep their place but lose their data source
      dashboards: s.dashboards.map((d) => ({
        ...d,
        widgets: d.widgets.map((w) => (w.queryId === id ? { ...w, queryId: null } : w)),
      })),
      activeQueryId: s.activeQueryId === id ? (queries[queries.length - 1]?.id ?? null) : s.activeQueryId,
    };
  });
}

export function duplicateQuery(id: string, name: string): void {
  const src = getState().queries.find((q) => q.id === id);
  if (!src) return;
  // Fresh ids inside so edits to the copy never touch the original.
  const idMap = new Map<string, string>();
  const fields = src.fields.map((f) => {
    const nid = uid('f');
    idMap.set(f.id, nid);
    return { ...f, id: nid };
  });
  const copy: QueryDef = {
    ...src,
    id: uid('q'),
    name,
    fields,
    joins: src.joins.map((j) => ({ ...j, id: uid('j') })),
    filters: src.filters.map((f) => ({ ...f, id: uid('flt') })),
    orders: src.orders.map((o) => ({ ...o, id: uid('o'), fieldId: idMap.get(o.fieldId) ?? o.fieldId })),
  };
  setState((s) => ({ queries: [...s.queries, copy], activeQueryId: copy.id }));
}

export function setActiveQuery(id: string): void {
  setState({ activeQueryId: id });
}

// ------------------------------------------------------------------ project

export function loadProject(p: ProjectSnapshot): void {
  setUdfTrusted(false);
  setState({ accessLevel: 'admin', accessConfig: null });
  setState((s) => ({
    projectName: p.name,
    ...touchTables(p.tables),
    relations: p.relations,
    queries: p.queries,
    activeQueryId: p.queries[0]?.id ?? null,
    layout: p.layout,
    dashboards: p.dashboards,
    activeDashboardId: p.dashboards[0]?.id ?? null,
    presentations: p.presentations,
    activePresentationId: p.presentations[0]?.id ?? null,
    reports: p.reports,
    activeReportId: p.reports[0]?.id ?? null,
    forms: p.forms,
    activeFormId: p.forms[0]?.id ?? null,
    apps: p.apps.map((a) => migrateApp(a, p.queries)),
    activeAppId: p.apps[0]?.id ?? null,
    surveys: p.surveys ?? [],
    activeSurveyId: p.surveys?.[0]?.id ?? null,
    decisions: p.decisions ?? [],
    activeDecisionId: p.decisions?.[0]?.id ?? null,
    sheets: p.sheets,
    activeSheetId: p.sheets[0]?.id ?? null,
    themes: p.themes,
    functions: p.functions ?? [],
    selectedTable: p.tables[0]?.name ?? null,
    ...startPatch(p.open, s.view),
  }));
  clearUndo();
  // a project with PINs opens read-only; unlocking asks for a PIN (see AccessDialog)
  if (p.access) setState({ accessConfig: p.access, accessLevel: 'viewer' });
}

// ------------------------------------------------------------------ access levels (core/access.ts)
let lastBlockedToast = 0;
onAccessBlocked((level) => {
  const now = Date.now();
  if (now - lastBlockedToast < 2500) return;
  lastBlockedToast = now;
  const fa = getState().lang === 'fa';
  toast('info', level === 'viewer'
    ? (fa ? 'این پروژه فقط‌خواندنی است. برای ویرایش، قفل را با PIN باز کن (🔒 بالا).' : 'This project is read-only. Unlock it with a PIN to edit (🔒 at the top).')
    : (fa ? 'سطح «ورود داده» ساختار را تغییر نمی‌دهد (ستون، جدول، پرس‌وجو، داشبورد…). برای این کار PIN مدیر لازم است.' : 'The data-entry level cannot change the structure (columns, tables, queries, dashboards…). The admin PIN is needed.'), 6000);
});

/** Admin only: sets (or removes, with null) the PINs stored with the project. */
export function setAccessConfig(cfg: AccessConfig | null): void {
  if (getState().accessLevel !== 'admin') return;
  setState({ accessConfig: cfg });
}
/** After a correct PIN: the level it unlocked. */
export function setAccessLevel(l: Level): void {
  setState({ accessLevel: l });
}

/** Puts a merged snapshot (core/mergeProject.ts) into the open project. Functions that came from another file are untrusted until re-approved. */
export function applyMergedProject(p: ProjectSnapshot, addedFunctions: boolean): void {
  if (addedFunctions) setUdfTrusted(false);
  setState(() => ({
    ...touchTables(p.tables),
    relations: p.relations,
    queries: p.queries,
    layout: p.layout,
    dashboards: p.dashboards,
    presentations: p.presentations,
    reports: p.reports,
    forms: p.forms,
    apps: p.apps.map((a) => migrateApp(a, p.queries)),
    surveys: p.surveys ?? [],
    decisions: p.decisions ?? [],
    sheets: p.sheets,
    themes: p.themes,
    functions: p.functions ?? [],
  }));
}

export function newProject(): void {
  setState({ accessLevel: 'admin', accessConfig: null });
  setState(() => ({
    projectName: '',
    ...touchTables([]),
    relations: [],
    queries: [],
    activeQueryId: null,
    layout: {},
    dashboards: [],
    activeDashboardId: null,
    presentations: [],
    activePresentationId: null,
    reports: [],
    activeReportId: null,
    forms: [],
    activeFormId: null,
    apps: [],
    activeAppId: null,
    surveys: [],
    activeSurveyId: null,
    decisions: [],
    activeDecisionId: null,
    sheets: [],
    activeSheetId: null,
    themes: [],
    functions: [],
    selectedTable: null,
    view: 'data',
  }));
}

// ----------------------------------------------------------------- imports

export function queueImports(drafts: import('../core/importers').ImportDraft[]): void {
  if (drafts.length > 0) setState((s) => ({ pendingImports: [...s.pendingImports, ...drafts] }));
}

export function clearImports(): void {
  setState({ pendingImports: [] });
}

export function updateDraft(index: number, draft: import('../core/importers').ImportDraft): void {
  setState((s) => ({ pendingImports: s.pendingImports.map((d, i) => (i === index ? draft : d)) }));
}

export function removeDraft(index: number): void {
  setState((s) => ({ pendingImports: s.pendingImports.filter((_, i) => i !== index) }));
}

// -------------------------------------------------------------- dashboards

export function newDashboard(name: string): string {
  const d: Dashboard = { id: uid('dash'), name, widgets: [], filters: [] };
  setState((s) => ({ dashboards: [...s.dashboards, d], activeDashboardId: d.id }));
  return d.id;
}

export function updateDashboard(id: string, fn: (d: Dashboard) => Dashboard): void {
  setState((s) => ({ dashboards: s.dashboards.map((d) => (d.id === id ? fn(d) : d)) }));
}

export function setActiveDashboard(id: string): void {
  setState({ activeDashboardId: id });
}

export function deleteDashboard(id: string): void {
  setState((s) => {
    const dashboards = s.dashboards.filter((d) => d.id !== id);
    return {
      dashboards,
      activeDashboardId: s.activeDashboardId === id ? (dashboards[dashboards.length - 1]?.id ?? null) : s.activeDashboardId,
    };
  });
}

export function duplicateDashboard(id: string, name: string): void {
  const src = getState().dashboards.find((d) => d.id === id);
  if (!src) return;
  const idMap = new Map<string, string>();
  const widgets = src.widgets.map((w) => {
    const nid = uid('w');
    idMap.set(w.id, nid);
    return { ...w, id: nid, rect: { ...w.rect } };
  });
  const copy: Dashboard = {
    id: uid('dash'),
    name,
    widgets,
    filters: src.filters.map((f) => ({ ...f, id: uid('flt'), values: [...f.values], sourceWidgetId: f.sourceWidgetId ? idMap.get(f.sourceWidgetId) : undefined })),
  };
  setState((s) => ({ dashboards: [...s.dashboards, copy], activeDashboardId: copy.id }));
}

// ----------------------------------------------------------- presentations

export function newPresentation(name: string, slide: Slide): string {
  const p: Presentation = { id: uid('pres'), name, slides: [slide] };
  setState((s) => ({ presentations: [...s.presentations, p], activePresentationId: p.id }));
  return p.id;
}

/** A new presentation made from a ready deck (slides + master). */
export function newPresentationFromDeck(name: string, deck: { slides: Slide[]; master: SlideEl[] }): string {
  const p: Presentation = { id: uid('pres'), name, slides: deck.slides, master: deck.master.length ? deck.master : undefined };
  setState((s) => ({ presentations: [...s.presentations, p], activePresentationId: p.id }));
  return p.id;
}

export function updatePresentation(id: string, fn: (p: Presentation) => Presentation): void {
  setState((s) => ({ presentations: s.presentations.map((p) => (p.id === id ? fn(p) : p)) }));
}

export function setActivePresentation(id: string): void {
  setState({ activePresentationId: id });
}

export function deletePresentation(id: string): void {
  setState((s) => {
    const presentations = s.presentations.filter((p) => p.id !== id);
    return {
      presentations,
      activePresentationId: s.activePresentationId === id ? (presentations[presentations.length - 1]?.id ?? null) : s.activePresentationId,
    };
  });
}

// ----------------------------------------------------------------- reports

export function newReport(name: string): string {
  const r: Report = { id: uid('rep'), name, html: '' };
  setState((s) => ({ reports: [...s.reports, r], activeReportId: r.id }));
  return r.id;
}

/** Adds HTML to the end of the active report (creating one if needed); the editor loads it when the Reports page opens. */
export function appendToActiveReport(html: string, newName: string): void {
  let id = getState().activeReportId;
  if (!id || !getState().reports.some((r) => r.id === id)) id = getState().reports[0]?.id ?? newReport(newName);
  const cur = getState().reports.find((r) => r.id === id);
  setState((st) => ({ reports: st.reports.map((r) => (r.id === id ? { ...r, html: (cur?.html ?? '') + html } : r)), activeReportId: id }));
}

/** Updates a report without touching the open editor (it owns its own text while it is mounted). */
export function updateReport(id: string, patch: Partial<Omit<Report, 'id'>>): void {
  setState((s) => ({ reports: s.reports.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
}

export function setActiveReport(id: string): void {
  setState({ activeReportId: id });
}

export function deleteReport(id: string): void {
  setState((s) => {
    const reports = s.reports.filter((r) => r.id !== id);
    return { reports, activeReportId: s.activeReportId === id ? (reports[reports.length - 1]?.id ?? null) : s.activeReportId };
  });
}

// ------------------------------------------------------------------- forms

export function newForm(name: string, queryId: string | null, html = ''): string {
  const f: Form = { id: uid('frm'), name, html, queryId };
  setState((s) => ({ forms: [...s.forms, f], activeFormId: f.id }));
  return f.id;
}

/** Builds a master–detail print form (parent record + its child rows) from a relation, with the two saved queries it needs. */
export function createMasterDetailForm(relationId: string): string | null {
  const st = getState();
  const rel = st.relations.find((r) => r.id === relationId);
  if (!rel) return null;
  const fa = st.lang === 'fa';
  const taken = st.forms.flatMap((f) => (f.sources ?? []).map((x) => x.alias.toLowerCase()));
  const md = buildMasterDetailForm(rel, st.tables, fa, taken);
  if (!md) { toast('error', fa ? 'برای رابطهٔ چند به چند فرم اصلی–جزئی ساخته نمی‌شود.' : 'A master–detail form needs a one-to-many relation.'); return null; }
  const uniq = (base: string, used: string[]) => { let n = base; let i = 2; while (used.includes(n)) n = `${base} ${i++}`; return n; };
  const qNames = st.queries.map((q) => q.name);
  const pName = uniq(md.parentTable, qNames);
  const cName = uniq(md.childTable, [...qNames, pName]);
  const pq = newQuery(pName); updateQuery(pq, (q) => ({ ...q, manualSql: md.parentSql }));
  const cq = newQuery(cName); updateQuery(cq, (q) => ({ ...q, manualSql: md.childSql }));
  const fid = newForm(uniq(`${md.parentTable} – ${md.childTable}`, st.forms.map((f) => f.name)), pq, md.html);
  updateForm(fid, { sources: [{ id: uid('fs'), alias: md.alias, queryId: cq, mainCol: md.parentCol, col: md.childCol }] });
  toast('success', fa ? 'فرم اصلی–جزئی ساخته شد.' : 'Master–detail form created.', 4000);
  setView('forms');
  return fid;
}

/** Updates a form without touching the open editor (it owns its own text while it is mounted). */
export function updateForm(id: string, patch: Partial<Omit<Form, 'id'>>): void {
  setState((s) => ({ forms: s.forms.map((f) => (f.id === id ? { ...f, ...patch } : f)) }));
}

export function setActiveForm(id: string): void {
  setState({ activeFormId: id });
}

export function deleteForm(id: string): void {
  setState((s) => {
    const forms = s.forms.filter((f) => f.id !== id);
    return { forms, activeFormId: s.activeFormId === id ? (forms[forms.length - 1]?.id ?? null) : s.activeFormId };
  });
}

// ----------------------------------------------------------------- surveys

export function newSurvey(sv: Omit<Survey, 'id'>): string {
  const s: Survey = { ...sv, id: uid('svy') };
  setState((st) => ({ surveys: [...st.surveys, s], activeSurveyId: s.id }));
  return s.id;
}

export function updateSurvey(id: string, patch: Partial<Omit<Survey, 'id'>>): void {
  setState((s) => ({ surveys: s.surveys.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
}

export function setActiveSurvey(id: string): void {
  setState({ activeSurveyId: id });
}

export function deleteSurvey(id: string): void {
  setState((s) => {
    const surveys = s.surveys.filter((x) => x.id !== id);
    return { surveys, activeSurveyId: s.activeSurveyId === id ? (surveys[surveys.length - 1]?.id ?? null) : s.activeSurveyId };
  });
}

// --------------------------------------------------------------- decisions

/** Creates the empty response table + survey that asks experts to compare the criteria of a decision; returns the table name. */
export function createExpertSurvey(d: DecisionDef, lang: 'en' | 'fa'): string {
  const def = expertSurveyFor(d, lang);
  const [tableName] = addTables([def.table]);
  newSurvey({ name: def.name, table: tableName, questions: def.questions.map((q) => ({ ...q, id: uid('q') })), idCol: def.idCol, intro: def.intro });
  return tableName;
}


export function newDecision(d: DecisionDef): string {
  setState((st) => ({ decisions: [...st.decisions, d], activeDecisionId: d.id }));
  return d.id;
}

export function updateDecision(id: string, patch: Partial<Omit<DecisionDef, 'id'>>): void {
  setState((s) => ({ decisions: s.decisions.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
}

export function setActiveDecision(id: string): void {
  setState({ activeDecisionId: id });
}

export function deleteDecision(id: string): void {
  setState((s) => {
    const decisions = s.decisions.filter((x) => x.id !== id);
    return { decisions, activeDecisionId: s.activeDecisionId === id ? (decisions[decisions.length - 1]?.id ?? null) : s.activeDecisionId };
  });
}

// -------------------------------------------------------------------- apps

export function newApp(name: string, mode: AppMode, source?: { kind: 'table' | 'query'; ref: string; name: string }): string {
  const a: AppDef = emptyApp(uid('app'), name, getState().lang, mode, source ? { id: 's1', ...source } : undefined);
  setState((s) => ({ apps: [...s.apps, a], activeAppId: a.id }));
  return a.id;
}

export function addApp(app: AppDef): void {
  setState((s) => ({ apps: [...s.apps, app], activeAppId: app.id }));
}

/** Adds a row typed by a live app. `values` are the raw texts in column order; an error names the column that was invalid. */
/** `force`: the user saw the warnings (limits of columns marked "only warn") and chose to save anyway. */
export function appInsertRow(table: string, values: string[], force = false): { ok: true } | { ok: false; error: string; fields?: string[]; warn?: boolean } {
  const st = getState();
  const t = st.tables.find((x) => x.name === table);
  if (!t) return { ok: false, error: 'no table' };
  const row: Cell[] = [];
  for (let i = 0; i < t.columns.length; i++) {
    const v = coerce(values[i] ?? '', t.columns[i].type);
    if (v === undefined) return { ok: false, error: `${tr('app.badValue')}${t.columns[i].name}`, fields: [t.columns[i].name] };
    row.push(v);
  }
  if (row.every((v) => v === null)) return { ok: false, error: tr('app.emptyRow') };
  // the same rules as typing into the table: defaults and autonumbers are filled in, then required / unique / limits / pattern / list / lookup are checked
  const fa = st.lang === 'fa';
  const adm = admitRows(t, [row], st.tables);
  if (adm.refused.length) {
    const errs = adm.refused[0].errors;
    const fields = [...new Set(errs.map((e) => t.columns[e.col]?.name).filter((n): n is string => !!n))];
    return { ok: false, error: errs.map((e) => describeError(t, e, fa)).join(' · '), fields };
  }
  const final = adm.rows[0];
  if (!force) {
    const soft = checkRow(t, final, null, st.tables).filter((e) => e.soft);
    if (soft.length) return { ok: false, warn: true, error: soft.map((e) => describeError(t, e, fa)).join(' · '), fields: [...new Set(soft.map((e) => t.columns[e.col]?.name).filter((n): n is string => !!n))] };
  }
  if (hasIntegrity(st.relations)) {
    const orphan = orphanErrors(st.tables, st.relations, table, final, fa);
    if (orphan.length) return { ok: false, error: orphan.join(' · ') };
  }
  mapTable(table, (tb) => ({ ...tb, rows: [...tb.rows, final] }));
  void afterRecordAdded(table, final);
  return { ok: true };
}

/** Several cells of one row typed in a live app, as one undo step. */
export function appEditRow(table: string, row: number, values: Record<string, string>, before: Record<string, string>, force = false): { ok: true } | { ok: false; error: string; fields?: string[]; warn?: boolean } {
  const st = getState();
  const r = editRow(st.tables, st.relations, table, row, values, before, st.lang === 'fa', force);
  if (!r.ok) return r;
  if (r.changed) mapTable(table, (tb) => ({ ...tb, rows: tb.rows.map((x, i) => (i === row ? r.row : x)) }));
  return { ok: true };
}

/** An app that should open running rather than in the designer. */
let runNext = '';
export function takeRunApp(id: string): boolean {
  if (runNext !== id) return false;
  runNext = '';
  return true;
}

/** A live app over the plan table itself, to type the results of a month. */
export function createPlanEntryApp(month: number): boolean {
  const st = getState();
  const made = planEntryApp(st.tables, month, st.lang, st.projectName);
  if (!made) return false;
  const app = { ...made, name: uniqueName(made.name, st.apps.map((a) => a.name)) };
  runNext = app.id;
  setState((s) => ({ apps: [...s.apps, app], activeAppId: app.id, view: 'apps' }));
  return true;
}

export function updateApp(id: string, patch: Partial<Omit<AppDef, 'id'>>): void {
  setState((s) => ({ apps: s.apps.map((a) => (a.id === id ? { ...a, ...patch } : a)) }));
}

export function setActiveApp(id: string): void {
  setState({ activeAppId: id });
}

export function deleteApp(id: string): void {
  setState((s) => {
    const apps = s.apps.filter((a) => a.id !== id);
    return { apps, activeAppId: s.activeAppId === id ? (apps[apps.length - 1]?.id ?? null) : s.activeAppId };
  });
}

// ------------------------------------------------------------------ sheets

export function addSheet(sheet: Sheet, activate = true): void {
  setState((s) => ({ sheets: [...s.sheets, sheet], activeSheetId: activate ? sheet.id : s.activeSheetId }));
}

/** Replaces the sheet list (structural edits touch several sheets at once). */
/** Persian ی / ک everywhere they were typed or imported as Arabic. One undo step for the tables and one for the sheets. */
export function fixArabicLetters(): void {
  const st = getState();
  const r = fixLetters(st);
  if (!r.cells) return;
  if (r.tables.some((t, i) => t !== st.tables[i])) setState(touchTables(r.tables));
  if (r.sheets.some((x, i) => x !== st.sheets[i])) { sheetUndo.push(st.sheets); setState({ sheets: r.sheets }); }
  setState({ queries: r.queries });
  toast('success', st.lang === 'fa' ? `${r.cells} خانه درست شد.` : `${r.cells} cell(s) fixed.`);
}

export function setSheets(fn: (sheets: Sheet[]) => Sheet[]): void {
  setState((s) => {
    const sheets = fn(s.sheets);
    return sheets === s.sheets ? {} : { sheets, activeSheetId: sheets.some((x) => x.id === s.activeSheetId) ? s.activeSheetId : (sheets[0]?.id ?? null) };
  });
}

export function updateSheet(id: string, fn: (s: Sheet) => Sheet): void {
  setState((s) => {
    const cur = s.sheets.find((x) => x.id === id);
    if (!cur) return {};
    const next = fn(cur);
    return next === cur ? {} : { sheets: s.sheets.map((x) => (x.id === id ? next : x)) };
  });
}

export function setActiveSheet(id: string): void {
  setState({ activeSheetId: id });
}

export function deleteSheet(id: string): void {
  setState((s) => {
    const sheets = s.sheets.filter((x) => x.id !== id);
    return { sheets, activeSheetId: s.activeSheetId === id ? (sheets[sheets.length - 1]?.id ?? null) : s.activeSheetId };
  });
}

/** Replaces the rows/columns of an existing table (or adds it when the name is free). */
export function replaceTable(table: Table): void {
  setState((s) => {
    const has = s.tables.some((t) => t.name === table.name);
    const tables = has ? s.tables.map((t) => (t.name === table.name ? table : t)) : [...s.tables, table];
    const cols = new Set(table.columns.map((c) => c.name));
    const relations = s.relations.filter((r) => (r.fromTable !== table.name || cols.has(r.fromColumn)) && (r.toTable !== table.name || cols.has(r.toColumn)));
    return { ...touchTables(tables), relations, selectedTable: table.name };
  });
}

// ------------------------------------------------------------ presentation themes

export function saveTheme(theme: DeckTheme): void {
  setState((s) => ({ themes: s.themes.some((x) => x.id === theme.id) ? s.themes.map((x) => (x.id === theme.id ? theme : x)) : [...s.themes, theme] }));
}

export function deleteTheme(id: string): void {
  setState((s) => ({
    themes: s.themes.filter((x) => x.id !== id),
    // slides that used it fall back to the default look
    presentations: s.presentations.map((p) => ({ ...p, slides: p.slides.map((sl) => (sl.theme === id ? { ...sl, theme: 'plain' } : sl)) })),
  }));
}


// ------------------------------------------------------------ custom functions

/** Replaces the custom function list. Saving functions yourself means you trust them in this session. */
export function setFunctions(list: CustomFn[]): void {
  setState({ functions: list });
  setUdfTrusted(true);
}


// ------------------------------------------------------------------ progress

export function setProgress(p: { label: string; pct: number } | null): void {
  setState({ progress: p });
}

/** Leaves the full-screen runner and shows the whole workspace. */
export function exitKiosk(): void {
  if (getState().kioskLock) return;
  setState(() => ({ kiosk: false }));
}

type OpenAt = { view: 'dashboard' | 'present' | 'apps' | 'forms'; id: string; kiosk?: boolean; lock?: boolean } | undefined | null;
function startPatch(o: OpenAt, current: View) {
  return {
    kiosk: !!o?.kiosk && (!!o.lock || typeof location === 'undefined' || location.hash !== '#full'),
    kioskLock: !!o?.kiosk && !!o.lock,
    view: o ? o.view : current,
    ...(o?.view === 'dashboard' ? { activeDashboardId: o.id } : {}),
    ...(o?.view === 'present' ? { activePresentationId: o.id } : {}),
    ...(o?.view === 'apps' ? { activeAppId: o.id } : {}),
    ...(o?.view === 'forms' ? { activeFormId: o.id } : {}),
  };
}

/** A standalone file always starts where its maker chose, even when the browser holds a newer auto-saved copy of the data. */
export function applyStart(o: OpenAt): void {
  if (o) setState((s) => startPatch(o, s.view));
}

/** Replaces (or adds) a table that is computed from other data, without an undo step: undoing the data re-derives it. */
function setDerivedTable(t: Table): string {
  setState((s) => ({
    tables: s.tables.some((x) => x.name === t.name) ? s.tables.map((x) => (x.name === t.name ? { ...x, columns: t.columns, rows: t.rows } : x)) : [...s.tables, t],
    tablesVersion: s.tablesVersion + 1,
  }));
  return t.name;
}

/** Rebuilds the published tables of every survey that has automatic updates on; leaves unchanged tables alone. */
export function republishSurveys(): void {
  const st = getState();
  for (const sv of st.surveys) {
    if (!sv.published?.auto) continue;
    const t = getState().tables.find((x) => x.name === sv.table);
    if (!t) continue;
    const built = buildResultTables(sv, t, resultLabels(st.lang));
    const cur = getState().tables;
    const same = sameTable(cur.find((x) => x.name === sv.published!.results), built.results) && sameTable(cur.find((x) => x.name === sv.published!.summary), built.summary);
    if (same) continue;
    const a = setDerivedTable(built.results);
    const b = setDerivedTable(built.summary);
    updateSurvey(sv.id, { published: { ...sv.published, results: a, summary: b, n: built.counts.valid.length, held: built.counts.all - built.counts.valid.length } });
  }
}

/** Creates the monthly report (plan vs actual, budget, income) of one month and opens it. */
export function createMonthlyReport(month: number): boolean {
  const st = getState();
  const m = monthlyMonths(st.tables).months.find((x) => x.no === month);
  if (!m) return false;
  const base = st.lang === 'fa' ? `گزارش ماهانه — ${monthName(m.label)}` : `Monthly report — ${monthName(m.label)}`;
  const id = newReport(uniqueName(base, st.reports.map((r) => r.name)));
  updateReport(id, { html: monthlyReportHtml(st.tables, month, st.lang, st.projectName) });
  setState({ view: 'report', activeReportId: id });
  return true;
}

/** The dashboard of forecast and actual (live), with its month filter on `month`. */
export function createPlanDashboard(month: number): boolean {
  const st = getState();
  const made = planDashboard(st.tables, month, st.lang);
  if (!made) return false;
  // queries made before under the same name are brought up to date instead of piling up
  const remap = new Map<string, string>();
  const queries = [...st.queries];
  for (const q of made.queries) {
    const at = queries.findIndex((x) => x.name === q.name);
    if (at >= 0) { remap.set(q.id, queries[at].id); queries[at] = { ...q, id: queries[at].id }; } else queries.push(q);
  }
  const widgets = made.dashboard.widgets.map((w) => ({ ...w, queryId: w.queryId ? (remap.get(w.queryId) ?? w.queryId) : null }));
  const dash = { ...made.dashboard, name: uniqueName(made.dashboard.name, st.dashboards.map((d) => d.name)), widgets };
  setState((s) => ({ queries, dashboards: [...s.dashboards, dash], activeDashboardId: dash.id, view: 'dashboard' }));
  return true;
}

/** Slides of one month's forecast and actual. */
export function createMonthlyPresentation(month: number): boolean {
  const st = getState();
  const m = monthlyMonths(st.tables).months.find((x) => x.no === month);
  if (!m) return false;
  const base = st.lang === 'fa' ? `ارائهٔ ماهانه — ${monthName(m.label)}` : `Monthly slides — ${monthName(m.label)}`;
  newPresentationFromDeck(uniqueName(base, st.presentations.map((p) => p.name)), { slides: monthlyDeck(st.tables, month, st.lang, st.projectName), master: [] });
  setState({ view: 'present' });
  return true;
}

/** An app showing forecast beside actual, month by month. */
export function createPlanApp(): boolean {
  const st = getState();
  const made = planApp(st.tables, st.lang, st.projectName);
  if (!made) return false;
  const [q] = made.queries;
  const old = st.queries.find((x) => x.name === q.name);
  const queries = old ? st.queries.map((x) => (x.id === old.id ? { ...q, id: old.id } : x)) : [...st.queries, q];
  const app = { ...made.app, name: uniqueName(made.app.name, st.apps.map((a) => a.name)), sources: made.app.sources.map((s) => ({ ...s, ref: old?.id ?? q.id })) };
  setState((s) => ({ queries, apps: [...s.apps, app], activeAppId: app.id, view: 'apps' }));
  return true;
}

/** Creates a report from a survey's valid responses (summary, method, per-question results, group comparisons, reliability) and opens it. */
export function createSurveyReport(surveyId: string): boolean {
  const st = getState();
  const sv = st.surveys.find((x) => x.id === surveyId);
  const t = sv && st.tables.find((x) => x.name === sv.table);
  if (!sv || !t) return false;
  const name = uniqueName(`${sv.name} — ${st.lang === 'fa' ? 'گزارش' : 'Report'}`, st.reports.map((r) => r.name));
  const id = newReport(name);
  updateReport(id, { html: surveyReportHtml(sv, t, st.lang) });
  setState({ view: 'report', activeReportId: id });
  return true;
}

/** Creates (or refreshes the queries of) a ready-made dashboard from a survey's published tables. Returns false when nothing is published. */
export function createSurveyDashboard(surveyId: string, text: Parameters<typeof surveyDashboard>[4]): boolean {
  const st = getState();
  const sv = st.surveys.find((x) => x.id === surveyId);
  const pub = sv?.published;
  const results = pub && st.tables.find((x) => x.name === pub.results);
  const summary = pub && st.tables.find((x) => x.name === pub.summary);
  if (!sv || !results || !summary) return false;
  const made = surveyDashboard(sv, results, summary, resultLabels(st.lang), text);
  // reuse queries of an earlier dashboard of this survey (same name) and point the new widgets at them
  const remap = new Map<string, string>();
  const queries = [...st.queries];
  for (const q of made.queries) {
    const old = queries.findIndex((x) => x.name === q.name);
    if (old >= 0) { remap.set(q.id, queries[old].id); queries[old] = { ...queries[old], ...q, id: queries[old].id }; } else queries.push(q);
  }
  const widgets = made.dashboard.widgets.map((w) => ({ ...w, queryId: w.queryId ? (remap.get(w.queryId) ?? w.queryId) : null }));
  const name = uniqueName(made.dashboard.name, st.dashboards.map((d) => d.name));
  const dash = { ...made.dashboard, name, widgets };
  setState((s) => ({ queries, dashboards: [...s.dashboards, dash], activeDashboardId: dash.id }));
  return true;
}

/**
 * One click from a survey to a ready presentation: publishes the results, builds the survey dashboard and puts its widgets on slides
 * (title, key numbers, one slide per chart/table). Returns false when the survey has no questions or answers.
 */
export function createSurveyPresentation(surveyId: string, text: Parameters<typeof surveyDashboard>[4] & { slides: { subtitle: (n: number) => string; keys: string; suffix: string } }): boolean {
  const st0 = getState();
  const sv = st0.surveys.find((x) => x.id === surveyId);
  const t = sv && st0.tables.find((x) => x.name === sv.table);
  if (!sv || !t || !sv.questions.some((q) => q.type !== 'skip') || t.rows.length === 0) return false;
  const built = buildResultTables(sv, t, resultLabels(st0.lang));
  if (built.counts.valid.length === 0) return false;
  const a = setDerivedTable(built.results);
  const b = setDerivedTable(built.summary);
  updateSurvey(sv.id, { published: { ...(sv.published ?? {}), results: a, summary: b, n: built.counts.valid.length, held: built.counts.all - built.counts.valid.length } as NonNullable<Survey['published']> });
  if (!createSurveyDashboard(sv.id, text)) return false;
  const dash = getState().dashboards.find((d) => d.id === getState().activeDashboardId);
  if (!dash) return false;
  const W = 1680;
  const titleSlide = makeSlide('title', { title: sv.name, subtitle: text.slides.subtitle(built.counts.valid.length), body: '' });
  const kpis = dash.widgets.filter((w) => w.type === 'kpi').slice(0, 4);
  const slides = [titleSlide];
  if (kpis.length) {
    const sl = makeSlide('content', { title: text.slides.keys, subtitle: '', body: '' });
    const gap = 40, w = Math.floor((W - gap * (kpis.length - 1)) / kpis.length);
    sl.elements = [sl.elements[0], ...kpis.map((k, i) => chartEl({ x: 120 + i * (w + gap), y: 300, w, h: 520 }, dash.id, k.id))];
    slides.push(sl);
  }
  for (const w of dash.widgets) {
    if (w.type === 'kpi' || w.type === 'note' || w.type === 'diagram' || w.type === 'shape' || slides.length >= 16) continue;
    const sl = makeSlide('chart', { title: w.title || text.slides.suffix, subtitle: '', body: '' });
    sl.elements = sl.elements.map((e) => (e.kind === 'chart' ? { ...e, dashboardId: dash.id, widgetId: w.id } : e));
    slides.push(sl);
  }
  const name = uniqueName(`${sv.name} — ${text.slides.suffix}`, getState().presentations.map((p) => p.name));
  const id = newPresentation(name, slides[0]);
  updatePresentation(id, (p) => ({ ...p, slides }));
  setState({ view: 'present' });
  return true;
}

// ------------------------------------------------------------ macros

export interface MacroRunInfo {
  ok: boolean;
  e?: string;
  line?: number;
  logs: string[];
  value?: unknown;
  /** what the macro changed (or would change in a preview) */
  changes: string[];
  applied: boolean;
}

/**
 * Runs a macro in the sandbox. Its writes are applied all at once (one undo step for tables) only when it finishes
 * without an error; `preview` runs it and reports what it would do without changing anything.
 */
export async function runMacro(m: Pick<CustomFn, 'code' | 'name'>, ctx: Record<string, unknown> = {}, preview = false): Promise<MacroRunInfo> {
  if (!udfTrusted()) return { ok: false, e: 'blocked', logs: [], changes: [], applied: false };
  const st = getState();
  const act = sheetActive.get();
  const actSheet = act ? st.sheets.find((x) => x.id === act.sheetId) : undefined;
  const active = act && actSheet ? { sheet: actSheet.name, row: act.r + 1, col: act.c + 1, ref: `${actSheet.name}!${cellName(act.r, act.c)}` } : null;
  const full = { table: st.selectedTable, sheet: st.sheets.find((x) => x.id === st.activeSheetId)?.name ?? null, active, ...ctx };
  const r = await runMacroRaw(m.code, full);
  if (r === 'timeout') return { ok: false, e: 'timeout (> ' + MACRO_TIMEOUT_MS / 1000 + ' s)', logs: [], changes: [], applied: false };
  if (!r.ok) return { ok: false, e: r.e, line: r.line, logs: r.logs, changes: [], applied: false };
  let plan;
  try {
    plan = planMacroOps(r.ops, st.tables, st.sheets, st.activeSheetId);
  } catch (e) {
    return { ok: false, e: e instanceof Error ? e.message : String(e), logs: r.logs, changes: [], applied: false };
  }
  const changes: string[] = [];
  if (plan.stats.rowsAdded) changes.push(`rows: ${plan.stats.rowsAdded}`);
  if (plan.stats.tablesSet) changes.push(`tables replaced/created: ${plan.stats.tablesSet}`);
  if (plan.stats.cells) changes.push(`sheet cells: ${plan.stats.cells}`);
  if (!preview) {
    if (plan.tables !== st.tables) setState({ ...touchTables(plan.tables) });
    if (plan.sheets !== st.sheets) {
      // a macro's sheet writes are one undo step (Ctrl+Z in Sheets) and appear in the cell history
      const logged = plan.sheets.map((n, i) => { const o = st.sheets.find((x) => x.id === n.id) ?? st.sheets[i]; return o && o !== n ? recordChanges(o, n) : n; });
      sheetUndo.push(st.sheets);
      sheetUndo.mark(logged);
      setState({ sheets: logged });
    }
    for (const t of plan.toasts) toast(t.kind === 'error' ? 'error' : t.kind === 'success' ? 'success' : 'info', t.msg);
  }
  return { ok: true, logs: r.logs, value: r.value, changes, applied: !preview };
}

/** Runs the macros that are set to run after a record is added to `table` (one after another; an error is shown, never thrown). */
export async function afterRecordAdded(table: string, row: Cell[]): Promise<void> {
  const list = getState().functions.filter((f) => f.kind === 'macro' && f.onAdd && f.onAdd.trim().toLowerCase() === table.toLowerCase());
  if (!list.length || !udfTrusted()) return;
  const t = getState().tables.find((x) => x.name === table);
  const record = t ? Object.fromEntries(t.columns.map((c, i) => [c.name, row[i] ?? null])) : {};
  for (const m of list) {
    const r = await runMacro(m, { table, record, trigger: 'add' });
    if (!r.ok) toast('error', `${m.name}: ${r.e ?? 'error'}${r.line ? ` (line ${r.line})` : ''}`, 7000);
  }
}

let cellTriggerBusy = false;
/** Runs the macros whose “run when cells change” range contains cells edited by hand (a macro's own writes never re-trigger). */
export async function afterCellsEdited(before: Sheet[], after: Sheet[]): Promise<void> {
  if (cellTriggerBusy || !udfTrusted()) return;
  const list = getState().functions.filter((f) => f.kind === 'macro' && f.onCellChange && f.onCellChange.trim());
  if (!list.length) return;
  const changes: CellChange[] = [];
  for (const n of after) {
    const o = before.find((x) => x.id === n.id);
    if (!o || o === n) continue;
    const d = diffCells(o, n, 500);
    if (!Array.isArray(d)) continue;
    for (const x of d) changes.push({ sheet: n.name, r: x.r, c: x.c, old: x.a, value: x.b });
  }
  if (!changes.length) return;
  cellTriggerBusy = true;
  try {
    for (const m of list) {
      const spec = parseTrigger(m.onCellChange!);
      const hits = spec ? matchChanges(spec, changes) : [];
      if (!hits.length) continue;
      const r = await runMacro(m, triggerCtx(hits));
      if (!r.ok) toast('error', `${m.name}: ${r.e ?? 'error'}${r.line ? ` (line ${r.line})` : ''}`, 7000);
    }
  } finally {
    cellTriggerBusy = false;
  }
}
