# Simultaneous editing (design + status)

Goal: several people edit the same DadePira project at once, offline-first, over a **local network or a shared folder**, with
the guarantees people expect from a database and **no way for one person's work to damage the file**.

## What is built (foundation, `src/core/collab/`, 16 tests)

| Part | File | What it does |
|---|---|---|
| Merge engine | `merge.ts` | Transactions with optimistic concurrency, first-committer-wins, deterministic total order (Lamport clock, client id, sequence). Every replica converges whatever the delivery order; duplicates are harmless. A conflicting transaction is **aborted as a whole and kept** (`rejected`) so nothing typed is lost and it can be re-applied. |
| Secure shared log | `secure.ts` | Folder layout, AES-GCM encryption, ECDSA signatures, roles, member list signed by the admin, atomic writes, tamper detection, revocation. |

Not built yet (next phases): file-system adapters (File System Access API in the browser, Tauri fs on desktop), the Sheets / tables ⇄ key mapping, the UI (invite, approve, who is here, conflicts list), snapshots / compaction, presence.

## How concurrency is handled (database style)

* A change is a **transaction**: a set of writes (`key → value`), applied completely or not at all.
* Each write stores the version of the key it *saw* (`base`). When all transactions are put in the common order, a transaction
  **commits only if every key it writes still has the version it saw**. Otherwise it **aborts** (write–write conflict),
  exactly like optimistic concurrency / snapshot isolation (PostgreSQL REPEATABLE READ, SQLite WAL with `BEGIN CONCURRENT`, CouchDB revisions).
* The order is the same on every machine, so all machines reach the same state (convergence) without a central server.
* The log is **append-only**: state is always recomputed from it. Nothing is overwritten or deleted, so history, undo of a
  rejected change and audit come for free.

## Granularity and size (what similar products do)

General knowledge about similar systems (not re-checked online while writing this): Excel co-authoring and Google Sheets merge at **cell** level
(Google documents allow on the order of 100 simultaneous editors, Excel co-authoring about 25); Airtable and most record apps at **row / field** level;
slide and drawing tools at **object** level. DadePira follows the same split:

| Content | Key unit |
|---|---|
| Sheets | one cell (`cell:<sheet>:<r>:<c>`); row/column insert/delete as one transaction touching the layout key |
| Tables (Data) | one field of a row; rows get stable ids |
| Dashboards, presentations, apps, reports, forms | one object (widget, slide, block) |

Target: **up to ~25 simultaneous editors** per project (a design target for a folder/LAN setup, not yet measured).

## Security

* Content key K (256-bit) encrypts every transaction with AES-GCM; nothing readable is stored in the shared folder.
* K is wrapped per member with ECDH (admin ↔ member). Nobody types or e-mails the project key.
* Every transaction is **signed** by its author (ECDSA P-256); readers ignore transactions from non-members, viewers, revoked members (after the revocation point) or with a bad signature / changed bytes. Bad files are listed, not fatal.
* The member list is **signed by the admin**; the admin's key is remembered by whoever joins (trusted on first use, no code to exchange). A forged or rolled-back member list is refused. The trade-off: someone who can write to the folder could replace the project *before* a person first joins, or send a join request under a colleague's name, so restrict who can write to the folder.
* Private keys stay on each person's computer, sealed with their password (PBKDF2 → AES-GCM).
* Roles: `admin` (manages members), `editor` (reads and writes), `viewer` (reads), `revoked`.

Honest limits: a person who has left still holds K and can read what was written before; revoking stops their *future* edits being accepted but does not
re-encrypt the old log. Viewers are read-only because their edits are rejected, not because the data is hidden from them. Per-object or per-range read
restrictions would need separate keys (future). The folder's own permissions (share ACLs) are an additional layer and should be used.

## LAN server

`scripts/collab-server.mjs` implements three calls: `GET /list?path=`, `GET /file?path=`, `PUT /file?path=&mode=new|replace` (`new` never overwrites: 409 when the file exists; `replace` writes a temporary file and renames). Paths are limited to `[A-Za-z0-9._-/]`, no `..`, no hidden names. `httpDir.ts` is the client `Dir`. Because every file is encrypted and signed, the server needs no keys and no accounts; a bearer token is optional. A server operator can withhold or delete files (the project then shows problems or stops syncing) but cannot read or alter content undetected. Keep backups of the server folder.

## Key change (rotation)

`manifest.epoch` is the current key generation; each member holds `keys[epoch]` (wrapped for them). `rotateKey` (admin) adds a new generation for every non-revoked member; log files carry `epoch` (missing = 1, signed). Members refresh the manifest and pick the new key up on their next poll. A revoked member keeps the old keys and can read old files only. Not a substitute for removing them from the folder's own access rights.

## Permissions

Key `perm` (admin-only) holds `{sheets:{<id>:{lock?, editors?, ranges?:[{r1,c1,r2,c2,editors}]}}}`. `merge(all, authorize)` rejects a transaction whose author may not write one of its keys, evaluated at the transaction's turn in the total order (`permissions.ts`). A rejected-by-permission edit is not offered for re-apply. Limit: a malicious editor can give a transaction a low Lamport time to place it before a lock; honest clients cannot be tricked into that by accident. Tables (by name) and object collections (`dashboards`, …) have whole-table / whole-collection rules `{lock?, editors?}` in `perm.tables` / `perm.collections` plus `ownRows` for tables: a row id starts with the creator's id prefix and only that member (or the admin) may write it. No other row-level rules (e.g. by column or value).

## Presence

`presence/<member id>.json` is encrypted with K, signed by the member and simply replaced; it is not part of the history. A reader shows a member as present while the record's counter keeps changing (local observation time), so wall clocks need not agree.

## Safety of the data

* Writes use a temporary name + rename; log files are created once (`writeNew`) and never modified; a crash or a half-copied file cannot damage earlier work.
* Half-copied files are skipped and read again later; corrupt files are reported; old member lists are kept in `manifest-history/`.
* **Snapshot bundles** (`snapshot/*.bundle`): one file with copies of many signed log files, created by writers every 300 new files; every entry is verified individually, old files are kept. Backups of the folder remain the user's responsibility.

## Status

Tables: `projectSync.ts` keeps row ids by aligning old and new rows (unchanged rows keep ids, a sort keeps ids by content, same-count edits are in place). Objects are split: each list of items with string ids becomes `<obj>/<field>` (ordered ids) plus `<obj>/<field>/<id>` per item (recursively, depth ≤ 3); the rest of the object stays in `obj:<collection>:<id>`. Order: every ordered list has one key per entry, `pos:<list>|<id>` (fractional position string; sort by position then id). Lists: `sheets`, `tbls` (tables), `tbl:<name>` (rows), `ord:<collection>`, `<object>/<field>` (items). Simultaneous inserts write different keys and do not conflict; `assignPos` keeps existing positions and only gives new ones to moved or new entries.

Done: folder adapters (browser File System Access / Tauri), Share dialog, Sheets mapping (`sheetSync.ts`: keys `book`, `sheet:<id>`, `cell:<id>:r:c`, `fmt:<id>:r:c`), sync controller (`store/collab.ts`, polls every 3 s).
Known limits: the whole workbook is diffed on every change (fine for ordinary sheets, slow for huge ones); row/column insertion rewrites many cell keys; the Tauri folder adapter is untested (needs `fs` read/dir permissions, added); the status pill is hidden while the Share group is collapsed.

## Next phases

1. Finer-grained objects (a dashboard widget or a slide as its own key) so two people can edit different parts of one object; row inserts without order conflicts.
2. Presence for selections/ranges and for other pages; LAN server mode in the desktop app.
3. Column/value-based row rules; server-side backups/health page.
