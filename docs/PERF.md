# Performance notes (first measurements)

Roadmap item 1.1. This is a **first, partial** measurement of the data core. Read the limits at the bottom before you trust a number.

## How to repeat

```
npx tsx scripts/bench.ts                       # 10 000, 100 000 and 1 000 000 rows
NODE_OPTIONS=--max-old-space-size=3500 npx tsx scripts/bench.ts 1000000
```

The script builds a CSV with 8 columns (id, text, city, integer, decimal, date, decimal, text with a comma), imports it with the same function the app uses (`buildCsvDraft`), then fills a sheet and times `SUM` / `AVERAGE` over it.

## First numbers (2026-12-19, Node 22, x64 cloud container, 8 GB RAM)

| Rows | CSV size | Import (parse + clean + typing) | Heap kept after import | Sheet fill | SUM + AVERAGE | One cell edited, then recalculated |
|---:|---:|---:|---:|---:|---:|---:|
| 10 000 | 0.7 MB | 0.11 s | 20 MB | 6 ms | 10 ms | 4 ms |
| 100 000 | 7.1 MB | 0.81 s | 185 MB | 52 ms (full sheet) | 175 ms | 45 ms |
| 1 000 000 | 73.7 MB | 9.2 s | 763 MB | 60 ms (limited to 100 000 rows) | 112 ms | 47 ms |

### Same script on the Raspberry Pi (2026-12-19, Node 26, arm64, run by the owner)

| Rows | Import | Heap kept after import* | Sheet fill | SUM + AVERAGE | One cell edited, then recalculated |
|---:|---:|---:|---:|---:|---:|
| 10 000 | 0.61 s | 7 MB | 14 ms | 65 ms | 17 ms |
| 100 000 | 4.57 s | 110 MB | 115 ms (full sheet) | 555 ms | 150 ms |

Compared with the container: the Pi imports about **5–6× slower** (4.6 s for 100 000 rows) and sheet work is about 3× slower. Still usable, but 100 000 rows already means a wait of several seconds on this class of device, and a phone is likely to be in the same range or slower (not measured).
\* The heap column is not comparable between machines: the script does not force garbage collection, so the number depends on when the runtime last cleaned up (the Pi was on another Node version too). Use it only as a rough guide.

What it says:
- Import time grows about in step with the rows (≈ 8–11 µs per row); the million-row file is 11× slower per row than the small ones only because of memory pressure, not because of an algorithm that gets worse.
- Memory is the real limit: about **0.75–1.9 KB per row** for this 8-column table (more for wide or text-heavy tables). A million rows needs roughly 0.8 GB for the data alone, before any query, chart or copy of it that the app makes.
- A **sheet holds at most 100 000 rows** (`MAX_ROWS` in `src/core/a1.ts`). Tables and the SQL engine are not limited by that number, sheets are.
- Formulas over 100 000 numbers are fast (a recalculation after one edit: under 50 ms).

## What was NOT measured (so do not quote these as results)

- **The SQL engine.** sql.js is not available in the container; query, join, group-by and index timings must be taken in a browser (Pi) with the real engine.
- **A browser.** Everything above is Node. A browser tab has less memory than Node with a raised limit, rendering a grid or chart of 100 000 rows costs extra, and the page may freeze while a long import runs on the main thread.
- **Phones.** Expect the same or slower than the Pi and a much lower memory ceiling; the Android app and the PWA have not been timed on a real device. (The Pi was timed in Node only, not in its browser.)
- Excel/ODS import, the 100 000-row sheet in the grid, dashboards and pivot tables over large tables, save/open of a large project file.

## Next steps (from the roadmap)

1. Run the same sizes in the browser on the Pi and on a phone (import, open a table, sort, filter, one query, one chart) and add the rows to the table above.
2. Decide the limits to show users (a warning before a table gets too big for the device).
3. Only then choose between virtualised grids, streaming import and a persistent engine (the last one for PWA/Tauri builds only, never the standalone file).
