// Модель: плоское зеркало Yjs-документа для отрисовки + все изменения доски (в транзакциях LOCAL)
import * as Y from 'yjs';
import { generateKeyBetween } from 'fractional-indexing';
import { LOCAL, yMeta, yObjects, yPlans, yUsers, transact } from './sync';
import { AREA_H, AREA_W, BOARD_TITLE_DEFAULT, DEFAULT_USERS, HELLO_ID, STEP_X, STEP_Y, TEXTY, USER_IDS, type ObjType, type UserId } from './consts';
import { uid } from './util';

export interface Plan { id: string; title: string; author: string; w: number; h: number; order: string; hello: boolean; createdAt: number }
export type Side = 'top' | 'right' | 'bottom' | 'left' | 'auto';
export interface End { id?: string; side?: Side; x?: number; y?: number }
export interface Obj {
  id: string; plan: string; type: ObjType; x: number; y: number; w: number | null; h: number; z: number;
  fill?: string; stroke?: string; strokeW?: number; round?: boolean;
  font?: string; size?: number; color?: string; align?: 'left' | 'center' | 'right';
  bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean;
  src?: string; thumb?: string; status?: 'uploading' | 'error'; upBy?: string; upAt?: number; err?: string;
  from?: End; to?: End; line?: 'curve' | 'straight' | 'elbow'; width?: number; heads?: 'none' | 'end' | 'both';
}
export interface UserInfo { name: string; gen: string; color: string }

export const M = {
  plans: new Map<string, Plan>(),
  /** приветствие первым, дальше по order */
  list: [] as Plan[],
  objs: new Map<string, Obj>(),
  frags: new Map<string, Y.XmlFragment>(),
  /** плоский текст объектов — для поиска и проверки «пусто ли» */
  texts: new Map<string, string>(),
  /** растёт при каждом изменении текста — по нему перерисовывается статичный HTML */
  textVer: new Map<string, number>(),
  users: { artem: { ...DEFAULT_USERS.artem }, rada: { ...DEFAULT_USERS.rada } } as Record<UserId, UserInfo>,
  title: BOARD_TITLE_DEFAULT,
};

export interface Change { plans?: boolean; users?: boolean; meta?: boolean; objs?: Set<string>; texts?: Set<string>; removed?: Set<string>; local?: boolean }
const listeners = new Set<(c: Change) => void>();
export const onChange = (f: (c: Change) => void) => { listeners.add(f); };
const emit = (c: Change) => listeners.forEach(f => f(c));

const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);

// ───────── чтение ─────────
export function fragText(f: Y.XmlFragment | Y.XmlElement): string {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (n instanceof Y.XmlText) out.push(n.toDelta().map((d: { insert?: unknown }) => (typeof d.insert === 'string' ? d.insert : '')).join(''));
    else if (n instanceof Y.XmlElement) {
      n.toArray().forEach(walk);
      if (n.nodeName === 'paragraph' || n.nodeName === 'listItem') out.push('\n');
    }
  };
  f.toArray().forEach(walk);
  return out.join('').replace(/\n{2,}/g, '\n').trim();
}

function readPlans() {
  M.plans.clear();
  yPlans.forEach((m, id) => {
    if (!(m instanceof Y.Map)) return;
    M.plans.set(id, { id, title: str(m.get('title')), author: str(m.get('author')), w: num(m.get('w'), AREA_W), h: num(m.get('h'), AREA_H), order: str(m.get('order')), hello: !!m.get('hello') || id === HELLO_ID, createdAt: num(m.get('createdAt'), 0) });
  });
  M.list = [...M.plans.values()].sort((a, b) => (a.hello !== b.hello ? (a.hello ? -1 : 1) : a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : 1));
}
function readUsers() {
  for (const id of USER_IDS) {
    const m = yUsers.get(id);
    const d = DEFAULT_USERS[id];
    M.users[id] = m instanceof Y.Map ? { name: str(m.get('name'), d.name), gen: str(m.get('gen'), d.gen), color: str(m.get('color'), d.color) } : { ...d };
  }
}
function readMeta() { M.title = str(yMeta.get('title'), BOARD_TITLE_DEFAULT) || BOARD_TITLE_DEFAULT; }
function readObj(id: string, textChanged: boolean): boolean {
  const m = yObjects.get(id);
  if (!(m instanceof Y.Map)) { M.objs.delete(id); M.frags.delete(id); M.texts.delete(id); return false; }
  const o: Record<string, unknown> = { id };
  m.forEach((v, k) => { if (k !== 'text') o[k] = v; });
  if (typeof o.plan !== 'string' || typeof o.type !== 'string') { M.objs.delete(id); return false; }
  M.objs.set(id, o as unknown as Obj);
  const f = m.get('text');
  if (f instanceof Y.XmlFragment) {
    M.frags.set(id, f);
    if (textChanged || !M.texts.has(id)) { M.texts.set(id, fragText(f)); M.textVer.set(id, (M.textVer.get(id) || 0) + 1); }
  }
  return true;
}

export function initModel() {
  readPlans(); readUsers(); readMeta();
  for (const id of yObjects.keys()) readObj(id, true);
  yPlans.observeDeep((_e, tr) => { readPlans(); emit({ plans: true, local: tr.origin === LOCAL }); });
  yUsers.observeDeep(() => { readUsers(); emit({ users: true }); });
  yMeta.observe(() => { readMeta(); emit({ meta: true }); });
  yObjects.observeDeep((events, tr) => {
    const objs = new Set<string>(), texts = new Set<string>(), removed = new Set<string>();
    for (const e of events) {
      if (e.target === yObjects) {
        e.changes.keys.forEach((ch, key) => { objs.add(key); if (ch.action !== 'delete') texts.add(key); });
      } else {
        const id = e.path[0] as string;
        if (typeof id !== 'string') continue;
        objs.add(id);
        if (e.path.length > 1 || !(e.target instanceof Y.Map)) texts.add(id);
      }
    }
    for (const id of objs) if (!readObj(id, texts.has(id))) removed.add(id);
    emit({ objs, texts, removed, local: tr.origin === LOCAL });
  });
}

/** Если документ почему-то без каркаса (сервер ещё не засеял) — засеять теми же фиксированными ключами */
export function ensureSkeleton() {
  if (yPlans.has(HELLO_ID) && yUsers.size >= 2 && yMeta.has('title')) return;
  transact(() => {
    if (!yMeta.has('title')) yMeta.set('title', BOARD_TITLE_DEFAULT);
    for (const id of USER_IDS) if (!yUsers.has(id)) { const m = new Y.Map<unknown>(); m.set('name', DEFAULT_USERS[id].name); m.set('gen', DEFAULT_USERS[id].gen); m.set('color', DEFAULT_USERS[id].color); yUsers.set(id, m); }
    if (!yPlans.has(HELLO_ID)) { const p = new Y.Map<unknown>(); p.set('hello', true); p.set('title', ''); p.set('author', ''); p.set('w', AREA_W); p.set('h', AREA_H); p.set('order', ''); p.set('createdAt', Date.now()); yPlans.set(HELLO_ID, p); }
  });
}

// ───────── планы ─────────
function keyBetween(a: string | null, b: string | null): string {
  try { return generateKeyBetween(a || null, b || null); } catch { return (a || 'a0') + uid().slice(0, 4); }
}
export function createPlan(title: string, author: UserId): string {
  const id = uid();
  const plans = M.list.filter(p => !p.hello);
  const order = keyBetween(plans.length ? plans[plans.length - 1].order : null, null);
  transact(() => {
    const m = new Y.Map<unknown>();
    m.set('title', title); m.set('author', author); m.set('w', AREA_W); m.set('h', AREA_H); m.set('order', order); m.set('createdAt', Date.now());
    yPlans.set(id, m);
  });
  return id;
}
export function renamePlan(id: string, title: string) {
  const m = yPlans.get(id);
  const t = title.trim().slice(0, 120);
  if (!m || !t || m.get('title') === t) return;
  transact(() => m.set('title', t));
}
export function setBoardTitle(title: string) {
  const t = title.trim().slice(0, 80);
  if (!t || t === M.title) return;
  transact(() => yMeta.set('title', t));
}
/** Поставить план перед beforeId (или в конец, если null) */
export function movePlan(id: string, beforeId: string | null) {
  const m = yPlans.get(id); if (!m) return;
  const rest = M.list.filter(p => !p.hello && p.id !== id);
  const i = beforeId ? rest.findIndex(p => p.id === beforeId) : rest.length;
  const prev = i > 0 ? rest[i - 1].order : null, next = i >= 0 && i < rest.length ? rest[i].order : null;
  const order = keyBetween(prev, next);
  if (order === m.get('order')) return;
  transact(() => m.set('order', order));
}
export function expandPlan(id: string, dir: 'x' | 'y') {
  const m = yPlans.get(id); if (!m) return;
  transact(() => { if (dir === 'x') m.set('w', num(m.get('w'), AREA_W) + STEP_X); else m.set('h', num(m.get('h'), AREA_H) + STEP_Y); });
}
export function deletePlan(id: string) {
  if (id === HELLO_ID) return;
  transact(() => {
    for (const [oid, o] of M.objs) if (o.plan === id) yObjects.delete(oid);
    yPlans.delete(id);
  });
}

// ───────── пользователи ─────────
export function setUserColor(user: UserId, color: string) {
  let m = yUsers.get(user);
  doc().transact(() => {
    if (!(m instanceof Y.Map)) { m = new Y.Map<unknown>(); m.set('name', DEFAULT_USERS[user].name); m.set('gen', DEFAULT_USERS[user].gen); yUsers.set(user, m); }
    m.set('color', color);
  }, 'profile'); // цвет не отменяется через ⌘Z
}
const doc = () => yUsers.doc!;

// ───────── объекты ─────────
export function nextZ(plan: string) { let z = 0; for (const o of M.objs.values()) if (o.plan === plan) z = Math.max(z, o.z || 0); return z + 1; }
export function minZ(plan: string) { let z = Infinity; for (const o of M.objs.values()) if (o.plan === plan) z = Math.min(z, o.z || 0); return z === Infinity ? 0 : z - 1; }

/** fill — заполнить новый фрагмент текстом (вызывается внутри той же транзакции, после вставки в документ) */
export function addObj(o: Obj, fill?: (frag: Y.XmlFragment) => void) {
  transact(() => {
    const m = new Y.Map<unknown>();
    for (const [k, v] of Object.entries(o)) if (k !== 'id' && v !== undefined) m.set(k, v);
    let frag: Y.XmlFragment | null = null;
    if (TEXTY.has(o.type)) { frag = new Y.XmlFragment(); m.set('text', frag); }
    yObjects.set(o.id, m);
    if (frag && fill) fill(frag);
  });
}
export function patchObj(id: string, patch: Partial<Obj>) { patchMany([[id, patch]]); }
export function patchMany(patches: [string, Partial<Obj>][]) {
  transact(() => {
    for (const [id, patch] of patches) {
      const m = yObjects.get(id); if (!m) continue;
      for (const [k, v] of Object.entries(patch)) {
        if (k === 'id' || k === 'text') continue;
        if (v === undefined || v === null && k !== 'w') { if (m.has(k)) m.delete(k); }
        else if (typeof v === 'object' || m.get(k) !== v) m.set(k, v);
      }
    }
  });
}
/** Служебная правка, которую не надо отменять через ⌘Z (например, «картинка догрузилась») */
export function patchQuiet(id: string, patch: Partial<Obj>) {
  const m = yObjects.get(id); if (!m) return;
  yObjects.doc!.transact(() => {
    for (const [k, v] of Object.entries(patch)) { if (v === undefined) { if (m.has(k)) m.delete(k); } else m.set(k, v); }
  }, 'service');
}

/** Удалить объекты вместе со стрелками, которые к ним прикреплены */
export function deleteObjs(ids: Iterable<string>, origin: unknown = LOCAL) {
  const all = new Set(ids);
  for (const [aid, a] of M.objs) if (a.type === 'arrow' && ((a.from?.id && all.has(a.from.id)) || (a.to?.id && all.has(a.to.id)))) all.add(aid);
  yObjects.doc!.transact(() => { for (const id of all) if (yObjects.has(id)) yObjects.delete(id); }, origin);
}
