// Доска: камера, участки планов, объекты, стрелки, выделение и все жесты.
// Источник правды — Yjs (model.ts); здесь только отрисовка зеркала и запись изменений.
import * as Y from 'yjs';
import { $, clamp, dist, midp, normRect, intersects, union, unit, rn, ease, isMobile, uid, isDark, sameColor, esc, plural, type Pt, type Rect } from './util';
import { AREA_W, AREA_H, GAP, HELLO_ID, MIN_S, MAX_S, DEF, TEXTY, fontOf, icon } from './consts';
import { M, type Obj, type End, type Side, type Change, addObj, patchObj, patchMany, deleteObjs, nextZ, minZ, expandPlan } from './model';
import { um } from './sync';
import { S, fire, on, other } from './state';
import { peers, setPresence, setPtr, myUser } from './presence';
import { mountEditor, unmountEditor, placeCaret, editor, editorEmpty, hasRange, applyRange, clearMark, rangeState, renderStatic, fragJSON, fillFrag, scaleSizes, FLAGS, type Fmt, type DocJSON } from './text';
import { toast } from './ui-common';

// ───────── DOM ─────────
let board: HTMLElement, world: HTMLElement, overlay: HTMLElement, ovDyn: HTMLElement;
type AreaEl = HTMLDivElement & { _objs: HTMLElement; _svg: SVGSVGElement; _ex: HTMLElement; _ey: HTMLElement };
const areaEls = new Map<string, AreaEl>();
const objEls = new Map<string, HTMLElement>();
const cursorEls = new Map<number, HTMLElement>();
const measured = new Map<string, { w: number; h: number }>();
const fitKeys = new Map<string, string>();
const textRendered = new Map<string, number>();
const preview = new Map<string, Rect>();
export const localPreviews = new Map<string, string>(); // id картинки → blob: превью, пока грузится
export const uploadProgress = new Map<string, number>();
export const rects: Record<string, Rect> = {};
let fontsReady = false;

const cam = S.cam;
let flight = 0, detectT = 0, wheelT = 0, nudgeT = 0, lodT = 0;
let boardRect: DOMRect | null = null;
let drag: any = null;
let tempArrow: Obj | null = null;
let spaceDown = false;
let lastTap = { id: '', t: 0 };
let edgeHover: { plan: string; x: boolean; y: boolean; px: number; py: number } | null = null, edgeKey = '';
let lastSticky: string = DEF.sticky.fill;
let lastArrow = { line: DEF.arrow.line as Obj['line'], color: DEF.arrow.color as string, width: DEF.arrow.width as number, heads: DEF.arrow.heads as Obj['heads'] };
const pointers = new Map<number, Pt>();
let clip: { objs: Obj[]; texts: Record<string, DocJSON> } | null = null;

export const planById = (id: string) => M.plans.get(id);
export const selectedObjs = () => [...S.selection].map(id => M.objs.get(id)).filter(Boolean) as Obj[];
export const canEdit = (o?: Obj | null): o is Obj => !!o && TEXTY.has(o.type);

// ───────── раскладка: участки лентой слева направо ─────────
function layout() {
  for (const k in rects) delete rects[k];
  let x = 0;
  for (const p of M.list) {
    // страховка от гонок: участок не меньше своего содержимого
    let w = p.w, h = p.h;
    for (const o of M.objs.values()) if (o.plan === p.id && o.type !== 'arrow') { const b = box(o); w = Math.max(w, b.x + b.w); h = Math.max(h, b.y + b.h); }
    rects[p.id] = { x, y: 0, w, h };
    x += w + GAP;
  }
}
const fitRect = (id: string): Rect => rects[id] ? { ...rects[id] } : { x: 0, y: 0, w: AREA_W, h: AREA_H };

// ───────── камера ─────────
export const vp = () => (boardRect ||= board.getBoundingClientRect());
const insets = () => (isMobile() ? { t: 70, r: 12, b: 86, l: 12 } : { t: 64, r: 64, b: 92, l: 64 });
function camFor(R: Rect, maxS = 1.25) {
  const v = vp(), n = insets();
  const aw = Math.max(60, v.width - n.l - n.r), ah = Math.max(60, v.height - n.t - n.b);
  const s = clamp(Math.min(aw / R.w, ah / R.h), MIN_S, maxS);
  return { s, x: n.l + (aw - R.w * s) / 2 - R.x * s, y: n.t + (ah - R.h * s) / 2 - R.y * s };
}
function applyCam() {
  world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.s})`;
  board.style.setProperty('--s', String(cam.s));
  board.style.setProperty('--inv', String(1 / cam.s));
  let g = 32 * cam.s; while (g < 14) g *= 4;
  board.style.backgroundSize = `${g}px ${g}px`;
  board.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
  const zv = document.getElementById('zoom-val'); if (zv) zv.textContent = Math.round(cam.s * 100) + '%';
  renderOverlay(); placeCursors(); fire('camera');
  if (!flight) scheduleDetect();
  clearTimeout(lodT); lodT = window.setTimeout(cullAndLod, 120);
}
function zoomInterp(p0: number[], p1: number[]) {
  const rho = Math.SQRT2, rho2 = 2, rho4 = 4;
  const [ux0, uy0, w0] = p0, [ux1, uy1, w1] = p1;
  const dx = ux1 - ux0, dy = uy1 - uy0, d2 = dx * dx + dy * dy;
  let i: (t: number) => number[], S_: number;
  if (d2 < 1e-12) {
    S_ = Math.log(w1 / w0) / rho;
    i = t => [ux0 + t * dx, uy0 + t * dy, w0 * Math.exp(rho * t * S_)];
  } else {
    const d1 = Math.sqrt(d2);
    const b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1), b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    S_ = (r1 - r0) / rho;
    i = t => { const s = t * S_, c0 = Math.cosh(r0), u = w0 / (rho2 * d1) * (c0 * Math.tanh(rho * s + r0) - Math.sinh(r0)); return [ux0 + u * dx, uy0 + u * dy, w0 * c0 / Math.cosh(rho * s + r0)]; };
  }
  return { i, duration: Math.abs(S_) * 1000 };
}
export function flyTo(target: { x: number; y: number; s: number }, done?: () => void, fixedDur?: number) {
  cancelFlight();
  const v = vp();
  const toC = (c: { x: number; y: number; s: number }) => [(v.width / 2 - c.x) / c.s, (v.height / 2 - c.y) / c.s, v.width / c.s];
  const z = zoomInterp(toC(cam), toC(target));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dur = reduce ? 0 : fixedDur || clamp(z.duration * 0.85, 450, 1500);
  const t0 = performance.now();
  world.classList.add('moving');
  const step = (now: number) => {
    const t = dur ? Math.min(1, (now - t0) / dur) : 1;
    const [cx, cy, w] = z.i(ease(t));
    cam.s = v.width / w; cam.x = v.width / 2 - cx * cam.s; cam.y = v.height / 2 - cy * cam.s;
    if (t < 1) { applyCam(); flight = requestAnimationFrame(step); }
    else { flight = 0; applyCam(); world.classList.remove('moving'); done?.(); }
  };
  flight = requestAnimationFrame(step);
}
function cancelFlight() { if (flight) { cancelAnimationFrame(flight); flight = 0; world.classList.remove('moving'); } }
function zoomAt(p: Pt, s: number, animate = false) {
  s = clamp(s, MIN_S, MAX_S);
  const w = s2w(p), t = { s, x: p.x - w.x * s, y: p.y - w.y * s };
  if (animate) flyTo(t, undefined, 260); else { cam.s = t.s; cam.x = t.x; cam.y = t.y; applyCam(); }
}
export const zoomCenter = (k: number) => { const v = vp(); zoomAt({ x: v.width / 2, y: v.height / 2 }, cam.s * k, true); };
export const zoomTo = (s: number) => { const v = vp(); zoomAt({ x: v.width / 2, y: v.height / 2 }, s, true); };
export const fitCurrent = () => flyTo(camFor(fitRect(S.current)));
function scheduleDetect() { clearTimeout(detectT); detectT = window.setTimeout(detectCurrent, 180); }
function detectCurrent() {
  if (!S.me || flight || drag) return;
  const v = vp(), cx = (v.width / 2 - cam.x) / cam.s;
  for (const p of M.list) { const r = rects[p.id]; if (r && cx >= r.x - GAP / 2 && cx <= r.x + r.w + GAP / 2) { if (p.id !== S.current) setCurrent(p.id, false); return; } }
}
export function setCurrent(id: string, fly: boolean) {
  if (!M.plans.has(id)) id = HELLO_ID;
  const changed = id !== S.current;
  S.current = id;
  for (const [pid, el] of areaEls) el.classList.toggle('current', pid === id);
  updateBounds();
  if (changed) { setPresence({ plan: id }); fire('current'); }
  if (fly) {
    if (S.editingId) stopEditing();
    if (S.selection.size) { S.selection = new Set(); selectionChanged(); }
    S.hoverId = null; renderOverlay();
    flyTo(camFor(fitRect(id)));
  }
}
/** Перелёт к объекту (из поиска) и короткая подсветка */
export function flyToObject(id: string) {
  const o = M.objs.get(id); if (!o) return;
  if (o.plan !== S.current) { S.current = o.plan; setPresence({ plan: o.plan }); fire('current'); }
  const r = rects[o.plan], b = o.type === 'arrow' ? arrowBox(o) : box(o);
  if (!r || !b) return;
  const pad = Math.max(b.w, b.h) * 0.9 + 80;
  flyTo(camFor({ x: r.x + b.x - pad, y: r.y + b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 }, 1), () => {
    S.selection = new Set([id]); selectionChanged();
    const el = objEls.get(id); if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  });
}

// ───────── координаты ─────────
const pt = (e: { clientX: number; clientY: number }): Pt => { const v = vp(); return { x: e.clientX - v.left, y: e.clientY - v.top }; };
const s2w = (p: Pt): Pt => ({ x: (p.x - cam.x) / cam.s, y: (p.y - cam.y) / cam.s });
const w2s = (x: number, y: number): Pt => ({ x: x * cam.s + cam.x, y: y * cam.s + cam.y });
function areaAt(w: Pt) { for (const p of M.list) { const r = rects[p.id]; if (r && w.x >= r.x && w.x <= r.x + r.w && w.y >= r.y && w.y <= r.y + r.h) return p; } return null; }
function nearestArea(w: Pt) {
  let best = null, bd = Infinity;
  for (const p of M.list) { const r = rects[p.id]; if (!r) continue; const d = Math.hypot(Math.max(r.x - w.x, 0, w.x - (r.x + r.w)), Math.max(r.y - w.y, 0, w.y - (r.y + r.h))); if (d < bd) { bd = d; best = p; } }
  return best;
}
const relTo = (pid: string, w: Pt): Pt => { const r = rects[pid]; return { x: w.x - r.x, y: w.y - r.y }; };
export function box(o: Obj): Rect {
  const pv = preview.get(o.id); if (pv) return pv;
  if (o.type === 'text') { const m = measured.get(o.id); return { x: o.x, y: o.y, w: o.w || m?.w || 120, h: m?.h || (o.size || 32) * 1.4 }; }
  return { x: o.x, y: o.y, w: o.w || 100, h: o.h || 100 };
}
function screenBox(o: Obj): Rect | null { const r = rects[o.plan]; if (!r) return null; const b = box(o), p = w2s(r.x + b.x, r.y + b.y); return { x: p.x, y: p.y, w: b.w * cam.s, h: b.h * cam.s }; }
function arrowBox(a: Obj): Rect | null { const g = arrowGeom(a); return g ? normRect(g.A, g.B) : null; }
function arrowScreenBox(a: Obj): Rect | null { const g = arrowGeom(a), r = rects[a.plan]; if (!g || !r) return null; return normRect(w2s(r.x + g.A.x, r.y + g.A.y), w2s(r.x + g.B.x, r.y + g.B.y)); }
const onScreen = (o?: Obj) => { const b = o && (o.type === 'arrow' ? arrowScreenBox(o) : screenBox(o)), v = vp(); return !!b && b.x + b.w > 0 && b.y + b.h > 0 && b.x < v.width && b.y < v.height; };
function clampPos(o: Obj, x: number, y: number) {
  const p = planById(o.plan); if (!p) return { x, y, hx: false, hy: false };
  const b = box(o), mx = Math.max(0, p.w - b.w), my = Math.max(0, p.h - b.h);
  return { x: Math.round(clamp(x, 0, mx)), y: Math.round(clamp(y, 0, my)), hx: x >= mx - 0.5 && b.w < p.w, hy: y >= my - 0.5 && b.h < p.h };
}

// ───────── граница участка и «Расширить» ─────────
function detectEdge(p: Pt) {
  const w = s2w(p), inside = 40 / cam.s, outside = 72 / cam.s;
  for (const pl of M.list) {
    const r = rects[pl.id]; if (!r) continue;
    const ex = r.x + r.w, ey = r.y + r.h;
    const nearR = w.y >= r.y && w.y <= ey && w.x >= ex - inside && w.x <= ex + outside;
    const nearB = w.x >= r.x && w.x <= ex && w.y >= ey - inside && w.y <= ey + outside;
    if (nearR || nearB) return { plan: pl.id, x: nearR, y: nearB, px: w.x - r.x, py: w.y - r.y };
  }
  return null;
}
function updateBounds() {
  const show = new Set<string>();
  if (drag && drag.moved !== false) {
    if (drag.kind === 'move') drag.items.forEach((it: { o: Obj }) => show.add(it.o.plan));
    else if (drag.kind === 'resize') show.add(drag.o.plan);
    else if (drag.kind === 'create') show.add(drag.area);
    else if (drag.kind === 'connect' || drag.kind === 'endpoint') show.add(drag.plan);
  }
  if (S.me && ['sticky', 'text', 'shape', 'arrow'].includes(S.tool)) show.add(S.current);
  if (edgeHover) show.add(edgeHover.plan);
  for (const [pid, el] of areaEls) {
    const r = rects[pid]; if (!r) continue;
    const ex = !!edgeHover && edgeHover.plan === pid && edgeHover.x, ey = !!edgeHover && edgeHover.plan === pid && edgeHover.y, m = 36 / cam.s;
    el.classList.toggle('show-bounds', show.has(pid));
    el.classList.toggle('edge-x', ex);
    el.classList.toggle('edge-y', ey);
    if (ex) el._ex.style.top = clamp(edgeHover!.py, m, Math.max(m, r.h - m)) + 'px'; else if (!el._ex.classList.contains('pulse')) el._ex.style.top = '50%';
    if (ey) el._ey.style.left = clamp(edgeHover!.px, m, Math.max(m, r.w - m)) + 'px'; else if (!el._ey.classList.contains('pulse')) el._ey.style.left = '50%';
  }
}
function markEdges(edges: Map<string, { x: boolean; y: boolean; px?: number; py?: number }> | null) {
  for (const [pid, el] of areaEls) {
    const e = edges?.get(pid);
    el._ex.classList.toggle('pulse', !!e?.x);
    el._ey.classList.toggle('pulse', !!e?.y);
    if (e?.x && e.py != null) el._ex.style.top = e.py + 'px';
    if (e?.y && e.px != null) el._ey.style.left = e.px + 'px';
  }
}
export function expandArea(id: string, dir: 'x' | 'y') {
  const r = rects[id]; if (!r) return;
  const v = vp(), a = w2s(r.x, r.y), b = w2s(r.x + r.w, r.y + r.h);
  const wasWhole = a.x >= -2 && a.y >= -2 && b.x <= v.width + 2 && b.y <= v.height + 2;
  um.stopCapturing();
  expandPlan(id, dir);
  toast(dir === 'x' ? 'Место добавлено справа — соседние планы подвинулись' : 'Место добавлено снизу');
  if (wasWhole) setTimeout(() => flyTo(camFor(fitRect(id)), undefined, 600), 80);
}

// ───────── отрисовка ─────────
const dirty = { areas: true, all: true, objs: new Set<string>() };
let raf = 0;
export function requestRender(o: { areas?: boolean; all?: boolean; objs?: Iterable<string> } = {}) {
  if (o.areas) dirty.areas = true;
  if (o.all) dirty.all = true;
  if (o.objs) for (const id of o.objs) dirty.objs.add(id);
  if (!raf) raf = requestAnimationFrame(flush);
}
function flush() {
  raf = 0;
  if (!S.me) return;
  const all = dirty.all, ids = dirty.objs;
  dirty.all = false; dirty.objs = new Set();
  if (dirty.areas || all) { dirty.areas = false; layout(); renderAreas(); }
  renderObjects(all ? null : ids);
  measure(all ? null : ids);
  layout(); positionAreas();
  renderArrows();
  renderOverlay(); placeCursors();
  fire('drag');
}

function positionAreas() {
  for (const [pid, el] of areaEls) {
    const r = rects[pid]; if (!r) continue;
    el.style.transform = `translate(${r.x}px, ${r.y}px)`;
    el.style.width = r.w + 'px'; el.style.height = r.h + 'px';
  }
}
function renderAreas() {
  const seen = new Set<string>();
  for (const p of M.list) {
    seen.add(p.id);
    let el = areaEls.get(p.id);
    if (!el) {
      const ne = document.createElement('div') as AreaEl;
      ne.className = 'area'; ne.dataset.area = p.id;
      ne.innerHTML = `<div class="area-bounds"></div>
        ${p.hello ? '<div class="hello"></div>' : ''}
        <div class="area-empty"><span class="et"></span><small>Стикер — N, текст — T, прямоугольник — R, стрелка — A<br>или просто перетащи сюда фото. Править текст — двойной клик или Enter</small></div>
        <div class="area-objects"></div>
        <svg class="area-arrows"></svg>
        <button class="expand expand-x" data-expand="x" aria-label="Расширить вправо">${icon('right')}<span class="tip">Расширить — соседние планы подвинутся</span></button>
        <button class="expand expand-y" data-expand="y" aria-label="Расширить вниз">${icon('down')}<span class="tip">Расширить вниз</span></button>`;
      ne._objs = ne.querySelector('.area-objects') as HTMLElement;
      ne._svg = ne.querySelector('.area-arrows') as unknown as SVGSVGElement;
      ne._ex = ne.querySelector('.expand-x') as HTMLElement;
      ne._ey = ne.querySelector('.expand-y') as HTMLElement;
      ne.style.transition = 'none';
      world.appendChild(ne); areaEls.set(p.id, ne);
      requestAnimationFrame(() => requestAnimationFrame(() => { ne.style.transition = ''; }));
      el = ne;
    }
    el!.classList.toggle('current', p.id === S.current);
    const empty = el!.querySelector('.area-empty') as HTMLElement;
    let has = false; for (const o of M.objs.values()) if (o.plan === p.id) { has = true; break; }
    empty.hidden = p.hello || has;
    if (!empty.hidden) (empty.querySelector('.et') as HTMLElement).textContent = `«${p.title}» — пока пусто`;
  }
  for (const [id, el] of areaEls) if (!seen.has(id)) { el.remove(); areaEls.delete(id); }
  positionAreas();
  renderHello();
  updateBounds();
}
export function renderHello() {
  const el = areaEls.get(HELLO_ID)?.querySelector('.hello') as HTMLElement | null;
  if (!el || !S.me) return;
  const u = M.users[S.me], o = M.users[other()];
  const mine = M.list.filter(p => p.author === S.me).length, theirs = M.list.filter(p => p.author === other()).length;
  const heading = S.me === 'rada'
    ? `Привет, <span style="color:${u.color}">${esc(u.name)}</span>,<br><span style="color:${o.color}">${esc(o.name)}</span> тебя любит`
    : `Привет, <span style="color:${u.color}">${esc(u.name)}</span>`;
  el.innerHTML = `<h1>${heading}</h1>
    <p>Выбирай авантюру в списке — камера сама до неё долетит. Или придумай новую.</p>
    <div class="stats"><span style="--c:${u.color}">${mine} от тебя</span><span style="--c:${o.color}">${theirs} от ${esc(o.gen)}</span></div>
    <p class="small">Это тоже доска: сюда можно клеить записки друг другу, фотки — что угодно.</p>`;
}

function makeObjEl(o: Obj) {
  const el = document.createElement('div');
  el.className = 'obj ' + o.type; el.dataset.id = o.id;
  if (o.type === 'image') {
    const img = new Image(); img.alt = ''; img.draggable = false; img.decoding = 'async';
    img.addEventListener('error', () => el.classList.add('broken'));
    img.addEventListener('load', () => el.classList.remove('broken'));
    el.appendChild(img);
  } else if (o.type === 'text') el.innerHTML = '<div class="content"></div>';
  else if (o.type !== 'arrow') el.innerHTML = '<div class="fit"><div class="content"></div></div>';
  return el;
}
const borderW = (o: Obj) => (o.type === 'shape' && (o.strokeW || 0) > 0 && o.stroke !== 'transparent' ? o.strokeW || 0 : 0);
function applyBase(o: Obj, c: HTMLElement) {
  const deco = [o.underline && 'underline', o.strike && 'line-through'].filter(Boolean).join(' ');
  c.style.fontFamily = fontOf(o.font).css;
  c.style.fontSize = (o.size || 24) + 'px';
  c.style.color = o.color || '#1a1a1a';
  c.style.textAlign = o.align || 'left';
  c.style.fontWeight = o.bold ? '700' : '400';
  c.style.fontStyle = o.italic ? 'italic' : 'normal';
  c.style.textDecorationLine = deco || 'none';
  c.dataset.align = o.align || 'left';
}
function imageState(o: Obj): { cls: string; html: string } {
  if (localPreviews.has(o.id) && o.status === 'uploading') return { cls: '', html: `<i class="bar" style="width:${Math.round((uploadProgress.get(o.id) || 0) * 100)}%"></i>` };
  if (o.status === 'uploading') {
    const stale = Date.now() - (o.upAt || 0) > 120000 && !peers.some(p => p.user.id === o.upBy);
    return stale ? { cls: 'failed', html: `<div class="state">Не загрузилось</div>` } : { cls: 'loading', html: `<div class="state">Загружается…</div>` };
  }
  if (o.status === 'error') return { cls: 'failed', html: `<div class="state">Не загрузилось${o.upBy === S.me ? '<button data-retry>Повторить</button>' : ''}</div>` };
  return { cls: '', html: '' };
}
function updateObjEl(o: Obj, el: HTMLElement) {
  el.style.left = o.x + 'px'; el.style.top = o.y + 'px'; el.style.zIndex = String(o.z || 1);
  if (o.type === 'image') {
    el.style.width = (o.w || 100) + 'px'; el.style.height = (o.h || 100) + 'px';
    const img = el.querySelector('img') as HTMLImageElement;
    const want = localPreviews.get(o.id) || pickSrc(o);
    if (want && img.getAttribute('src') !== want) img.src = want;
    if (!want) img.removeAttribute('src');
    const st = imageState(o);
    let stEl = el.querySelector('.st') as HTMLElement | null;
    if (st.html) { if (!stEl) { stEl = document.createElement('div'); stEl.className = 'st'; el.appendChild(stEl); } if (stEl.innerHTML !== st.html) stEl.innerHTML = st.html; }
    else stEl?.remove();
    return;
  }
  const c = el.querySelector('.content') as HTMLElement;
  if (S.editingId !== o.id) {
    const ver = M.textVer.get(o.id) || 0;
    if (textRendered.get(o.id) !== ver) { const f = M.frags.get(o.id); if (f) renderStatic(f, c); textRendered.set(o.id, ver); }
  }
  applyBase(o, c);
  if (o.type === 'text') { el.classList.toggle('fixed', !!o.w); el.style.width = o.w ? o.w + 'px' : ''; return; }
  el.style.width = (o.w || 100) + 'px'; el.style.height = (o.h || 100) + 'px';
  el.style.background = o.fill === 'transparent' ? 'transparent' : o.fill || '#fff';
  if (o.type === 'shape') {
    const bw = borderW(o);
    el.style.border = bw ? `${bw}px solid ${o.stroke}` : '0';
    el.style.borderRadius = o.round ? Math.min(32, (o.w || 0) / 2, (o.h || 0) / 2) + 'px' : '0';
  }
}
function pickSrc(o: Obj): string | undefined {
  if (!o.src) return undefined;
  const r = rects[o.plan];
  const onScreenW = (o.w || 0) * cam.s;
  return r && onScreenW < 300 && o.thumb ? o.thumb : o.src;
}
function renderObjects(ids: Set<string> | null) {
  if (!ids) {
    const seen = new Set<string>();
    for (const o of M.objs.values()) { if (o.type === 'arrow') continue; seen.add(o.id); syncObjEl(o); }
    for (const [id, el] of objEls) if (!seen.has(id)) { el.remove(); objEls.delete(id); measured.delete(id); fitKeys.delete(id); textRendered.delete(id); }
    return;
  }
  for (const id of ids) {
    const o = M.objs.get(id);
    if (!o || o.type === 'arrow') { const el = objEls.get(id); if (el) { el.remove(); objEls.delete(id); measured.delete(id); fitKeys.delete(id); textRendered.delete(id); } continue; }
    syncObjEl(o);
  }
}
function syncObjEl(o: Obj) {
  const area = areaEls.get(o.plan); if (!area) return;
  let el = objEls.get(o.id);
  if (el && !el.classList.contains(o.type)) { el.remove(); el = undefined; }
  if (!el) { el = makeObjEl(o); objEls.set(o.id, el); }
  if (el.parentNode !== area._objs) area._objs.appendChild(el);
  updateObjEl(o, el);
}
// стикер и прямоугольник: длинный текст ужимается, слова не рвутся (кроме гигантских)
function fitText(o: Obj, el: HTMLElement) {
  const fit = el.querySelector('.fit') as HTMLElement | null, c = el.querySelector('.content') as HTMLElement | null;
  if (!fit || !c) return;
  const bw = borderW(o), pad = o.type === 'sticky' ? 20 : 16;
  const W = Math.max(10, (o.w || 100) - 2 * bw - 2 * pad), H = Math.max(10, (o.h || 100) - 2 * bw - 2 * pad);
  fit.style.transform = 'none';
  const fitsAt = (m: number, words: boolean) => { c.style.width = W / m + 'px'; return c.offsetHeight * m <= H && (!words || c.scrollWidth <= W / m + 1); };
  const search = (words: boolean) => { if (fitsAt(1, words)) return 1; let lo = 0.1, hi = 1; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (fitsAt(m, words)) lo = m; else hi = m; } return lo; };
  c.style.overflowWrap = 'normal';
  let k = search(true);
  if (k < 0.3) { c.style.overflowWrap = 'anywhere'; k = search(false); }
  c.style.width = W / k + 'px';
  const h = c.offsetHeight;
  fit.style.left = pad + 'px';
  fit.style.top = pad + Math.max(0, (H - h * k) / 2) + 'px';
  fit.style.transform = k < 1 ? `scale(${k})` : 'none';
}
const fitKey = (o: Obj) => [M.textVer.get(o.id), o.w, o.h, o.size, o.font, o.bold, o.italic, o.strokeW, o.stroke, o.align, fontsReady, S.editingId === o.id].join('|');
function measure(ids: Set<string> | null) {
  const list = ids ? [...ids].map(id => M.objs.get(id)).filter(Boolean) as Obj[] : [...M.objs.values()];
  for (const o of list) {
    const el = objEls.get(o.id); if (!el) continue;
    if (o.type === 'text') { if (!preview.has(o.id)) measured.set(o.id, { w: el.offsetWidth, h: el.offsetHeight }); }
    else if (o.type === 'sticky' || o.type === 'shape') { const k = fitKey(o); if (fitKeys.get(o.id) !== k) { fitText(o, el); fitKeys.set(o.id, k); } }
  }
}
export function refitAll() { fitKeys.clear(); requestRender({ all: true }); }

// далёкие участки не рисуем, картинкам — превью на дальнем зуме
function cullAndLod() {
  const v = vp();
  const view = { x: -cam.x / cam.s - v.width / cam.s, y: -cam.y / cam.s - v.height / cam.s, w: 3 * v.width / cam.s, h: 3 * v.height / cam.s };
  for (const [pid, el] of areaEls) { const r = rects[pid]; if (r) el.classList.toggle('far', !intersects(view, r)); }
  for (const o of M.objs.values()) if (o.type === 'image' && !localPreviews.has(o.id)) { const el = objEls.get(o.id); const want = pickSrc(o); const img = el?.querySelector('img'); if (img && want && img.getAttribute('src') !== want) img.src = want; }
}

// ───────── стрелки ─────────
const SIDE: Record<Exclude<Side, 'auto'>, [number, number, number, number]> = { top: [0.5, 0, 0, -1], right: [1, 0.5, 1, 0], bottom: [0.5, 1, 0, 1], left: [0, 0.5, -1, 0] };
interface APt { x: number; y: number; nx: number; ny: number }
const anchorPt = (o: Obj, side: Exclude<Side, 'auto'>): APt => { const b = box(o), [fx, fy, nx, ny] = SIDE[side]; return { x: b.x + b.w * fx, y: b.y + b.h * fy, nx, ny }; };
const centerOf = (o: Obj): Pt => { const b = box(o); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; };
function autoSide(o: Obj, p: Pt): Exclude<Side, 'auto'> { const b = box(o), c = centerOf(o), dx = (p.x - c.x) / Math.max(1, b.w), dy = (p.y - c.y) / Math.max(1, b.h); return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top'); }
const endObj = (e?: End) => { const o = e?.id ? M.objs.get(e.id) : undefined; return o && o.type !== 'arrow' ? o : undefined; };
const refPt = (e?: End): Pt | null => { const o = endObj(e); return o ? centerOf(o) : e && e.x != null ? { x: e.x, y: e.y! } : null; };
function resolveEnd(e: End | undefined, other: End | undefined): APt | null {
  const o = endObj(e);
  if (o) { const side = e!.side && e!.side !== 'auto' ? e!.side : autoSide(o, refPt(other) || centerOf(o)); return anchorPt(o, side); }
  return e && e.x != null ? { x: e.x, y: e.y!, nx: 0, ny: 0 } : null;
}
function simplify(pts: Pt[]) {
  const out: Pt[] = [];
  for (const p of pts) { const l = out[out.length - 1]; if (l && Math.abs(l.x - p.x) < 0.5 && Math.abs(l.y - p.y) < 0.5) continue; out.push({ x: p.x, y: p.y }); }
  for (let i = out.length - 2; i > 0; i--) { const a = out[i - 1], b = out[i], c = out[i + 1]; if ((Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5) || (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5)) out.splice(i, 1); }
  return out;
}
function elbowPts(A: APt, B: APt) {
  const st = 30, a1 = { x: A.x + A.nx * st, y: A.y + A.ny * st }, b1 = { x: B.x + B.nx * st, y: B.y + B.ny * st };
  const aH = A.nx !== 0, bH = B.nx !== 0;
  let mid: Pt[];
  if (aH && bH) { const mx = (a1.x + b1.x) / 2; mid = [{ x: mx, y: a1.y }, { x: mx, y: b1.y }]; }
  else if (!aH && !bH) { const my = (a1.y + b1.y) / 2; mid = [{ x: a1.x, y: my }, { x: b1.x, y: my }]; }
  else if (aH) mid = [{ x: b1.x, y: a1.y }];
  else mid = [{ x: a1.x, y: b1.y }];
  return simplify([A, a1, ...mid, b1, B]);
}
function roundedPath(p: Pt[], r: number) {
  let d = `M${rn(p[0].x)},${rn(p[0].y)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1], rr = Math.min(r, dist(a, b) / 2, dist(b, c) / 2);
    const u1 = unit(a.x - b.x, a.y - b.y), u2 = unit(c.x - b.x, c.y - b.y);
    d += ` L${rn(b.x + u1.x * rr)},${rn(b.y + u1.y * rr)} Q${rn(b.x)},${rn(b.y)} ${rn(b.x + u2.x * rr)},${rn(b.y + u2.y * rr)}`;
  }
  const z = p[p.length - 1];
  return d + ` L${rn(z.x)},${rn(z.y)}`;
}
const headPath = (tip: Pt, dir: Pt, L: number) => { const bx = tip.x - dir.x * L, by = tip.y - dir.y * L, px = -dir.y * L * 0.5, py = dir.x * L * 0.5; return `M${rn(tip.x)},${rn(tip.y)} L${rn(bx + px)},${rn(by + py)} L${rn(bx - px)},${rn(by - py)} Z`; };
function arrowGeom(a: Obj) {
  const A = resolveEnd(a.from, a.to), B = resolveEnd(a.to, a.from);
  if (!A || !B || dist(A, B) < 1) return null;
  for (const [P, Q] of [[A, B], [B, A]] as [APt, APt][]) if (!P.nx && !P.ny) { const dx = Q.x - P.x, dy = Q.y - P.y; if (Math.abs(dx) >= Math.abs(dy)) P.nx = Math.sign(dx) || 1; else P.ny = Math.sign(dy) || 1; }
  const width = a.width || 2, L = 10 + width * 2.4, hs = a.heads === 'both', he = a.heads !== 'none';
  let d: string, dS: Pt, dE: Pt;
  if (a.line === 'elbow') {
    const pts = elbowPts(A, B), n = pts.length;
    dE = unit(pts[n - 1].x - pts[n - 2].x, pts[n - 1].y - pts[n - 2].y);
    dS = unit(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (he) { const cut = Math.min(L * 0.8, dist(pts[n - 1], pts[n - 2]) - 1); pts[n - 1] = { x: pts[n - 1].x - dE.x * cut, y: pts[n - 1].y - dE.y * cut }; }
    if (hs) { const cut = Math.min(L * 0.8, dist(pts[0], pts[1]) - 1); pts[0] = { x: pts[0].x - dS.x * cut, y: pts[0].y - dS.y * cut }; }
    d = roundedPath(pts, 18);
  } else {
    let c1: Pt | null = null, c2: Pt | null = null;
    if (a.line === 'straight') { dE = unit(B.x - A.x, B.y - A.y); dS = { x: -dE.x, y: -dE.y }; }
    else {
      const k = clamp(dist(A, B) * 0.42, 30, 300);
      c1 = { x: A.x + A.nx * k, y: A.y + A.ny * k }; c2 = { x: B.x + B.nx * k, y: B.y + B.ny * k };
      dE = unit(B.x - c2.x, B.y - c2.y); dS = unit(A.x - c1.x, A.y - c1.y);
    }
    const A2 = hs ? { x: A.x - dS.x * L * 0.8, y: A.y - dS.y * L * 0.8 } : A;
    const B2 = he ? { x: B.x - dE.x * L * 0.8, y: B.y - dE.y * L * 0.8 } : B;
    d = c1 && c2 ? `M${rn(A2.x)},${rn(A2.y)} C${rn(c1.x)},${rn(c1.y)} ${rn(c2.x)},${rn(c2.y)} ${rn(B2.x)},${rn(B2.y)}` : `M${rn(A2.x)},${rn(A2.y)} L${rn(B2.x)},${rn(B2.y)}`;
  }
  const heads: string[] = [];
  if (he) heads.push(headPath(B, dE, L));
  if (hs) heads.push(headPath(A, dS, L));
  return { d, heads, A, B };
}
function arrowSvg(a: Obj) {
  const g = arrowGeom(a); if (!g) return '';
  const temp = a.id === '_tmp', width = a.width || 2, color = a.color || '#1a1a1a';
  let s = '<g>';
  if (S.selection.has(a.id)) s += `<path d="${g.d}" fill="none" style="stroke: var(--me)" stroke-opacity=".22" stroke-width="${width + 10}" stroke-linecap="round" stroke-linejoin="round"/>`;
  for (const p of peers) if (p.sel?.includes(a.id)) s += `<path d="${g.d}" fill="none" style="stroke: ${p.user.color}" stroke-opacity=".25" stroke-width="${width + 10}" stroke-linecap="round"/>`;
  s += `<path d="${g.d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  s += g.heads.map(h => `<path d="${h}" fill="${color}" stroke="${color}" stroke-width="${Math.max(1, width * 0.6)}" stroke-linejoin="round"/>`).join('');
  if (!temp) s += `<path class="arrow-hit" data-id="${a.id}" d="${g.d}" fill="none" stroke="transparent" stroke-width="${Math.max(20, width + 16)}"/>`;
  return s + '</g>';
}
function renderArrows() {
  const by = new Map<string, Obj[]>();
  for (const o of M.objs.values()) if (o.type === 'arrow') { if (!by.has(o.plan)) by.set(o.plan, []); by.get(o.plan)!.push(o); }
  if (tempArrow) { if (!by.has(tempArrow.plan)) by.set(tempArrow.plan, []); by.get(tempArrow.plan)!.push(tempArrow); }
  for (const [pid, el] of areaEls) { const html = (by.get(pid) || []).map(arrowSvg).join(''); if ((el._svg as unknown as { _h?: string })._h !== html) { el._svg.innerHTML = html; (el._svg as unknown as { _h?: string })._h = html; } }
}

// ───────── оверлей ─────────
function handlesHtml(o: Obj, b: Rect) {
  const hs = o.type === 'text' ? ['nw', 'ne', 'se', 'sw', 'e', 'w'] : o.type === 'shape' ? ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] : ['nw', 'ne', 'se', 'sw'];
  const P: Record<string, [number, number]> = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };
  return hs.map(h => `<div class="handle" data-h="${h}" style="left:${b.x + b.w * P[h][0]}px;top:${b.y + b.h * P[h][1]}px"></div>`).join('');
}
function dotsHtml(o: Obj, b: Rect, hot: string | null, target: boolean) {
  const off = target ? 0 : S.touch ? 30 : 18;
  const P: Record<string, [number, number]> = { top: [b.x + b.w / 2, b.y - off], right: [b.x + b.w + off, b.y + b.h / 2], bottom: [b.x + b.w / 2, b.y + b.h + off], left: [b.x - off, b.y + b.h / 2] };
  return Object.entries(P).map(([s, [x, y]]) => `<div class="cdot${hot === s ? ' hot' : ''}${target ? ' target' : ''}" data-dot="${s}" data-obj="${o.id}" style="left:${x}px;top:${y}px"></div>`).join('');
}
export function renderOverlay() {
  if (!S.me || !ovDyn) return;
  let h = '';
  const ids = [...S.selection];
  const moving = drag && drag.kind === 'move' && drag.moved;
  for (const id of ids) {
    const o = M.objs.get(id); if (!o) continue;
    if (o.type === 'arrow') {
      if (ids.length !== 1 || moving) continue;
      const g = arrowGeom(o), r = rects[o.plan]; if (!g || !r) continue;
      for (const [k, P] of [['from', g.A], ['to', g.B]] as [string, Pt][]) { const s = w2s(r.x + P.x, r.y + P.y); h += `<div class="ahandle" data-end="${k}" data-arrow="${o.id}" style="left:${s.x}px;top:${s.y}px"></div>`; }
      continue;
    }
    const b = screenBox(o); if (!b) continue;
    h += `<div class="sel" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"></div>`;
    if (ids.length === 1 && !S.editingId && !moving && (!S.touch || Math.max(b.w, b.h) > 56)) h += handlesHtml(o, b);
  }
  let dotObj: Obj | undefined, hot: string | null = null, target = false;
  if (drag && (drag.kind === 'connect' || drag.kind === 'endpoint')) { if (drag.moved && drag.hover) { dotObj = M.objs.get(drag.hover.id); hot = drag.hover.side; target = true; } }
  else if (!drag && !S.editingId && (S.tool === 'select' || S.tool === 'arrow')) {
    const single = ids.length === 1 ? M.objs.get(ids[0]) : undefined;
    dotObj = (S.hoverId ? M.objs.get(S.hoverId) : undefined) || (S.tool === 'select' && single && single.type !== 'arrow' ? single : undefined);
  }
  if (dotObj && dotObj.type !== 'arrow') { const b = screenBox(dotObj), minSide = S.touch ? 90 : 24; if (b && (target || Math.max(b.w, b.h) > minSide)) h += dotsHtml(dotObj, b, hot, target); }
  // партнёр: его выделение и то, что он печатает
  for (const p of peers) {
    const show = new Set([...(p.sel || []), ...(p.editing ? [p.editing] : [])]);
    for (const id of show) {
      const o = M.objs.get(id); if (!o || o.type === 'arrow') continue;
      const b = screenBox(o); if (!b) continue;
      h += `<div class="sel remote" style="--c:${p.user.color};left:${b.x - 3}px;top:${b.y - 3}px;width:${b.w + 6}px;height:${b.h + 6}px"><span class="tag">${esc(p.user.name)}${p.editing === id ? ' печатает…' : ''}</span></div>`;
    }
  }
  if (drag && drag.kind === 'marquee' && drag.cur) { const R = normRect(drag.start, drag.cur); h += `<div class="marquee" style="left:${R.x}px;top:${R.y}px;width:${R.w}px;height:${R.h}px"></div>`; }
  if (drag && drag.kind === 'create' && drag.tool === 'shape' && drag.moved) { const R = normRect(drag.start, drag.cur); h += `<div class="draft" style="left:${R.x}px;top:${R.y}px;width:${R.w}px;height:${R.h}px"></div>`; }
  ovDyn.innerHTML = h;
}
function placeCursors() {
  const v = boardRect || vp();
  const alive = new Set<number>();
  for (const p of peers) {
    if (!p.ptr || !rects[p.ptr.plan]) continue;
    alive.add(p.clientId);
    let el = cursorEls.get(p.clientId);
    if (!el) {
      el = document.createElement('div'); el.className = 'rcursor';
      el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 3l7.2 17.5 2.4-7 7-2.4z" style="fill: var(--c)" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="name"></span>';
      overlay.appendChild(el); cursorEls.set(p.clientId, el);
    }
    el.style.setProperty('--c', p.user.color);
    (el.querySelector('.name') as HTMLElement).textContent = p.user.name;
    const r = rects[p.ptr.plan], s = w2s(r.x + p.ptr.x, r.y + p.ptr.y);
    el.hidden = !(s.x > -30 && s.y > -30 && s.x < v.width + 30 && s.y < v.height + 30);
    el.style.transform = `translate(${s.x}px, ${s.y}px)`;
  }
  for (const [id, el] of cursorEls) if (!alive.has(id)) { el.remove(); cursorEls.delete(id); }
}

// ───────── выделение ─────────
export function selectionChanged() {
  for (const id of [...S.selection]) if (!M.objs.has(id)) S.selection.delete(id);
  setPresence({ sel: [...S.selection] });
  renderArrows(); renderOverlay(); fire('selection');
}
export function setSelection(ids: Iterable<string>) { S.selection = new Set(ids); selectionChanged(); }
function toggleSel(id: string) { if (S.selection.has(id)) S.selection.delete(id); else S.selection.add(id); selectionChanged(); }
export function selBBox(): Rect | null { let R: Rect | null = null; for (const o of selectedObjs()) { const b = o.type === 'arrow' ? arrowScreenBox(o) : screenBox(o); if (b) R = R ? union(R, b) : { ...b }; } return R; }
export const isDragging = () => !!drag && drag.moved !== false && ['move', 'resize', 'connect', 'endpoint', 'marquee', 'pinch'].includes(drag.kind);

// ───────── редактирование текста ─────────
export function startEditing(id: string, at?: Pt) {
  const o = M.objs.get(id), f = M.frags.get(id);
  if (!canEdit(o) || !f) return;
  if (S.editingId && S.editingId !== id) stopEditing();
  const el = objEls.get(id), c = el?.querySelector('.content') as HTMLElement | null;
  if (!el || !c) return;
  S.editingId = id; S.selection = new Set([id]); S.hoverId = null;
  el.classList.add('editing');
  um.stopCapturing();
  mountEditor(c, f, {
    id, placeholder: o.type === 'sticky' ? 'Пиши…' : 'Текст', user: myUser(),
    onUpdate: () => afterEdit(),
    onSelection: () => fire('selection'),
  });
  placeCaret(at);
  setPresence({ editing: id, sel: [id] });
  afterEdit();
  fire('editing'); fire('selection');
  ensureEditVisible();
}
function afterEdit() {
  const id = S.editingId; if (!id) return;
  const o = M.objs.get(id), el = objEls.get(id); if (!o || !el) return;
  if (o.type === 'text') measured.set(id, { w: el.offsetWidth, h: el.offsetHeight });
  else { fitText(o, el); fitKeys.set(id, fitKey(o)); }
  layout(); positionAreas(); renderArrows(); renderOverlay(); fire('drag');
}
export function stopEditing() {
  const id = S.editingId; if (!id) return;
  const empty = editorEmpty();
  unmountEditor();
  S.editingId = null;
  const el = objEls.get(id); el?.classList.remove('editing');
  textRendered.delete(id);
  const o = M.objs.get(id);
  setPresence({ editing: null });
  if (o && o.type === 'text' && empty) { deleteObjs([id]); S.selection.delete(id); }
  else if (o) { const c = clampPos(o, o.x, o.y); if (c.x !== o.x || c.y !== o.y) patchObj(id, { x: c.x, y: c.y }); }
  um.stopCapturing();
  requestRender({ objs: [id] });
  fire('editing'); selectionChanged();
}
/** Телефон: держим редактируемый объект над клавиатурой */
function ensureEditVisible() {
  const vv = window.visualViewport;
  if (!S.touch || !vv || !S.editingId) return;
  const o = M.objs.get(S.editingId); const b = o && screenBox(o); if (!b) return;
  const v = vp(), bottom = vv.height + vv.offsetTop - v.top - 150;
  if (b.y + b.h > bottom) { cam.y -= b.y + b.h - bottom; applyCam(); }
}

// ───────── форматирование (вызывается из панели) ─────────
/** Выделен кусок текста → меняем кусок; иначе — весь объект (базовый стиль + снимаем отметки внутри) */
export function applyStyle(prop: Fmt | 'align', value?: string | number) {
  if (prop !== 'align' && S.editingId && hasRange()) { applyRange(prop, value); afterEdit(); fire('selection'); return; }
  const objs = selectedObjs().filter(canEdit); if (!objs.length) return;
  um.stopCapturing();
  const target: unknown = FLAGS.includes(prop as Fmt) ? !objs.every(o => (o as unknown as Record<string, unknown>)[prop]) : value;
  const key = prop === 'font' ? 'font' : prop === 'size' ? 'size' : prop;
  patchMany(objs.map(o => [o.id, { [key]: target } as Partial<Obj>]));
  if (prop !== 'align') for (const o of objs) { const f = M.frags.get(o.id); if (f) clearMark(f, prop as Fmt, o.id); }
  um.stopCapturing();
  fitKeys.clear(); requestRender({ objs: objs.map(o => o.id) });
  fire('selection');
}
export function styleState(o: Obj) {
  const r = S.editingId === o.id && hasRange() ? rangeState() : null;
  return {
    bold: r ? r.bold : !!o.bold, italic: r ? r.italic : !!o.italic, underline: r ? r.underline : !!o.underline, strike: r ? r.strike : !!o.strike,
    font: (r && r.font) || o.font || 'Inter', size: (r && r.size) || o.size || 24, color: (r && r.color) || o.color || '#1a1a1a', align: o.align || 'left',
  };
}
export function setObjProp(k: string, v: string | number, live = false) {
  const patches: [string, Partial<Obj>][] = [];
  for (const o of selectedObjs()) {
    const p: Partial<Obj> = {};
    if (k === 'fill' && (o.type === 'sticky' || o.type === 'shape')) {
      p.fill = String(v);
      if (o.type === 'sticky') lastSticky = String(v);
      if (isDark(String(v)) && !isDark(o.fill) && sameColor(o.color, '#1a1a1a')) p.color = '#ffffff';
      if (!isDark(String(v)) && isDark(o.fill) && sameColor(o.color, '#ffffff')) p.color = '#1a1a1a';
    }
    if (k === 'stroke' && o.type === 'shape') { p.stroke = String(v); if (v !== 'transparent' && !o.strokeW) p.strokeW = 2; }
    if (k === 'strokeW' && o.type === 'shape') { p.strokeW = Number(v); if (Number(v) && o.stroke === 'transparent') p.stroke = '#1a1a1a'; }
    if (k === 'round' && o.type === 'shape') p.round = !o.round;
    if (o.type === 'arrow' && ['line', 'heads', 'acolor', 'awidth'].includes(k)) {
      if (k === 'line') p.line = v as Obj['line']; if (k === 'heads') p.heads = v as Obj['heads'];
      if (k === 'acolor') p.color = String(v); if (k === 'awidth') p.width = Number(v);
      lastArrow = { line: p.line || o.line, color: p.color || o.color || '#1a1a1a', width: p.width || o.width || 2, heads: p.heads || o.heads };
    }
    if (Object.keys(p).length) patches.push([o.id, p]);
  }
  if (!live) um.stopCapturing();
  if (patches.length) patchMany(patches);
}

// ───────── действия ─────────
export function deleteSelection() {
  if (!S.selection.size) return;
  if (S.editingId) { unmountEditor(); S.editingId = null; fire('editing'); }
  um.stopCapturing();
  deleteObjs([...S.selection]);
  S.selection = new Set(); selectionChanged();
}
function cloneTo(objs: Obj[], texts: Record<string, DocJSON>, plan: string, dx: number, dy: number): string[] {
  const map: Record<string, string> = {}, made: string[] = [];
  let z = nextZ(plan);
  um.stopCapturing();
  for (const o of objs) if (o.type !== 'arrow') {
    const n = { ...o, id: uid(), plan, x: o.x + dx, y: o.y + dy, z: z++ } as Obj;
    delete (n as Partial<Obj>).status;
    const c = clampPos(n, n.x, n.y); n.x = c.x; n.y = c.y;
    map[o.id] = n.id; made.push(n.id);
    addObj(n, texts[o.id] ? f => fillFrag(f, texts[o.id]) : undefined);
  }
  for (const o of objs) if (o.type === 'arrow') {
    const fix = (e?: End): End | null => (e?.id ? (map[e.id] ? { ...e, id: map[e.id] } : null) : e ? { x: (e.x || 0) + dx, y: (e.y || 0) + dy } : null);
    const from = fix(o.from), to = fix(o.to);
    if (!from || !to) continue;
    const n = { ...o, id: uid(), plan, from, to, z: 0 } as Obj;
    made.push(n.id); addObj(n);
  }
  um.stopCapturing();
  return made;
}
const textsOf = (objs: Obj[]) => { const t: Record<string, DocJSON> = {}; for (const o of objs) { const f = M.frags.get(o.id); if (f) t[o.id] = fragJSON(f); } return t; };
export function duplicate() {
  const objs = selectedObjs(); if (!objs.length) return;
  const plan = objs[0].plan, same = objs.filter(o => o.plan === plan);
  setSelection(cloneTo(same, textsOf(same), plan, 32, 32));
}
function copySel() { const objs = selectedObjs(); if (!objs.length) return; clip = { objs: structuredClone(objs), texts: textsOf(objs) }; toast(`Скопировано: ${objs.length} ${plural(objs.length, ['объект', 'объекта', 'объектов'])}`); }
function pasteClip() {
  if (!clip) return;
  const plan = planById(S.current); if (!plan) return;
  const solid = clip.objs.filter(o => o.type !== 'arrow'); if (!solid.length) return;
  let R: Rect | null = null; for (const o of solid) { const b = { x: o.x, y: o.y, w: o.w || 200, h: o.h || 60 }; R = R ? union(R, b) : b; }
  const v = vp(), c = relTo(plan.id, s2w({ x: v.width / 2, y: v.height / 2 }));
  setSelection(cloneTo(clip.objs, clip.texts, plan.id, Math.round(clamp(c.x, 0, plan.w) - (R!.x + R!.w / 2)), Math.round(clamp(c.y, 0, plan.h) - (R!.y + R!.h / 2))));
}
export function zOrder(front: boolean) { um.stopCapturing(); patchMany(selectedObjs().map(o => [o.id, { z: front ? nextZ(o.plan) : minZ(o.plan) }])); }
function nudge(key: string, step: number) {
  const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0, dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
  const patches: [string, Partial<Obj>][] = [];
  for (const o of selectedObjs()) { if (o.type === 'arrow') continue; const c = clampPos(o, o.x + dx, o.y + dy); patches.push([o.id, { x: c.x, y: c.y }]); }
  if (!patches.length) return;
  if (!nudgeT) um.stopCapturing();
  patchMany(patches);
  clearTimeout(nudgeT); nudgeT = window.setTimeout(() => { nudgeT = 0; um.stopCapturing(); }, 600);
}
export function setTool(t: typeof S.tool) {
  S.tool = t;
  board.dataset.tool = t;
  if (t !== 'select' && t !== 'arrow') S.hoverId = null;
  renderOverlay(); updateBounds(); fire('tool');
}
const beginGroup = () => { um.stopCapturing(); um.captureTimeout = 1e9; };
const endGroup = () => { um.captureTimeout = 450; um.stopCapturing(); };

// ───────── жесты ─────────
function onDown(e: PointerEvent) {
  if (!S.me) return;
  const t = e.target as HTMLElement;
  if (t.closest('.ui, .expand, [data-retry]')) return;
  if (S.editingId && t.closest('.obj.editing')) return;
  cancelFlight();
  const p = pt(e);
  pointers.set(e.pointerId, p);
  edgeHover = null; edgeKey = '';
  try { board.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  if (pointers.size === 2) { startPinch(); return; }
  if (pointers.size > 2) return;
  if (S.editingId) stopEditing();
  const w = s2w(p);
  if (e.button === 1 || spaceDown || S.tool === 'hand') { e.preventDefault(); startPan(p, false); return; }
  if (e.button !== 0) return;
  const hd = t.closest('[data-h]') as HTMLElement | null; if (hd) { startResize(p, hd.dataset.h!); return; }
  const dot = t.closest('[data-dot]') as HTMLElement | null; if (dot) { startConnect(p, { id: dot.dataset.obj, side: dot.dataset.dot as Side }); return; }
  const eh = t.closest('[data-end]') as HTMLElement | null; if (eh) { startEndDrag(p, eh.dataset.arrow!, eh.dataset.end as 'from' | 'to'); return; }
  const objEl = t.closest('.obj') as HTMLElement | null, hit = t.closest('.arrow-hit') as SVGElement | null;
  if (S.tool === 'sticky' || S.tool === 'text' || S.tool === 'shape') { startCreate(p, w); return; }
  if (S.tool === 'arrow') {
    if (objEl) { startConnect(p, { id: objEl.dataset.id, side: 'auto' }); return; }
    const a = areaAt(w) || nearestArea(w); if (!a) return;
    const r = relTo(a.id, w); startConnect(p, { x: clamp(r.x, 0, a.w), y: clamp(r.y, 0, a.h), plan: a.id } as End & { plan: string }); return;
  }
  if (objEl) {
    const id = objEl.dataset.id!;
    // ссылка в уже выделенном объекте (или с ⌘) — открыть
    const link = t.closest('a') as HTMLAnchorElement | null;
    if (link && (S.selection.has(id) || e.metaKey || e.ctrlKey)) { drag = { kind: 'link', href: link.href, start: p }; return; }
    if (e.shiftKey) { toggleSel(id); if (!S.selection.has(id)) { drag = { kind: 'noop' }; return; } }
    else if (!S.selection.has(id)) setSelection([id]);
    startMove(p, id); return;
  }
  if (hit) { const id = hit.dataset.id!; if (e.shiftKey) toggleSel(id); else setSelection([id]); drag = { kind: 'noop' }; return; }
  if (!e.shiftKey && S.selection.size) setSelection([]);
  if (e.pointerType === 'touch') startPan(p, true); else startMarquee(p, e.shiftKey);
}
function onMove(e: PointerEvent) {
  if (!S.me) return;
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, pt(e));
  const p = pt(e);
  if (e.pointerType !== 'touch') { const w = s2w(p), a = areaAt(w); setPtr(a ? { plan: a.id, ...relTo(a.id, w) } : null); }
  if (!drag) { if (e.pointerType !== 'touch') updateHover(e); return; }
  switch (drag.kind) {
    case 'pan': onPan(p); break;
    case 'pinch': onPinch(); break;
    case 'move': onDragMove(p); break;
    case 'resize': onResize(p, e.shiftKey); break;
    case 'connect': case 'endpoint': onConnectMove(p, e); break;
    case 'create': if (!drag.moved && dist(p, drag.start) > 6) drag.moved = true; drag.cur = p; if (drag.tool === 'shape') renderOverlay(); break;
    case 'marquee': onMarquee(p); break;
  }
}
function onUp(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (!drag) return;
  if (drag.kind === 'pinch') {
    if (pointers.size === 1) { const [q] = [...pointers.values()]; drag = { kind: 'pan', start: q, cam0: { ...cam }, moved: true }; }
    else if (!pointers.size) { drag = null; world.classList.remove('moving'); scheduleDetect(); fire('selection'); }
    return;
  }
  if (pointers.size) return;
  const d = drag; drag = null;
  board.classList.remove('panning');
  if (d.kind === 'move') markEdges(null);
  updateBounds();
  switch (d.kind) {
    case 'pan': clearTimeout(d.lp); world.classList.remove('moving'); scheduleDetect(); break;
    case 'link': if (dist(pt(e), d.start) < 6) window.open(d.href, '_blank', 'noopener'); break;
    case 'move':
      if (d.moved) {
        endGroup();
        if (S.touch && d.edges && d.edges.size) {
          const [pid, ed] = [...d.edges][0] as [string, { x: boolean }];
          toast('Упёрлись в край плана', { label: ed.x ? 'Расширить →' : 'Расширить ↓', fn: () => expandArea(pid, ed.x ? 'x' : 'y') });
        }
      } else {
        const now = performance.now();
        if (lastTap.id === d.id && now - lastTap.t < 380 && canEdit(M.objs.get(d.id))) { lastTap = { id: '', t: 0 }; startEditing(d.id, { x: e.clientX, y: e.clientY }); return; }
        lastTap = { id: d.id, t: now };
        if (!e.shiftKey && S.selection.size > 1) setSelection([d.id]);
      }
      break;
    case 'resize': finishResize(d); break;
    case 'connect': if (d.moved) createArrowFromTemp(); tempArrow = null; break;
    case 'endpoint': if (d.moved) endGroup(); break;
    case 'create': finishCreate(d, pt(e)); return;
  }
  renderArrows(); renderOverlay(); fire('selection');
}
function updateHover(e: PointerEvent) {
  let id: string | null = null;
  if (S.tool === 'select' || S.tool === 'arrow') {
    const oe = (e.target as HTMLElement).closest?.('.obj') as HTMLElement | null;
    if (oe && !oe.classList.contains('editing')) id = oe.dataset.id!;
    else if (S.hoverId && M.objs.has(S.hoverId)) {
      const b = screenBox(M.objs.get(S.hoverId)!), p = pt(e), m = S.touch ? 44 : 32;
      if (b && p.x > b.x - m && p.x < b.x + b.w + m && p.y > b.y - m && p.y < b.y + b.h + m) id = S.hoverId;
    }
  }
  if (id !== S.hoverId) { S.hoverId = id; renderOverlay(); }
  const eh = S.tool === 'hand' ? null : detectEdge(pt(e));
  const key = eh ? [eh.plan, eh.x, eh.y, Math.round(eh.px), Math.round(eh.py)].join('|') : '';
  if (key !== edgeKey) { edgeKey = key; edgeHover = eh; updateBounds(); }
}
function startPan(p: Pt, touch: boolean) {
  drag = { kind: 'pan', start: p, cam0: { ...cam }, moved: false };
  board.classList.add('panning'); world.classList.add('moving');
  if (touch) drag.lp = setTimeout(() => { if (drag && drag.kind === 'pan' && !drag.moved) { board.classList.remove('panning'); world.classList.remove('moving'); startMarquee(drag.start, false); navigator.vibrate?.(8); } }, 450);
}
function onPan(p: Pt) {
  if (!drag.moved) { if (dist(p, drag.start) < 4) return; drag.moved = true; clearTimeout(drag.lp); }
  cam.x = drag.cam0.x + p.x - drag.start.x; cam.y = drag.cam0.y + p.y - drag.start.y; applyCam();
}
function startPinch() {
  if (drag) { clearTimeout(drag.lp); if (drag.kind === 'move' && drag.moved) endGroup(); if (drag.kind === 'resize') finishResize(drag); }
  tempArrow = null; markEdges(null);
  const [a, b] = [...pointers.values()];
  drag = { kind: 'pinch', d0: Math.max(10, dist(a, b)), c0: midp(a, b), cam0: { ...cam } };
  world.classList.add('moving'); renderArrows(); renderOverlay(); fire('selection');
}
function onPinch() {
  const [a, b] = [...pointers.values()]; if (!a || !b) return;
  const c = midp(a, b), s = clamp(drag.cam0.s * dist(a, b) / drag.d0, MIN_S, MAX_S);
  const wx = (drag.c0.x - drag.cam0.x) / drag.cam0.s, wy = (drag.c0.y - drag.cam0.y) / drag.cam0.s;
  cam.s = s; cam.x = c.x - wx * s; cam.y = c.y - wy * s; applyCam();
}
function startMove(p: Pt, id: string) {
  const items = selectedObjs().filter(o => o.type !== 'arrow').map(o => ({ o, id: o.id, x: o.x, y: o.y }));
  drag = { kind: 'move', start: p, id, items, moved: false };
}
function onDragMove(p: Pt) {
  if (!drag.moved) { if (dist(p, drag.start) < 4) return; drag.moved = true; beginGroup(); fire('selection'); updateBounds(); }
  const dx = (p.x - drag.start.x) / cam.s, dy = (p.y - drag.start.y) / cam.s;
  const edges = new Map<string, { x: boolean; y: boolean; px?: number; py?: number }>(), patches: [string, Partial<Obj>][] = [];
  for (const it of drag.items) {
    const o = M.objs.get(it.id); if (!o) continue;
    const c = clampPos(o, it.x + dx, it.y + dy);
    if (c.hx || c.hy) {
      const e = edges.get(o.plan) || { x: false, y: false }, b = box(o);
      if (c.hx) { e.x = true; e.py = c.y + b.h / 2; }
      if (c.hy) { e.y = true; e.px = c.x + b.w / 2; }
      edges.set(o.plan, e);
    }
    patches.push([it.id, { x: c.x, y: c.y }]);
  }
  drag.edges = edges;
  patchMany(patches);
  markEdges(edges);
}
function startResize(p: Pt, h: string) {
  const o = selectedObjs()[0]; if (!o) return;
  drag = { kind: 'resize', o, h, start: p, b0: { ...box(o) }, size0: o.size, w0: o.w, k: 1, moved: true };
  beginGroup(); fire('selection'); updateBounds();
}
function onResize(p: Pt, shift: boolean) {
  const { h, b0 } = drag; const o: Obj = M.objs.get(drag.o.id) || drag.o; const pl = planById(o.plan); if (!pl) return;
  const dx = (p.x - drag.start.x) / cam.s, dy = (p.y - drag.start.y) / cam.s, corner = h.length === 2;
  const keep = o.type === 'sticky' || o.type === 'image' || (o.type === 'text' && corner) || (o.type === 'shape' && corner && shift);
  let w = b0.w, hh = b0.h;
  if (h.includes('e')) w = b0.w + dx;
  if (h.includes('w')) w = b0.w - dx;
  if (h.includes('s')) hh = b0.h + dy;
  if (h.includes('n')) hh = b0.h - dy;
  const maxW = h.includes('w') ? b0.x + b0.w : pl.w - b0.x, maxH = h.includes('n') ? b0.y + b0.h : pl.h - b0.y, MIN = 30;
  if (keep) {
    const k = clamp(Math.max(w / b0.w, hh / b0.h), MIN / Math.min(b0.w, b0.h), Math.min(maxW / b0.w, maxH / b0.h));
    w = b0.w * k; hh = b0.h * k; drag.k = k;
  } else { w = clamp(w, MIN, maxW); hh = clamp(hh, MIN, maxH); }
  const x = h.includes('w') ? b0.x + b0.w - w : b0.x, y = h.includes('n') ? b0.y + b0.h - hh : b0.y;
  const el = objEls.get(o.id);
  if (o.type === 'text') {
    if (corner && el) {
      drag.nb = { x, y, w, h: hh }; preview.set(o.id, drag.nb);
      el.style.transformOrigin = `${h.includes('w') ? '100%' : '0'} ${h.includes('n') ? '100%' : '0'}`;
      el.style.transform = `scale(${drag.k})`;
      renderArrows(); renderOverlay();
    } else {
      const nw = Math.round(clamp(w, 60, maxW));
      patchObj(o.id, { w: nw, x: Math.round(h.includes('w') ? b0.x + b0.w - nw : b0.x) });
    }
  } else patchObj(o.id, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh) });
}
function finishResize(d: any) {
  const o: Obj | undefined = M.objs.get(d.o.id);
  if (o && o.type === 'text' && d.nb) {
    const el = objEls.get(o.id); if (el) { el.style.transform = ''; el.style.transformOrigin = ''; }
    preview.delete(o.id);
    const f = M.frags.get(o.id); if (f && d.k !== 1) scaleSizes(f, d.k, o.id);
    patchObj(o.id, { size: clamp(Math.round((d.size0 || 32) * d.k), 6, 400), w: d.w0 ? Math.round(d.w0 * d.k) : null, x: Math.round(d.nb.x), y: Math.round(d.nb.y) });
  } else preview.delete(d.o.id);
  endGroup();
  requestRender({ objs: [d.o.id] });
}
function objectAt(cx: number, cy: number, plan: string, exclude: string | null) {
  for (const el of document.elementsFromPoint(cx, cy)) {
    const oe = (el as HTMLElement).closest?.('.obj') as HTMLElement | null; if (!oe) continue;
    const o = M.objs.get(oe.dataset.id!); if (o && o.plan === plan && o.id !== exclude) return o;
  }
  return null;
}
function nearSide(o: Obj, p: Pt): Exclude<Side, 'auto'> | null {
  const b = screenBox(o); if (!b) return null;
  let best: Exclude<Side, 'auto'> | null = null, bd = S.touch ? 44 : 30;
  const P = { top: { x: b.x + b.w / 2, y: b.y }, right: { x: b.x + b.w, y: b.y + b.h / 2 }, bottom: { x: b.x + b.w / 2, y: b.y + b.h }, left: { x: b.x, y: b.y + b.h / 2 } };
  for (const s of Object.keys(P) as Exclude<Side, 'auto'>[]) { const d = dist(P[s], p); if (d < bd) { bd = d; best = s; } }
  return best;
}
function startConnect(p: Pt, from: End & { plan?: string }) {
  const o = from.id ? M.objs.get(from.id) : undefined, plan = o ? o.plan : from.plan;
  if (!plan || !rects[plan]) return;
  const r = relTo(plan, s2w(p));
  tempArrow = { id: '_tmp', plan, type: 'arrow', x: 0, y: 0, w: null, h: 0, z: 0, from: o ? { id: o.id, side: from.side || 'auto' } : { x: from.x, y: from.y }, to: { x: r.x, y: r.y }, ...lastArrow };
  drag = { kind: 'connect', plan, start: p, key: 'to', exclude: o ? o.id : null, moved: false, hover: null };
  S.hoverId = null; fire('selection');
}
function startEndDrag(p: Pt, id: string, key: 'from' | 'to') {
  const a = M.objs.get(id); if (!a) return;
  drag = { kind: 'endpoint', id, plan: a.plan, start: p, key, exclude: a[key === 'from' ? 'to' : 'from']?.id || null, moved: false, hover: null };
  fire('selection');
}
function onConnectMove(p: Pt, e: PointerEvent) {
  if (!drag.moved) { if (dist(p, drag.start) < 6) return; drag.moved = true; if (drag.kind === 'endpoint') beginGroup(); updateBounds(); }
  const pl = planById(drag.plan), r = rects[drag.plan]; if (!pl || !r) return;
  const w = s2w(p), tgt = objectAt(e.clientX, e.clientY, drag.plan, drag.exclude);
  let end: End;
  if (tgt) { const side = nearSide(tgt, p); end = { id: tgt.id, side: side || 'auto' }; drag.hover = { id: tgt.id, side }; }
  else { end = { x: Math.round(clamp(w.x - r.x, 0, pl.w)), y: Math.round(clamp(w.y - r.y, 0, pl.h)) }; drag.hover = null; }
  if (drag.kind === 'connect' && tempArrow) { tempArrow = { ...tempArrow, [drag.key]: end }; renderArrows(); renderOverlay(); }
  else patchObj(drag.id, { [drag.key]: end } as Partial<Obj>);
}
function createArrowFromTemp() {
  const t = tempArrow; if (!t || (t.to?.id && t.to.id === t.from?.id)) return;
  const g = arrowGeom(t); if (!g || dist(g.A, g.B) < 12) return;
  const a: Obj = { ...structuredClone(t), id: uid(), z: 0 };
  um.stopCapturing(); addObj(a); um.stopCapturing();
  setTool('select'); setSelection([a.id]);
}
function startCreate(p: Pt, w: Pt) {
  const a = areaAt(w) || nearestArea(w); if (!a) return;
  drag = { kind: 'create', tool: S.tool, area: a.id, start: p, cur: p, w0: w, moved: false };
  updateBounds();
}
function finishCreate(d: any, p: Pt) {
  const pl = planById(d.area); if (!pl) return;
  const c0 = relTo(pl.id, d.w0), c = { x: clamp(c0.x, 0, pl.w), y: clamp(c0.y, 0, pl.h) };
  const type = d.tool as 'sticky' | 'text' | 'shape';
  const o: Obj = { id: uid(), plan: pl.id, type, x: 0, y: 0, w: null, h: 0, z: nextZ(pl.id), bold: false, italic: false, underline: false, strike: false, ...(structuredClone(DEF[type]) as object) } as Obj;
  if (type === 'sticky') { o.fill = lastSticky; if (isDark(o.fill)) o.color = '#ffffff'; o.x = c.x - (o.w || 220) / 2; o.y = c.y - o.h / 2; }
  else if (type === 'text') { o.w = null; o.x = c.x; o.y = c.y - (o.size || 32) * 0.7; }
  else if (d.moved) {
    const e = relTo(pl.id, s2w(p)); e.x = clamp(e.x, 0, pl.w); e.y = clamp(e.y, 0, pl.h);
    o.x = Math.min(c.x, e.x); o.y = Math.min(c.y, e.y); o.w = Math.max(40, Math.abs(e.x - c.x)); o.h = Math.max(40, Math.abs(e.y - c.y));
  } else { o.x = c.x - (o.w || 280) / 2; o.y = c.y - o.h / 2; }
  if (o.w) o.w = Math.round(Math.min(o.w, pl.w));
  if (o.h) o.h = Math.round(Math.min(o.h, pl.h));
  const cl = clampPos(o, o.x, o.y); o.x = cl.x; o.y = cl.y;
  um.stopCapturing();
  addObj(o);
  setTool('select');
  S.selection = new Set([o.id]);
  // отрисовать сразу, чтобы было куда смонтировать редактор
  layout(); renderAreas(); renderObjects(new Set([o.id])); measure(new Set([o.id]));
  startEditing(o.id);
}
function startMarquee(p: Pt, add: boolean) { drag = { kind: 'marquee', start: p, cur: p, base: add ? new Set(S.selection) : new Set(), moved: true }; }
function onMarquee(p: Pt) {
  drag.cur = p;
  const R = normRect(drag.start, p), ids = new Set<string>(drag.base);
  if (R.w > 3 || R.h > 3) for (const o of M.objs.values()) { const b = o.type === 'arrow' ? arrowScreenBox(o) : screenBox(o); if (b && intersects(R, { x: b.x, y: b.y, w: Math.max(b.w, 1), h: Math.max(b.h, 1) })) ids.add(o.id); }
  S.selection = ids; renderArrows(); renderOverlay();
}
export function viewCenterWorld(): { plan: string; x: number; y: number } {
  const v = vp(), w = s2w({ x: v.width / 2, y: v.height / 2 });
  let a = areaAt(w);
  if (!a || a.id !== S.current) a = planById(S.current) || null;
  if (!a) return { plan: HELLO_ID, x: 200, y: 200 };
  const r = rects[a.id];
  return { plan: a.id, x: clamp(w.x - r.x, 0, a.w), y: clamp(w.y - r.y, 0, a.h) };
}
export function worldPointFromClient(cx: number, cy: number): { plan: string; x: number; y: number } | null {
  const w = s2w(pt({ clientX: cx, clientY: cy })), a = areaAt(w) || nearestArea(w);
  if (!a) return null;
  const r = rects[a.id];
  return { plan: a.id, x: clamp(w.x - r.x, 0, a.w), y: clamp(w.y - r.y, 0, a.h) };
}
export function dropTargetAt(cx: number, cy: number) { const w = s2w(pt({ clientX: cx, clientY: cy })); return (areaAt(w) || nearestArea(w))?.id || S.current; }
export function setDropTarget(id: string | null) { for (const [pid, el] of areaEls) el.classList.toggle('drop', pid === id); }

// ───────── изменения модели (свои и чужие) ─────────
let prevPlans = new Map<string, string>();
let prevList: string[] = [];
export function onModelChange(c: Change) {
  if (c.plans) {
    if (!M.plans.has(S.current)) {
      const idx = prevList.indexOf(S.current);
      const title = prevPlans.get(S.current) || '';
      const next = M.list[Math.max(0, Math.min(idx - 1, M.list.length - 1))] || M.list[0];
      if (!c.local) toast(`План «${title}» удалён`);
      S.current = ''; setCurrent(next ? next.id : HELLO_ID, true);
    }
    prevPlans = new Map(M.list.map(p => [p.id, p.title])); prevList = M.list.map(p => p.id);
    requestRender({ areas: true, all: true });
  }
  if (c.users || c.meta) { renderHello(); requestRender({ all: true }); }
  if (c.objs) {
    if (S.editingId && c.removed?.has(S.editingId)) { unmountEditor(); S.editingId = null; fire('editing'); if (!c.local) toast('Этот объект только что удалили'); }
    if (c.removed?.size) {
      let selChanged = false;
      for (const id of c.removed) if (S.selection.delete(id)) selChanged = true;
      if (selChanged) selectionChanged();
      // стрелки к исчезнувшим объектам (гонка двух людей) — убираем, не трогая историю отмены
      const dangling: string[] = [];
      for (const o of M.objs.values()) if (o.type === 'arrow' && ((o.from?.id && !M.objs.has(o.from.id)) || (o.to?.id && !M.objs.has(o.to.id)))) dangling.push(o.id);
      if (dangling.length) deleteObjs(dangling, 'gc');
    }
    const areasChanged = [...c.objs].some(id => !M.objs.has(id) || !objEls.has(id));
    requestRender({ objs: c.objs, areas: areasChanged });
    if (S.selection.size && [...c.objs].some(id => S.selection.has(id))) fire('selection');
  }
}

// ───────── клавиатура, колесо, буфер ─────────
function onKey(e: KeyboardEvent) {
  if (!S.me || !$('#modal').hidden) return;
  const tgt = e.target as HTMLElement;
  if (tgt.closest?.('input, textarea, [contenteditable="true"]')) {
    if (S.editingId && e.key === 'Escape') { e.preventDefault(); stopEditing(); }
    return;
  }
  const mod = e.metaKey || e.ctrlKey;
  if (e.code === 'Space') { if (!spaceDown) { spaceDown = true; board.classList.add('grab'); } e.preventDefault(); return; }
  if (e.key === 'Escape') { if (S.tool !== 'select') setTool('select'); else if (S.selection.size) setSelection([]); return; }
  if (mod && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) um.redo(); else um.undo(); return; }
  if (mod && e.code === 'KeyY') { e.preventDefault(); um.redo(); return; }
  if (mod && e.code === 'KeyD') { e.preventDefault(); duplicate(); return; }
  if (mod && e.code === 'KeyC') { copySel(); return; }
  if (mod && e.code === 'KeyA') { e.preventDefault(); setSelection([...M.objs.values()].filter(o => o.plan === S.current).map(o => o.id)); return; }
  if (mod && (e.code === 'Equal' || e.code === 'NumpadAdd')) { e.preventDefault(); zoomCenter(1.25); return; }
  if (mod && (e.code === 'Minus' || e.code === 'NumpadSubtract')) { e.preventDefault(); zoomCenter(0.8); return; }
  if (mod && e.code === 'Digit0') { e.preventDefault(); zoomTo(1); return; }
  if (e.shiftKey && e.code === 'Digit1') { e.preventDefault(); fitCurrent(); return; }
  if (mod || e.altKey) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { if (S.selection.size) { e.preventDefault(); deleteSelection(); } return; }
  if (e.key.startsWith('Arrow') && S.selection.size) { e.preventDefault(); nudge(e.key, e.shiftKey ? 10 : 1); return; }
  const single = S.selection.size === 1 ? M.objs.get([...S.selection][0]) : undefined;
  if (e.key === 'Enter' && canEdit(single) && onScreen(single)) { e.preventDefault(); startEditing(single.id); return; }
  const map: Record<string, typeof S.tool> = { KeyV: 'select', KeyH: 'hand', KeyN: 'sticky', KeyS: 'sticky', KeyT: 'text', KeyR: 'shape', KeyA: 'arrow', KeyL: 'arrow' };
  if (e.code === 'KeyI') { ($('#file') as HTMLInputElement).click(); return; }
  if (map[e.code]) setTool(map[e.code]);
}
export function pasteObjectsIfAny(): boolean { if (!clip) return false; pasteClip(); return true; }

export function initBoard() {
  board = $('#board'); world = $('#world'); overlay = $('#overlay');
  ovDyn = document.createElement('div'); overlay.append(ovDyn);
  new ResizeObserver(() => { boardRect = null; if (S.me) applyCam(); }).observe(board);
  addEventListener('resize', () => { boardRect = null; });
  addEventListener('scroll', () => { boardRect = null; }, true);
  board.addEventListener('pointerdown', onDown);
  board.addEventListener('pointermove', onMove);
  board.addEventListener('pointerup', onUp);
  board.addEventListener('pointercancel', onUp);
  board.addEventListener('lostpointercapture', e => { if (pointers.has(e.pointerId)) onUp(e); });
  board.addEventListener('contextmenu', e => { if (!(e.target as HTMLElement).closest('.obj.editing')) e.preventDefault(); });
  board.addEventListener('pointerleave', () => { setPtr(null); if (edgeHover) { edgeHover = null; edgeKey = ''; updateBounds(); } });
  board.addEventListener('wheel', e => {
    if (!S.me || (e.target as HTMLElement).closest('.ctx, .pop')) return;
    e.preventDefault(); cancelFlight();
    world.classList.add('moving'); clearTimeout(wheelT); wheelT = window.setTimeout(() => world.classList.remove('moving'), 160);
    const k = e.deltaMode === 1 ? 16 : 1;
    if (e.ctrlKey || e.metaKey) zoomAt(pt(e), cam.s * Math.exp(-clamp(e.deltaY * k, -60, 60) * 0.0065));
    else { cam.x -= e.deltaX * k; cam.y -= e.deltaY * k; applyCam(); }
  }, { passive: false });
  let gs0 = 1;
  board.addEventListener('gesturestart', e => { e.preventDefault(); gs0 = cam.s; });
  board.addEventListener('gesturechange', e => { e.preventDefault(); const g = e as unknown as { scale: number; clientX: number; clientY: number }; if (pointers.size < 2) zoomAt(pt(g), gs0 * g.scale); });
  world.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('.expand') as HTMLElement | null;
    if (b) expandArea((b.closest('.area') as HTMLElement).dataset.area!, b.dataset.expand as 'x' | 'y');
  });
  addEventListener('keydown', onKey);
  addEventListener('keyup', e => { if (e.code === 'Space') { spaceDown = false; board.classList.remove('grab'); } });
  addEventListener('blur', () => { spaceDown = false; board.classList.remove('grab'); });
  // телефон: клавиатура съедает низ экрана — поднимаем панель и объект
  window.visualViewport?.addEventListener('resize', () => {
    const vv = window.visualViewport!;
    const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty('--kb', kb + 'px');
    document.body.classList.toggle('kb-open', kb > 80);
    ensureEditVisible();
  });
  if (document.fonts) {
    document.fonts.ready.then(() => { fontsReady = true; refitAll(); });
    document.fonts.addEventListener('loadingdone', () => refitAll());
  }
  on('peers', () => { renderArrows(); renderOverlay(); placeCursors(); for (const o of M.objs.values()) if (o.type === 'image' && o.status === 'uploading') requestRender({ objs: [o.id] }); });
  setInterval(() => { for (const o of M.objs.values()) if (o.type === 'image' && o.status === 'uploading') requestRender({ objs: [o.id] }); }, 15000);
}

/** Вход: всё нарисовать и встать на приветствие */
export function enterBoard() {
  boardRect = null;
  S.current = HELLO_ID; S.selection = new Set(); S.editingId = null; S.hoverId = null;
  prevPlans = new Map(M.list.map(p => [p.id, p.title])); prevList = M.list.map(p => p.id);
  setTool('select');
  dirty.areas = true; dirty.all = true; flush();
  const t = camFor(fitRect(HELLO_ID)), v = vp();
  const cx = (v.width / 2 - t.x) / t.s, cy = (v.height / 2 - t.y) / t.s;
  cam.s = t.s * 0.86; cam.x = v.width / 2 - cx * cam.s; cam.y = v.height / 2 - cy * cam.s; applyCam();
  flyTo(t, undefined, 700);
  setPresence({ plan: HELLO_ID, sel: [], editing: null, ptr: null });
  fire('current');
}
export const objEl = (id: string) => objEls.get(id);
