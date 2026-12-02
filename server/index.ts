// Один процесс: Express (вход, загрузки, статика) + Hocuspocus (синхронизация Yjs по WebSocket) на одном порту
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, type RawData } from 'ws';
import { Hocuspocus } from '@hocuspocus/server';
import * as Y from 'yjs';
import { openDb } from './db';
import { createAuth } from './auth';
import { uploadRouter } from './uploads';
import { seedBoard } from './seed';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
const WEB_DIR = path.resolve(process.env.WEB_DIR || 'dist/web');
const PROD = process.env.NODE_ENV === 'production' || !!process.env.RAILWAY_ENVIRONMENT;
const HOUR = 3600 * 1000;

let password = process.env.APP_PASSWORD || '';
if (!password) {
  if (PROD) { console.error('Нужна переменная окружения APP_PASSWORD'); process.exit(1); }
  password = 'dev';
  console.warn('APP_PASSWORD не задан — для разработки пароль: dev');
}

const UPLOADS = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });
const db = openDb(path.join(DATA_DIR, 'board.sqlite'));
const auth = createAuth({ password, secret: process.env.SESSION_SECRET || db.secret() });

// ── синхронизация ──
const hocuspocus = new Hocuspocus({
  name: 'bucket-list',
  quiet: true,
  debounce: 1500,
  maxDebounce: 8000,
  async onConnect({ documentName }) {
    if (documentName !== db.activeDoc()) throw new Error('unknown document');
  },
  async onLoadDocument({ documentName, document }) {
    const data = db.getDoc(documentName);
    if (data) Y.applyUpdate(document, data);
    if (seedBoard(document)) db.putDoc(documentName, Y.encodeStateAsUpdate(document));
    return document;
  },
  async onStoreDocument({ documentName, document }) {
    db.putDoc(documentName, Y.encodeStateAsUpdate(document));
  },
});

// ── http ──
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});
app.use(express.json({ limit: '32kb' }));
app.get('/healthz', (_req, res) => { res.type('text').send('ok'); });
app.get('/api/session', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ authed: auth.check(req.headers.cookie), doc: db.activeDoc() });
});
app.post('/api/login', (req, res) => auth.login(req, res));
app.post('/api/logout', (req, res) => auth.logout(req, res));
app.use('/api/upload', (req, res, next) => auth.require(req, res, next), uploadRouter(UPLOADS));
app.use('/api', (_req, res) => { res.status(404).json({ error: 'not found' }); });
app.use('/u', (req, res, next) => auth.require(req, res, next), express.static(UPLOADS, { immutable: true, maxAge: '365d', fallthrough: false, index: false }));
app.use('/assets', express.static(path.join(WEB_DIR, 'assets'), { immutable: true, maxAge: '365d', fallthrough: false }));
app.use(express.static(WEB_DIR, { index: false, maxAge: '1h' }));
app.get('/{*splat}', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(WEB_DIR, 'index.html'), err => { if (err) res.status(404).type('text').send('Нет сборки клиента — запусти npm run build'); });
});

const server = http.createServer(app);

// ── WebSocket: пускаем только с кукой входа, дальше — Hocuspocus ──
const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024 });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname !== '/collab') { socket.destroy(); return; }
  if (!auth.check(req.headers.cookie)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, ws => {
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers.set(k, v);
      else if (Array.isArray(v)) headers.set(k, v.join(', '));
    }
    const conn = hocuspocus.handleConnection(ws, new Request(`http://localhost${req.url}`, { headers }));
    const toBytes = (d: RawData): Uint8Array => (Array.isArray(d) ? new Uint8Array(Buffer.concat(d)) : d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
    ws.on('message', d => conn.handleMessage(toBytes(d)));
    ws.on('close', (code, reason) => conn.handleClose({ code, reason: reason.toString() }));
    ws.on('pong', () => conn.touch());
    ws.on('error', () => { /* закроется само */ });
  });
});
const ping = setInterval(() => { for (const ws of wss.clients) { try { ws.ping(); } catch { /* ignore */ } } }, 25000);

// ── снимки раз в час, храним неделю ──
const snap = () => {
  try {
    if (db.snapshotIfChanged(db.activeDoc())) console.log('snapshot saved');
    db.pruneSnapshots(7 * 24 * HOUR);
  } catch (e) { console.error('snapshot failed', e); }
};
const snapTimer = setInterval(snap, HOUR);

server.listen(PORT, () => console.log(`Бакет-лист: http://localhost:${PORT}`));

// Railway перед перезапуском шлёт SIGTERM — успеваем сохранить отложенные правки
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(ping); clearInterval(snapTimer);
  try { hocuspocus.flushPendingStores(); } catch { /* ignore */ }
  await new Promise(r => setTimeout(r, 300));
  for (const ws of wss.clients) { try { ws.close(1001, 'restart'); } catch { /* ignore */ } }
  server.close();
  db.close();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
