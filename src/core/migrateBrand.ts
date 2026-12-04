// The app used to be called DataDeck. Settings and the auto-saved project of an existing browser profile must survive the
// rename, so the old browser-storage keys / IndexedDB database are copied to the new names once (the old ones stay untouched).

const OLD = 'datadeck.';
const NEW = 'dadepira.';

/** Copies `datadeck.*` keys to `dadepira.*` when the new key does not exist yet. Returns how many were copied. */
export function migrateLegacyKeys(storage: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem'>): number {
  let n = 0;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(OLD)) keys.push(k); }
    for (const k of keys) {
      const nk = NEW + k.slice(OLD.length);
      if (storage.getItem(nk) === null) {
        const v = storage.getItem(k);
        if (v !== null) { storage.setItem(nk, v); n++; }
      }
    }
  } catch { /* storage blocked: nothing to migrate */ }
  return n;
}

/** Copies every record of the old IndexedDB ('datadeck') into `db` when `db` is still empty. Never throws. */
export async function copyLegacyDb(db: IDBDatabase, store: string): Promise<void> {
  try {
    const count = await new Promise<number>((res) => {
      const r = db.transaction(store, 'readonly').objectStore(store).count();
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(1);
    });
    if (count > 0) return;
    const old = await new Promise<IDBDatabase | null>((res) => {
      const rq = indexedDB.open('datadeck');
      let fresh = false;
      rq.onupgradeneeded = () => { fresh = true; rq.transaction?.abort(); }; // there was no old database: do not create one
      rq.onsuccess = () => res(fresh ? null : rq.result);
      rq.onerror = () => res(null);
      rq.onblocked = () => res(null);
    });
    if (!old) return;
    if (!old.objectStoreNames.contains(store)) { old.close(); return; }
    const entries = await new Promise<[IDBValidKey, unknown][]>((res) => {
      const out: [IDBValidKey, unknown][] = [];
      const cur = old.transaction(store, 'readonly').objectStore(store).openCursor();
      cur.onsuccess = () => { const c = cur.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); };
      cur.onerror = () => res(out);
    });
    old.close();
    if (!entries.length) return;
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      for (const [k, v] of entries) os.put(v, k);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
  } catch { /* the old data stays where it was */ }
}
