import type { ShapeStyle } from './shapes';
import type { Sheet } from './sheet';
import type { CustomFn } from './udf';
import type { Survey } from './survey';
import type { DecisionDef } from './mcdm/decision';
// Shared data model for DadePira. Everything here is plain JSON-serialisable
// so a whole project can be saved to / restored from a single file.

export type ColType = 'integer' | 'real' | 'text' | 'date' | 'jdate' | 'boolean' | 'image' | 'file';
export const COL_TYPES: ColType[] = ['integer', 'real', 'text', 'date', 'jdate', 'boolean', 'image', 'file'];

/** A stored cell. Booleans are stored as 1/0, dates as ISO-like text. */
export type Cell = string | number | null;

export interface Column {
  name: string;
  type: ColType;
  /** Table design (Access-style): required, unique, default, autonumber, limits, list, lookup. Saved with the project. */
  spec?: import('./tableDesign').ColumnSpec;
}

export interface Table {
  /** Unique, used as the SQL table name. */
  name: string;
  columns: Column[];
  rows: Cell[][];
  /** Cell colours of the Data page grid (colour rules and scales). Saved with the project. */
  cf?: import('./condFormat').DataCf;
  /** Primary key: the column names whose values together identify a row (never empty, never repeated). */
  pk?: string[];
  /** Rules about the whole row (Access "table validation rule"), written with [Column] names, e.g. [End] >= [Start]. A row that breaks one is refused with the message. */
  rules?: { rule: string; message?: string }[];
  /** Bytes of the attachments of 'file' columns, keyed by the unique file name written in the cell (see core/attachments.ts). */
  files?: Record<string, { type: string; data: string }>;
  /** Re-runnable import: the cleaning steps stored with the table, replayed on a fresh copy of the source file (core/refresh.ts). */
  link?: { source: string; steps: import('./recipe').Step[]; at: number };
}

export interface Relation {
  id: string;
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  /** join type the query designer uses when it adds the related table (default INNER) */
  join?: JoinType;
  /** true = ignored by "add related table" suggestions (kept in the diagram) */
  off?: boolean;
  /** declared cardinality seen from `from` → `to` (default: many-to-one) */
  card?: 'N:1' | '1:1' | '1:N' | 'N:N';
  /** free note */
  note?: string;
  /** referential integrity rules (see core/integrity.ts) */
  integrity?: import('./integrity').Integrity;
}

export type JoinType = 'INNER' | 'LEFT' | 'RIGHT' | 'FULL';
export const JOIN_TYPES: JoinType[] = ['INNER', 'LEFT', 'RIGHT', 'FULL'];

export type Agg = '' | 'COUNT' | 'COUNT_DISTINCT' | 'SUM' | 'AVG' | 'MIN' | 'MAX';
export const AGGS: Agg[] = ['', 'COUNT', 'COUNT_DISTINCT', 'SUM', 'AVG', 'MIN', 'MAX'];

export type FilterOp =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'
  | 'startsWith'
  | 'endsWith'
  | 'between'
  | 'in'
  | 'isNull'
  | 'notNull'
  /** a free SQL condition (value holds it); table and column are empty */
  | 'raw';
export const FILTER_OPS: FilterOp[] = [
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'contains',
  'startsWith',
  'endsWith',
  'between',
  'in',
  'isNull',
  'notNull',
];

/** A temporary table: `WITH name AS (sql)`, or a sub-query written in FROM (which becomes one). */
export interface QCte {
  name: string;
  sql: string;
  columns: { name: string; type: ColType }[];
}

export interface QJoin {
  id: string;
  type: JoinType;
  /** The table being joined in. */
  table: string;
  /** Already-present table (base or earlier join) and its column. */
  leftTable: string;
  leftColumn: string;
  /** Column of `table`. */
  rightColumn: string;
  /** More column = column conditions of the ON clause (all joined with AND). */
  more?: { id: string; leftTable: string; leftColumn: string; rightColumn: string }[];
  /** The whole ON clause is `onRaw` (OR conditions, CROSS JOIN); no column link is needed. */
  rawOn?: boolean;
  /** Any other ON condition as SQL text (e.g. `b.qty > 5`), joined with AND. */
  onRaw?: string;
  /** Real table when `table` is an alias of it (a second use of the same table, a self-join). */
  source?: string;
}

export interface QField {
  id: string;
  table: string;
  column: string;
  agg: Agg;
  alias: string;
  /** A calculated field: a SQL expression instead of a table column (table and column are empty). */
  expr?: string;
}

export interface QFilter {
  id: string;
  table: string;
  column: string;
  op: FilterOp;
  value: string;
  value2: string;
  /** How this filter connects to the previous one (ignored for the first). */
  conj: 'AND' | 'OR';
}

export interface QOrder {
  id: string;
  fieldId: string;
  dir: 'ASC' | 'DESC';
}

export interface QueryDef {
  id: string;
  name: string;
  base: string | null;
  joins: QJoin[];
  fields: QField[];
  filters: QFilter[];
  orders: QOrder[];
  limit: number | null;
  distinct: boolean;
  /** When set, the query is in manual-SQL mode and the designer is inactive. */
  manualSql: string | null;
  /** HAVING condition on the aggregated fields (SQL text). */
  having?: string;
  /** Extra ORDER BY terms the field list cannot express (SQL text, after the field orders). */
  orderRaw?: string;
  offset?: number | null;
  /** Temporary tables (WITH) the query can use as base or join. */
  with?: QCte[];
  /** Further compound parts as SQL text, starting with UNION / UNION ALL / INTERSECT / EXCEPT. */
  union?: string;
  /** Last values typed for `:name` parameters in the SQL. */
  params?: Record<string, string>;
}

export interface QueryResult {
  columns: string[];
  rows: Cell[][];
  /** True when the row cap was hit and more rows existed. */
  truncated: boolean;
  elapsedMs: number;
  /** e.g. a custom function failed for some rows (those cells are NULL) */
  warning?: string;
}

export interface TablePos {
  x: number;
  y: number;
}

export type Lang = 'fa' | 'en';
export type ThemeId = 'light' | 'sand' | 'dark' | 'midnight' | 'forest';
export const THEMES: ThemeId[] = ['light', 'sand', 'dark', 'midnight', 'forest'];

// ---------------------------------------------------------------- dashboards

export type PivotShowAs = 'pctTotal' | 'pctRow' | 'pctCol';
export const PIVOT_SHOW_AS: PivotShowAs[] = ['pctTotal', 'pctRow', 'pctCol'];

export type WidgetType = 'column' | 'bar' | 'line' | 'area' | 'pie' | 'scatter' | 'histogram' | 'funnel' | 'treemap' | 'radar' | 'waterfall' | 'combo' | 'box' | 'heatmap' | 'gauge' | 'gantt' | 'diagram' | 'kpi' | 'table' | 'pivot' | 'note' | 'shape';
export const WIDGET_TYPES: WidgetType[] = ['column', 'bar', 'line', 'area', 'pie', 'scatter', 'histogram', 'funnel', 'treemap', 'radar', 'waterfall', 'combo', 'box', 'heatmap', 'gauge', 'gantt', 'diagram', 'kpi', 'table', 'pivot', 'note', 'shape'];

/** How rows that share a category (or all rows, for a KPI) are combined. */
export type ChartAgg = 'sum' | 'avg' | 'min' | 'max' | 'count';
export const CHART_AGGS: ChartAgg[] = ['sum', 'avg', 'min', 'max', 'count'];

/** Position on the 12-column dashboard grid (units, not pixels). */
export interface GridRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Widget {
  id: string;
  type: WidgetType;
  title: string;
  /** The saved query that feeds this widget. */
  queryId: string | null;
  /** Category / X column (scatter: X value). */
  x: string;
  /** Value column(s). KPI, pie and pivot use the first. */
  y: string[];
  /** Pivot / heatmap: the field that becomes the column headings. */
  z?: string;
  /** KPI: column that splits the rows into periods (date, month…); the card then shows the change of the last period against the one before and a small trend line. */
  trend?: string;
  /** KPI with a trend: a fall is good (costs, complaints), so it is shown green. */
  lowerBetter?: boolean;
  /** Show one plain sentence under the chart (highest / lowest, or how a line moved). */
  takeaway?: boolean;
  /** Explanation shown behind the "?" button of the widget (what the number means, how it is counted). */
  help?: string;
  /** Gauge: the goal the value is measured against. */
  target?: number;
  /** Note: the text shown (no data needed). */
  text?: string;
  /** Shape widget: the drawn shape (no data needed). */
  shape?: ShapeStyle;
  agg: ChartAgg;
  stacked: boolean;
  sort: 'none' | 'asc' | 'desc';
  /** Keep the top N categories (0 = all). Pie folds the rest into "Other". */
  limit: number;
  /** Column whose values weight every row: count = Σw, sum = Σw·x, average = Σw·x / Σw (e.g. survey respondent weights). */
  weight?: string;
  /** Pivot table: show each cell as a share instead of the value (of the grand total, of its row or of its column). */
  showAs?: PivotShowAs;
  /** Line chart: continue the first series `periods` steps ahead (Holt / Holt-Winters), with a 95 % band. `season` = length of the repeating cycle (0 = none). */
  forecast?: { periods: number; season: number };
  /** Pivot table: a calculated field (formula over the query's columns) that can be chosen as the value. */
  calc?: { name: string; expr: string };
  /** Fixed order of the categories (e.g. a rating scale). Listed categories missing from the data show as 0 for count/sum. */
  order?: string[];
  /** Entrance animation of the chart (default 'none'). */
  anim?: ChartAnim;
  /** Visual effect of the marks (default 'flat'). */
  fx?: ChartFx;
  /** Conditional formatting (table cells, number card, gauge): the first matching rule colours the value. */
  rules?: import('./condFormat').CondRule[];
  rect: GridRect;
}

export type ChartAnim = 'none' | 'grow' | 'fade' | 'rise' | 'draw' | 'pulse';
export type ChartFx = 'flat' | 'gradient' | 'shadow' | 'glow' | 'glass';

/** A date-range filter: a ready-made period relative to today, or a custom from–to (dates as YYYY-MM-DD, either end may be empty). */
export interface DateRange {
  preset: 'today' | 'last7' | 'last30' | 'thisMonth' | 'lastMonth' | 'thisYear' | 'lastYear' | 'custom';
  /** Calendar used for "this month / year": Gregorian or Jalali (default g). */
  cal?: 'g' | 'j';
  from?: string;
  to?: string;
}

/** A global filter. Widgets whose data has `column` only keep rows whose value is in `values`. */
export interface DashFilter {
  id: string;
  column: string;
  values: string[];
  /** A date range instead of a list of values (then `values` is empty). */
  range?: DateRange;
  /** Set when created by clicking a chart: that widget shows the selection instead of being filtered by it. */
  sourceWidgetId?: string;
}

export interface Dashboard {
  id: string;
  name: string;
  /** Where the numbers come from, written by the author (e.g. "Sales report, December 2026"); shown under the dashboard. */
  source?: string;
  widgets: Widget[];
  filters: DashFilter[];
}

// ------------------------------------------------------------- presentations

/** Slides use a fixed virtual canvas; everything is positioned in these units and scaled on screen. */
export const SLIDE_W = 1920;
export const SLIDE_H = 1080;

/** Id of a deck theme: a built-in one ('plain', 'ion', ...) or a custom theme of the project. */
export type SlideTheme = string;

export type DecorKind =
  | 'none' | 'left-bar' | 'top-bar' | 'top-line' | 'bottom-bar' | 'facets' | 'wisp' | 'frame'
  | 'matte' | 'diagonal' | 'grid' | 'blobs' | 'double-border' | 'accent-tick';

export type FontChoice = 'sans' | 'persian' | 'serif' | 'humanist' | 'condensed' | 'mono' | (string & {});

/** Colours, background, fonts and decoration shared by the slides that use it (like a PowerPoint theme). */
export interface DeckTheme {
  id: string;
  name: string;
  custom?: boolean;
  bg: { kind: 'solid'; color: string } | { kind: 'gradient'; from: string; to: string; angle: number };
  /** Solid colour that stands in for the background where charts need one (gaps between marks, tooltips). */
  surface: string;
  text: string;
  text2: string;
  text3: string;
  accent: string;
  border: string;
  /** The 8 chart colours, in order. */
  series: string[];
  fontTitle: FontChoice;
  fontBody: FontChoice;
  titleBold: boolean;
  titleUpper: boolean;
  decor: DecorKind;
  /** Colour of the decoration (defaults to the accent). */
  decorColor?: string;
}

export interface SlideRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type TextRole = 'title' | 'subtitle' | 'body' | 'note';

export type AnimKind = 'fade' | 'flyL' | 'flyR' | 'flyT' | 'flyB' | 'zoom' | 'grow' | 'wipe';
/** How an element enters while presenting. `click`: waits for a click; `with`: together with the previous; `after`: right after the previous finishes. */
export interface ElAnim {
  kind: AnimKind;
  on: 'click' | 'with' | 'after';
  /** extra wait in ms */
  delay?: number;
  /** duration in ms (default 600) */
  ms?: number;
}
export type TransKind = 'none' | 'fade' | 'slideL' | 'slideR' | 'zoom' | 'flip' | 'cover';
export interface SlideTransition { kind: TransKind; /** ms, default 500 */ ms?: number }

/** Look options every slide element can have. */
export interface ElFx {
  anim?: ElAnim;
  /** degrees clockwise */
  /** Description for people who cannot see the element (screen readers, PowerPoint alt text). Pictures have their own `alt`; charts, flowcharts and tables use this. */
  alt?: string;
  rot?: number;
  /** 0.1–1 */
  opacity?: number;
  shadow?: boolean;
}

export interface SlideText extends ElFx {
  id: string;
  kind: 'text';
  rect: SlideRect;
  text: string;
  /** Font size in slide units. */
  size: number;
  bold: boolean;
  italic: boolean;
  align: 'start' | 'center' | 'end';
  color: 'text' | 'muted' | 'accent';
  /** a fixed colour (#rrggbb, e.g. from an opened PowerPoint file) that wins over `color` */
  colorHex?: string;
  /** Titles use the theme's title font. Slides made before themes infer it from size and weight. */
  role?: 'title' | 'subtitle' | 'body';
  /** every non-empty line becomes a bullet / numbered item */
  list?: 'bullet' | 'number';
  /** opened when the text is clicked while presenting */
  link?: string;
}

export interface SlideChart extends ElFx {
  id: string;
  kind: 'chart';
  rect: SlideRect;
  /** The dashboard widget that is rendered live on the slide. */
  dashboardId: string | null;
  widgetId: string | null;
}

/** A whole app (see Apps) running live on the slide: searchable, filterable, usable while presenting. */
export interface SlideApp extends ElFx {
  id: string;
  kind: 'app';
  rect: SlideRect;
  appId: string | null;
  /** 'slide' (default): colours, fonts and background follow the slide theme. 'own': the app's own style. */
  look?: 'slide' | 'own';
  /** Transparent background (the slide shows through). Default: transparent when following the slide theme, opaque with the app's own look. */
  transparent?: boolean;
}

/** A flowchart written as text (see core/diagram.ts) and drawn in the deck's colours. */
export interface SlideDiagram extends ElFx {
  id: string;
  kind: 'diagram';
  rect: SlideRect;
  code: string;
  /** which page of a multi-page flowchart to show (0 = first) */
  page?: number;
}

/** A vector shape (rectangle, arrow, star, line…) with optional text. */
export interface SlideShape extends ElFx {
  id: string;
  kind: 'shape';
  rect: SlideRect;
  shape: ShapeStyle;
  /** web link, or an in-deck jump (#next, #prev, #first, #last, #slide:N) that works while presenting: makes the shape a button */
  link?: string;
}

/** A picture (stored inside the project as a data URL, scaled down when added). */
export interface SlideImage extends ElFx {
  id: string;
  kind: 'image';
  rect: SlideRect;
  src: string;
  fit: 'contain' | 'cover' | 'fill';
  alt?: string;
  link?: string;
  /** rounded corners, px in slide units */
  radius?: number;
}

/** A table of text cells (typed, pasted from a spreadsheet, or copied from a project table). */
export interface SlideTable extends ElFx {
  id: string;
  kind: 'table';
  rect: SlideRect;
  cells: string[][];
  /** first row is a header */
  header: boolean;
  zebra: boolean;
  /** font size in slide units */
  size: number;
  /** where the cells were copied from (so they can be refreshed) */
  source?: { tableId: string; rows: number };
}

export type SlideEl = SlideText | SlideChart | SlideApp | SlideDiagram | SlideShape | SlideImage | SlideTable;

/** A slide's own background; overrides the theme's background for this slide only. */
export type SlideBg =
  | { kind: 'solid'; color: string }
  | { kind: 'gradient'; from: string; to: string; angle: number }
  | { kind: 'image'; src: string; fit: 'cover' | 'contain'; /** 0..80 % veil over the picture */ dim: number; /** is the picture dark or light? decides text colour and veil colour */ tone: 'dark' | 'light' };

export interface Slide {
  id: string;
  theme: SlideTheme;
  /** background of this slide only (default: the theme's) */
  bg?: SlideBg;
  elements: SlideEl[];
  notes: string;
  transition?: SlideTransition;
  /** do not draw the deck's master items on this slide */
  noMaster?: boolean;
  /** Filters that apply to the charts of this slide only (on top of the deck and dashboard filters). */
  filters?: DashFilter[];
}

/** Footer text and slide numbers shown on every slide. */
export interface DeckFooter {
  text: string;
  number: boolean;
  /** leave the first slide clean */
  skipFirst: boolean;
}

export interface Presentation {
  id: string;
  name: string;
  slides: Slide[];
  footer?: DeckFooter;
  /** master slide: elements drawn behind every slide (logo, lines, a tag…) */
  master?: SlideEl[];
  /** Filters applied to every chart of the deck (on top of each dashboard's own filters). */
  filters?: DashFilter[];
}

// ------------------------------------------------------------------- reports

/** A rich-text report written in the embedded word editor. `page` is the editor's own page-setup object. */
export interface Report {
  id: string;
  name: string;
  html: string;
  page?: unknown;
}

// ---------------------------------------------------------------------- forms

/** A mail-merge form: a word-editor template with {{field}} placeholders, filled from the rows of a saved query. */
export interface Form {
  id: string;
  name: string;
  html: string;
  page?: unknown;
  /** Saved query that supplies the records. */
  queryId: string | null;
  /** Extra saved queries usable as {{alias.column}} (optionally linked to the main record by a shared column). */
  sources?: FormSource[];
}

export interface FormSource {
  id: string;
  alias: string;
  queryId: string | null;
  /** Column of the main query and column of this query that must be equal; both empty = every row. */
  mainCol?: string;
  col?: string;
}

// ------------------------------------------------------------------------ apps

export type LinkKind = 'tel' | 'mail' | 'url';

/** Fields of the first (phone-book style) app generator. Only read when an old app is migrated to a page. */
export interface LegacyAppFields {
  title: string;
  subtitle: string;
  queryId: string | null;
  titleCol: string;
  subtitleCol: string;
  metaCols: string[];
  searchCols: string[];
  facetCols: string[];
  links: Record<string, LinkKind>;
  detailMode: 'auto' | 'form';
  formId: string | null;
  detailCols: string[];
  sortCol: string;
  accent: string;
  theme: 'auto' | 'light' | 'dark';
}

/**
 * An app built on a page of blocks (header, body, footer).
 *  - 'static': data from tables/queries is copied into one HTML file that works offline (search, filters, stats).
 *  - 'live': the app runs inside DadePira and can add rows straight into the project tables.
 */
export interface AppDef extends Partial<LegacyAppFields> {
  id: string;
  name: string;
  lang: Lang;
  mode: AppMode;
  sources: AppSource[];
  page: AppPage;
}

export type AppMode = 'static' | 'live';

/** A data source of an app: a project table or a saved query. Blocks refer to it by id. */
export interface AppSource {
  id: string;
  name: string;
  kind: 'table' | 'query';
  /** table name or query id */
  ref: string;
}

export type BlockType =
  | 'heading' | 'text' | 'image' | 'button' | 'divider' | 'spacer' | 'nav' | 'columns' | 'tabs'
  | 'callout' | 'iconbox' | 'accordion' | 'diagram' | 'shape' | 'macro'
  | 'search' | 'filter' | 'stats' | 'progress' | 'chart' | 'records' | 'kanban' | 'detail' | 'form';

export type BlockProps = Record<string, string | number | boolean | string[]>;

export interface Block {
  id: string;
  type: BlockType;
  p: BlockProps;
  /** Only for 'columns' and 'tabs': the blocks of each column / tab. */
  cols?: Block[][];
}

export type AppRegion = 'header' | 'body' | 'footer';

export interface AppPageStyle {
  accent: string;
  theme: 'auto' | 'light' | 'dark';
  font: 'system' | 'serif' | 'rounded' | 'mono';
  radius: number;
  width: 'narrow' | 'normal' | 'wide' | 'full';
  headerBg: 'surface' | 'accent' | 'dark';
  footerBg: 'surface' | 'accent' | 'dark';
  /** Extra CSS appended to the app. */
  css: string;
  /** Own colours; empty ones follow the light/dark theme. 'transparent' bg lets a slide show through. */
  colors?: { bg?: string; surface?: string; text?: string; border?: string };
  density?: 'compact' | 'normal' | 'roomy';
  /** whole-app text size in percent (70-160) */
  fontScale?: number;
  /** floating Print button in the app (default on) */
  printBtn?: boolean;
  shadow?: 'none' | 'soft' | 'strong';
  /** CSS font stack for the whole app (overrides `font`) and for headings. */
  fontStack?: string;
  fontTitle?: string;
  /** Page tabs shown under the header when the app has several pages (default 'auto'; hidden when a menu block already links all pages). */
  pageNav?: 'auto' | 'off';
  /** Forces the browser's light/dark scheme (used on slides so the iframe stays transparent). */
  scheme?: 'light' | 'dark';
}

/** A further page of an app. The header, footer and style are shared; the first page is `AppPage.body`. */
export interface AppSubPage {
  id: string;
  name: string;
  body: Block[];
}

export interface AppPage {
  header: Block[];
  body: Block[];
  footer: Block[];
  style: AppPageStyle;
  /** Pages after the first one (their bodies). */
  pages?: AppSubPage[];
  /** Name of the first page (default: Home). */
  homeName?: string;
}

/** Versioned project container. Encryption (roadmap stage 4) will wrap this. */
export interface ProjectFile {
  /** files saved before the rename carry 'datadeck-project' and are still read */
  format: 'dadepira-project' | 'datadeck-project';
  version: 1;
  name: string;
  savedAt: string;
  tables: Table[];
  relations: Relation[];
  queries: QueryDef[];
  layout: Record<string, TablePos>;
  /** Added in stage 2; older files simply do not have it. */
  dashboards?: Dashboard[];
  /** Added in stage 3. */
  presentations?: Presentation[];
  /** Added in stage 5. */
  reports?: Report[];
  /** Added with forms. */
  forms?: Form[];
  /** Added with the app builder. */
  apps?: AppDef[];
  /** Custom presentation themes. */
  themes?: DeckTheme[];
  /** Spreadsheet sheets. */
  sheets?: Sheet[];
  /** Custom JavaScript functions. */
  functions?: CustomFn[];
  /** Survey definitions (the responses live in ordinary tables). */
  surveys?: Survey[];
  /** Multi-criteria decision problems (0.3). */
  decisions?: DecisionDef[];
  /** PIN check for the access levels (core/access.ts) */
  access?: import('./access').AccessConfig;
  /** Single-item export: the view and item the page opens on. */
  open?: { view: 'dashboard' | 'present' | 'apps' | 'forms'; id: string; kiosk?: boolean; lock?: boolean };
}
