// Интерфейс вокруг доски: вход, список планов с поиском, плашка с названием, профиль, инструменты, панель свойств
import { $, $$, esc, plural, isMobile, isMac, norm, toHex, sameColor, contrastWithWhite, darkenForWhite, colorDistance } from './util';
import { FONTS, fontOf, SIZES, INK, STICKY, FILLS, STROKES, USER_COLORS, WIDTHS, ARROW_W, icon, type UserId } from './consts';
import { M, createPlan, renamePlan, setBoardTitle, movePlan, deletePlan, setUserColor, type Obj, type Change, type Plan } from './model';
import { S, on, other } from './state';
import { um, doc, net, onNet } from './sync';
import { peers, setPresence, myUser } from './presence';
import * as B from './board';
import { toast, confirmBox } from './ui-common';
import { login } from './api';

// ───────── экраны ─────────
export function showScreen(which: 'loading' | 'pw' | 'who' | 'app') {
  $('#loading').hidden = which !== 'loading';
  $('#login').hidden = which !== 'pw' && which !== 'who';
  $('#step-pw').hidden = which !== 'pw';
  $('#step-who').hidden = which !== 'who';
  $('#app').hidden = which !== 'app';
}
const shake = (el: HTMLElement) => { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); };
export function askPassword(): Promise<void> {
  showScreen('pw');
  const form = $('#pw-form') as HTMLFormElement, inp = $('#pw') as HTMLInputElement, err = $('#pw-err');
  setTimeout(() => inp.focus(), 60);
  return new Promise(resolve => {
    form.onsubmit = async e => {
      e.preventDefault();
      if (!inp.value.trim()) { shake(inp); inp.focus(); return; }
      const r = await login(inp.value);
      if (r.ok) { inp.value = ''; err.hidden = true; resolve(); return; }
      err.textContent = r.error || 'Не получилось войти'; err.hidden = false;
      shake(inp); inp.select();
    };
  });
}
export function askWho(): Promise<UserId> {
  showScreen('who');
  const btns = $$<HTMLButtonElement>('.who-btn');
  btns.forEach(b => b.style.setProperty('--c', M.users[b.dataset.user as UserId].color));
  return new Promise(resolve => btns.forEach(b => { b.onclick = () => resolve(b.dataset.user as UserId); }));
}
export function applyUserColors() {
  if (!S.me) return;
  const r = document.documentElement.style;
  r.setProperty('--me', M.users[S.me].color);
  r.setProperty('--partner', M.users[other()].color);
}

// ───────── список планов и поиск ─────────
let query = '', creating = false, kb = -1;
const plansEl = () => $('#plans');
function highlight(text: string, q: string) {
  if (!q) return esc(text);
  const i = norm(text).indexOf(q);
  if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
}
function planRow(p: Plan, q: string) {
  const u = M.users[p.author as UserId] || { color: '#a3a39e', name: '' };
  const peer = peers.find(x => x.plan === p.id);
  return `<div class="plan${p.id === S.current ? ' active' : ''}" data-plan="${p.id}" style="--c:${u.color}" role="button" tabindex="0" title="${esc(p.title)}${u.name ? ' — ' + esc(u.name) : ''}">`
    + `<i class="pdot"></i><span class="t">${highlight(p.title, q)}</span>`
    + (peer ? `<span class="presence" style="--partner:${peer.user.color}" title="${esc(peer.user.name)} сейчас здесь">${esc(peer.user.name[0])}</span>` : '')
    + `<button class="more" data-plan-menu="${p.id}" aria-label="Действия с планом">${icon('more')}</button></div>`;
}
export function renderList(force = false) {
  const el = plansEl();
  if (!S.me) return;
  if (!force && document.activeElement?.tagName === 'INPUT' && el.contains(document.activeElement)) { lightUpdate(); return; }
  const q = norm(query.trim());
  const items = M.list.filter(p => !p.hello);
  let h = '';
  if (!q) h = items.map(p => planRow(p, '')).join('');
  else {
    for (const p of items) {
      const snips: { id: string; text: string; i: number }[] = [];
      for (const [id, t] of M.texts) {
        if (snips.length >= 3) break;
        const o = M.objs.get(id);
        if (!o || o.plan !== p.id || !t) continue;
        const i = norm(t).indexOf(q);
        if (i >= 0) snips.push({ id, text: t, i });
      }
      if (!norm(p.title).includes(q) && !snips.length) continue;
      const c = (M.users[p.author as UserId] || { color: '#a3a39e' }).color;
      h += planRow(p, q) + snips.map(s => {
        const a = Math.max(0, s.i - 28), b = Math.min(s.text.length, s.i + q.length + 60);
        const frag = (a > 0 ? '…' : '') + s.text.slice(a, b).replace(/\n/g, ' · ') + (b < s.text.length ? '…' : '');
        return `<div class="snip" data-obj="${s.id}" style="--c:${c}"><span>${highlight(frag, q)}</span></div>`;
      }).join('');
    }
    if (!h) h = '<div class="list-empty">Ничего не нашлось</div>';
  }
  if (creating) h += `<div class="plan new" style="--c:${M.users[S.me].color}"><i class="pdot"></i><input class="plan-input" id="new-plan-input" placeholder="Например: открыть кофейню" maxlength="120"></div>`;
  if (!items.length && !creating && !q) h = '<div class="list-empty">Пока ни одного плана —<br>добавьте первый ↓</div>';
  el.innerHTML = h;
  kb = -1;
}
function lightUpdate() {
  $$('.plan[data-plan]', plansEl()).forEach(el => {
    const id = el.dataset.plan!;
    el.classList.toggle('active', id === S.current);
    const peer = peers.find(x => x.plan === id);
    let dot = el.querySelector('.presence') as HTMLElement | null;
    if (peer) {
      if (!dot) { dot = document.createElement('span'); dot.className = 'presence'; el.insertBefore(dot, el.querySelector('.more')); }
      dot.style.setProperty('--partner', peer.user.color); dot.textContent = peer.user.name[0]; dot.title = `${peer.user.name} сейчас здесь`;
    } else dot?.remove();
  });
}
function kbMove(d: number) {
  const rows = $$('.plan[data-plan], .snip', plansEl());
  if (!rows.length) return;
  kb = (kb + d + rows.length) % rows.length;
  rows.forEach((r, i) => r.classList.toggle('kb', i === kb));
  rows[kb].scrollIntoView({ block: 'nearest' });
}
function kbOpen() {
  const rows = $$('.plan[data-plan], .snip', plansEl());
  const r = rows[kb >= 0 ? kb : 0];
  if (r) activateRow(r);
}
function activateRow(r: HTMLElement) {
  if (r.classList.contains('snip')) B.flyToObject(r.dataset.obj!);
  else B.setCurrent(r.dataset.plan!, true);
  closeDrawer();
}
const closeDrawer = () => $('#app').classList.remove('sb-open');
const openDrawer = () => $('#app').classList.add('sb-open');

function startNewPlan() {
  if (creating) { ($('#new-plan-input') as HTMLInputElement | null)?.focus(); return; }
  if (query) { query = ''; ($('#search') as HTMLInputElement).value = ''; }
  creating = true; renderList(true);
  const inp = $('#new-plan-input') as HTMLInputElement;
  inp.focus(); inp.scrollIntoView({ block: 'nearest' });
  let done = false;
  const finish = (ok: boolean) => {
    if (done) return; done = true; creating = false;
    const v = inp.value.trim();
    renderList(true);
    if (ok && v && S.me) { um.stopCapturing(); const id = createPlan(v, S.me); um.stopCapturing(); closeDrawer(); setTimeout(() => B.setCurrent(id, true), 30); }
  };
  inp.addEventListener('keydown', e => { if (e.isComposing) return; if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
  inp.addEventListener('blur', () => finish(true));
}
function startRename(id: string) {
  const p = M.plans.get(id), row = plansEl().querySelector(`[data-plan="${id}"]`);
  if (!p || !row) { renamePlate(); return; }
  const inp = document.createElement('input');
  inp.className = 'plan-input'; inp.value = p.title; inp.maxLength = 120;
  (row.querySelector('.t') as HTMLElement).replaceWith(inp);
  inp.focus(); inp.select();
  let done = false;
  const finish = (save: boolean) => {
    if (done) return; done = true;
    if (save) { um.stopCapturing(); renamePlan(id, inp.value); um.stopCapturing(); }
    renderList(true); renderPlate();
  };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
  inp.addEventListener('blur', () => finish(true));
}
async function askDeletePlan(id: string) {
  const p = M.plans.get(id); if (!p || p.hello) return;
  if (p.author !== S.me) { toast(`Удалить может только автор — ${M.users[p.author as UserId]?.name || ''}`); return; }
  let n = 0; for (const o of M.objs.values()) if (o.plan === id && o.type !== 'arrow') n++;
  const ok = await confirmBox(`Удалить «${p.title}»?`, (n ? `Вместе с доской: ${n} ${plural(n, ['объект', 'объекта', 'объектов'])}. ` : 'Доска пустая. ') + 'Соседние планы сдвинутся на освободившееся место.', 'Удалить');
  if (!ok) return;
  const idx = M.list.findIndex(x => x.id === id);
  const wasCurrent = S.current === id;
  um.stopCapturing(); deletePlan(id); um.stopCapturing();
  if (wasCurrent) { const next = M.list[Math.max(0, Math.min(idx - 1, M.list.length - 1))]; B.setCurrent(next ? next.id : M.list[0].id, true); }
  toast(`План «${p.title}» удалён`, { label: 'Вернуть', fn: () => um.undo() });
}

// перестановка планов перетаскиванием (мышь); на телефоне — «Выше / Ниже» в меню плана
function initReorder() {
  const el = plansEl();
  let st: { id: string; y0: number; row: HTMLElement; ghost?: HTMLElement; line?: HTMLElement; before?: string | null; off: number } | null = null;
  let suppressClick = false;
  el.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || query) return;
    const row = (e.target as HTMLElement).closest('.plan[data-plan]') as HTMLElement | null;
    if (!row || (e.target as HTMLElement).closest('.more, input')) return;
    const r = row.getBoundingClientRect();
    st = { id: row.dataset.plan!, y0: e.clientY, row, off: e.clientY - r.top };
  });
  addEventListener('pointermove', e => {
    if (!st) return;
    if (!st.ghost) {
      if (Math.abs(e.clientY - st.y0) < 6) return;
      const r = st.row.getBoundingClientRect();
      st.ghost = st.row.cloneNode(true) as HTMLElement;
      st.ghost.classList.add('drag-ghost'); st.ghost.classList.remove('active');
      Object.assign(st.ghost.style, { left: r.left + 'px', width: r.width + 'px' });
      document.body.appendChild(st.ghost);
      st.row.classList.add('dragging');
      st.line = document.createElement('div'); st.line.className = 'drop-line'; el.appendChild(st.line);
    }
    st.ghost.style.top = e.clientY - st.off + 'px';
    const rows = $$('.plan[data-plan]', el).filter(r => r !== st!.row);
    let before: string | null = null, y = 0;
    const er = el.getBoundingClientRect();
    for (const r of rows) { const b = r.getBoundingClientRect(); if (e.clientY < b.top + b.height / 2) { before = r.dataset.plan!; y = b.top; break; } y = b.bottom; }
    st.before = before;
    st.line!.style.top = y - er.top + el.scrollTop - 1 + 'px';
  });
  addEventListener('pointerup', () => {
    if (!st) return;
    const s = st; st = null;
    if (!s.ghost) return;
    s.ghost.remove(); s.line?.remove(); s.row.classList.remove('dragging');
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 0);
    um.stopCapturing(); movePlan(s.id, s.before ?? null); um.stopCapturing();
  });
  el.addEventListener('click', e => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);
}

// ───────── плашка с названием на доске ─────────
export function renderPlate() {
  const p = M.plans.get(S.current);
  const hello = !p || p.hello;
  const title = $('#plate-title');
  if (title.tagName === 'BUTTON') title.textContent = hello ? M.title : p!.title;
  const dot = $('#plate-dot');
  dot.classList.toggle('none', hello);
  if (!hello) dot.style.setProperty('--c', M.users[p!.author as UserId]?.color || '#a3a39e');
  $('#home').textContent = M.title;
  document.title = hello ? M.title : `${p!.title} · ${M.title}`;
}
function renamePlate() {
  const btn = $('#plate-title');
  const p = M.plans.get(S.current), hello = !p || p.hello;
  const inp = document.createElement('input');
  inp.value = hello ? M.title : p!.title; inp.maxLength = hello ? 80 : 120; inp.id = 'plate-title';
  btn.replaceWith(inp); inp.focus(); inp.select();
  let done = false;
  const finish = (save: boolean) => {
    if (done) return; done = true;
    if (save) { um.stopCapturing(); if (hello) setBoardTitle(inp.value); else renamePlan(p!.id, inp.value); um.stopCapturing(); }
    const b = document.createElement('button'); b.className = 'plate-title'; b.id = 'plate-title'; b.title = 'Переименовать';
    b.onclick = renamePlate;
    inp.replaceWith(b);
    renderPlate(); renderList();
  };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
  inp.addEventListener('blur', () => finish(true));
}
// плашка «нет связи»: показываем, если связи нет дольше 2.5 с (попытки переподключения таймер не сбрасывают)
let netT = 0, downSince = 0;
function renderNet() {
  const el = $('#net');
  if (net.connected) { downSince = 0; clearTimeout(netT); netT = 0; el.hidden = true; return; }
  if (!downSince) downSince = Date.now();
  if (netT) return;
  netT = window.setTimeout(() => {
    netT = 0;
    if (net.connected) return;
    el.textContent = navigator.onLine ? 'Нет связи — изменения сохранятся' : 'Нет сети — изменения сохранятся';
    el.hidden = false;
  }, Math.max(0, 2500 - (Date.now() - downSince)));
}

// ───────── профиль ─────────
export function renderMe() {
  if (!S.me) return;
  const u = M.users[S.me], ou = M.users[other()];
  const peer = peers.find(p => p.user.id === other());
  const pp = peer?.plan ? M.plans.get(peer.plan) : undefined;
  const status = peer ? `${esc(ou.name)} онлайн${pp ? (pp.hello ? ' · на приветствии' : ` · «${esc(pp.title)}»`) : ''}` : `${esc(ou.name)} не в сети`;
  $('#me').innerHTML = `<span class="ava" style="--c:${u.color}">${esc(u.name[0])}</span>
    <div class="me-info"><div class="me-name">${esc(u.name)}</div>
    <button class="me-status" id="follow"${peer && pp ? ` title="Перелететь к ${esc(ou.gen)}"` : ' disabled'}><i class="online${peer ? '' : ' off'}"></i><span>${status}</span></button></div>
    <button class="icon-btn" data-pop="profile" title="Профиль" aria-label="Профиль">${icon('settings')}</button>`;
}
let onSwitchUser: () => void = () => {};
function setMyColor(v: string, live: boolean) {
  if (!S.me) return;
  let c = toHex(v), note = '';
  if (contrastWithWhite(c) < 4.5) { c = darkenForWhite(c); note = 'Чуть затемнили — чтобы белый текст на нём читался'; }
  if (colorDistance(c, M.users[other()].color) < 48) { const n = $('#color-note'); if (n) n.textContent = `Слишком похож на цвет ${M.users[other()].gen} — вас будет не различить`; return; }
  setUserColor(S.me, c);
  applyUserColors(); setPresence({ user: myUser() });
  if (!live) refreshPop();
  const n = $('#color-note'); if (n) n.textContent = note;
}

// ───────── панель свойств выделенного ─────────
const cbtn = (act: string, ic: string, tip: string, on = false) => `<button class="cbtn${on ? ' on' : ''}" data-act="${act}" data-tip="${tip}" aria-label="${tip}">${icon(ic)}</button>`;
function textBtns(o: Obj) {
  const st = B.styleState(o), f = fontOf(st.font);
  const al = st.align === 'center' ? 'alignC' : st.align === 'right' ? 'alignR' : 'alignL';
  const k = isMac ? '⌘' : 'Ctrl+';
  return `<button class="cbtn font-btn" data-pop="font" data-tip="Шрифт"><span style="font-family:${f.css}">${f.label}</span>${icon('chev', 'sm')}</button>
    <button class="cbtn size-btn" data-pop="size" data-tip="Размер">${st.size}${icon('chev', 'sm')}</button>
    <button class="cbtn${st.bold ? ' on' : ''}" data-act="bold" data-tip="Жирный · ${k}B"><b>B</b></button>
    <button class="cbtn${st.italic ? ' on' : ''}" data-act="italic" data-tip="Курсив · ${k}I"><i class="serif">I</i></button>
    <button class="cbtn${st.underline ? ' on' : ''}" data-act="underline" data-tip="Подчёркнутый · ${k}U"><u>U</u></button>
    <button class="cbtn${st.strike ? ' on' : ''}" data-act="strike" data-tip="Зачёркнутый"><s>S</s></button>
    <button class="cbtn" data-pop="color" data-tip="Цвет текста"><span class="tcolor">A<i style="--c:${st.color}"></i></span></button>
    <button class="cbtn" data-pop="align" data-tip="Выравнивание">${icon(al)}</button>`;
}
const fillBtn = (o: Obj) => `<button class="cbtn" data-pop="fill" data-tip="${o.type === 'sticky' ? 'Цвет стикера' : 'Фон'}"><span class="swatch${o.fill === 'transparent' ? ' none' : ''}" style="--c:${o.fill}"></span></button>`;
const strokeBtn = (o: Obj) => `<button class="cbtn" data-pop="stroke" data-tip="Рамка: цвет и толщина"><span class="swatch ${(o.strokeW || 0) > 0 && o.stroke !== 'transparent' ? 'ring' : 'none'}" style="--c:${o.stroke}"></span></button>`;
const moreBtn = () => `<button class="cbtn" data-pop="more" data-tip="Ещё" aria-label="Ещё">${icon('more')}</button>`;
function arrowBtns(a: Obj) {
  const li = ({ straight: 'lineStraight', elbow: 'lineElbow', curve: 'lineCurve' } as Record<string, string>)[a.line || 'curve'];
  const hi = ({ none: 'headNone', end: 'headEnd', both: 'headBoth' } as Record<string, string>)[a.heads || 'end'];
  return `<button class="cbtn" data-pop="line" data-tip="Тип линии">${icon(li)}${icon('chev', 'sm')}</button>
    <button class="cbtn" data-pop="acolor" data-tip="Цвет"><span class="swatch" style="--c:${a.color}"></span></button>
    <button class="cbtn size-btn" data-pop="awidth" data-tip="Толщина">${a.width || 2} px</button>
    <button class="cbtn" data-pop="heads" data-tip="Наконечники">${icon(hi)}${icon('chev', 'sm')}</button>`;
}
export function renderCtx() {
  const ctx = $('#ctx');
  const objs = B.selectedObjs();
  if (!S.me || !objs.length || B.isDragging()) { ctx.hidden = true; return; }
  const sep = '<span class="sep"></span>';
  let h: string;
  if (objs.length === 1) {
    const o = objs[0];
    if (o.type === 'sticky') h = fillBtn(o) + sep + textBtns(o) + sep + moreBtn();
    else if (o.type === 'text') h = textBtns(o) + sep + moreBtn();
    else if (o.type === 'shape') h = cbtn('round', 'corner', 'Скруглённые углы', !!o.round) + fillBtn(o) + strokeBtn(o) + sep + textBtns(o) + sep + moreBtn();
    else if (o.type === 'image') h = cbtn('dup', 'copy', 'Дублировать · ⌘D') + cbtn('front', 'front', 'На передний план') + cbtn('back', 'back', 'На задний план') + sep + cbtn('delete', 'trash', 'Удалить');
    else h = arrowBtns(o) + sep + cbtn('delete', 'trash', 'Удалить');
  } else {
    const texty = objs.filter(B.canEdit);
    h = `<span class="cnt">${objs.length} ${plural(objs.length, ['объект', 'объекта', 'объектов'])}</span>` + sep + (texty.length ? textBtns(texty[0]) + sep : '') + cbtn('dup', 'copy', 'Дублировать · ⌘D') + cbtn('delete', 'trash', 'Удалить');
  }
  if (ctx.innerHTML !== h) ctx.innerHTML = h;
  ctx.hidden = false;
  positionCtx();
}
export function positionCtx() {
  const ctx = $('#ctx');
  if (ctx.hidden) return;
  if (isMobile()) { ctx.style.left = ''; ctx.style.top = ''; return; }
  const bb = B.selBBox(); if (!bb) { ctx.hidden = true; return; }
  const v = B.vp(), cw = ctx.offsetWidth, ch = ctx.offsetHeight;
  const x = Math.max(8, Math.min(bb.x + bb.w / 2 - cw / 2, v.width - cw - 8));
  let y = bb.y - ch - 16;
  if (y < 64) y = bb.y + bb.h + 16;
  y = Math.max(64, Math.min(y, v.height - ch - 80));
  ctx.style.left = x + 'px'; ctx.style.top = y + 'px';
}

// ───────── всплывающие меню ─────────
let popKind: string | null = null, popPlan: string | null = null;
function swatches(list: string[], cur: string | undefined, prop: string) {
  return `<div class="sw-row">${list.map(c => `<button class="sw${c === 'transparent' ? ' none' : ''}${sameColor(c, cur) ? ' on' : ''}" style="--c:${c}" data-set="${prop}" data-v="${c}" title="${c === 'transparent' ? 'Без цвета' : c}"></button>`).join('')}<label class="sw custom" title="Свой цвет"><input type="color" data-prop="${prop}" value="${toHex(cur)}"></label></div>`;
}
function popHtml(kind: string): string {
  const o = B.selectedObjs()[0];
  switch (kind) {
    case 'font': { const st = B.styleState(o); return FONTS.map(f => `<button class="item${st.font === f.id ? ' on' : ''}" data-set="font" data-v="${f.id}" style="font-family:${f.css}">${f.label}</button>`).join(''); }
    case 'size': { const st = B.styleState(o); return `<div class="sizes">${SIZES.map(s => `<button class="chipbtn${st.size === s ? ' on' : ''}" data-set="size" data-v="${s}">${s}</button>`).join('')}</div><label class="num">Свой размер <input type="number" min="6" max="400" value="${st.size}" data-prop="size"></label>`; }
    case 'color': return swatches(INK, B.styleState(o).color, 'color');
    case 'fill': return swatches(o.type === 'sticky' ? STICKY : FILLS, o.fill, 'fill');
    case 'stroke': return `<div class="label">Цвет рамки</div>${swatches(STROKES, (o.strokeW || 0) > 0 ? o.stroke : 'transparent', 'stroke')}<div class="label" style="margin-top:8px">Толщина</div><div class="sizes">${WIDTHS.map(w => `<button class="chipbtn${o.strokeW === w ? ' on' : ''}" data-set="strokeW" data-v="${w}">${w}</button>`).join('')}</div>`;
    case 'align': { const a = B.styleState(o).align; return `<div class="row">${[['left', 'alignL', 'Влево'], ['center', 'alignC', 'По центру'], ['right', 'alignR', 'Вправо']].map(([v, ic, t]) => `<button class="ibtn${a === v ? ' on' : ''}" data-set="align" data-v="${v}" title="${t}">${icon(ic)}</button>`).join('')}</div>`; }
    case 'more': return `<button class="item" data-act="dup">${icon('copy')}Дублировать</button><button class="item" data-act="front">${icon('front')}На передний план</button><button class="item" data-act="back">${icon('back')}На задний план</button><div class="divider"></div><button class="item danger" data-act="delete">${icon('trash')}Удалить</button>`;
    case 'line': return `<div class="row">${[['curve', 'lineCurve', 'Плавная'], ['straight', 'lineStraight', 'Прямая'], ['elbow', 'lineElbow', 'Ломаная']].map(([v, ic, t]) => `<button class="ibtn${(o.line || 'curve') === v ? ' on' : ''}" data-set="line" data-v="${v}" title="${t}">${icon(ic)}</button>`).join('')}</div>`;
    case 'heads': return `<div class="row">${[['none', 'headNone', 'Без наконечника'], ['end', 'headEnd', 'В конце'], ['both', 'headBoth', 'С двух сторон']].map(([v, ic, t]) => `<button class="ibtn${(o.heads || 'end') === v ? ' on' : ''}" data-set="heads" data-v="${v}" title="${t}">${icon(ic)}</button>`).join('')}</div>`;
    case 'awidth': return `<div class="sizes">${ARROW_W.map(w => `<button class="chipbtn${(o.width || 2) === w ? ' on' : ''}" data-set="awidth" data-v="${w}">${w}</button>`).join('')}</div>`;
    case 'acolor': return swatches(INK.filter(c => c !== '#ffffff'), o.color, 'acolor');
    case 'profile': {
      const u = M.users[S.me!], ou = M.users[other()];
      return `<div class="label">Мой цвет</div><div class="sw-row">${USER_COLORS.map(c => { const taken = sameColor(c, ou.color); return `<button class="sw${sameColor(c, u.color) ? ' on' : ''}" style="--c:${c}" data-set="mycolor" data-v="${c}"${taken ? ` disabled title="Этот цвет у ${esc(ou.gen)}"` : ''}></button>`; }).join('')}<label class="sw custom" title="Свой цвет"><input type="color" data-prop="mycolor" value="${toHex(u.color)}"></label></div>
        <div class="note" id="color-note"></div><div class="divider"></div>
        <button class="item" data-act="switch-user">${icon('logout')}Сменить пользователя</button>`;
    }
    case 'plan': {
      const p = M.plans.get(popPlan || ''); if (!p) return '';
      const mine = p.author === S.me, list = M.list.filter(x => !x.hello), i = list.findIndex(x => x.id === p.id);
      return `<button class="item" data-act="rename-plan">${icon('pencil')}Переименовать</button>`
        + `<button class="item" data-act="plan-up"${i <= 0 ? ' disabled' : ''}>${icon('front')}Выше</button>`
        + `<button class="item" data-act="plan-down"${i >= list.length - 1 ? ' disabled' : ''}>${icon('back')}Ниже</button>`
        + `<div class="divider"></div><button class="item danger" data-act="delete-plan"${mine ? '' : ' disabled'}>${icon('trash')}Удалить</button>`
        + (mine ? '' : `<div class="note">Удалить может только автор — ${esc(M.users[p.author as UserId]?.name || '')}</div>`);
    }
  }
  return '';
}
const SHEET = new Set(['font', 'size', 'color', 'fill', 'stroke', 'align', 'more', 'line', 'heads', 'awidth', 'acolor']);
function openPop(kind: string, anchor: HTMLElement) {
  const pop = $('#pop');
  if (popKind === kind && !pop.hidden) { closePop(); return; }
  popKind = kind;
  pop.innerHTML = popHtml(kind);
  pop.hidden = false; pop.classList.remove('sheet'); pop.style.left = '0px'; pop.style.top = '0px';
  if (isMobile() && SHEET.has(kind)) { pop.classList.add('sheet'); return; }
  const a = anchor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
  const x = Math.max(8, Math.min(a.left + a.width / 2 - pw / 2, innerWidth - pw - 8));
  let y = a.bottom + 8; if (y + ph > innerHeight - 8) y = a.top - ph - 8;
  pop.style.left = x + 'px'; pop.style.top = Math.max(8, y) + 'px';
}
export function closePop() { const pop = $('#pop'); if (pop.hidden) return; pop.hidden = true; popKind = null; }
function refreshPop() { const pop = $('#pop'); if (!pop.hidden && popKind) pop.innerHTML = popHtml(popKind); }

function setProp(k: string, v: string, live = false) {
  if (k === 'font' || k === 'size' || k === 'color' || k === 'align') { B.applyStyle(k, k === 'size' ? Math.max(6, Math.min(400, Math.round(+v) || 12)) : v); return; }
  if (k === 'mycolor') { setMyColor(v, live); return; }
  B.setObjProp(k, v, live);
}
function doAct(act: string) {
  switch (act) {
    case 'dup': B.duplicate(); break;
    case 'front': B.zOrder(true); break;
    case 'back': B.zOrder(false); break;
    case 'delete': B.deleteSelection(); break;
    case 'round': B.setObjProp('round', 1); break;
    case 'bold': case 'italic': case 'underline': case 'strike': B.applyStyle(act); break;
    case 'switch-user': onSwitchUser(); break;
    case 'rename-plan': if (popPlan) startRename(popPlan); break;
    case 'delete-plan': if (popPlan) void askDeletePlan(popPlan); break;
    case 'plan-up': case 'plan-down': {
      const list = M.list.filter(x => !x.hello), i = list.findIndex(x => x.id === popPlan);
      if (i < 0 || !popPlan) break;
      um.stopCapturing();
      if (act === 'plan-up' && i > 0) movePlan(popPlan, list[i - 1].id);
      if (act === 'plan-down' && i < list.length - 1) movePlan(popPlan, list[i + 2]?.id ?? null);
      um.stopCapturing();
      break;
    }
  }
}

// ───────── сборка ─────────
function updateHistoryBtns() {
  ($('#undo') as HTMLButtonElement).disabled = !um.undoStack.length;
  ($('#redo') as HTMLButtonElement).disabled = !um.redoStack.length;
}
export function onUiChange(c: Change) {
  if (c.plans || c.users || c.meta || (query && c.texts?.size)) renderList();
  if (c.plans || c.users || c.meta) { renderPlate(); renderMe(); }
  if (c.users) applyUserColors();
  if (c.objs && [...c.objs].some(id => S.selection.has(id))) renderCtx();
}

export function initUI(opts: { onSwitchUser: () => void }) {
  onSwitchUser = opts.onSwitchUser;
  $('#sb-close').innerHTML = icon('close');
  $('#panel-btn').innerHTML = icon('panel');
  ($('.search-ico') as HTMLElement).innerHTML = icon('search', 'xs');
  $('#search-kbd').textContent = isMac ? '⌘K' : 'Ctrl K';
  const TOOLS: ([typeof S.tool | 'image', string, string] | null)[] = [['select', 'Выбор', 'V'], ['hand', 'Рука', 'H'], null, ['sticky', 'Стикер', 'N'], ['text', 'Текст', 'T'], ['shape', 'Прямоугольник', 'R'], ['arrow', 'Стрелка', 'A'], ['image', 'Картинка', 'I']];
  $('#tools').innerHTML = TOOLS.map(t => (t ? `<button class="tool" data-tool="${t[0]}" data-tip="${t[1]} · ${t[2]}" aria-label="${t[1]}">${icon(t[0])}</button>` : '<span class="tb-sep"></span>')).join('');
  $('#zoom').innerHTML = `<button class="zb" id="zoom-out" data-tip="Отдалить" aria-label="Отдалить">${icon('minus')}</button><button class="zv" id="zoom-val" data-tip="Масштаб 100%">100%</button><button class="zb" id="zoom-in" data-tip="Приблизить" aria-label="Приблизить">${icon('plus')}</button><button class="zb" id="zoom-fit" data-tip="Весь план · Shift+1" aria-label="Показать план целиком">${icon('fit')}</button>`;
  $('#history').innerHTML = `<button class="zb" id="undo" data-tip="Отменить · ${isMac ? '⌘Z' : 'Ctrl+Z'}" aria-label="Отменить">${icon('undo')}</button><button class="zb" id="redo" data-tip="Повторить · ${isMac ? '⇧⌘Z' : 'Ctrl+Y'}" aria-label="Повторить">${icon('redo')}</button><button class="zb only-m" id="fit-m" aria-label="Показать план целиком">${icon('fit')}</button>`;

  $('#tools').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('[data-tool]') as HTMLElement | null; if (!b) return;
    if (b.dataset.tool === 'image') ($('#file') as HTMLInputElement).click(); else B.setTool(b.dataset.tool as typeof S.tool);
  });
  $('#zoom-in').addEventListener('click', () => B.zoomCenter(1.25));
  $('#zoom-out').addEventListener('click', () => B.zoomCenter(0.8));
  $('#zoom-val').addEventListener('click', () => B.zoomTo(1));
  $('#zoom-fit').addEventListener('click', () => B.fitCurrent());
  $('#fit-m').addEventListener('click', () => B.fitCurrent());
  $('#undo').addEventListener('click', () => um.undo());
  $('#redo').addEventListener('click', () => um.redo());
  doc.on('afterTransaction', () => requestAnimationFrame(updateHistoryBtns));
  um.on('stack-item-popped', updateHistoryBtns);

  // список
  $('#home').addEventListener('click', () => { B.setCurrent(M.list[0]?.id || 'hello', true); closeDrawer(); });
  $('#new-plan').addEventListener('click', startNewPlan);
  $('#sb-close').addEventListener('click', closeDrawer);
  $('#backdrop').addEventListener('click', closeDrawer);
  $('#panel-btn').addEventListener('click', () => { if (isMobile()) openDrawer(); else $('#app').classList.toggle('sb-collapsed'); });
  $('#plate-title').addEventListener('click', renamePlate);
  const pe = plansEl();
  pe.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    if (t.closest('input')) return;
    const more = t.closest('[data-plan-menu]') as HTMLElement | null;
    if (more) { popPlan = more.dataset.planMenu!; openPop('plan', more); return; }
    const row = t.closest('.plan[data-plan], .snip') as HTMLElement | null;
    if (row) activateRow(row);
  });
  pe.addEventListener('dblclick', e => { const row = (e.target as HTMLElement).closest('.plan[data-plan]') as HTMLElement | null; if (row && !(e.target as HTMLElement).closest('input, .more')) startRename(row.dataset.plan!); });
  pe.addEventListener('keydown', e => { const t = e.target as HTMLElement; if (e.key === 'Enter' && t.matches('.plan[data-plan]')) activateRow(t); });
  initReorder();
  const search = $('#search') as HTMLInputElement;
  search.addEventListener('input', () => { query = search.value; renderList(true); });
  search.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); kbMove(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); kbMove(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); kbOpen(); }
    else if (e.key === 'Escape') { e.preventDefault(); if (search.value) { search.value = ''; query = ''; renderList(true); } else search.blur(); }
  });
  addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.code === 'KeyK') { e.preventDefault(); if (isMobile()) openDrawer(); $('#app').classList.remove('sb-collapsed'); search.focus(); search.select(); }
  }, true);

  // профиль
  $('#me').addEventListener('click', e => {
    const t = e.target as HTMLElement;
    if (t.closest('#follow')) { const peer = peers.find(p => p.user.id === other()); if (peer?.plan) { B.setCurrent(peer.plan, true); closeDrawer(); } return; }
    const b = t.closest('[data-pop]') as HTMLElement | null; if (b) openPop(b.dataset.pop!, b);
  });

  // панель свойств и меню
  const ctx = $('#ctx'), pop = $('#pop');
  ctx.addEventListener('pointerdown', e => { if (!(e.target as HTMLElement).closest('input')) e.preventDefault(); });
  ctx.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button') as HTMLElement | null; if (!b) return;
    if (b.dataset.pop) openPop(b.dataset.pop, b); else if (b.dataset.act) doAct(b.dataset.act);
  });
  pop.addEventListener('pointerdown', e => { if (!(e.target as HTMLElement).closest('input, label')) e.preventDefault(); });
  pop.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || b.disabled) return;
    if (b.dataset.act) { const a = b.dataset.act; closePop(); doAct(a); return; }
    if (b.dataset.set) { const k = b.dataset.set; setProp(k, b.dataset.v!); if (['color', 'fill', 'stroke', 'strokeW', 'acolor', 'mycolor'].includes(k)) refreshPop(); else closePop(); }
  });
  pop.addEventListener('input', e => { const t = e.target as HTMLInputElement; if (t.type === 'color') setProp(t.dataset.prop!, t.value, true); });
  pop.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (t.type === 'color') setProp(t.dataset.prop!, t.value);
    else if (t.dataset.prop === 'size') { setProp('size', t.value); closePop(); }
  });
  pop.addEventListener('keydown', e => { e.stopPropagation(); const t = e.target as HTMLInputElement; if (e.key === 'Enter' && t.dataset.prop === 'size') { e.preventDefault(); setProp('size', t.value); closePop(); } });
  document.addEventListener('pointerdown', e => { if (!pop.hidden && !(e.target as HTMLElement).closest('#pop, [data-pop]')) closePop(); }, true);

  on('selection', () => { renderCtx(); });
  on('editing', () => { renderCtx(); });
  on('camera', () => positionCtx());
  on('drag', () => positionCtx());
  on('tool', () => $$('#tools .tool').forEach(b => b.classList.toggle('active', b.dataset.tool === S.tool)));
  on('current', () => { renderPlate(); lightUpdate(); const a = plansEl().querySelector('.plan.active'); a?.scrollIntoView({ block: 'nearest' }); });
  on('peers', () => { lightUpdate(); renderMe(); });
  onNet(renderNet);
}

/** После входа — всё нарисовать */
export function enterUI() {
  applyUserColors();
  renderList(true); renderPlate(); renderMe(); renderCtx(); updateHistoryBtns(); renderNet();
}
