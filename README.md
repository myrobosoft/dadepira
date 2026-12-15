# DadePira

> **نام:** پروژه پیش‌تر «DataDeck» نام داشت و به «DadePira» (داده‌پیرا؛ پیرایشگر داده) تغییر کرد، چون DataDeck نام یک محصول تجاری دیگر است. پروژه‌ها و فایل‌های قدیمی (`format: datadeck-project`، `*.datadeck.json`) هنوز باز می‌شوند و تنظیمات/ذخیرهٔ خودکار مرورگر یک‌بار به نام‌های جدید کپی می‌شوند (`src/core/migrateBrand.ts`).

Visual data + joins + SQL + (soon) dashboards and presentations. Runs entirely in the browser; nothing leaves the device.
داده، جوین بصری، SQL قابل ویرایش و (به‌زودی) داشبورد و ارائه. همه‌چیز فقط روی دستگاه کاربر اجرا می‌شود.

**DadePira** is an offline, privacy-first workbench for data: import, join, query (SQL), spreadsheets, dashboards, presentations, reports, forms, apps and paper/online surveys (with scan-readable OMR forms). English + Persian (RTL). No server, no account; data never leaves your device.

**Get it:** a single `dadepira.html` file (just open it), the installable web app (PWA), or desktop apps for Windows / macOS / Linux — see the [Releases](../../releases) page and "نسخه‌های خروجی" below. Sample data lives in [`samples/`](samples/). Free to use for anyone; the source may not be modified or redistributed in modified form without the owner's permission — see [LICENSE](LICENSE).

## Run / اجرا

```bash
npm install
npm run dev        # development
npm run build      # typecheck + production build into dist/
npm test           # unit tests (core logic against real SQLite)
npm run test:e2e   # browser tests (real Chromium, after npm run build); needs once: npm i -D playwright && npx playwright install chromium
                   #   Raspberry Pi: CHROME_PATH=/usr/bin/chromium npm run test:e2e   (E2E_SQL=0 skips the tests that need sql.js)
```

Needs Node 22+ (the unit tests use the built-in `node:sqlite`).

**Releasing and updates:** [docs/RELEASING.md](docs/RELEASING.md).

**Examples for every component:** [docs/EXAMPLES.md](docs/EXAMPLES.md) (sample projects in `samples/`).

**What do I need for each output?** Run `npm run doctor` — it checks Node, the packages, Rust and the system libraries and prints how to install what is missing (it installs nothing by itself). Full list of outputs and prerequisites: [docs/OUTPUTS.md](docs/OUTPUTS.md).
برای دیدن پیش‌نیاز هر خروجی `npm run doctor` را بزنید (فقط گزارش می‌دهد و نصب نمی‌کند).

## Status (stages 0–4)

| Area | State |
|---|---|
| Import CSV / TSV / JSON / NDJSON, auto type detection, Persian digits, Windows-1256, preview + type override | done |
| Datasheet: edit cells with type validation, sort, search, paging, add/delete rows, change column type | done |
| Relationships diagram: drag to link, auto-detect, draggable tables | done |
| Visual query designer: joins (inner/left/right/full), fields, aggregates, filters (AND/OR), sort, limit, distinct | done |
| Live SQL panel, hand-editable (switches to “manual SQL” mode), read-only single-statement guard | done |
| Export table / result to CSV and JSON; save result as a new table | done |
| Project file (`.dadepira.json`) + auto-save in IndexedDB | done |
| 5 themes, Persian/English, RTL/LTR | done |
| Dashboards: 12-column drag/resize grid, widgets bound to saved queries (column, bar, line, area, pie/donut, scatter, KPI, table) | done |
| Dashboard filters: pick column values, or click a bar/slice to cross-filter every widget that has that column; table view per chart | done |
| Hand-written SVG charts: validated 8-colour palette per theme, tooltips, legend toggle, top-N + “Other” | done |
| Presentations: slide list, layouts, text boxes, live dashboard charts on slides, drag/resize, 3 slide backgrounds, speaker notes, full-screen present mode (arrows/space/click, Esc) | done |
| Password-protected project files (lock button in the top bar): PBKDF2-SHA256 600k iterations → AES-256-GCM, gzip, header authenticated; wrong password / tampering detected; password never stored | done |
| Presentation → PDF: one slide per page via the browser's print dialog (“Save as PDF”), charts included | done |
| Pivot table widget: rows × columns × value with totals (true averages), top-N, filters, cell shading | done |
| Calculated (formula) fields in the query designer: any SQL expression, can be aggregated/grouped; unsafe expressions are rejected | done |
| Image/PPTX export, report page with the rich text editor, encrypting the local auto-save | next stages |

## Presentation themes / تم‌های ارائه

15 built-in themes inspired by the classic Office themes (Office, Soft, Dark, Ion, Facet, Retrospect, Slate, Wisp,
Dividend, Gallery, Berlin, Circuit, Aurora, Paper, Minimal): background (solid or gradient), decoration, title/body
fonts, text colours and an 8-colour chart palette that the live charts on the slides use. "Customize…" opens the theme
designer (background, colours, palette presets, fonts incl. any installed font name, decoration); custom themes are
saved in the project file. "Apply to all slides" sets a theme on the whole deck.

## Apps / اپ‌ها

Turn a saved query (e.g. a phone book, staff directory, catalogue) into ONE self-contained `.html` app with the data
embedded: fast search (Persian/Arabic letters and digits are normalised, phone numbers match without spaces), dropdown
filters, starred items, tap-to-call / e-mail / open link, "save contact" (vCard), print and CSV of the current list.
Responsive: two panes on desktop, list + full-screen detail on phones. The detail page is either a field list or one of
your Forms filled per record. Works offline from `file://`; share it by e-mail, USB or chat.

## Widgets / ویجت‌ها

Column, bar, line, area, pie/donut, scatter, **histogram, funnel, treemap, heatmap, gauge (with target), note**, KPI,
table and pivot. Every widget can be expanded to a large view and exported as CSV (with the dashboard filters applied).

## Forms (mail-merge) / فرم‌ها

Design a template in the word editor, bind it to a saved query, and fill it from any record: `{{column}}` value,
`{{?column}}` checkbox (ticked for true/yes/1/بله), `{{?column=value}}`, `{{#}}`, `{{total}}`, `{{date}}`.
"Fill & print" shows one record at a time (search, next/prev) and prints/saves PDF for one record or all of them
(one page per record, in the page size set in the editor).

Forms can use **several queries**: under "Extra queries" add a saved query with an alias, optionally link it to the main record by a shared column (rows where main column = this column), then use `{{alias.column}}` (first matching row), `{{#each alias}}…{{/each}}` (repeated block) or put `{{#each alias}}` in a table row to repeat that row (e.g. invoice lines).

## Offline single file (no server) / فایل واحد بدون سرور

```
npm run build:standalone      # -> dist-standalone/dadepira.html
```

`dadepira.html` is one self-contained file (JS, CSS, fonts, SQLite wasm and the word editor are inlined). Double-click
it: it works from `file://` with no server. Use **Save ▾ → Save as standalone HTML** to write a copy of the app with
your project (JSON) embedded — open that file anywhere and everything is there. A password can be set to encrypt the
embedded data (AES-256-GCM). Each file keeps its own local auto-save slot, so edits survive a reload.
Plain JSON (`.dadepira.json`) save/open is still available from the top bar.

## Layout

```
src/core     data model, importers/exporters, SQL builder, engine, relation detection (no React)
src/store    tiny external store + actions + persistence
src/views    Data, Relationships, Queries
src/components, src/i18n (fa/en), src/styles (themes.css = all colours)
tests        unit tests
vendor/word-editor.single.html   rich-text editor + plugins (Wd.mountWordApp)
```

## Notes

* The SQL engine is sql.js (SQLite in WebAssembly). Designer-generated SQL and hand-written SQL share one pipeline.
* Manual SQL never syncs back into the designer; “Back to designer” discards it after confirmation.
* Encryption (stage 4) is AES-256-GCM with a PBKDF2-derived key (WebCrypto, no dependencies), not hashing. Argon2 could replace PBKDF2 later via a new file version. The local IndexedDB auto-save is not encrypted.


## Slides: order and copies

In the Presentations view the strip beside the thumbnails has buttons to move the selected slide up/down, duplicate and delete it.
Thumbnails can also be dragged to reorder. Shortcuts: `Ctrl+D` duplicates, `Alt+↑` / `Alt+↓` moves.

## Editor and plugins (Reports)

Replace the editor by overwriting `vendor/word-editor.single.html` and running `node scripts/extract-word-editor.mjs`; it writes
`public/vendor/wd.js`, `wd.css` and `plugins.json` (the formula library and the data-analysis assistant ship inside that file).
The standalone build embeds all three. In Reports, **Analyze data** hands a saved query or a table to the data-analysis assistant
(tests, cleaning, ready-made report text); results are inserted into the document from the assistant's dialog.

## Sheets (Excel-like) / برگه‌ها
- Ribbon (File / Home / Insert / Formulas / Data / View), formula bar with name box and function autocomplete, point-and-click references, fill handle, copy/cut/paste (also from Excel), undo/redo, freeze panes, filters, sort (3 keys), find & replace, remove duplicates, text to columns, number formats (incl. Jalali dates and Persian digits), RTL sheets, zoom, multiple sheets, print.
- ~282 Excel functions (SUM, IF, VLOOKUP, XLOOKUP, SUMIFS, LINEST, XIRR, VSTACK, TEXTSPLIT, LET, LAMBDA, MAP, REDUCE, GROUPBY, PIVOTBY, OFFSET, …), array constants `{1,2;3,4}` plus Jalali helpers (JDATE, JYEAR, JMONTH, JDAY, JTEXT). Cross-sheet references (`Sheet2!A1`) work; circular references show `#CIRC!`.
- Import CSV (encoding and delimiter auto-detected), export CSV/TSV (values, as displayed, or selection), open any project table as a sheet, and **Save to table** to feed queries, dashboards and reports (formulas are saved as their values).
- Sheets are stored in the project file (`sheets`) and autosaved. Limits: no merged cells, no charts inside sheets, no array spill; hidden/filtered rows are still exported to CSV/tables except in "as displayed" export.
- Shortcuts: Ctrl+C/X/V/Z/Y/A/B/I/U/D/R/F/H, Ctrl+; (today), Alt+= (AutoSum), Ctrl+Shift+L (filter), F2 (edit), Ctrl+Arrows (jump), Shift+Arrows (extend).


### App design & form templates

- **Apps** have a design panel: layout (list + detail, cards, table), six color palettes, font, corner radius, density, header style (plain / accent / banner image), logo, avatar style (initial, square, image column), footer text, titled sections on the detail page, column display names, button toggles (call, email, save contact, favorites, print, CSV) and custom CSS. Images are downscaled and embedded, so the exported file stays a single offline HTML.
- **Forms** have a template gallery (record card, invoice with repeating rows from an extra query, certificate, letter) built from the current columns.

### Collapsible panels & Word editor update

- Every side panel (sidebar, table list, query editor, slide list/properties, form fields/records, app settings, relationship panel) has an edge handle to collapse or expand it; the choice is remembered.
- The Word editor (vendor/word-editor.single.html, with the Data analyst and Formula library plugins) was updated, and its colors now follow the app theme, including dark themes. To update it again: replace the vendor file and run `node scripts/extract-word-editor.mjs`.

### Apps: visual page builder

Apps are now designed like a page: a **header**, a **body** and a **footer**, each made of blocks (heading, text, image, button, menu links, divider, spacer, columns, search box, filter, number/stat, data list as table/list/cards, entry form). Select a block in the preview (or in *Page structure*), edit it in the Properties panel, and drag blocks from the palette into the page structure to place them (also nested inside columns).

- **Data sources**: any number of project tables and saved queries; blocks pick which one they use. Search, filters and numbers of the same source work together.
- **Offline app**: *Download app* gives ONE html file with the data inside (search, filters, stats and the detail view all run in the file).
- **Live app**: runs inside DadePira (*Run* mode). The entry form block adds rows straight into the project table (values are validated against the column types); lists can optionally delete rows.
- The record detail can be the fields list or a filled *Form* template.
- Old phone-book style apps are converted to a page automatically when a project is opened.

## App templates and sections

**Apps → Offline app / Live app** opens a *New app* dialog: pick a template, the main table/query and the app type.
Templates read the real columns (name, numbers, categories, status, date, image) and the project relations:
Data browser, Dashboard (KPIs + charts + table), Catalogue (gallery), Kanban board, Data entry (live: form + latest rows),
Master – detail (related tables found from relations are linked to the selected record) and Landing page (no data).
The Blocks tab groups blocks (Content / Layout / Data) and has *Ready-made sections* (hero, feature boxes, KPI row,
search + filters, FAQ, contact). New blocks: callout, icon box, accordion, tabs, progress, chart, kanban, detail.
Foreign-key columns show the related name instead of the id; live forms use pickers for them.

## Filters and apps in presentations

- **Deck filters** (slide properties panel, nothing selected): apply to every chart of the presentation on top of each dashboard's own filters. **Slide filters** apply to that slide only.
- While presenting, the **Filters** button (bottom bar) changes the deck filters live; the changes are not saved into the deck.
- **Add app** puts a whole app on a slide (search, filters, kanban, even live data entry). Click it while presenting to use it; while editing it can be dragged/resized like any element.

## Sheets: RTL fixes and keyboard

- RTL: dragging a selection to the edge now scrolls toward the right columns (it used to scroll back), and the in-cell editor opens at the cell's own edge instead of the left side.
- Browsers keep some keys for themselves, so there are alternatives: **Alt+PageDown / Alt+PageUp** (next/previous sheet; Ctrl+PageUp/Down also works where the browser lets it), **Shift+F11 or Alt+Shift+N** (new sheet), **F5 / Ctrl+G** (go to cell), **F4** (cycle `$` in a reference while editing), **Ctrl+- / Ctrl+Shift++** (delete / insert rows or columns), **F1** (list of all shortcuts, also in View → Shortcuts).
- Dates: a date cell is edited (F2, formula bar) as a date, not as the stored serial number. Jalali dates stay Jalali (`1405/08/09`), Persian digits and `/ - .` separators are accepted, and an optional time (`1405/08/09 14:30`) works. Ctrl+D / Ctrl+R on a single cell copy the cell above / to the left, like Excel.

## Sheets: rules, Excel files and charts / قانون‌ها، فایل اکسل و نمودار
- **Conditional formatting** (Home ▸ Styles): value rules (greater/less/between/text/duplicates/top-N/above average/formula), 2- and 3-colour scales and data bars, **nested conditions** (AND / OR / NOT to any depth) and **switch rules** (first matching case wins, optional default, optional “switch on” formula). Rules shift with inserted/deleted rows and columns.
- **Cell history** (View ▸ History): per-cell log of old → new values with time; undo one change or restore a range to an earlier moment. Stored in the project file.
- **Data validation** (Data ▸ Data validation): list (drop-down button on the cell, Alt+↓), number/date/text length, custom formula; invalid input is rejected with a message.
- **Excel**: *Import CSV / Excel…* reads `.xlsx` (all sheets, formats, merged-free grid, rules); *Export Excel* writes a real `.xlsx` (Jalali dates are written as text). No library is used: own ZIP writer/reader.
- **Charts** (Insert ▸ Chart): column, bar, line, area, pie, scatter built from the selected range (or the region around the cell). Drag to move, drag the corner dots to resize, double-click for settings (type, title, range, stacked, header/label options), Delete removes. Values follow the cells live. Charts are saved in the project but are not written to `.xlsx`/print.

## Apps: customization and presentation themes / ظاهر اپ و هماهنگی با تم ارائه
- **On a slide** an app now follows the slide theme by default: accent, text and card colours, fonts, light/dark and a transparent background, so the slide's background and decoration show through. It updates when you change the slide theme. Untick *Follow the slide theme* in the element's panel to keep the app's own look.
- **In the app designer ▸ Style**: *Match a presentation theme* (any built-in or custom deck theme), own colours (background / cards / text / borders, with *Transparent* background), density (compact / normal / roomy), shadows, heading font, plus the existing accent, font, width, corners and custom CSS. *Reset custom look* clears the extras.
- Exported apps carry the same settings (they are part of the app style).
- **Text size and per-block look**: Style ▸ *Text size* scales the whole app (80–150%). Each block's panel has *Custom look of this block*: background colour (text turns light/dark automatically), text colour, accent colour, size (70–200%) and corner radius.
- **Drop-downs on slides**: browsers place native `<select>` pop-ups wrongly inside a scaled iframe (the list appeared centimetres away from its button). Apps shown on a slide now draw their own drop-down list inside the page, so it opens right under the button in both the editor and the presentation.

## Queries: hand-written SQL and the designer / SQL دستی و طراح
- A hand-written SQL that the designer can read is now **mirrored live** in the designer (it is no longer greyed out). The first change you make there rebuilds the SQL from the designer; if parts of your SQL do not fit (e.g. HAVING, OR-groups, OFFSET) you are asked first and the lost parts are listed.
- **More SQL fits the designer now, without losing anything**: conditions it has no form for (parenthesised OR groups, NOT, sub-queries such as `IN (SELECT …)`) become *custom SQL condition* rows; `HAVING`, extra `ORDER BY` terms (e.g. `LENGTH(name)`) and `LIMIT … OFFSET` / `LIMIT a, b` have their own boxes; sub-queries in the SELECT list become calculated fields; `JOIN … USING (col)` and comma-separated tables with `WHERE a.x = b.y` become joins; `main.table` is accepted. Loaded SQL is checked against the original by tests (same rows).
- **Self-joins**: a table can be joined to itself (`FROM orders a JOIN orders b ON …`, or *Join another table ▸ customers (again)*); the second use gets its own name (`customers_2`) that fields and filters can pick.
- **UNION / UNION ALL / INTERSECT / EXCEPT**: the first SELECT is shown in the designer, the rest is kept in a *Combine with other queries* box and written back unchanged. A trailing ORDER BY / LIMIT of the whole compound stays in that text.
- **Joins with several ON conditions**: `ON a.x = b.x AND a.y = b.y AND b.qty > 5` — extra column = column links get their own rows (*Another link condition*), any other condition goes into a text box; all are joined with AND. A top-level `OR` in ON, and `CROSS JOIN` (read as `ON 1 = 1`), are kept as a single free-SQL ON condition.
- **WITH and sub-queries in FROM**: `WITH name AS (SELECT …)` and `FROM (SELECT …) AS t` / `JOIN (SELECT …) s ON …` become *temporary tables* in the designer: they can be the base table or joined, their columns (and types) are worked out from the inner SELECT, and the SQL is written back as `WITH "name" AS (…)`. The inner SQL is kept as you wrote it. A temporary table's SQL can be edited right in its card (applied when you leave the box; its columns are re-read, and fields/filters that used a vanished column are dropped); the *Visual designer* button opens a nested designer for that table (fields, filters, joins, HAVING … exactly like the main one; it can read the project tables and the temporary tables defined before it) and writes the SQL back; the × button removes it.
- Still not readable (designer stays locked, the banner says why): WITH RECURSIVE, temporary tables that refer to themselves, `WITH name(col, …)`, table functions, NATURAL joins, or an inner SELECT the designer itself cannot read.

## Jalali dates and pictures in data

- **Jalali date column type** (`jdate`): stored as sortable text `YYYY/MM/DD` (ASCII digits, zero-padded, validated against the Jalali calendar incl. leap years). Persian digits and `-`, `.` separators are accepted on input; CSV/JSON import detects it automatically (years 1200–1599); comparisons, ORDER BY and range filters in queries work as plain text.
- **Image column type** (`image`): the picture lives in the cell as a base64 data-URL, shrunk on the way in (longest side 320 px, JPEG 82 %, PNG kept for transparency, ~10–25 KB each). Click a cell to add/replace; **Photos by name** on the Data toolbar attaches many files at once, matched to the column whose values equal the file names (`1023.jpg` → row with 1023).
- Apps: records (table/list/cards/gallery; the first image column is used automatically), detail panels and pop-ups show the picture; form blocks get a file picker for image columns. Offline export carries the pictures inside the single HTML file; the size shown in the export dialog includes them.
- Mail-merge forms: `{{photo}}` renders the picture.
- Hand-written SQL may write Jalali dates as `'1405-01-31'`, `'1405.1.31'` or with Persian digits; they are rewritten to the stored `1405/01/31` form before running. Old projects with Jalali values in a Gregorian "date" column are converted to the Jalali type on load.
- Query filters on a Jalali column open a Jalali pop-up calendar. Calculated fields that contain an aggregate (e.g. `CASE WHEN COUNT(x) >= 16 …`) are no longer put into GROUP BY.
- Data view: **Add column** at the end of the header row.
- Apps: the in-page drop-down (instead of the browser's native list) is now used everywhere an app runs (preview, full page, exported file, slides), so a menu no longer closes by itself when the app redraws or when the host scales it.
- Data: deleting a row now asks for confirmation.
- Presentations: **Flowchart** element — type the chart as text (`A[Start] --> B{OK?}`, `B -->|yes| C((End))`, `flowchart LR`); it is laid out automatically and drawn in the deck's colours (shapes `[ ] ( ) { } (( )) ([ ])`, links `-->`, `---`, `-.->`, `==>`, labels `|text|`, `A & B --> C`).
- Dashboards: two more chart types — **Radar** (several series over categories, top 8 by default) and **Waterfall** (running total with a final total bar, top 12 by default; in reports they become column charts).
- Flowcharts: more shapes (`{{hex}}`, `[/slanted/]`, `[(database)]`, `[[subroutine]]`), colours (`style A fill:#fee,stroke:#c00,color:#900`, `classDef`/`class`/`A:::name`), four templates (process, steps, approval, org chart), **Build from a table** (id / parent / label columns → org chart) and SVG / PNG export of the chart.
- Flowcharts everywhere: **Dashboards** have a *Flowchart* widget; **Apps** have a *Flowchart* block (drawn in the app's colours, works offline) and the app *Chart* block gained **Radar** and **Waterfall**; **Reports** get a dashboard flowchart widget as a picture (Insert from dashboard); **Forms** can add a dashboard flowchart as a picture ("Add a flowchart from a dashboard…").
- **Visual flowchart designer** ("Design visually…" in every flowchart editor): add shapes, drag them, draw links by dragging the round handle onto another shape, edit labels / shape / colours / line style, undo-redo, zoom, auto layout. It writes the same text (positions are stored as `%% pos id x,y` comment lines), so text and visual editing can be mixed freely.
- Apps: blocks can share a row. New block property **Width in the row** (full, ¾, ⅔, ½, ⅓, ¼, *Fit* = content width, *Share* = equal share). Without a setting, filters and buttons are "Fit" and number cards are "Share", so several filters / stats sit side by side automatically; everything else stays full width. Works in the page body, in column cells and in tab panels; on narrow screens fractional widths fall back to full width.

## Sheets: merge cells, notes, transposed paste

- **Merge cells** (Home → Alignment): merge, merge & center, merge across (one block per row) and unmerge. Only the top-left value is kept (a confirmation appears if other cells hold data). Merges survive inserting/deleting rows and columns and are saved to/read from `.xlsx` (`mergeCells`). Clicking inside a merge selects the whole block and arrow keys step out of it.
- **Cell notes**: Home → note button or right-click → "Cell note…". A red corner marks the cell; hover shows the text. Notes shift with row/column edits (they are stored in the project, not written to `.xlsx`).
- **Paste transposed**: paste options menu / right-click swaps rows and columns of the copied range.

## Sheets: array functions, sparklines, defined names

- **Array functions** `FILTER`, `SORT`, `SORTBY`, `UNIQUE`, `SEQUENCE` (and `TRANSPOSE`) fill the cells below/right of the formula ("spill"). If a non-empty cell is in the way the formula shows `#SPILL!`. They also work nested: `=SUM(FILTER(B:B,B:B>1))`. Spill cells are values, not formulas.
- **Sparklines**: Insert → Sparklines (line / column / win-loss) puts `=SPARKLINE(range,"type","color")` next to the selection; the cell draws a mini chart (in text exports it falls back to ▁▂▅█ blocks).
- **Defined names**: Formulas → Name manager. A name can stand for a range or value (`=SUM(Sales)`, `=Rate*2`), shifts with row/column edits and can be typed in the name box to jump there.

## Sheets: custom number formats and pivot tables

- **Custom number format**: Home → Number → "Custom…" (with live preview and presets). Excel-style codes: `#,##0.00`, `0.0%`, `000-000-0000`, `0" kg"`, `0.0,,"M"`, sections `positive;negative;zero;text`, conditions `[>=1000]0.0,"K";0`, dates `yyyy-mm-dd hh:mm AM/PM`, Jalali `jyyyy/jmm/jdd`. Colors in brackets are accepted but not drawn. Codes round-trip through `.xlsx`.
- **Pivot table**: Data → Pivot table. Choose row / column / value fields and sum, average, count, min or max; a new "Pivot" sheet with totals is created (a snapshot — run again to refresh).

## Custom JavaScript functions

Header button **ƒ** (also Sheets → Formulas → Custom functions) opens the function manager: name, JavaScript function expression (`(price, rate = 0.09) => price * (1 + rate)`), description, a test box and ready-made examples. Functions are saved in the project file.

Where they work: **Sheets** (`=TAX(A1)`; ranges arrive as 2-D arrays and an array result spills), **SQL** (`SELECT TAX(price) FROM sales` — queries, dashboards and anything built on them; calls are matched by argument count) and **Forms / mail merge** (`{{TAX(price)}}`, `{{FULLNAME(first, last)}}`, literals allowed). Apps, reports and slides do not call them yet.

Safety model: user code never runs on the page. It runs inside a sandboxed iframe (opaque origin, CSP with no network) and, within it, a Web Worker (no DOM; `fetch`, XHR, WebSocket, IndexedDB… are removed). Every call batch has a time limit (1.5 s): an infinite loop destroys the sandbox, the function is switched off (`#TIMEOUT!`) until its code changes and other functions keep working. Results are asynchronous: a cell shows `#BUSY!` for a moment, then recalculates. A project opened from a file or restored after a reload keeps its functions **blocked** (`#BLOCKED!`, with a banner) until you press Allow. Keep functions pure (same input → same output).

## Conditional functions in SQL

Hand-written SQL, calculated fields, filters and apps accept Excel-style conditional functions (rewritten to plain SQLite before running; string literals are never touched, nesting works):

| Call | Meaning |
|---|---|
| `IF(cond, a [, b])` | `CASE WHEN cond THEN a ELSE b END` |
| `IFS(c1, r1, c2, r2 … [, default])` | first matching condition |
| `SWITCH(x, v1, r1, v2, r2 … [, default])` | compare `x` with values |
| `SUMIF(cond, expr)` · `AVGIF` / `AVERAGEIF` · `MINIF` · `MAXIF` | aggregate only the rows where `cond` is true |
| `COUNTIF(cond [, expr])` | count rows where `cond` is true (or non-null `expr`) |
| `ISBLANK(x)` · `ISNUMBER(x)` · `IFBLANK(x, d)` | empty/NULL test, numeric test, default for blanks |

Example: `SELECT city, SUMIF(amount > 100, amount) AS big, COUNTIF(ISBLANK(note)) AS no_note FROM sales GROUP BY city`. A calculated field that uses `SUMIF`/`COUNTIF`… is treated as an aggregate (never a GROUP BY key).

The query editor has a **ƒ Functions** button: a searchable reference (conditional, aggregate, text/number, dates incl. Jalali tips, and your own custom functions); clicking an entry inserts it at the caret.

## Working with larger data

Measured on 8-column tables (Node; browsers are ~1.5–2× slower):

- **Auto-save is incremental.** Tables are stored in IndexedDB in chunks of 5,000 rows and only the chunks that changed are rewritten (one edited cell ≈ one chunk + a small manifest), written when the browser is idle. Older single-string auto-saves are still read and converted on the next save.
- **SQL reloads only changed tables.** Editing one table no longer re-inserts every table into SQLite.
- **CSV import is sliced.** Parsing, type detection and conversion run in ~12 ms slices with a progress bar, so the page stays responsive (200,000 rows: preview in ≈2 s, imported in ≈3 s in a headless browser). Rows are reused instead of copied, and repeated text values are shared per column to save memory.
- **Realistic limits:** smooth to ~100k rows; usable to a few hundred thousand (import and project export take seconds); not intended for millions of rows. Tables and query results are shown 100 rows per page, grids in Sheets are virtualized, and query output is capped at 50,000 rows (aggregation happens in SQL on all rows).

## Macros (▶ Macros) and shared library
The header **▶ Macros** button opens the macro manager. A macro is JavaScript `(DD, ctx) => …` that can **read and write** tables and sheets (`DD.table`, `DD.setTable`, `DD.add`, `DD.set`, `DD.setCell`, `DD.toast`). Writes are collected and applied **all at once** — if the macro throws, nothing is changed; reads see the state from before the run. Tables get one undo step; sheet writes are not undoable with Ctrl+Z. A macro stuck in a loop is stopped after 30 s. A **shared library** (kind `lib`) is prepended to every function and macro. Macros can run on **onAdd** (a record added in Apps/Surveys). Share with *Export / Import* in the dialog. Macros and the library are stored inside the project's `functions` list and are hidden from SQL autocomplete.

## Combine files / ترکیب فایل‌ها
**Data → Combine** stacks several Excel/CSV files or sheets (or a whole folder, with a name filter such as `sales-*.xlsx`) into one table; columns are matched by header, differences per file are listed, duplicate files are ignored.

## Decisions (multi-criteria) / تصمیم‌گیری چندمعیاره
The **Decisions** section ranks alternatives on several criteria: weights (manual, equal, entropy, CRITIC, MEREC, SWARA, ROC, DEMATEL, AHP, BWM), methods (SAW, WASPAS, TOPSIS, VIKOR, PROMETHEE I and II, ELECTRE I and III, MOORA, COPRAS, EDAS, MABAC, CODAS, ARAS, fuzzy TOPSIS), a decision tree under risk (EMV, certainty equivalent, EVPI, sheet functions `EMV`, `TREE_EMV`, …), consensus rank, Monte-Carlo and weight-sweep robustness. Ten engineering templates (materials, equipment, design, contractor, supplier, site, route, project / risk / maintenance priority). Exports: report section, data tables, Excel with live formulas. Also available as sheet functions (`MCDM`, `MCDM_RANK`, `AHP_W`, `ENTROPY_W`, `CRITIC_W`, `BWM_W`) and SQL functions (`MCDM_RANK`, `MCDM_SCORE`, `DECISION_RANK`, `DECISION_SCORE`). Core code: `src/core/mcdm/` (pure, tested against numpy/scipy: `scripts/mcdm-reference.py`).

## Analysis → Reports
**Analysis** runs the advisor in a worker, shows charts, and can insert results or single charts into the active report, or hand the table to the data-analyst assistant in Reports.

## About
The sidebar footer has an **About / درباره ما** link opening a dialog with the maker (Hamid Haseli, Myrobosoft@gmail.com).

## Exporting parts
- **Dashboard / Presentation → "Offline HTML"** (toolbar): one `.html` file that is the whole offline app holding only that item and the tables/queries it needs; it opens straight on it. Needs the single-file build (`npm run build:standalone`). Apps already had **Download HTML** (a tiny page, no app needed).
- **Save ▾ → Export SQL…**: all tables as `CREATE TABLE` + `INSERT`, saved queries as `CREATE VIEW`, for SQLite / PostgreSQL / MySQL. **Data → SQL** exports one table; **Queries → SQL** exports the result grid.

## Word editor
`vendor/word-editor.single.html` is the supplied editor (latest version: configuration API, workspaces, plugin apps). `node scripts/extract-word-editor.mjs` splits it into `public/vendor/`. Reports mount it with `config: { storagePrefix: 'dd_', features: { autosave: false } }` (DadePira saves the report itself); extend that object in `src/views/ReportView.tsx` to hide tabs, set a theme, add hooks, etc.

## Multi-page apps
An app can have several pages. Page tabs for visitors appear automatically under the header (Style → Page tabs can hide them). In the designer the **page tabs** above the designer add a blank page, a copy, or a page built **from a dashboard** (widgets become chart / number / table blocks on the same saved queries) or **from a presentation** (one tab per slide: headings, text, re-drawn charts, flowcharts). Header, footer and style are shared. Add a **Menu links** block (header is best) and tick "Link to all pages", or link any button / menu line to `#p=<page id>`. The exported HTML keeps the page in the URL (`#p=p2`), so back/forward and reloads work.

### Layout inside blocks
Every empty column, tab and region of the app designer shows a **+**: click it, pick a block type and it is added right there (a slim **+** at the end of non-empty columns adds more). A **Columns** block also has: width ratio (presets or e.g. `2:1`), vertical alignment (top/middle/bottom/equal height), blocks stacked or side by side (using each block's own width), column look (plain/soft/card) and whether columns stack on phones.

### App charts
The app **Chart** block draws real axes (nice ticks, grid), tooltips, and supports: columns, bars, line, area (smooth optional), pie, donut, radar, waterfall; **several series** (extra value columns, or split by a column), side by side / stacked / 100 %, value labels, a goal line, a clickable legend (hide a series), colour per category, short or full axis numbers, and "click a bar to filter the other blocks". Dashboard pages built from a dashboard keep multi-series and stacked widgets.

## Flowchart

Text syntax (Mermaid subset) plus a visual designer.

- **Groups / swimlanes**: `subgraph id ["Title"] … end` (nestable). Top-level groups are laid out as parallel lanes. In the designer: *Groups* box and a *group* select on every shape.
- **Links**: `-->`, `---`, `-.->`, `==>`, both ways `<-->`, circle end `--o`, cross end `--x`, hidden `~~~`; labels `-->|text|` or `-- text -->`.
- **Link style**: `linkStyle 0 stroke:#e11d48,stroke-width:3px` (designer: start/end kind, colour, width).
- **Shapes**: box, rounded, pill, diamond, circle, double circle, database, subroutine, parallelogram (and inverse), trapezoid (and inverse), flag.
- **Colours**: ready classes (`:::success`, `:::warning`, `:::danger`, `:::info`, `:::muted`, …), `style A fill:…,stroke:…,stroke-width:3px,stroke-dasharray:4`.
- **Links on shapes**: `click A "https://…"`.
- **Lines**: curved / straight / right-angled (designer toolbar); ports are spread along each side.
- Templates: swimlanes, link kinds & colours, plus the existing ones.

### Sheets: drag selection past the edge
While dragging a selection, the pointer is clamped to the grid, so the selection follows the edge row/column and the grid auto-scrolls smoothly (no jumps or freezes when the pointer leaves the grid).

## Custom functions: data access, tables, delete

- **Delete**: the function manager has a *Delete* button (asks first, applies at once).
- **Reading data**: inside a function use the read-only, async `DD` object: `DD.tables()`, `DD.columns(t)`, `DD.table(t)` (rows as objects), `DD.query(sql)`, `DD.sheets()`, `DD.sheet(name)`, `DD.range("Sheet1!A1:C9")`. Functions that use `DD` re-run automatically when tables or sheets change (12 s limit).
- **Use in other modules**: formulas `=NAME(A1)`, SQL `NAME(col)`, form templates, and — for dashboards, presentations, reports and apps — **Run → table** saves the function's result (array of objects, `{columns, rows}`, 2-D array with header row, list or scalar) as a project table; run it again to refresh.

## Macros in apps

Besides the custom functions, an app can run **your own code** on its elements:

- **Macro block** (palette group *Code*): a button (and/or auto-run when the app opens) that runs a JavaScript function `async (app) => { … }`; whatever it returns (text, number, list of objects, 2-D array) is shown under the button as text or a table. Errors are shown, never thrown.
- **Button block → "Macro on click"**: the same code field on any button; it replaces the link.
- **`app` API**: `sources()` (id, name, ref, cols, count), `rows(src)`, `view(src)` (after filters/search), `selected(src)`, `select/filter/search/reset(src, …)` (drive the other blocks), `goto(pageId)`, `toast(msg)`, `format(n)`, `download(name, rowsOrText)`; in **live apps inside DadePira** also `insert/update/remove(src, …)`, `tables()` and `query("SELECT …")` (read-only SQL on the project tables). `src` is a data-source name or id.
- Code runs inside the app's isolated frame (no network, no access to DadePira itself). In an exported offline HTML file macros work on the embedded data; the write/SQL calls report that they need a live app.

## Standalone page: start on one item, full screen (kiosk)

*Save ▾ → Standalone page — startup options…* lets you choose, per file:

- **Start on** an app, dashboard, form or presentation (instead of the normal workspace);
- **Full screen** (app / dashboard / form): the page shows only that item — no sidebar, top bar, designers or code. A small ⛶ button toggles browser full screen;
- **Shift+click** anywhere (also inside an app) — or adding `#full` to the address — opens the whole workspace, like holding Shift to open an Access database;
- **Only this item's data** keeps just the tables/queries it needs (smaller file), and an optional password.

The normal "standalone page" items are unchanged, so only the files you set up this way start in full screen.

### Standalone files: how the data is stored and loaded

- The project is embedded **gzip-compressed** (`gz64:` + base64, using the browser's native streams) once it is larger than ~100 KB — typically 5–8× smaller, so the file is smaller and the page parses faster. Small projects stay plain JSON, and older files still open.
- The start item / full-screen flag is also written next to the data (`data-open`), so a file always starts where its maker chose, even when the browser holds a newer auto-saved copy of the data. A kiosk file shows nothing but a blank page while loading (no flash of the workspace).
- The SQL engine now loads **only the tables a query reads** (checked per statement), so a dashboard over one table no longer inserts every other table first; other tables load on demand.
- Local edits are auto-saved in the browser under a key derived from the embedded data (big packed payloads are sampled instead of hashed byte by byte).

The startup dialog also has **Lock**: a locked full-screen file ignores Shift+click and `#full`, so the recipient only sees the item. Without a password this only hides the interface — the data is still inside the file.

### Sheets: dragging a selection in RTL

Auto-scroll while dragging now measures the visible cell area (the vertical scrollbar sits on the left in RTL and used to swallow the edge zone) and scrolls faster the farther the pointer goes.

### Security review

- **Template HTML is sanitised.** Form templates, report/form editor content and the form-detail view of apps can come from an imported project file, so they now pass through an allow-list sanitiser (`core/sanitizeHtml.ts`): no `script/iframe/svg/form`, no `on*` handlers, no `javascript:`/non-image `data:` URLs, no CSS `url()`/`expression`/`position`. Previously a crafted project could run script in the app's origin.
- **Exported apps have a CSP** (`default-src 'none'`, inline script, data/blob images only): macros and app code cannot make network requests, so an untrusted app cannot send data out.
- Checked and found fine: flowchart SVG (all text escaped, colours validated, link schemes limited to http/https/mailto/#), UDF sandbox (opaque-origin iframe + CSP + Worker, messages checked by `e.source`), app frame messages, password files (PBKDF2-SHA256 600k, AES-256-GCM with authenticated header, iteration count bounded), read-only single-statement SQL guard.
- Known limits: a standalone file without a password keeps its data readable inside the file; the main page itself has no CSP (a meta CSP needs a full build test); images in forms may point at remote URLs.

### Sign-in for protected full-screen files

A standalone file that is **both password-protected and set to open full screen** now opens on a sign-in page (password only; the decryption key is the password, there are no user accounts). Nothing else — no workspace, no item — is shown until the password is accepted; then the file opens straight into its full-screen item. The file only records in plain text that it is a protected full-screen file (and whether it is locked); the item, its name and the data stay inside the encrypted part. Full-screen files **without** a password open directly with no sign-in, and protected files that are not full-screen keep the normal password dialog.

### Macro/data fixes (test round)

- **Custom functions that return a list or table now spill** into the neighbouring cells like `FILTER`/`UNIQUE` (a 1-D list goes right, a 2-D result fills a block). Before, only the first value showed.
- **A custom function that fails inside a SQL query** no longer yields silent `NULL`s: the result carries a warning naming the function and its error, shown as a banner above the grid.
- **App macros see their own writes.** After `await app.insert / update / remove`, `app.rows()` / `app.view()` immediately include the change (before, they were stale until the next refresh, so e.g. a "count after insert" came out unchanged).
- Verified: `DD.table/query/columns/range/sheets` in cells, recalculation after cell edits, `DD.query` refusing writes, errors shown instead of a stuck "busy", functions that query the project from inside a SQL query, parallel `app.query` calls, `app.query` refusing `DELETE`.
- Note: a source of kind *query* can be read but not written (`Only tables can receive new rows`), and has no table name for `app.query`; use `app.tables()` for real table names.

### Found by using it as a Persian user

- Formulas typed with **Persian/Arabic digits and punctuation** now work (`=A1*۲`, `۱٫۵`, `؛`, `،`); text inside quotes and names such as `نام۱` are left alone. Previously they gave `#NAME?`.
- A formula that returns a date (`=TODAY()`, `DATE`, `EDATE`, `EOMONTH`, `DATEVALUE`) shows as a date without choosing a format (Jalali in right-to-left sheets) instead of a raw serial number such as `46333`.
- The "you wrote the SQL by hand" notice in Queries was laid out in the wrong direction (it starts with "SQL") and cramped; fixed.
- Known: typing `۲۰,۵` (ASCII comma) stays text; use `۲۰٫۵` (Persian decimal mark) for a decimal.

### Function-arguments box and calendars

- **fx opens a "Function Arguments" box** like Excel. Pick a function (or press fx on a cell that already holds one, or while typing `=IF(A1>5,"yes"`): one text box per parameter (required ones in bold, optional marked), the value of each argument next to it (ranges as `{10, 20, 30}`), the result of the whole formula at the bottom, **+ Add argument** for variadic functions like `SUM`. OK writes the formula into the cell; "Change function" goes back to the list. Enter in a box also confirms.
- **Query filters on date columns use the right calendar:** a Gregorian (`date`) column gets a Gregorian pop-up calendar (`YYYY-MM-DD`), a Jalali (`jdate`) column the Jalali one. The browser's own date picker was removed because in Persian browsers it shows the Persian calendar even for Gregorian columns.

## Excel-like Sheets: help for functions and macros

- **Function help.** All 161 built-in functions have a signature, a description and per-argument help (English and Persian), shown in the fx box, in the function picker and while typing a formula.
- **Macros (custom functions) can carry help.** In *Custom functions*, write a description and a short help text for each argument (the arguments are read from the code). They appear in the picker (group "Custom (macros)"), in the fx box and in the in-cell hint, exactly like built-in functions.
- **fx box.** A floating, draggable, non-modal panel; clicking or dragging on the grid fills the focused argument box with the reference. You can switch to another worksheet tab and pick cells there (`Sheet2!A1:A3`); the same works while typing a formula in a cell or the formula bar.
- **Format painter.** Labelled "قلم‌مو"; click = paint once, double-click = stays on until you press Esc.

### More Excel behaviour
- **Tab, then Enter** returns to the column where the Tab run began (like Excel).
- **Ctrl+Enter** while editing puts the entry into every selected cell (formulas keep relative references).
- **Range boxes** in conditional formatting, data validation and charts have a ⌖ button: the dialog folds away, you select on the sheet, press OK.

### Shortcuts vs browser / system
- Shortcuts follow the **physical key** (`event.code`, see `core/keys.ts`), so Ctrl+Z / B / F / S … work on a Persian keyboard layout too.
- Keys the page may take from the browser (Ctrl+F/H/G/D/P/S, F1, F5) are intercepted only while the grid has focus; typing in text boxes keeps the normal browser/OS behaviour.
- Keys no page can take (Ctrl+N/T/W, Ctrl+1…9, Ctrl+PageUp/Down in most browsers) have alternatives (Alt+PageUp/Down, Shift+F11 …) listed in the shortcuts dialog (F1).

### Autofill
- Dragging the fill handle continues weekday and month lists (English and Persian/Jalali, keeps capitalisation); holding **Ctrl** while releasing repeats the cells instead of continuing a series.
- Defined names (Names dialog) work in formulas on any sheet (covered by tests).

### Cell formatting like Excel
- **Format cells** dialog (Ctrl+1, ribbon ⚙, right-click): number, alignment (horizontal/vertical/indent/wrap), font (family, size, bold/italic/underline/strikethrough, colour), border (outline/all/inside/each side, thickness, colour), fill.
- Ribbon: font family, strikethrough (Ctrl+5), top/middle/bottom alignment, indent ±, full Borders menu (outside, thick outside, inside, each side).
- All of it is kept in Excel export and import.

### Paste special, links, protection
- **Paste special** (Ctrl+Alt+V, Home ▸ Paste menu, right-click): all / formulas (keeps destination formats) / values / formats; add, subtract, multiply, divide with the cells underneath; skip blanks; transpose.
- **Links**: Ctrl+K (or 🔗) writes `=HYPERLINK("url","text")` — works in Excel too. Ctrl+click opens it; only http(s), mailto and tel addresses are opened.
- **Protect sheet** (View ▸ Protection): locked cells and the layout cannot be changed; untick *Locked* in Format cells ▸ Protection for cells that stay editable. Saved in Excel files (`sheetProtection`, `locked="0"`). There is no password: it prevents accidents, like Excel's own, and is not a security boundary (use file encryption for that).

### Outline, styles, goal seek
- **Group / Ungroup** rows or columns (Data ▸ Outline): a −/+ button appears on the summary row/column header; *Collapse all / Expand all*. Groups move when rows or columns are inserted or deleted.
- **Cell styles** (Home, "Aa▾"): Good / Bad / Neutral, Input, Calculation, Title, Headings, Total, Accents, Percent / Comma / Currency.
- **Goal seek** (Data ▸ Forecast): pick a formula cell, a target value and the cell to change; solves with secant + bisection and writes the answer.

### Printing (File ▸ Print menu)
- **Page setup**: orientation, paper (A4/A3/A5/Letter/Legal), margins, scale or "fit all columns on one page", repeat the first N rows on every page, header and footer (`{page}`, `{pages}`, `&N` = sheet name, `&D` = date), centre horizontally, row/column headings, gridlines.
- **Print area** (set from the selection / clear), **Print selection**, manual **page breaks** (toggle at the active row).
- Printing now keeps merged cells, borders, column widths, row heights, fonts, strikethrough, alignment and indents. Header/footer text relies on the browser (current Chrome / Edge).

### Tables (Home ▸ ▦ Format as table)
- Pick the data (or click inside it) and choose a style: header row, banded rows, filter buttons. **Table properties…** sets the name, style, banded rows, a **total row** (`SUBTOTAL(109, Table[Col])`) or converts back to a plain range.
- A table **grows** when you type right below or beside it.
- **Structured references** in formulas: `Table1[Price]`, `Table1`, `Table1[[#Headers],[Price]]`, `Table1[#Totals]`, `[@Price]` / `Table1[@[Unit price]]` (this row). Renaming the table rewrites the formulas.
- `SUBTOTAL` was added. In Excel files, structured references are written as ordinary ranges.

### Excel files now also keep
Tables (real Excel tables: name, style, stripes, total row, filter), outline groups (levels and collapsed state), page setup (orientation, paper, margins, scale / fit to width, centre, headings, gridlines, header/footer with page numbers, manual page breaks), print area and print titles, and workbook-wide defined names. A table whose header cells are not plain unique text is written as an ordinary range (Excel would otherwise "repair" the file). Verified by opening generated files with LibreOffice and openpyxl (not with Microsoft Excel itself).

## Subtotal & Flash Fill

- **Data ▸ Subtotal**: choose the grouping column, the function and the columns to total. A `SUBTOTAL` row is inserted after each run of equal values, plus a grand total and an outline group per block. "Remove all" deletes them. `SUBTOTAL` now ignores nested subtotals and filtered rows (codes 101–111 also ignore manually hidden rows), like Excel.
- **Flash Fill (Ctrl+E / Data ▸ Flash Fill)**: type one or two examples next to your data and press Ctrl+E; the pattern (parts of a cell, case changes, initials, combining columns with separators) is learned and applied to the rest of the column.

## What-if analysis

- **Data ▸ Data table**: select the table (formula(s) + input values), give the row and/or column input cell; results are written as values (run again to refresh).
- **Data ▸ Scenarios**: save named sets of values for changing cells, show a scenario on the sheet, and build a summary sheet comparing results across scenarios.

## Slicers

**Data ▸ Slicer** adds a floating, draggable panel of buttons for the column of the active cell (a filter is created if there is none). Click a value to show only it, Ctrl/Shift+click to add or remove values, ⟲ clears the column filter, ✕ removes the slicer. Slicers are saved with the sheet (not exported to .xlsx).

## Auditing, sheet tabs, consolidate

- **Formulas ▸ Trace precedents / dependents** outlines the cells the active formula reads (blue) or the formulas that read the active cell (orange) on the current sheet; "Remove arrows" clears them.
- **Sheet tab menu**: Hide / Unhide, Tab color (kept in .xlsx as `state="hidden"` and `tabColor`).
- **Data ▸ Consolidate**: combine ranges from several sheets (SUM, AVERAGE, COUNT, MAX, MIN, PRODUCT) by position or by row/column labels into a new sheet.

## Error checking & Evaluate formula

- **Formulas ▸ Error checking** lists formula errors, numbers stored as text and formulas stored as text on the sheet, with *Go to*, a one-click fix and *Fix all*.
- **Formulas ▸ Evaluate formula** shows the active formula step by step: cell references become values, then the innermost parenthesised part is replaced by its result until the final value.

## Print scaling (fit to pages)

Like Excel's print scaling: **No scaling**, **Fit sheet on one page**, **Fit all columns on one page**, **Fit all rows on one page**, or **Fit to N pages wide by M tall** (blank/0 = automatic). Available in Page setup and as one-click items in the Print menu. The sheet is only ever shrunk, manual page breaks are ignored while fitting (as in Excel), and the setting is saved to / read from .xlsx (`fitToWidth` / `fitToHeight`). Verified with real Chromium PDFs: a 120×12 sheet prints on 3 pages normally, 1 page for "fit sheet", 2 for "fit all columns".

## Round: print titles, Convert to Range, ribbon, PivotTable, relations, SQL autocomplete, chart effects

- **Print titles** (Page Layout → Print): repeat chosen rows/columns on every printed page; saved to xlsx (`Print_Titles`).
- **Table → Convert to range** (Insert → Table menu): structured references are expanded to normal A1 references.
- **Autofill**: dragging the fill handle auto-scrolls the grid; double-click fills down to the end of the neighbouring column.
- **Ribbon**: like Office, groups collapse into pop-up buttons when the window is narrow (no horizontal scroll).
- **Insert → PivotTable** is available in the Insert tab.
- **Relations**: join type, cardinality, active/inactive, note, swap direction, integrity report (orphans, duplicates, real cardinality), search, zoom, fit, manual add form. The Query builder uses the join type of the relation.
- **SQL autocomplete**: tables after FROM/JOIN, columns after `alias.`, functions and keywords; ↑↓ Enter/Tab Esc, Ctrl+Space.
- **Chart animation and effects** (dashboards, slides, reports, apps): animation grow/fade/rise/draw/pulse; effect flat/gradient/shadow/glow/glass (`Widget.anim`, `Widget.fx`; chart blocks `p.anim`, `p.fx`). Respects `prefers-reduced-motion`.
- **Colour variety**: beyond the eight theme colours, series get golden-angle hues with alternating lightness (`generatedColor`), so 20+ series stay distinct.
- **Apps**: a Print button (can be turned off in the app style) and print CSS (hides toolbars, keeps blocks unbroken).

## Go To Special
Home ▸ Find menu and Formulas ▸ Auditing: select blanks, constants, formulas, numbers, text, formula errors, notes or the last cell, within the selection (or the whole sheet when one cell is selected). Matches are outlined, the first one is selected, **Delete** clears all of them, **Esc** dismisses. (Cells are outlined rather than multi-selected: the grid has a single selection rectangle.)

## Shapes
One shared shape engine (`core/shapes.ts`: 29 shapes — rectangles, ellipse, polygons, arrows, stars, heart, cloud, callout, lines with arrow heads) with fill, outline, dash, opacity, rotation, shadow and text. Available in:
- **Slides**: toolbar ▸ Shapes (a shape is a slide element: move, resize, properties panel).
- **Sheets**: Insert ▸ Illustrations ▸ Shapes (floating like charts: drag, resize, Delete, double-click to format).
- **Apps**: block "Shape" (Content group), drawn as SVG in the exported app.
- **Reports**: toolbar ▸ Shapes inserts the shape as an SVG image.

### Shape layers and merge
Slides and Sheets: Bring to front / Forward / Backward / Send to back. Merge (shape selected + every overlapping shape): **Union**, **Combine** (overlaps become holes), **Intersect**, **Subtract** (others are cut out of the selected one). **Break apart** restores the pieces.

### Multi-selection on slides
Shift/Ctrl+click adds or removes slide elements. Dragging moves all of them, Delete removes them, and the panel offers Align (left/centre/right/top/middle/bottom), Distribute (horizontal/vertical) and Merge for shapes.

Sheets: Shift/Ctrl+click on shapes selects several; a bar offers Align, Distribute, Merge and Delete, and dragging moves them together.

### Shapes in reports and forms
Reports and Forms (the rich-text editors) have a **Shapes** button: the shape is inserted at the cursor as a picture (SVG) that keeps its style (`data-shape`). Double-click it to change type, colours, outline, opacity, rotation or text; resize it with the editor's picture handles. Shapes print with the form (the HTML sanitizer now accepts SVG pictures, which cannot run scripts). Apps have a **Shape** block (Content group).

### Shape fill effects
Fill effect for every shape (slides, sheets, apps, reports, forms): linear and radial gradients (second colour, angle), metallic (gold, silver, chrome, copper, steel), glass (transparent with a highlight), mirror, glossy, frosted glass, plus a separate fill transparency that leaves the outline and text opaque. Merged shapes accept solid, gradient and metallic fills.

## Data page tools
- **Column menu (⋮)**: sort, filter, profile, rename (relations follow), move, duplicate, delete, clean (trim, collapse spaces, upper/lower/title case, Persian⇄Latin digits, fill empty cells down).
- **Filters**: any number of column filters (contains, equals, greater/less, starts/ends with, empty…) shown as chips, combined with the search box.
- **Column profile**: rows, empty, distinct, min/max/mean/median/sum, histogram, most frequent values, untrimmed text warning.
- **Rows**: checkboxes, delete or duplicate the selected rows, **Remove duplicates**, **Find & replace** (all columns or one, match case, whole cell), **Paste rows** from Excel/Sheets (tab separated).
- **Tables**: rename (relations follow) and duplicate.

### Undo on the Data page
Every table edit (cells, rows, columns, cleaning, replace, paste, rename, import, delete table) can be undone with **Undo** (Ctrl+Z) and redone with Ctrl+Y / Ctrl+Shift+Z, up to 50 steps. History is cleared when a project is opened. Undoing a deleted table restores the table and its relations, not the queries that were cleaned of it.

## Rich-text editor (Word) updated
`vendor/word-editor.single.html` was replaced by the newer build (more configuration: workspaces, plugin apps, macros with jslight, config layers). `public/vendor/wd.js`, `wd.css` and `plugins.json` were regenerated with `node scripts/extract-word-editor.mjs`. The editor guides are in `docs/word/`. Reports and Forms use it unchanged.

### Editor configuration (src/core/wordConfig.ts)
- Reports: View ▸ Workspace offers **Report**, **Official letter** and **Meeting minutes**; the last two start an empty document from a template (English or Persian by the app language).
- Forms: the Mailings tab is hidden (not used for forms).
- Both: the editor's own autosave is off (DadePira saves) and its keys are prefixed `dd_`.

## تاریخچهٔ جدا برای هر بخش (Undo/Redo)

- داشبوردها، اپ‌ها، ارائه‌ها، کوئری‌ها و روابط هرکدام تاریخچهٔ مستقل دارند (`src/store/history.ts`)، تا ۵۰ مرحله.
- تغییرات پشت‌سرهم در ۷۰۰ms در یک مرحله ادغام می‌شوند.
- دکمه‌های `UndoBar` در نوار هر بخش؛ میان‌بر Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z (با کد فیزیکی کلید، سازگار با چیدمان فارسی) و داخل ورودی‌های متنی غیرفعال است.
- فرم‌ها و گزارش‌ها استثنا هستند (ویرایشگر Word تاریخچهٔ خودش را دارد).
- بارگذاری پروژه، نمونه‌داده و `clearUndo` تاریخچه‌ها را پاک می‌کنند.

### واگرد ویرایشگر Word (گزارش‌ها و فرم‌ها)
- نسخهٔ جدید ویرایشگر `history` دارد (`limit`, `mergeMs`, `ui.ribbonButtons`, رویداد `history`, متدهای `undo/redo/depth`).
- `wordConfig.ts` دکمه‌های واگرد ریبون را مخفی می‌کند و `EditorUndoBar` همان ظاهر نوار سایر بخش‌ها را به تاریخچهٔ ویرایشگر وصل می‌کند؛ Ctrl+Z/Y داخل صفحه همچنان توسط خود ویرایشگر انجام می‌شود.
- تب «DadePira» داخل ریبون ویرایشگر گزارش (`reportConfig(lang, actions)` در `wordConfig.ts`): «درج از داشبورد» و «تحلیل داده» همان پنجره‌های React را باز می‌کنند؛ دکمه‌های نوار بالای صفحه هم سر جایشان هستند.

## Presentations: pictures, tables, animation, master, PowerPoint / ارائه‌ها (جدید)

- **Elements**: text (bulleted / numbered lists, links to a web address or slide), shapes, pictures (scaled to ≤ 1600 px), tables, live dashboard charts, app views (optionally transparent) and flowcharts (any page of a multi-page diagram). Every element: rotation, opacity, shadow. Deck footer: text, date, slide number.
- **Templates and master**: new presentations start from report / status / pitch / data-review templates (or empty). *Edit master* puts items on every slide; a slide can opt out. Layouts: title, section, two columns, image + text, table, quote and the classic ones.
- **Animation and transitions**: fade, fly in, zoom, grow, wipe; start on click / with previous / after previous; slide transitions fade, push, zoom, cover. `prefers-reduced-motion` switches them off. Code: `src/core/slideAnim.ts`.
- **Presenting**: key `P` opens the presenter view (current + next slide, notes, timer, clock, click counter) in the same window; the **slide sorter** reorders slides by dragging. Dual-monitor presenter window is not built.
- **PowerPoint export** (`src/core/pptx.ts`, hand-written OOXML): real text boxes, shapes, pictures, tables, notes, backgrounds, simple transitions, hyperlinks; flowcharts as pictures; charts and app views as marked boxes; animations are not exported. Checked by opening the result with python-pptx and rendering with LibreOffice — not with Microsoft PowerPoint itself.

## Flowchart: Visio-level editing / فلوچارت (جدید)

- **Designer**: multi-select (frame / Shift), align, distribute, grid snap, copy / paste / duplicate, nudge, resize (`%% size`), zoom / fit; side dots glue links to sides (`%% edge i fp=R tp=L via=x,y_x,y`), bend handles, right-angled routing.
- **Shape library** (rect + `%% shape id kind` so other readers still see a box): BPMN, UML, ER, network, document, note, cloud. **Swimlanes** (`%% lane gid`).
- **Multiple pages**: `%%% page Name` lines; readers that do not know pages (slides, reports, the plain parser) show page 1; a slide can pick another page.
- **Export** from the designer: SVG / PNG (one file per page) and PDF through the print dialog (`src/core/diagramExport.ts`, `src/components/diagramFiles.ts`).
- **Data link** (`%% data id table=…|col=…|agg=…|wc=…|wv=…|pre=…|good=…|bad=…`): a shape shows count / sum / average / min / max / first / last / distinct of a table column (optionally filtered) and turns green / amber / red by two thresholds; applied at render and export time (`src/core/diagramData.ts`).
- **Auto-routing** (`%% avoid`, `src/core/diagramRoute.ts`): right-angled links find the shortest path with the fewest bends around other shapes; hand-bent links are untouched; links do not avoid each other. **Line jumps** (`%% jumps`, `src/core/diagramJumps.ts`): a horizontal run hops over earlier vertical runs.
- **Corner badges**: `%% icon id <glyph>` or `%% image id png <base64>` (≤ 96 px picture, ≤ 80 KB of base64).

## Formulas and queries: grouped summaries / خلاصه‌سازی

- `GROUPBY` and `PIVOTBY` accept `HSTACK(SUM,COUNT,…)` as the function: one column per value and function (headers `Sales (SUM)`); total and subtotal depths as in Excel. Column order for several functions is "per value, all functions", not verified against Excel.
- Crosstab SQL: `TRANSFORM … PIVOT col [IN (…)] [WITH TOTAL | TOTALS] [, SUBTOTALS]` — a subtotal row after each first-heading block when there are two or more row headings (the `GROUP BY` list must match the row headings one to one; `HAVING` is not applied to subtotal rows).

## نظرسنجی‌ها (Surveys)
- پاسخ‌ها یک جدول معمولی در بخش «داده» هستند (هر ردیف یک پاسخ‌دهنده)؛ نظرسنجی فقط تعریف پرسش‌ها روی آن جدول است (`core/survey.ts`, `views/SurveyView.tsx`) و در فایل پروژه (`surveys`) ذخیره می‌شود.
- نوع پرسش‌ها خودکار تشخیص داده می‌شود (شناسه، تک‌گزینه‌ای، چندگزینه‌ای با جداکننده، طیف لیکرت، NPS، عدد، پاسخ باز) و قابل ویرایش است؛ گویهٔ معکوس‌کدگذاری‌شده پشتیبانی می‌شود.
- نتایج: فراوانی، میانگین ± بازهٔ اطمینان ۹۵٪، دو گزینهٔ بالا/پایین، NPS با حاشیهٔ خطا، آمار عددی و هیستوگرام، فراوانی واژه‌ها در پاسخ‌های باز.
- مقایسه: جدول متقاطع با کای‌دو، V کرامر و هشدار فراوانی مورد انتظار؛ مقایسهٔ میانگین گروه‌ها با t ولچ (دو گروه) یا ANOVA (بیشتر) و اندازهٔ اثر.
- پایایی (آلفای کرونباخ و «آلفا با حذف گویه») و ماتریس همبستگی پیرسون.
- فیلتر پاسخ‌دهندگان، Undo/Redo جدا، و «نتایج ← جدول» که همهٔ نتایج را جدولی در بخش داده می‌سازد (برای داشبورد/کوئری/گزارش).
- آزمون‌ها: `tests/survey.test.ts` (توزیع‌ها با جدول‌های استاندارد مقایسه شده‌اند).

### پاسخ‌های برچسبی/نمره‌دار، وزن و راستی‌آزمایی نظرسنجی
- نوع «گزینه‌های نمره‌دار» (`ordinal`): هر پاسخ متنی یک نمره می‌گیرد (`scores`). مقیاس‌های آمادهٔ فارسی/انگلیسی (کم/متوسط/زیاد، بد/خنثی/خوب/عالی، موافقم…، هرگز…همیشه، بله/خیر)، حروف a–d (بهترین یا کمترین)، وزن‌های دلخواه و «پاسخ صحیح» برای آزمون. تشخیص خودکار هنگام ساخت نظرسنجی؛ ترتیب نمایش بر اساس نمره است و در جدول متقاطع هم رعایت می‌شود.
- وزن هر پرسش و «نمرهٔ ترکیبی ۰ تا ۱۰۰» (هر پرسش به ۰–۱۰۰ نرمال می‌شود؛ پاسخ‌دهنده باید دست‌کم نیمی از وزن را پاسخ داده باشد) به‌همراه ذخیرهٔ نمره‌ها به‌صورت جدول. آلفای کرونباخ روی مقیاس نرمال‌شده محاسبه می‌شود.
- زبانهٔ «راستی‌آزمایی»: سؤال تله، سازگاری دو پرسش (با پرسش معکوس)، یک‌نواخت‌جواب‌دادن، و منطق «اگر … آنگاه …»؛ پاسخ‌دهندگان نقض‌کننده شمرده و در صورت انتخاب از همهٔ نتایج کنار گذاشته می‌شوند (`validateResponses`).

### نظرسنجی کاغذی: طراحی، ورود داده، بررسی خطا و ورود مضاعف
- «پرسشنامهٔ کاغذی جدید»: پرسش‌ها (نوع، گزینه‌ها به ترتیب چاپ روی کاغذ، مقیاس، نمره‌ها) طراحی می‌شوند و یک جدول خالی پاسخ با ستون «شمارهٔ فرم» ساخته می‌شود؛ ستون هر پرسش تا وقتی خالی است خودکار با نوع پرسش هماهنگ می‌ماند.
- زبانهٔ «ورود داده» (`views/SurveyEntry.tsx`): هر فرم کاغذی یک بار با کد تایپ می‌شود (شمارهٔ گزینه، مقدار مقیاس، چند گزینه مثل `13`)؛ ارقام فارسی پذیرفته می‌شوند، Enter به پرسش بعد می‌رود، با یک کلید خودکار جلو می‌رود، آخرین پرسش فرم را ثبت می‌کند، خطا (خارج از دامنه/گزینهٔ نامعتبر) قرمز و مانع ثبت است، شمارهٔ فرم بعدی خودکار پر می‌شود، شمارهٔ تکراری هشدار می‌دهد، آخرین فرم‌ها قابل ویرایش/حذف‌اند. هر ثبت یک مرحلهٔ Undo در بخش داده است.
- زبانهٔ «راستی‌آزمایی»: خطاهای ورود (مقدار خارج از دامنه، گزینهٔ نامعتبر)، شمارهٔ فرم تکراری، و مقایسهٔ ورود مضاعف (نفر دوم همان فرم‌ها را در جدول `_2` تایپ می‌کند؛ اختلاف‌ها بر اساس شمارهٔ فرم جفت و با یک کلیک اصلاح می‌شوند).
- موتور: `parseEntry`, `entryText`, `invalidCells`, `duplicateIds`, `compareEntries`, `blankTable` در `core/survey.ts` (تست‌شده).

### طراحی → اعتبارسنجی → چاپ، درون‌ریزی و انتشار نتایج معتبر
- **بررسی طراحی** (`validateDesign` در `core/surveyIo.ts`): پرسش بی‌متن، متن تکراری، پرسش گزینه‌ای با کمتر از دو گزینه، گزینهٔ تکراری، مقیاس غیرممکن، نویسهٔ جداکننده در گزینهٔ چندگزینه‌ای. تا وقت خطا هست دکمهٔ چاپ غیرفعال است.
- **چاپ فرم کاغذی** (`core/surveyPrint.ts`): سند A4 با عنوان و مقدمه، کادر «شمارهٔ فرم» و تاریخ، پرسش‌های شماره‌دار با کادر علامت، کد گزینه‌ها (همان عددی که هنگام ورود داده تایپ می‌شود)، مقیاس عددی با عنوان دو سر، خطوط نوشتن؛ پیش‌نمایش در iframe و چاپ/PDF؛ فارسی (راست‌به‌چپ) یا انگلیسی. گزینه‌های پرسش‌های ساخته‌شده از روی جدول هنگام ساخت نظرسنجی «ثابت» می‌شوند تا شمارهٔ گزینه‌ها بعداً جابه‌جا نشود.
- **درون‌ریزی** (زبانهٔ «درون‌ریزی»): فایل اکسل/CSV که جای دیگر تایپ شده ابتدا در «داده» وارد می‌شود؛ ستون‌ها به پرسش‌ها نگاشت می‌شوند (خودکار با نام یا جایگاه)، هر خانه با پرسشنامه سنجیده می‌شود (شمارهٔ گزینه یا نام آن، مقدار مقیاس، چند گزینه)، ردیف‌های ناخوانا یا کنار گذاشته می‌شوند یا آن پاسخ خالی می‌ماند، و فقط ردیف‌های خوانا به جدول پاسخ‌ها افزوده می‌شوند (`planImport`).
- **انتشار نتایج معتبر** (زبانهٔ «انتشار نتایج»): فقط پاسخ‌دهندگانی که هیچ قاعده‌ای را نقض نکرده‌اند و همهٔ پاسخ‌هایشان با پرسشنامه می‌خواند در دو جدول `<نام>_results` (رمزگشایی‌شده، با ستون نمرهٔ پاسخ‌های نمره‌دار/معکوس و «نمره ۰ تا ۱۰۰») و `<نام>_summary` قرار می‌گیرند. انتشار دوباره جدول‌ها را در جا به‌روز می‌کند (`upsertTable`) تا داشبورد/اپ/گزارش‌های ساخته‌شده روی آن‌ها سالم بمانند؛ وضعیت «به‌روز / قدیمی» و فهرست نگه‌داشته‌شده‌ها نمایش داده می‌شود.

## رفع محدودیت‌های انتشار نتایج
- **پنهان‌شدن جدول خام:** وقتی نتایج یک نظرسنجی منتشر شده باشد، جدول پاسخ‌های خام در انتخاب‌گرهای اپ (جدید و افزودن منبع) و تحلیل گزارش نمایش داده نمی‌شود؛ فقط `_results` و `_summary` و بقیهٔ جدول‌ها. در بخش داده و کوئری و شیت همچنان دیده می‌شود. اپ‌های ساخته‌شده از قبل دست نمی‌خورند.
- **به‌روزرسانی خودکار:** در «انتشار نتایج» گزینهٔ «جدول‌ها خودکار به‌روز بمانند». با هر تغییر پاسخ یا قاعده، جدول‌های منتشرشده (با تأخیر نیم‌ثانیه) در جا بازسازی می‌شوند. این بازسازی مرحلهٔ Undo ثبت نمی‌کند؛ با Undo داده، جدول‌ها دوباره از روی داده ساخته می‌شوند.
- **چاپ:** خروجی PDF فرم با مرورگر ساخته و بررسی شد (دو صفحهٔ A4، بدون شکستن پرسش بین صفحه‌ها).

## راهنمای داخل برنامه
دکمهٔ «راهنما» (پایین نوار کناری) و «راهنمای نظرسنجی» (بخش نظرسنجی) راهنمای دوزبانه را باز می‌کنند: فهرست بخش‌ها، جستجو، و شرح همهٔ بخش‌ها از شروع کار تا طراحی، ورود، راستی‌آزمایی، تحلیل و انتشار نتایج نظرسنجی، وزن‌ها، و پرسش‌های پرتکرار. متن در `src/core/guide.ts` است (هر متن `[انگلیسی، فارسی]`)؛ با تغییر قابلیت‌ها همان‌جا به‌روز کنید.

## داشبورد نظرسنجی با یک کلیک
در «انتشار نتایج» (پس از انتشار) دکمهٔ «ساخت داشبورد»: کوئری‌های لازم (`SELECT` روی `_results` و `_summary`، و یک کوئری برای هر پرسش از جدول خلاصه تا ترتیب مقیاس حفظ شود) و داشبورد آماده می‌سازد — شاخص تعداد پاسخ‌دهنده، نمرهٔ کلی (+گیج)، NPS، نمودار هر پرسش (دایره‌ای برای ≤۴ گزینه، ستونی، میله‌ای برای چندگزینه‌ای/بیش از ۶ گزینه)، هیستوگرام عددها، جدول محوری نمرهٔ کلی بر حسب دو پرسش دسته‌ای اول و جدول خلاصه. جدول `_results` برای هر پرسش NPS یک ستون کمکی «(NPS)» (۱۰۰/۰/−۱۰۰) دارد که میانگینش همان NPS است. کد: `core/surveyDash.ts`، `createSurveyDashboard` در `store/actions.ts`. اجرای دوباره، کوئری‌های هم‌نام را به‌روز می‌کند و داشبورد تازه‌ای می‌سازد.

### نمودار پرسش‌ها: هم ترتیب مقیاس، هم فیلترپذیر
نمودار پرسش‌های تک‌گزینه‌ای، ترتیبی و لیکرت از جدول `_results` ساخته می‌شود و فیلترهای داشبورد (و کلیک روی یک برش نمودار دیگر) روی آن اثر می‌گذارد. ترتیب ثابت دسته‌ها با فیلد جدید `Widget.order` حفظ می‌شود؛ نقطه‌های بدون پاسخ مقدار ۰ نشان می‌دهند. چندگزینه‌ای و NPS هم فیلترپذیرند: `_results` برای هر گزینهٔ چندگزینه‌ای یک ستون ۰/۱ (`پرسش: گزینه`) و برای NPS ستون گروه («منتقدان/خنثی‌ها/مروجان») دارد؛ نمودار چندگزینه‌ای با یک کوئری `UNION ALL` ساخته می‌شود که ستون‌های دسته‌ای را هم نگه می‌دارد تا فیلتر اثر کند.

## وزن نمونه‌گیری پاسخ‌دهندگان
`Survey.weights` (`SurveyWeights`): `col` (ستون وزن آماده) یا `margins` (هدف درصدی هر پاسخ برای یک یا چند متغیر؛ یکی = پس‌طبقه‌بندی، چند = raking با IPF) + `trim` (سقف وزن نسبت به میانگین). `respondentWeights(t, sv, rows)` وزن‌ها را با میانگین ۱ برمی‌گرداند همراه `ne` (Kish)، `deff`، کمینه/بیشینه و `converged`. تابع‌های آمار (`summarize`, `frequencies`, `multiFrequencies`, `likert`, `ordinal`, `nps`, `crossTab`, `compareGroups`) پارامتر اختیاری `w` دارند: میانگین/انحراف/چارک‌ها و درصدها وزنی؛ بازهٔ اطمینان و آزمون‌ها با حجم نمونهٔ مؤثر؛ خی‌دو تقسیم بر اثر طرح (تصحیح مرتبهٔ اول Rao–Scott)؛ V کرامر بدون تصحیح. α و همبستگی بدون وزن. جدول `_results` ستون `Weight` دارد و `_summary` درصدها/میانگین‌های وزنی (ستون تعداد = تعداد واقعی). داشبورد آماده ویجت‌ها را با فیلد جدید `Widget.weight` (= `Weight`) می‌سازد: در همهٔ ویجت‌ها count = Σw، sum = Σ w·x، avg = Σ w·x / Σ w (`combineW` در `core/chartData.ts`؛ نمودارها، محوری، KPI، گیج و درج در گزارش). گزینهٔ «وزن‌دهی با ستون» در ویرایشگر ویجت است. هیستوگرام وزنی نیست. UI: `views/SurveyWeights.tsx` (زبانهٔ تنظیم).

## ورود سریع‌تر داده کاغذی
- **اسکن کنار فرم** (`views/SurveyScan.tsx`): «باز کردن اسکن‌ها…» چند تصویر را می‌گیرد (مرتب بر اساس عدد نام فایل، `numOfName`)، قبلی/بعدی، زوم، چرخش؛ با «دنبال شمارهٔ فرم» تایپ شمارهٔ فرم، اسکن هم‌شماره را نشان می‌دهد و با استفاده از پیکان‌ها خاموش می‌شود. تصویرها فقط در نشست مرورگرند (ذخیره نمی‌شوند).
- **واردشده/جمع‌شده** (`Survey.collected`): نوار پیشرفت و فهرست شمارهٔ فرم‌های واردنشده (کلیک = شروع همان فرم).
- **ذخیره و فرم بعدی**: Ctrl+Enter از هر خانه؛ آخرین پرسش با Enter هم ثبت می‌کند و شمارهٔ فرم بعدی خودکار پر می‌شود.

## گزارش آمادهٔ نظرسنجی
دکمهٔ «ساخت گزارش» در سربرگ نظرسنجی (`createSurveyReport` در `store/actions.ts`، محتوا از `core/surveyReport.ts`) یک گزارش جدید در بخش گزارش‌ها می‌سازد: خلاصهٔ مدیریتی، روش و کیفیت داده (فرم‌های ردشده و قاعده‌ها)، هر پرسش با جدول و نمودار، نمرهٔ کلی و آلفای کرونباخ، مقایسهٔ گروه‌ها با آزمون معنادار، و بسامد واژه‌های پاسخ باز. فقط فرم‌های معتبر و در صورت تعریف، وزن‌ها به‌کار می‌روند. نمودارها تصویر SVG (`barChartImg`) هستند و از پاک‌ساز HTML می‌گذرند؛ گزارش یک عکس لحظه‌ای است و با تغییر داده خودکار تازه نمی‌شود. دوزبانه و راست‌چین/چپ‌چین.

## کارهای قدیمی‌تر (مورد ۶)
- **انتخاب چند محدوده در شیت:** `Sel.extra` (محدوده‌های قبلی) و `allRects()`؛ Ctrl/⌘+کلیک یا کشیدن محدوده اضافه می‌کند. قالب، حاشیه، سبک سلول، پاک‌کردن و فرمت‌دیالوگ روی همه اعمال می‌شود (`foldRects`) و نوار وضعیت جمع همه را می‌دهد. کپی/برش روی چند محدوده پیام می‌دهد (مثل اکسل).
- **خروجی اکسل نمودار و شکل:** `core/xlsxDrawing.ts` برای هر شیت `drawingN.xml` و `chartN.xml` می‌نویسد (ستونی/میله‌ای/خطی/مساحتی/دایره‌ای/پراکنش، با ارجاع به سلول‌ها و کش مقدار؛ شکل‌ها با `prstGeom`، متن، چرخش، سایه و گرادیان). شکل‌های ادغام‌شده با شکل پایه‌شان و جلوه‌های ویژه (فلز/شیشه…) با نزدیک‌ترین معادل ساده ذخیره می‌شوند. وارد کردن دوبارهٔ این نمودارها از xlsx هنوز پشتیبانی نمی‌شود.
- **ویجت شکل در داشبورد:** نوع `shape` (`Widget.shape`)؛ بدون کوئری، با گالری و تنظیمات همان شکل‌های ارائه؛ در درج گزارش به تصویر SVG تبدیل می‌شود و در اپ نادیده گرفته می‌شود.

## به‌روزرسانی ویرایشگر ورد (۱۳ نوامبر)
`vendor/word-editor.single.html` با نسخهٔ جدید جایگزین و با `node scripts/extract-word-editor.mjs` به `public/vendor/` شکسته شد. ویرایشگر جدید خودش دکمهٔ «Shapes» در تب Insert دارد؛ دکمهٔ «شکل‌ها»ی DadePira (`ShapeTools`) هنوز کنار آن هست. همچنین گزینهٔ تازهٔ `history.ui.quickAccess: false` به `core/wordConfig.ts` اضافه شد تا دکمه‌های واگرد/بازگردانی نوار سریع ویرایشگر با نوار خود DadePira تکراری نشوند.

## راهنمای شروع نظرسنجی
در زبانهٔ تنظیمات نظرسنجی یک کادر «نظرسنجی اینجا چطور کار می‌کند؟» (`sv-how`) هست که تا زمان نبودن پرسش باز است. زبانهٔ «ورود داده» وقتی هنوز پرسشی نیست، به‌جای فرم خالی توضیح می‌دهد و دکمهٔ رفتن به تنظیمات دارد (`entry-noq`). در ارائه و گزارش، اگر داشبوردی نباشد، یادداشتی راه «نظرسنجی ← انتشار ← ساخت داشبورد» را نشان می‌دهد (`nodash-note`).

## ساخت ارائه از نظرسنجی
دکمهٔ «ساخت ارائه» (`createSurveyPresentation` در `store/actions.ts`): نتایج را منتشر می‌کند، داشبورد نظرسنجی را می‌سازد و یک ارائه می‌سازد با اسلاید عنوان، اعداد کلیدی (حداکثر ۴ KPI) و یک اسلاید برای هر نمودار/جدول (حداکثر ۱۶ اسلاید). نمودارها به ویجت‌های داشبورد وصل‌اند. هر بار اجرا یک داشبورد و یک ارائهٔ تازه می‌سازد.

## مرور چیدمان (۱۴ نوامبر)
بدون حذف هیچ قابلیتی، فقط چینش اصلاح شد: دکمهٔ جمع‌کردن نوار کناری از روی محتوا به لبهٔ خود نوار رفت (قبلاً بخشی از «Forms collected» را می‌پوشاند)؛ صفحهٔ نظرسنجی حاشیهٔ کناری گرفت؛ زبانه‌ها به ترتیب کار (پرسش‌ها ← ورود داده ← درون‌ریزی ← راستی‌آزمایی ← نتایج ← مقایسه ← پایایی ← انتشار) مرتب شدند؛ دکمه‌های «ساخت گزارش/ارائه/راهنما» یک گروه شدند و فیلتر کنار شاخص‌ها نشست؛ کارت‌های نتایج بدون فضای خالی چیده می‌شوند؛ نوار ابزار ارائه و داشبورد به دو گروه (افزودن / خروجی) تقسیم شد و وقتی جا کم است گروه‌ها یک‌جا به ردیف بعد می‌روند؛ پنل فیلدهای فرم از دکمهٔ جمع‌کردن فاصله گرفت.

## فرم قابل‌خواندن توسط اسکن (OMR، ۱۴ نوامبر)
- **چیدمان** (`core/omrLayout.ts`): صفحهٔ A4 با مختصات میلی‌متری و قطعی؛ چهار مربع گوشه (بالا-چپ بزرگ‌تر برای تشخیص جهت صفحه)، QR با محتوای `D1;<کلید نظرسنجی>;<هش چیدمان>;<صفحه>;<شمارهٔ فرم>`، خانه‌های تیک (چندگزینه‌ای، تک‌گزینه‌ای، ترتیبی، لیکرت، NPS). پرسش‌های عددی/متنی چاپ می‌شوند ولی دستی وارد می‌شوند. هش چیدمان از موقعیت خانه‌هاست؛ اگر پرسشنامه بعد از چاپ عوض شود، هشدار «ویرایش پس از چاپ» می‌آید. RTL با قرینه‌کردن x. چاپ: `omrPrintHtml` (SVG، یک صفحه برای هر شمارهٔ فرم، تا ۵۰۰ نسخه)، دیالوگ در `SurveyPublish.tsx`.
- **QR** (`core/qr.ts`): کدگذار و کدخوان خودنوشت (نسخهٔ ۱ تا ۵، سطح M، بایت)، با تصحیح خطای Reed–Solomon؛ چون npm در محیط توسعه در دسترس نبود هیچ وابستگی تازه‌ای اضافه نشد. خروجی با `cv2.QRCodeDetector` راستی‌آزمایی شد.
- **خواندن** (`core/omrRead.ts`): خاکستری → آستانهٔ تطبیقی → اجزای متصل → یافتن چهار مربع (جامد، دور سفید، نسبت اندازه ۹:۶) → ماتریس تصویری (هموگرافی ۸ پارامتری) → خواندن QR با نمونه‌برداری از شبکهٔ ماژول‌ها → برای هر خانه ابتدا قاب چاپی پیدا و مرکز اصلاح می‌شود، سپس نسبت پُری (≥۰٫۱۱ علامت‌خورده، ۰٫۰۵–۰٫۱۱ مشکوک). `buildForm` پاسخ‌ها را به کد قابل‌تایپ (`"2"`، `"1 3 5"`) و پرچم‌ها (`multiple/unsure/none/manual/page/changed`) تبدیل می‌کند. صفحه‌های یک فرم با شمارهٔ فرم ادغام می‌شوند.
- **رابط** (`views/SurveyOmr.tsx`): «خواندن خودکار اسکن‌ها…» در ورود داده؛ فهرست فرم‌ها با وضعیت، «ثبت N فرم بدون ابهام»، «بررسی در فرم» (پر کردن فرم ورود + نمایش اسکن + یادداشت پرچم‌ها)، فرم‌های تکراری (شماره از قبل واردشده) ثبت نمی‌شوند. اگر ستون شمارهٔ فرم انتخاب نشده باشد همان‌جا انتخاب می‌شود.
- **تست:** `tests/qr.test.ts`، `tests/omr.test.ts` (صفحهٔ مصنوعی با پرسپکتیو، سایه، نویز، وارونه و ۹۰ درجه، علامت کم‌رنگ، چند تیک)، `tests/omrSynth.ts`؛ e2e: `e2e-omr2/3.cjs` (عکس پرسپکتیوی و وارونه از فرم چاپ‌شدهٔ واقعی با OpenCV، فارسی و انگلیسی).

## درگ‌ودراپ بلوک‌ها در پیش‌نمایش اپ (۱۴ نوامبر)
در حالت طراحی، هر بلوک داخل پیش‌نمایش (`core/appRuntime.ts`، حالت `EDIT`) قابل کشیدن است؛ خط نشانگر محل رها شدن را نشان می‌دهد (افقی/عمودی، با درنظرگرفتن RTL) و کشیدن کنار لبهٔ بالا/پایین صفحه را اسکرول می‌کند. مقصدها: بدنه/هدر/فوتر، ستون‌های بلوک ستون‌ها و پنل تب‌ها (`data-dz`). پیام‌های `move` و `add` (با `index`) به `AppFrame` می‌رسد و `AppView` با `moveBlock`/`insertBlock` اعمال می‌کند. بلوک‌های پالت هم مستقیم به جای دلخواه در پیش‌نمایش کشیده می‌شوند. تست: `e2e-appdrag.cjs`.

## تشخیص انواع علامت در فرم‌های OMR (۱۴ نوامبر)
خانه‌ای «علامت‌خورده» است اگر نسبت جوهر داخل آن ≥ ۰٫۱۰ باشد، یا ≥ ۰٫۰۵ با امتداد حداقل ۳۰٪ ضلع خانه (خط کوتاه، نقطهٔ درشت)؛ بین ۰٫۰۳ و آن، «مشکوک» (برای بازبینی انسانی). تیک، ضربدر، پُر کردن، نقطه، خط مورب/افقی، دایرهٔ داخل خانه و خط‌خطی در تست (`tests/omr.test.ts`، با قلم پررنگ و کم‌رنگ) درست خوانده می‌شوند؛ نقطهٔ بسیار کم‌رنگ حداکثر به‌عنوان «مشکوک» پرچم می‌خورد و بی‌صدا از دست نمی‌رود. ثابت‌ها: `FILL_MARKED/FILL_SMALL/EXTENT_MIN/FILL_UNSURE` در `omrRead.ts`.

**دایره دور عدد (مقیاس‌ها):** در پرسش‌های لیکرت/NPS اگر به‌جای علامت زدن خانه، دور عدد چاپ‌شده دایره بکشند هم خوانده می‌شود (`ringCover` در `omrRead.ts`، کمان ۲۲۰ درجه‌ای بالای عدد؛ ≥۰٫۵۵ پوشش = علامت، ≥۰٫۳۵ = مشکوک).

**اصلاح دستی پس از خواندن (۱۴ نوامبر):** در فهرست فرم‌های خوانده‌شده هر ردیف «ویرایش پاسخ‌ها» دارد: اسکن(ها) کنار فیلدهای قابل‌ویرایش (لیست‌کشویی برای تک‌گزینه‌ای/مقیاس، تیک برای چندگزینه‌ای، ورودی برای عدد/متن) نمایش داده می‌شود؛ پرسش‌های مشکوک قرمزند و با اصلاح هر کدام، پرچمش برطرف می‌شود. «درست است — بررسی‌شده» همهٔ پرچم‌های فرم (مثلاً صفحهٔ گم‌شده) را می‌بندد و «ثبت این فرم» همان فرم را ذخیره می‌کند. تست: `e2e-omr4.cjs`.

## تقویت خواندن فرم‌ها (۱۴ نوامبر)
با آزمون تنش روی صفحهٔ مصنوعی (وضوح پایین، تاری، نویز، سایه، چرخش ۱۲ درجه، پرسپکتیو شدید، صفحهٔ کوچک در عکس) این بهبودها اعمال شد:
- **یافتن نشانه‌های گوشه:** تشخیص «مربع توپر» با گشتاورهای مرتبهٔ دوم (مستقل از چرخش و کج‌شدگی؛ قبلاً با نسبت جعبهٔ محصورکننده بود و با چرخش بیش از چند درجه شکست می‌خورد). جهت صفحه از روی اندازهٔ مورد انتظار هر نشانه تحت تبدیل پرسپکتیو تعیین می‌شود (نه مقایسهٔ ساده)، پس پرسپکتیو شدید هم جواب می‌دهد.
- **سطح پایهٔ خانهٔ خالی:** در عکس تار یا کم‌وضوح قاب چاپی خانه‌ها جوهر اضافه می‌دهد؛ چارک پایین نسبت پُری همهٔ خانه‌های صفحه به‌عنوان سطح «خانهٔ خالی» کم می‌شود (قبلاً در تاری شدید همهٔ خانه‌ها علامت‌خورده می‌شد).
- **هشدار کیفیت:** اگر وضوح صفحه در تصویر کمتر از ≈۸۰ dpi (`LOWRES_PX_PER_MM`) باشد فرم برای بازبینی علامت می‌خورد: «تصویر کم‌کیفیت است».
- تست‌ها: `tests/omr.test.ts` (حالت‌های سخت) و اسکریپت تنش.

**فرم‌های چندصفحه‌ای (۱۴ نوامبر):** هر صفحه QR مخصوص خودش (شمارهٔ فرم + شمارهٔ صفحه) دارد؛ صفحه‌ها به هر ترتیب و در چند نوبت بارگذاری می‌شوند و بر پایهٔ شمارهٔ فرم ادغام می‌شوند (`pageStore` در `SurveyOmr.tsx`)؛ اگر صفحه‌ای دوباره بارگذاری شود نسخهٔ جدید جایگزین می‌شود و دوبار شمرده نمی‌شود (`buildForm`)؛ صفحهٔ نیامده «بررسی لازم» می‌شود. چاپ: هر شمارهٔ فرم صفحه‌های پشت‌سرهم دارد.  آستانهٔ «مشکوک» از ۰٫۰۳ به ۰٫۰۴ رفت (خانهٔ خالیِ لبه‌دار گاهی مشکوک می‌شد). تست: `e2e-omr5.cjs` و تست چندصفحه‌ای در `tests/omr.test.ts`.

## بازبینی نهایی OMR (۱۴ نوامبر)
- چاپ، شمارندهٔ «فرم‌های جمع‌شده» را دیگر تغییر نمی‌دهد (اشتباهاً تغییر می‌داد)؛ شمارهٔ بعدی فرم در `Survey.omrNext` نگه‌داری می‌شود تا نوبت دوم چاپ از ادامهٔ نوبت اول شروع شود.
- اثر انگشت چیدمان حالا گزینه‌های پاسخ را هم می‌پوشاند: اگر بعد از چاپ، ترتیب یا نام گزینه‌ها عوض شود فرم‌های قدیمی «ویرایش پس از چاپ» می‌خورند (قبلاً شماره‌ها بی‌صدا معنی دیگری می‌گرفتند).
- چاپ انبوه: بخش ثابت هر صفحه یک‌بار نوشته و با `<use>` ارجاع داده می‌شود و QR فشرده است؛ ۵۰۰ نسخه ≈ ۷ مگابایت (قبلاً ≈ ۵۰). تست: `e2e-omr6.cjs`.
- پیام خطای بارگذاری برای HEIC/PDF راهنما می‌دهد. مقیاس چاپ مهم نیست (خواندن مستقل از اندازه است).

**PDF و مربع گوشهٔ پنهان (۱۴ نوامبر):** فایل PDF اسکنر مستقیم خوانده می‌شود، بدون کتابخانه (`src/core/pdfImages.ts`: تصاویر JPEG (DCT) و Flate رنگی/خاکستری ۸بیتی با پیش‌بینی PNG را از ساختار PDF بیرون می‌کشد؛ PDFهای سیاه‌وسفید CCITT/JBIG2 یا رمزگذاری‌شده پشتیبانی نمی‌شوند؛ خطای «pdf» نشان داده می‌شود). اگر یکی از چهار مربع گوشه پنهان یا بریده باشد، صفحه از سه مربع دیگر + سه مربع بزرگ QR + قاب خانه‌ها با برازش افینِ خشن و بعد پروجکتیو (`refineWithFinders`, `refineWithFrames`) خوانده می‌شود. تست: `tests/pdfImages.test.ts`، `tests/omr.test.ts` (گوشه‌های ۱، ۲، ۳ و مربع بزرگ)، `e2e-omrpdf.cjs`.

**شش مربع صفحه و نشانگر ذخیرهٔ فایل (۱۵ نوامبر):** هر صفحهٔ فرم OMR حالا شش مربع دارد (چهار گوشه + دو مربع وسط لبهٔ چپ و راست؛ `FIDUCIALS` در `omrLayout.ts`). اگر یک یا دو مربع تا شده یا پنهان باشد، بقیه جای صفحه را تعیین می‌کنند؛ فرم‌های قدیمی با چهار مربع هم خوانده می‌شوند (hash چیدمان عوض نشده). تست: `tests/omr.test.ts` (۷ حالت پنهان‌شدن). نشانگر مربعی کنار نام پروژه: زرد = تغییر ذخیره‌نشده در فایل، سبز = ذخیره؛ کلیک یا Ctrl+S در نسخهٔ مستقل صفحهٔ HTML را ذخیره می‌کند و (با File System Access API در Chrome/Edge) دفعهٔ بعد روی همان فایل بازنویسی می‌کند، نه فایل جدید؛ «ذخیره به‌عنوان…» در منو فایل تازه می‌پرسد؛ مرورگرهای بدون این API دانلود می‌کنند. حالت رمزدار و «شروع از یک آیتم» همچنان فایل جدا می‌سازند. تست: `e2e-filesq.cjs`.

**حریم خصوصی و ذخیره (۱۵ نوامبر):** پیوند «حریم خصوصی» در پایین نوار کناری: کلید خاموش‌کردن نسخهٔ ذخیرهٔ خودکار مرورگر برای همان فایل (`setAutosave`، کلید `dadepira.noautosave` در localStorage؛ با خاموش‌شدن، نسخهٔ موجود هم پاک می‌شود) و دکمهٔ پاک‌کردن نسخهٔ همین پروژه از IndexedDB (`idbDeleteProject`؛ پروژه‌های دیگر دست نمی‌خورند). ذخیرهٔ سریع (Ctrl+S / مربع کنار نام) برای پروژه‌ای که از فایل رمزدار باز شده، دوباره رمز می‌خواهد و هرگز دادهٔ بدون رمز روی آن فایل نمی‌نویسد (`protectedProject`). اگر ذخیرهٔ خودکار خراب باشد، فایل مستقل به داده‌های داخل خودش برمی‌گردد. تست: `e2e-privacy.cjs`. بک‌لاگ ۷ بسته شد: خطاهای قدیمی `e2e.cjs` از مبهم‌شدن انتخابگر `.del` (دکمهٔ تغییر نام/کپی) بود و گیر `e2e-sheets.cjs` از جمع‌شدن نوار ابزار در عرض کم؛ هر دو اصلاح تست بود، نه باگ برنامه.

**فاز ۳ OMR: برش دست‌نوشته (۱۵ نوامبر):** پاسخ‌های عددی و متنی را خود برنامه حدس نمی‌زند (تشخیص دست‌خط بدون کتابخانه قابل‌اعتماد نیست)؛ به‌جای آن ناحیهٔ نوشتن هر پرسش (`OmrLayout.areas`) صاف‌شده از اسکن بریده می‌شود (۸ پیکسل بر میلی‌متر، `cropArea`، سفیدی کاغذ از کل صفحه برآورد می‌شود تا ناحیهٔ خالی نویز نشود) و در «ویرایش پاسخ‌ها» بالای همان فیلد دیده می‌شود تا فقط تایپ کنید. چاپ و hash چیدمان عوض نشده؛ فرم‌های قبلی هم برش می‌دهند. تست: `tests/omr.test.ts` و `e2e-omrcrop.cjs`.

**نمونه‌داده بیرون از نرم‌افزار (۱۵ نوامبر):** خود DadePira دیگر هیچ محتوای نمونه‌ای ندارد (دکمه‌های «بارگذاری داده نمونه» و «نمونهٔ نظرسنجی» برداشته شد). به‌جایش پوشهٔ `samples/` (زیرپوشه‌های `english/` و `farsi/`) فایل‌های آماده دارد: `sales.dadepira.json` (پروژهٔ کامل: سه جدول با رابطه، داشبورد، ارائه، گزارش، فرم و اپ)، `survey.dadepira.json` (۱۴۰ پاسخ‌دهندهٔ ساختگی با پرسشنامهٔ آماده و قواعد بررسی)، و CSV هر جدول. با «باز کردن پروژه» یا «ورود داده» وارد می‌شوند؛ توضیح در `samples/README.md`. سازندهٔ آن‌ها در `scripts/samples/` است (خارج از بسته‌ٔ برنامه) و با `npx tsx scripts/make-samples.ts` دوباره ساخته می‌شوند. تست‌های واحد که به داده‌ٔ نمونه نیاز دارند از `scripts/samples/sampleData.ts` می‌خوانند.

نکته: سازندهٔ نظرسنجی نمونه از `Array.sort` با مقایسه‌گر تصادفی استفاده می‌کرد که در موتورهای جاوااسکریپت مختلف نتیجهٔ متفاوت می‌دهد (داده در Node با مرورگر فرق می‌کرد)؛ با درهم‌ریزی Fisher–Yates جایگزین شد تا فایل‌های `samples/` همیشه یکسان ساخته شوند.

**پروژهٔ جدید / بستن پروژه (۱۵ نوامبر):** در منوی فلش کنار «ذخیره»: «پروژهٔ جدید» (فضای خالی، فایل ذخیره‌شده دست‌نخورده) و «بستن پروژه» (همان، و نسخهٔ ذخیرهٔ خودکار این مرورگر هم پاک می‌شود و ذخیرهٔ در انتظار لغو می‌شود تا بعداً دوباره ننویسد). اگر تغییر ذخیره‌نشده در فایل باشد در پرسش نوشته می‌شود. تست: `e2e-newclose.cjs`.

## نسخه‌های خروجی (Standalone / PWA / دسکتاپ)

| نسخه | ساخت | خروجی |
|---|---|---|
| تک‌فایل HTML (استند‌الون، بدون سرور) | `npm run build:standalone` | `dist-standalone/dadepira.html` |
| وب + PWA (نصب‌پذیر، آفلاین؛ اندروید/iOS/دسکتاپ از مرورگر «Install») | `npm run build:pwa` | پوشهٔ `dist/` (با `sw.js` و `manifest`) — روی هر هاست HTTPS مثل GitHub Pages |
| همهٔ وب‌ها با هم | `npm run build:all` | `dist/` + `dist-standalone/dadepira.html` |
| برنامهٔ دسکتاپ (Tauri v2: ویندوز exe/msi، مک dmg، لینوکس AppImage/deb) | `npm run build:desktop` | `src-tauri/target/release/bundle/` |

- پیش‌نیاز Tauri: Rust (rustup) و در لینوکس `libwebkit2gtk-4.1-dev`؛ اجرای توسعه: `npm run dev:desktop`.
- در برنامهٔ دسکتاپ، ذخیره/برون‌بری با دیالوگ بومی انجام می‌شود و ذخیرهٔ بعدی روی همان فایل بازنویسی می‌شود. «ذخیره به‌صورت HTML تک‌فایل» هم کار می‌کند.
- Service worker فقط روی http(s) ثبت می‌شود؛ در تک‌فایل، برنامهٔ دسکتاپ و حالت dev غیرفعال است.
- انتشار خودکار: `.github/workflows/pages.yml` (وب/PWA روی Pages با هر push به main) و `release.yml` (با تگ `v*`: نصب‌کننده‌های سه سیستم‌عامل + HTML تک‌فایل در Release پیش‌نویس).

## نمایش در اندازه‌های مختلف صفحه
- نوار بالا: زیر ۱۱۵۰px برچسب دکمه‌ها حذف می‌شود (فقط آیکون)، زیر ۷۶۰px نوار چندردیفه می‌شود؛ صفحه هیچ‌گاه افقی اسکرول نمی‌شود.
- زیر ۸۰۰px پنل‌های کناری (لیست جدول‌ها، طراح کوئری، ویژگی‌ها…) پیش‌فرض بسته‌اند و با دستگیره باز می‌شوند.
- زیر ۵۶۰px ویجت‌های داشبورد تک‌ستونه زیر هم چیده می‌شوند.

## مشاور تحلیل (صفحهٔ «تحلیل»)
- ورودی: جدول + پرسش (پاسخ، توضیح‌دهنده‌ها، اندازه‌گیری مکرر، زمان/رویداد) یا یکی از «پرسش‌های آماده». حالت **خودکار** یا **گام‌به‌گام**.
- مشاور طرح را از روی نوع متغیرها انتخاب می‌کند (مقایسهٔ گروه‌ها، رابطهٔ عددی، رگرسیون چندگانه، لجستیک، خی‌دو/فیشر، زوجی، اندازه‌گیری مکرر، بقا، کاوش و خوشه‌بندی)، **نقشهٔ راه** می‌سازد، فرض‌ها را می‌سنجد، پاسخ را با روش‌های دیگر راستی‌آزمایی می‌کند و در صورت نقض فرض، نقشه را **اصلاح** می‌کند (مثلاً t ← رتبه‌ای، تبدیل باکس–کاکس، حذف هم‌خطی، ادغام رسته‌های کم‌شمار) تا نتیجه پایدار شود یا سقف تلاش‌ها برسد. حکم نهایی: قابل‌اعتماد / با احتیاط / نامطمئن / ناتمام.
- کد در `src/core/advisor.ts` است و محاسبات آماری از `src/vendor/analystCore.js` می‌آید که از فایل افزونهٔ تحلیل داده ساخته می‌شود. برای به‌روزرسانی هستهٔ آماری با نسخهٔ جدید فایل:
  `node scripts/import-analyst.mjs data-analyst.js` (سپس `npm test`). همین دستور افزونهٔ ویرایشگر گزارش (`public/vendor/plugins.json`، ورودی `wd.data-analyst`) را هم به همان نسخه به‌روز می‌کند، پس هستهٔ صفحهٔ «تحلیل» و دستیار گزارش همیشه یکی‌اند (اکنون v1.13: نمودارهای علمی، Graph studio، حذف Kα₂ به روش Rachinger و پهنای دستگاهی Caglioti در XRD، و بازنویسی ptukey/qtukey).
- ماکروی عملیاتی (`components/MacroDialog.tsx`، `core/macroOps.ts`، اجرا در `core/udf.ts` → `runMacroRaw`): اسکریپت sandbox که با `DD.addRows/setTable/setCell/setRange/toast/log` می‌نویسد؛ عملیات برگردانده و در پایان یکجا اعمال می‌شود (خطا = بدون تغییر)، پیش‌نمایش، شمارهٔ خط خطا، کتابخانهٔ مشترک (`kind:'lib'` که پیش از همهٔ توابع و ماکروها قرار می‌گیرد)، اجرای خودکار پس از افزودن رکورد (`onAdd`)، خروجی/ورودی فایل. ماکروها در همان آرایهٔ `functions` پروژه با `kind:'macro'` ذخیره می‌شوند. ویرایشگر مشترک: `components/CodeEditor.tsx` (شماره خط، Tab، Ctrl+Enter، تکمیل‌خودکار `DD.`/`app.`) در توابع، ماکروها و ماکروی اپ.
- «ترکیب فایل‌ها» (صفحهٔ داده؛ `src/core/combineTables.ts`، `components/CombineDialog.tsx`): چند فایل/برگه با سرستون مشترک زیر هم در یک جدول؛ تطبیق سرستون بدون حساسیت به حروف/فاصله/ی-ک، حالت همهٔ ستون‌ها یا فقط مشترک‌ها، ستون نام فایل.
- نتایج صفحهٔ تحلیل نمودار SVG دارند (`src/core/anChart.ts`: جعبه‌ای، پراکنش با خط برازش، هیستوگرام؛ در مرحلهٔ توصیف گروه‌ها و رگرسیون). «درج نمودار در گزارش» و «درج همه در گزارش» (`anReportHtml.ts`) آن‌ها را به‌صورت تصویر SVG به گزارش فعال می‌افزایند.
- دکمهٔ «آزمون و نمودار در گزارش…» در صفحهٔ تحلیل، جدول انتخاب‌شده را به دستیار تحلیل داده در گزارش می‌فرستد (`src/core/analyzeHandoff.ts`) و آن را باز می‌کند؛ اگر گزارشی نباشد یکی می‌سازد.

## عدد/متن در فرمول‌ها و ماکروها
- شیت: متنی که عدد است («12»، «۱۲»، «1,234»، «50%»، «٣٫٥») در محاسبه، مقایسه، برابری و توابع بازه‌ای (SUM/AVERAGE/…) عدد حساب می‌شود؛ متن واقعی (`abc`) در محاسبه همچنان `#VALUE!` می‌دهد.
- ماکروهای SQL (`IF`، `IFS`، `SUMIF`، `COUNTIF`، `AVGIF`…): ستونی که با یک عدد مقایسه می‌شود (`IF(price > 10, …)`) و ستونِ مقدار در `SUMIF/AVGIF/MINIF/MAXIF` با تابع داخلی `DD_NUM` خوانده می‌شود، پس ستون متنیِ حاوی عدد هم درست مقایسه می‌شود (SQLite به‌تنهایی آن را متنی مقایسه می‌کرد: «5» > «10»).
- توابع سفارشی (ماکروهای شیت): `DD.num(x)` متنِ عددی را به عدد تبدیل می‌کند و برای غیرعدد `null` می‌دهد.
- جدول‌های داده: اعداد با جداکنندهٔ هزارگان (`1,234`، `۱٬۲۳۴`) هنگام ورود و ویرایش عدد تشخیص داده می‌شوند؛ کدهایی مثل `0912345` متن می‌مانند.

### Analysis worker
Heavy analyses (advisor, clustering, bootstrap) run in a Web Worker bundled inline (`?worker&inline`, works in the single-file build). The page stays responsive and the run can be cancelled; if workers are blocked it falls back to the main thread.

### In-app guide
`src/core/guide.ts` now covers the Analysis advisor, numbers-as-text in formulas, the PWA/desktop versions and two new FAQ entries.

### Analysis: samples side by side
`src/core/stack.ts` stacks Origin-style data (one sample per column, spacer columns, unequal lengths) into a long `<table>_long` (sample, value) table; the Analysis page offers it in a "Samples side by side" box and runs the group comparison.

### Statistical validation
`python3 scripts/validation/gen_refs.py` computes reference values with SciPy (t/Welch/paired, ANOVA, Kruskal, Mann–Whitney, Wilcoxon, correlations, Levene, OLS and multiple regression, logistic regression, KS, Shapiro, D'Agostino, Tukey, Friedman, χ², Fisher, McNemar) on four scenarios; `npx tsx scripts/validation/compare.ts` (and `tests/statsValidation.test.ts`) compare the engine with them: 352 comparisons, none outside tolerance. Two-way ANOVA (type III), repeated-measures ANOVA with Greenhouse–Geisser, Kaplan–Meier, log-rank and Cox regression (Breslow without ties, Efron with ties) are checked against independent numpy implementations. Mann–Kendall reports τ-a (SciPy's τ-b differs when there are ties).
