// SQLite на встроенном node:sqlite: состояние Yjs-документа, почасовые снимки, настройки
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { DOC_DEFAULT } from '../shared/consts';

export type Db = ReturnType<typeof openDb>;

export function openDb(file: string) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS documents (name TEXT PRIMARY KEY, data BLOB NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, data BLOB NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  const qGetDoc = db.prepare('SELECT data, updated_at FROM documents WHERE name = ?');
  const qPutDoc = db.prepare('INSERT INTO documents (name, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at');
  const qLastSnap = db.prepare('SELECT created_at FROM snapshots WHERE name = ? ORDER BY id DESC LIMIT 1');
  const qAddSnap = db.prepare('INSERT INTO snapshots (name, data, created_at) VALUES (?, ?, ?)');
  const qListSnaps = db.prepare('SELECT id, name, length(data) AS size, created_at FROM snapshots ORDER BY id DESC');
  const qGetSnap = db.prepare('SELECT id, name, data, created_at FROM snapshots WHERE id = ?');
  const qPrune = db.prepare('DELETE FROM snapshots WHERE created_at < ?');
  const qGetCfg = db.prepare('SELECT value FROM config WHERE key = ?');
  const qSetCfg = db.prepare('INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');

  const getConfig = (key: string): string | null => (qGetCfg.get(key) as { value: string } | undefined)?.value ?? null;
  const setConfig = (key: string, value: string) => { qSetCfg.run(key, value); };

  return {
    getDoc(name: string): Uint8Array | null {
      const row = qGetDoc.get(name) as { data: Uint8Array } | undefined;
      return row ? row.data : null;
    },
    putDoc(name: string, data: Uint8Array) { qPutDoc.run(name, data, Date.now()); },
    /** Снимок, только если документ менялся после предыдущего снимка */
    snapshotIfChanged(name: string): boolean {
      const doc = qGetDoc.get(name) as { data: Uint8Array; updated_at: number } | undefined;
      if (!doc) return false;
      const last = qLastSnap.get(name) as { created_at: number } | undefined;
      if (last && last.created_at >= doc.updated_at) return false;
      qAddSnap.run(name, doc.data, Date.now());
      return true;
    },
    listSnapshots() { return qListSnaps.all() as { id: number; name: string; size: number; created_at: number }[]; },
    getSnapshot(id: number) { return qGetSnap.get(id) as { id: number; name: string; data: Uint8Array; created_at: number } | undefined; },
    pruneSnapshots(olderThanMs: number) { qPrune.run(Date.now() - olderThanMs); },
    getConfig,
    setConfig,
    activeDoc(): string { return getConfig('active_doc') || DOC_DEFAULT; },
    /** Секрет подписи сессий: из env или сгенерированный один раз и сохранённый в базе */
    secret(): string {
      let s = getConfig('secret');
      if (!s) { s = crypto.randomBytes(32).toString('hex'); setConfig('secret', s); }
      return s;
    },
    close() { db.close(); },
  };
}
