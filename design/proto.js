/* Бакет-лист — кликабельный прототип дизайна.
   Не приложение: данные живут в памяти вкладки (после перезагрузки всё заново),
   второй человек — симуляция, чтобы было видно, как выглядит совместная правка. */
(() => {
'use strict';

// ───────── утилиты ─────────
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const midp = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
const rn = v => Math.round(v * 10) / 10;
const plural = (n, f) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? f[0] : a >= 2 && a <= 4 && (b < 12 || b > 14) ? f[1] : f[2]; };
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const isMobile = () => matchMedia('(max-width: 760px)').matches;
const store = {
  get(k, d) { try { const v = localStorage.getItem('bl-proto:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('bl-proto:' + k, JSON.stringify(v)); } catch { /* приватный режим */ } },
  del(k) { try { localStorage.removeItem('bl-proto:' + k); } catch { /* ignore */ } },
};
function toHex(c) {
  if (!c || c === 'transparent') return '#ffffff';
  if (c[0] === '#') return c.length === 4 ? '#' + [...c.slice(1)].map(x => x + x).join('') : c.slice(0, 7).toLowerCase();
  const m = c.match(/\d+(\.\d+)?/g);
  return m && m.length >= 3 ? rgbToHex(+m[0], +m[1], +m[2]) : '#1a1a1a';
}
function rgbToHex(r, g, b) { return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
function hexToRgb(h) { h = toHex(h).slice(1); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
const sameColor = (a, b) => !!a && !!b && (a === b || (a !== 'transparent' && b !== 'transparent' && toHex(a) === toHex(b)));
function luminance(c) { return hexToRgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); }
const contrastWithWhite = c => 1.05 / (luminance(c) + 0.05);
const isDark = c => !!c && c !== 'transparent' && luminance(c) < 0.22;
function darkenForWhite(c) { let [r, g, b] = hexToRgb(c); for (let i = 0; i < 60 && contrastWithWhite(rgbToHex(r, g, b)) < 4.5; i++) { r *= 0.93; g *= 0.93; b *= 0.93; } return rgbToHex(r, g, b); }

// ───────── иконки (контуры в стиле Lucide) ─────────
const I = {
  select: '<path d="M4.04 4.69a.5.5 0 0 1 .65-.65l16 6.5a.5.5 0 0 1-.06.95l-6.12 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.12a.5.5 0 0 1-.95.06z"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  sticky: '<path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4"/>',
  text: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
  shape: '<rect x="3" y="5" width="18" height="14" rx="2.5"/>',
  arrow: '<path d="M5 19 19 5"/><path d="M9 5h10v10"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  panel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  settings: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  copy: '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
  front: '<path d="M5 3h14"/><path d="m18 13-6-6-6 6"/><path d="M12 7v14"/>',
  back: '<path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/>',
  alignL: '<path d="M21 6H3"/><path d="M15 12H3"/><path d="M17 18H3"/>',
  alignC: '<path d="M21 6H3"/><path d="M17 12H7"/><path d="M19 18H5"/>',
  alignR: '<path d="M21 6H3"/><path d="M21 12H9"/><path d="M21 18H7"/>',
  corner: '<path d="M4 20V11a7 7 0 0 1 7-7h9"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  down: '<path d="M12 5v14"/><path d="m6 13 6 6 6-6"/>',
  lineStraight: '<path d="M4 20 20 4"/>',
  lineElbow: '<path d="M4 20h8V4h8"/>',
  lineCurve: '<path d="M4 20C4 10 20 14 20 4"/>',
  headNone: '<path d="M3 12h18"/>',
  headEnd: '<path d="M3 12h16"/><path d="m14 7 5 5-5 5"/>',
  headBoth: '<path d="M5 12h14"/><path d="m10 7-5 5 5 5"/><path d="m14 7 5 5-5 5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  pencil: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
};
const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

// ───────── константы ─────────
const AREA_W = 1600, AREA_H = 1000, GAP = 420;
const STEP_X = 800, STEP_Y = 500;
const MIN_S = 0.03, MAX_S = 4;
const FONTS = [
  { id: 'Inter', label: 'Обычный', css: "'Inter', system-ui, sans-serif" },
  { id: 'Lora', label: 'С засечками', css: "'Lora', Georgia, serif" },
  { id: 'Caveat', label: 'Рукописный', css: "'Caveat', cursive" },
  { id: 'Unbounded', label: 'Заголовочный', css: "'Unbounded', sans-serif" },
  { id: 'Comfortaa', label: 'Округлый', css: "'Comfortaa', sans-serif" },
  { id: 'JetBrains Mono', label: 'Моноширинный', css: "'JetBrains Mono', monospace" },
];
const fontOf = id => FONTS.find(f => f.id === id) || FONTS[0];
const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 56, 64, 80, 96, 128];
const INK = ['#1a1a1a', '#6b6b6b', '#ffffff', '#d63a2f', '#e8790c', '#d9a400', '#2e8b57', '#1f6fd1', '#5a2391', '#b5421a'];
const STICKY = ['#fff4a3', '#ffd9ad', '#ffc9d7', '#e6d3f8', '#c7e3ff', '#ccefd8', '#ececea', '#2b2b2b'];
const FILLS = ['transparent', '#ffffff', '#f2f2ef', '#fff4a3', '#ffd9ad', '#ffc9d7', '#e6d3f8', '#c7e3ff', '#ccefd8', '#1a1a1a'];
const STROKES = ['transparent', '#1a1a1a', '#6b6b6b', '#cfcfca', '#d63a2f', '#e8790c', '#2e8b57', '#1f6fd1', '#5a2391', '#b5421a'];
const USER_COLORS = ['#b5421a', '#5a2391', '#1d3b8b', '#1f6b4a', '#8a1c4a', '#0f5e6e', '#7a4b1d', '#333333'];
const WIDTHS = [0, 1, 2, 3, 4, 6, 8, 12];
const ARROW_W = [1, 2, 3, 4, 6, 8];
const DEF = {
  sticky: { w: 220, h: 220, fill: '#fff4a3', font: 'Inter', size: 30, color: '#1a1a1a', align: 'center' },
  text: { w: null, font: 'Inter', size: 32, color: '#1a1a1a', align: 'left' },
  shape: { w: 280, h: 160, fill: '#ffffff', stroke: '#1a1a1a', strokeW: 2, round: true, font: 'Inter', size: 26, color: '#1a1a1a', align: 'center' },
  image: {},
  arrow: { line: 'curve', color: '#1a1a1a', width: 2, heads: 'end' },
};
const TEXTY = new Set(['sticky', 'text', 'shape']);
const canEdit = o => !!o && TEXTY.has(o.type);

// ───────── пользователи ─────────
const users = {
  artem: { name: 'Артём', gen: 'Артёма', color: '#b5421a' },
  rada: { name: 'Рада', gen: 'Рады', color: '#5a2391' },
};
for (const [k, c] of Object.entries(store.get('colors', {}))) if (users[k] && /^#[0-9a-f]{6}$/i.test(c)) users[k].color = c;
let me = null;
const other = () => (me === 'rada' ? 'artem' : 'rada');

// ───────── демо-данные ─────────
function seed() {
  const plans = [
    { id: 'hello', hello: true, title: 'Привет', author: null, w: AREA_W, h: AREA_H },
    { id: 'mountains', title: 'Съездить в горы', author: 'artem', w: AREA_W, h: AREA_H },
    { id: 'beach', title: 'Скушать таблетку и послушать музыку на пляже', author: 'rada', w: AREA_W, h: AREA_H },
    { id: 'coffee', title: 'Открыть кофейню', author: 'artem', w: AREA_W + STEP_X, h: AREA_H },
    { id: 'surf', title: 'Научиться сёрфить', author: 'rada', w: AREA_W, h: AREA_H },
    { id: 'aurora', title: 'Увидеть северное сияние', author: 'artem', w: AREA_W, h: AREA_H },
  ];
  const objects = {};
  let z = 1;
  const add = (plan, type, props) => {
    const o = { id: uid(), plan, type, z: z++ };
    if (TEXTY.has(type)) Object.assign(o, { bold: false, italic: false, underline: false, strike: false, html: '' });
    Object.assign(o, structuredClone(DEF[type]), props);
    objects[o.id] = o;
    return o.id;
  };
  const img = id => `https://picsum.photos/id/${id}/1200/800`;

  // горы
  const mImg = add('mountains', 'image', { x: 70, y: 70, w: 600, h: 400, src: img(1036) });
  const mA = add('mountains', 'sticky', { x: 740, y: 70, html: 'Домбай или Архыз?' });
  add('mountains', 'sticky', { x: 1000, y: 70, fill: '#ffc9d7', html: 'Август — меньше дождей' });
  add('mountains', 'sticky', { x: 1260, y: 70, fill: '#c7e3ff', html: 'Палатка, горелка, два спальника' });
  const mRoute = add('mountains', 'shape', { x: 740, y: 400, w: 740, h: 160, fill: '#f2f2ef', strokeW: 0, size: 28, html: '<b>Маршрут</b><br>Минводы → Кисловодск → Архыз → Домбай' });
  const mBudget = add('mountains', 'shape', { x: 740, y: 680, w: 340, h: 150, round: false, fill: 'transparent', strokeW: 3, size: 28, html: 'Бюджет<br><span style="color: rgb(181, 66, 26); font-weight: 700;">~80 000 ₽</span>' });
  const mWhen = add('mountains', 'shape', { x: 1140, y: 680, w: 340, h: 150, fill: '#1a1a1a', strokeW: 0, color: '#ffffff', size: 28, html: 'Когда?<br><b>Август 2027</b>' });
  add('mountains', 'text', { x: 70, y: 540, font: 'Caveat', size: 76, html: 'Что взять' });
  add('mountains', 'text', { x: 74, y: 646, size: 28, color: '#6b6b6b', html: 'термос, палки для треккинга,<br>пауэрбанк, аптечка, <b style="color: rgb(26, 26, 26);">дождевики</b>' });
  add('mountains', 'arrow', { from: { id: mImg, side: 'right' }, to: { id: mA, side: 'left' } });
  add('mountains', 'arrow', { from: { id: mA, side: 'bottom' }, to: { id: mRoute, side: 'top' } });
  add('mountains', 'arrow', { from: { id: mRoute, side: 'bottom' }, to: { id: mBudget, side: 'top' }, line: 'elbow' });
  add('mountains', 'arrow', { from: { id: mRoute, side: 'bottom' }, to: { id: mWhen, side: 'top' }, line: 'elbow' });

  // пляж
  add('beach', 'image', { x: 70, y: 70, w: 690, h: 460, src: img(100) });
  const b1 = add('beach', 'sticky', { x: 830, y: 70, fill: '#e6d3f8', html: 'Плейлист на закат — собрать вместе' });
  add('beach', 'sticky', { x: 1080, y: 70, fill: '#ccefd8', html: 'Плед, колонка, вода' });
  add('beach', 'sticky', { x: 1330, y: 70, html: 'Какой пляж? Где тихо вечером' });
  const bTake = add('beach', 'shape', { x: 830, y: 390, w: 720, h: 140, fill: '#c7e3ff', strokeW: 0, size: 30, html: 'Взять: <b>наушники</b>, <i>книжку</i>, <u>фотик</u>' });
  add('beach', 'text', { x: 70, y: 600, font: 'Unbounded', size: 64, html: 'Вечер. Закат.<br>Музыка.' });
  add('beach', 'arrow', { from: { id: b1, side: 'bottom' }, to: { id: bTake, side: 'top' } });

  // кофейня (уже расширена вправо — видно, как выглядит Expand)
  const steps = ['Идея', 'Локация', 'Ремонт', 'Открытие'].map((t, i) => add('coffee', 'shape', {
    x: 70 + i * 400, y: 80, w: 300, h: 130, size: 34, html: `<b>${t}</b>`,
    fill: i === 3 ? '#1a1a1a' : '#ffffff', color: i === 3 ? '#ffffff' : '#1a1a1a', strokeW: i === 3 ? 0 : 2,
  }));
  for (let i = 0; i < 3; i++) add('coffee', 'arrow', { from: { id: steps[i], side: 'right' }, to: { id: steps[i + 1], side: 'left' }, line: 'straight' });
  [['#fff4a3', 'Specialty-кофе и завтраки весь день'], ['#ffc9d7', 'Рядом с морем? Первая линия'], ['#c7e3ff', 'Сколько стоит ремонт — спросить знакомых'], ['#ccefd8', 'Придумать название!']]
    .forEach(([fill, html], i) => add('coffee', 'sticky', { x: 110 + i * 400, y: 290, fill, html }));
  add('coffee', 'text', { x: 70, y: 600, font: 'Lora', italic: true, size: 56, html: 'Открываем к лету 2028' });
  add('coffee', 'text', { x: 74, y: 700, w: 1400, size: 28, color: '#6b6b6b', html: 'Посчитать: аренда, ремонт, оборудование, <b style="color: rgb(26, 26, 26);">окупаемость</b>' });
  add('coffee', 'image', { x: 1700, y: 80, w: 630, h: 420, src: img(1060) });
  add('coffee', 'image', { x: 1700, y: 560, w: 420, h: 280, src: img(431) });

  // северное сияние (сёрф — пустой, чтобы было видно пустое состояние)
  add('aurora', 'image', { x: 70, y: 70, w: 720, h: 480, src: img(1022) });
  add('aurora', 'sticky', { x: 860, y: 70, fill: '#c7e3ff', html: 'Мурманск или Норвегия?' });
  add('aurora', 'sticky', { x: 1120, y: 70, fill: '#ccefd8', html: 'Январь — март' });

  return { plans, objects };
}

// ───────── состояние ─────────
let doc = seed();
const rects = {};
const areaEls = new Map(), objEls = new Map(), measured = new Map(), fitKeys = new Map(), preview = new Map();
let current = 'hello', tool = 'select', selection = new Set(), editingId = null, hoverId = null;
let drag = null, tempArrow = null, spaceDown = false, flight = 0, creatingPlan = false, clip = null, savedRange = null;
let popKind = null, popPlan = null, lastTap = { id: null, t: 0 }, fontsReady = false, selT = 0, nudgeT = 0, detectT = 0, wheelT = 0, toastT = 0;
let lastSticky = DEF.sticky.fill, lastArrow = { ...DEF.arrow }, edgeHover = null, edgeKey = '';
let listJust = null, suppressAuto = false;
const pointers = new Map();
const cam = { x: 0, y: 0, s: 0.5 };
const touchMode = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('phone');
document.body.classList.toggle('touch', touchMode);
const planById = id => doc.plans.find(p => p.id === id);
const selectedObjs = () => [...selection].map(id => doc.objects[id]).filter(Boolean);

// ───────── DOM ─────────
const loginEl = $('#login'), appEl = $('#app'), board = $('#board'), world = $('#world'), overlay = $('#overlay');
const plansEl = $('#plans'), ctx = $('#ctx'), pop = $('#pop'), modal = $('#modal'), toastEl = $('#toast'), fileInput = $('#file');
const ovDyn = document.createElement('div');
const ovCursor = document.createElement('div');
ovCursor.className = 'rcursor'; ovCursor.hidden = true;
ovCursor.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 3l7.2 17.5 2.4-7 7-2.4z" style="fill: var(--partner)" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="name"></span>';
overlay.append(ovDyn, ovCursor);

$('#sb-collapse').innerHTML = icon('panel');
$('#sb-close').innerHTML = icon('close');
$('#menu-btn').innerHTML = icon('menu');
const TOOLS = [['select', 'Выбор', 'V'], ['hand', 'Рука', 'H'], null, ['sticky', 'Стикер', 'N'], ['text', 'Текст', 'T'], ['shape', 'Прямоугольник', 'R'], ['arrow', 'Стрелка', 'A'], ['image', 'Картинка', 'I']];
$('#tools').innerHTML = TOOLS.map(t => (t ? `<button class="tool" data-tool="${t[0]}" data-tip="${t[1]} · ${t[2]}" aria-label="${t[1]}">${icon(t[0])}</button>` : '<span class="tb-sep"></span>')).join('');
$('#zoom').innerHTML = `<button class="zb" id="zoom-out" data-tip="Отдалить" aria-label="Отдалить">${icon('minus')}</button><button class="zv" id="zoom-val" data-tip="Масштаб 100%">50%</button><button class="zb" id="zoom-in" data-tip="Приблизить" aria-label="Приблизить">${icon('plus')}</button><button class="zb" id="zoom-fit" data-tip="Весь план · Shift+1" aria-label="Показать план целиком">${icon('fit')}</button>`;
$('#history').innerHTML = `<button class="zb" id="undo" data-tip="Отменить · ⌘Z" aria-label="Отменить">${icon('undo')}</button><button class="zb" id="redo" data-tip="Повторить · ⇧⌘Z" aria-label="Повторить">${icon('redo')}</button><button class="zb only-m" id="fit-m" aria-label="Показать план целиком">${icon('fit')}</button>`;

// ───────── раскладка областей: лентой слева направо, координаты объектов — относительно области ─────────
function layout() {
  let x = 0;
  for (const k in rects) delete rects[k];
  for (const p of doc.plans) { rects[p.id] = { x, y: 0, w: p.w, h: p.h }; x += p.w + GAP; }
}
function fitRect(id) { const r = rects[id]; return r ? { ...r } : { x: 0, y: 0, w: AREA_W, h: AREA_H }; }
// ближайший план к точке: всё, что кладёшь мимо плана (в «ничейное» место доски), попадает в ближайший
function nearestArea(w) {
  let best = null, bd = Infinity;
  for (const p of doc.plans) {
    const r = rects[p.id]; if (!r) continue;
    const d = Math.hypot(Math.max(r.x - w.x, 0, w.x - (r.x + r.w)), Math.max(r.y - w.y, 0, w.y - (r.y + r.h)));
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
// курсор у правого/нижнего края плана (чуть внутри или снаружи) → там появится кнопка «Расширить»
function detectEdge(p) {
  const w = s2w(p), inside = 40 / cam.s, outside = 72 / cam.s;
  for (const pl of doc.plans) {
    const r = rects[pl.id]; if (!r) continue;
    const ex = r.x + r.w, ey = r.y + r.h;
    const nearR = w.y >= r.y && w.y <= ey && w.x >= ex - inside && w.x <= ex + outside;
    const nearB = w.x >= r.x && w.x <= ex && w.y >= ey - inside && w.y <= ey + outside;
    if (nearR || nearB) return { plan: pl.id, x: nearR, y: nearB, px: w.x - r.x, py: w.y - r.y };
  }
  return null;
}
// граница плана видна только когда она важна
function updateBounds() {
  const show = new Set();
  if (drag && drag.moved !== false) {
    if (drag.kind === 'move') drag.items.forEach(it => show.add(it.o.plan));
    else if (drag.kind === 'resize') show.add(drag.o.plan);
    else if (drag.kind === 'create') show.add(drag.area.id);
    else if (drag.kind === 'connect' || drag.kind === 'endpoint') show.add(drag.plan);
  }
  if (me && (tool === 'sticky' || tool === 'text' || tool === 'shape' || tool === 'arrow')) show.add(current);
  if (edgeHover) show.add(edgeHover.plan);
  for (const [pid, el] of areaEls) {
    const r = rects[pid]; if (!r) continue;
    const ex = !!edgeHover && edgeHover.plan === pid && edgeHover.x, ey = !!edgeHover && edgeHover.plan === pid && edgeHover.y, m = 36 / cam.s;
    el.classList.toggle('show-bounds', show.has(pid));
    el.classList.toggle('edge-x', ex);
    el.classList.toggle('edge-y', ey);
    if (ex) el._ex.style.top = clamp(edgeHover.py, m, Math.max(m, r.h - m)) + 'px'; else if (!el._ex.classList.contains('pulse')) el._ex.style.top = '50%';
    if (ey) el._ey.style.left = clamp(edgeHover.px, m, Math.max(m, r.w - m)) + 'px'; else if (!el._ey.classList.contains('pulse')) el._ey.style.left = '50%';
  }
}

// ───────── камера ─────────
let boardRect = null;
function vp() { if (!boardRect) boardRect = board.getBoundingClientRect(); return boardRect; }
new ResizeObserver(() => { boardRect = null; if (me) applyCam(); }).observe(board);
function insets() { return isMobile() ? { t: 70, r: 12, b: 86, l: 12 } : { t: 40, r: 64, b: 92, l: 64 }; }
function camFor(R) {
  const v = vp(), n = insets();
  const aw = Math.max(60, v.width - n.l - n.r), ah = Math.max(60, v.height - n.t - n.b);
  const s = clamp(Math.min(aw / R.w, ah / R.h), MIN_S, 1.25);
  return { s, x: n.l + (aw - R.w * s) / 2 - R.x * s, y: n.t + (ah - R.h * s) / 2 - R.y * s };
}
function applyCam() {
  world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.s})`;
  board.style.setProperty('--s', cam.s);
  board.style.setProperty('--inv', 1 / cam.s);
  let g = 32 * cam.s; while (g < 14) g *= 4;
  board.style.backgroundSize = `${g}px ${g}px`;
  board.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
  $('#zoom-val').textContent = Math.round(cam.s * 100) + '%';
  renderOverlay(); positionCtx(); placePartnerCursor();
  if (!flight) scheduleDetect();
}
// плавный перелёт «отъехать → пролететь → приблизиться» (van Wijk & Nuij, как d3.interpolateZoom)
function zoomInterp(p0, p1) {
  const rho = Math.SQRT2, rho2 = 2, rho4 = 4;
  const [ux0, uy0, w0] = p0, [ux1, uy1, w1] = p1;
  const dx = ux1 - ux0, dy = uy1 - uy0, d2 = dx * dx + dy * dy;
  let i, S;
  if (d2 < 1e-12) {
    S = Math.log(w1 / w0) / rho;
    i = t => [ux0 + t * dx, uy0 + t * dy, w0 * Math.exp(rho * t * S)];
  } else {
    const d1 = Math.sqrt(d2);
    const b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1);
    const b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    S = (r1 - r0) / rho;
    i = t => { const s = t * S, c0 = Math.cosh(r0), u = w0 / (rho2 * d1) * (c0 * Math.tanh(rho * s + r0) - Math.sinh(r0)); return [ux0 + u * dx, uy0 + u * dy, w0 * c0 / Math.cosh(rho * s + r0)]; };
  }
  i.duration = Math.abs(S) * 1000;
  return i;
}
function flyTo(target, done, fixedDur) {
  cancelFlight();
  const v = vp();
  const toC = c => [(v.width / 2 - c.x) / c.s, (v.height / 2 - c.y) / c.s, v.width / c.s];
  const interp = zoomInterp(toC(cam), toC(target));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dur = reduce ? 0 : fixedDur || clamp(interp.duration * 0.85, 450, 1500);
  const t0 = performance.now();
  world.classList.add('moving');
  const step = now => {
    const t = dur ? Math.min(1, (now - t0) / dur) : 1;
    const [cx, cy, w] = interp(ease(t));
    cam.s = v.width / w; cam.x = v.width / 2 - cx * cam.s; cam.y = v.height / 2 - cy * cam.s;
    if (t < 1) { applyCam(); flight = requestAnimationFrame(step); }
    else { flight = 0; applyCam(); world.classList.remove('moving'); if (done) done(); }
  };
  flight = requestAnimationFrame(step);
}
function cancelFlight() { if (flight) { cancelAnimationFrame(flight); flight = 0; world.classList.remove('moving'); } }
function zoomAt(p, s, animate) {
  s = clamp(s, MIN_S, MAX_S);
  const w = s2w(p), t = { s, x: p.x - w.x * s, y: p.y - w.y * s };
  if (animate) flyTo(t, null, 260); else { cam.s = t.s; cam.x = t.x; cam.y = t.y; applyCam(); }
}
const zoomCenter = k => { const v = vp(); zoomAt({ x: v.width / 2, y: v.height / 2 }, cam.s * k, true); };
const zoomTo = s => { const v = vp(); zoomAt({ x: v.width / 2, y: v.height / 2 }, s, true); };
const fitCurrent = () => flyTo(camFor(fitRect(current)));
// какая область сейчас «под центром экрана» — она и подсвечивается в списке
function scheduleDetect() { clearTimeout(detectT); detectT = setTimeout(detectCurrent, 180); }
function detectCurrent() {
  if (!me || flight || drag) return;
  const v = vp(), cx = (v.width / 2 - cam.x) / cam.s;
  for (const p of doc.plans) { const r = rects[p.id]; if (cx >= r.x - GAP / 2 && cx <= r.x + r.w + GAP / 2) { if (p.id !== current) setCurrent(p.id, false); return; } }
}
function setCurrent(id, fly) {
  if (!planById(id)) id = 'hello';
  const changed = id !== current;
  current = id;
  for (const [pid, el] of areaEls) el.classList.toggle('current', pid === id);
  updateBounds();
  if (changed) { lightUpdateList(); renderTopbar(); const a = plansEl.querySelector('.plan.active'); if (a) a.scrollIntoView({ block: 'nearest' }); }
  if (fly) {
    if (editingId) stopEditing();
    // выделение не «уезжает» в другой план: иначе нажатие R напечатало бы букву в невидимый объект
    if (selection.size) { selection = new Set(); renderArrows(); renderCtx(); }
    hoverId = null; renderOverlay();
    flyTo(camFor(fitRect(id)));
  }
}
function onScreen(o) { const b = o && (o.type === 'arrow' ? arrowScreenBox(o) : screenBox(o)), v = vp(); return !!b && b.x + b.w > 0 && b.y + b.h > 0 && b.x < v.width && b.y < v.height; }

// ───────── координаты ─────────
function pt(e) { const v = vp(); return { x: e.clientX - v.left, y: e.clientY - v.top }; }
function s2w(p) { return { x: (p.x - cam.x) / cam.s, y: (p.y - cam.y) / cam.s }; }
function w2s(x, y) { return { x: x * cam.s + cam.x, y: y * cam.s + cam.y }; }
function areaAt(w) { for (const p of doc.plans) { const r = rects[p.id]; if (r && w.x >= r.x && w.x <= r.x + r.w && w.y >= r.y && w.y <= r.y + r.h) return p; } return null; }
function relTo(pid, w) { const r = rects[pid]; return { x: w.x - r.x, y: w.y - r.y }; }
function normRect(a, b) { return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }; }
function intersects(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
function union(a, b) { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; }
function box(o) {
  const pv = preview.get(o.id); if (pv) return pv;
  if (o.type === 'text') { const m = measured.get(o.id); return { x: o.x, y: o.y, w: o.w || (m && m.w) || 120, h: (m && m.h) || o.size * 1.4 }; }
  return { x: o.x, y: o.y, w: o.w, h: o.h };
}
function screenBox(o) { const r = rects[o.plan]; if (!r) return null; const b = box(o), p = w2s(r.x + b.x, r.y + b.y); return { x: p.x, y: p.y, w: b.w * cam.s, h: b.h * cam.s }; }
function arrowScreenBox(a) { const g = arrowGeom(a), r = rects[a.plan]; if (!g || !r) return null; return normRect(w2s(r.x + g.A.x, r.y + g.A.y), w2s(r.x + g.B.x, r.y + g.B.y)); }
function clampObj(o) {
  const p = planById(o.plan); if (!p || o.type === 'arrow') return { x: false, y: false };
  const b = box(o), mx = Math.max(0, p.w - b.w), my = Math.max(0, p.h - b.h);
  const hx = o.x >= mx - 0.5 && b.w < p.w, hy = o.y >= my - 0.5 && b.h < p.h;
  o.x = Math.round(clamp(o.x, 0, mx)); o.y = Math.round(clamp(o.y, 0, my));
  return { x: hx, y: hy };
}
function nextZ(plan) { let m = 0; for (const o of Object.values(doc.objects)) if (o.plan === plan) m = Math.max(m, o.z || 0); return m + 1; }
function minZ(plan) { let m = Infinity; for (const o of Object.values(doc.objects)) if (o.plan === plan) m = Math.min(m, o.z || 0); return m === Infinity ? 0 : m - 1; }

// ───────── отрисовка ─────────
function refresh() { layout(); renderAreas(); renderObjects(); measureAll(); renderArrows(); renderOverlay(); renderCtx(); }
function renderAll() { refresh(); renderList(); renderTopbar(); renderHello(); renderMe(); updateHistory(); }

function renderAreas() {
  const seen = new Set();
  for (const p of doc.plans) {
    seen.add(p.id);
    let el = areaEls.get(p.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'area'; el.dataset.area = p.id;
      el.innerHTML = `<div class="area-bounds"></div>
        ${p.hello ? '<div class="hello"></div>' : ''}
        <div class="area-empty"><span class="et"></span><small>Стикер — N, текст — T, прямоугольник — R, стрелка — A<br>или просто перетащи сюда фото. Править текст — двойной клик или Enter</small></div>
        <div class="area-objects"></div>
        <svg class="area-arrows"></svg>
        <button class="expand expand-x" data-expand="x" aria-label="Расширить вправо">${icon('right')}<span class="tip">Расширить — соседние планы подвинутся</span></button>
        <button class="expand expand-y" data-expand="y" aria-label="Расширить вниз">${icon('down')}<span class="tip">Расширить вниз</span></button>`;
      el._objs = el.querySelector('.area-objects');
      el._svg = el.querySelector('.area-arrows');
      el._ex = el.querySelector('.expand-x');
      el._ey = el.querySelector('.expand-y');
      el.style.transition = 'none';
      world.appendChild(el); areaEls.set(p.id, el);
      requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = ''; }));
    }
    const r = rects[p.id];
    el.style.transform = `translate(${r.x}px, ${r.y}px)`;
    el.style.width = r.w + 'px'; el.style.height = r.h + 'px';
    el.classList.toggle('current', p.id === current);
    const empty = el.querySelector('.area-empty');
    empty.hidden = !!p.hello || Object.values(doc.objects).some(o => o.plan === p.id);
    if (!empty.hidden) empty.querySelector('.et').textContent = `«${p.title}» — пока пусто`;
  }
  for (const [id, el] of areaEls) if (!seen.has(id)) { el.remove(); areaEls.delete(id); }
  updateBounds();
}
function renderHello() {
  const el = areaEls.get('hello'); if (!el || !me) return;
  const u = users[me], o = users[other()];
  const mine = doc.plans.filter(p => p.author === me).length, theirs = doc.plans.filter(p => p.author === other()).length;
  el.querySelector('.hello').innerHTML = `<h1>Привет, <span style="color:${u.color}">${esc(u.name)}</span></h1>
    <p>Выбирай авантюру в списке — камера сама до неё долетит. Или придумай новую.</p>
    <div class="stats"><span style="--c:${u.color}">${mine} от тебя</span><span style="--c:${o.color}">${theirs} от ${esc(o.gen)}</span></div>
    <p class="small">Это тоже доска: сюда можно клеить записки друг другу, фотки — что угодно.</p>`;
}

function makeObjEl(o) {
  const el = document.createElement('div');
  el.className = 'obj ' + o.type; el.dataset.id = o.id;
  if (o.type === 'image') {
    const img = new Image(); img.alt = ''; img.draggable = false; img.decoding = 'async';
    img.addEventListener('error', () => el.classList.add('broken'));
    img.addEventListener('load', () => el.classList.remove('broken'));
    el.appendChild(img);
  } else if (o.type === 'text') el.innerHTML = '<div class="content"></div>';
  else el.innerHTML = '<div class="fit"><div class="content"></div></div>';
  return el;
}
const borderW = o => (o.type === 'shape' && o.strokeW > 0 && o.stroke !== 'transparent' ? o.strokeW : 0);
function applyBase(o, c) {
  const deco = [o.underline && 'underline', o.strike && 'line-through'].filter(Boolean).join(' ');
  Object.assign(c.style, { fontFamily: fontOf(o.font).css, fontSize: o.size + 'px', color: o.color, textAlign: o.align, fontWeight: o.bold ? '700' : '400', fontStyle: o.italic ? 'italic' : 'normal', textDecorationLine: deco || 'none' });
  c.dataset.align = o.align;
}
function updateObjEl(o, el) {
  el.style.left = o.x + 'px'; el.style.top = o.y + 'px'; el.style.zIndex = o.z || 1;
  if (o.type === 'image') {
    el.style.width = o.w + 'px'; el.style.height = o.h + 'px';
    const img = el.firstElementChild; if (img.getAttribute('src') !== o.src) img.src = o.src;
    return;
  }
  const c = el.querySelector('.content');
  if (editingId !== o.id && c.dataset.html !== o.html) { c.innerHTML = o.html; c.dataset.html = o.html; }
  applyBase(o, c);
  if (o.type === 'text') { el.classList.toggle('fixed', !!o.w); el.style.width = o.w ? o.w + 'px' : ''; return; }
  el.style.width = o.w + 'px'; el.style.height = o.h + 'px';
  el.style.background = o.fill === 'transparent' ? 'transparent' : o.fill;
  if (o.type === 'shape') {
    const bw = borderW(o);
    el.style.border = bw ? `${bw}px solid ${o.stroke}` : '0';
    el.style.borderRadius = o.round ? Math.min(32, o.w / 2, o.h / 2) + 'px' : '0';
  }
}
function renderObjects() {
  const seen = new Set();
  for (const o of Object.values(doc.objects)) {
    if (o.type === 'arrow') continue;
    const area = areaEls.get(o.plan); if (!area) continue;
    seen.add(o.id);
    let el = objEls.get(o.id);
    if (!el) { el = makeObjEl(o); objEls.set(o.id, el); }
    if (el.parentNode !== area._objs) area._objs.appendChild(el);
    updateObjEl(o, el);
  }
  for (const [id, el] of objEls) if (!seen.has(id)) { el.remove(); objEls.delete(id); measured.delete(id); fitKeys.delete(id); }
}
// стикер и прямоугольник: длинный текст не вылезает — он ужимается, пока не влезет
function fitText(o, el) {
  const fit = el.querySelector('.fit'), c = el.querySelector('.content'); if (!fit || !c) return;
  const bw = borderW(o), pad = o.type === 'sticky' ? 20 : 16;
  const W = Math.max(10, o.w - 2 * bw - 2 * pad), H = Math.max(10, o.h - 2 * bw - 2 * pad);
  fit.style.transform = 'none';
  const fitsAt = (m, words) => { c.style.width = W / m + 'px'; return c.offsetHeight * m <= H && (!words || c.scrollWidth <= W / m + 1); };
  const search = words => { if (fitsAt(1, words)) return 1; let lo = 0.1, hi = 1; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (fitsAt(m, words)) lo = m; else hi = m; } return lo; };
  // сначала ужимаем так, чтобы слова не рвались; если слово гигантское (ссылка) — разрешаем перенос внутри слова
  c.style.overflowWrap = 'normal';
  let k = search(true);
  if (k < 0.3) { c.style.overflowWrap = 'anywhere'; k = search(false); }
  c.style.width = W / k + 'px';
  const h = c.offsetHeight;
  fit.style.left = pad + 'px';
  fit.style.top = pad + Math.max(0, (H - h * k) / 2) + 'px';
  fit.style.transform = k < 1 ? `scale(${k})` : 'none';
}
const fitKey = o => [o.html, o.w, o.h, o.size, o.font, o.bold, o.italic, o.strokeW, o.stroke, fontsReady].join('|');
function measureAll() {
  for (const o of Object.values(doc.objects)) {
    const el = objEls.get(o.id); if (!el) continue;
    if (o.type === 'text') measured.set(o.id, { w: el.offsetWidth, h: el.offsetHeight });
    else if (o.type === 'sticky' || o.type === 'shape') { const k = fitKey(o); if (fitKeys.get(o.id) !== k) { fitText(o, el); fitKeys.set(o.id, k); } }
  }
}

// ───────── стрелки ─────────
const SIDE = { top: [0.5, 0, 0, -1], right: [1, 0.5, 1, 0], bottom: [0.5, 1, 0, 1], left: [0, 0.5, -1, 0] };
function anchorPt(o, side) { const b = box(o), [fx, fy, nx, ny] = SIDE[side]; return { x: b.x + b.w * fx, y: b.y + b.h * fy, nx, ny }; }
function centerOf(o) { const b = box(o); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; }
function autoSide(o, p) { const b = box(o), c = centerOf(o), dx = (p.x - c.x) / Math.max(1, b.w), dy = (p.y - c.y) / Math.max(1, b.h); return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top'); }
function endObj(end) { const o = end && end.id ? doc.objects[end.id] : null; return o && o.type !== 'arrow' ? o : null; }
function refPt(end) { const o = endObj(end); return o ? centerOf(o) : end && end.x != null ? { x: end.x, y: end.y } : null; }
function resolveEnd(end, otherEnd) {
  const o = endObj(end);
  if (o) { const side = end.side && end.side !== 'auto' ? end.side : autoSide(o, refPt(otherEnd) || centerOf(o)); return anchorPt(o, side); }
  return end && end.x != null ? { x: end.x, y: end.y, nx: 0, ny: 0 } : null;
}
function simplify(pts) {
  const out = [];
  for (const p of pts) { const l = out[out.length - 1]; if (l && Math.abs(l.x - p.x) < 0.5 && Math.abs(l.y - p.y) < 0.5) continue; out.push({ x: p.x, y: p.y }); }
  for (let i = out.length - 2; i > 0; i--) { const a = out[i - 1], b = out[i], c = out[i + 1]; if ((Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5) || (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5)) out.splice(i, 1); }
  return out;
}
function elbowPts(A, B) {
  const st = 30, a1 = { x: A.x + A.nx * st, y: A.y + A.ny * st }, b1 = { x: B.x + B.nx * st, y: B.y + B.ny * st };
  const aH = A.nx !== 0, bH = B.nx !== 0;
  let mid;
  if (aH && bH) { const mx = (a1.x + b1.x) / 2; mid = [{ x: mx, y: a1.y }, { x: mx, y: b1.y }]; }
  else if (!aH && !bH) { const my = (a1.y + b1.y) / 2; mid = [{ x: a1.x, y: my }, { x: b1.x, y: my }]; }
  else if (aH) mid = [{ x: b1.x, y: a1.y }];
  else mid = [{ x: a1.x, y: b1.y }];
  return simplify([A, a1, ...mid, b1, B]);
}
function roundedPath(p, r) {
  let d = `M${rn(p[0].x)},${rn(p[0].y)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1], rr = Math.min(r, dist(a, b) / 2, dist(b, c) / 2);
    const u1 = unit(a.x - b.x, a.y - b.y), u2 = unit(c.x - b.x, c.y - b.y);
    d += ` L${rn(b.x + u1.x * rr)},${rn(b.y + u1.y * rr)} Q${rn(b.x)},${rn(b.y)} ${rn(b.x + u2.x * rr)},${rn(b.y + u2.y * rr)}`;
  }
  const z = p[p.length - 1];
  return d + ` L${rn(z.x)},${rn(z.y)}`;
}
function headPath(tip, dir, L) { const bx = tip.x - dir.x * L, by = tip.y - dir.y * L, px = -dir.y * L * 0.5, py = dir.x * L * 0.5; return `M${rn(tip.x)},${rn(tip.y)} L${rn(bx + px)},${rn(by + py)} L${rn(bx - px)},${rn(by - py)} Z`; }
function arrowGeom(a) {
  const A = resolveEnd(a.from, a.to), B = resolveEnd(a.to, a.from);
  if (!A || !B || dist(A, B) < 1) return null;
  for (const [P, Q] of [[A, B], [B, A]]) if (!P.nx && !P.ny) { const dx = Q.x - P.x, dy = Q.y - P.y; if (Math.abs(dx) >= Math.abs(dy)) P.nx = Math.sign(dx) || 1; else P.ny = Math.sign(dy) || 1; }
  const L = 10 + a.width * 2.4, hs = a.heads === 'both', he = a.heads !== 'none';
  let d, dS, dE;
  if (a.line === 'elbow') {
    const pts = elbowPts(A, B), n = pts.length;
    dE = unit(pts[n - 1].x - pts[n - 2].x, pts[n - 1].y - pts[n - 2].y);
    dS = unit(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (he) { const cut = Math.min(L * 0.8, dist(pts[n - 1], pts[n - 2]) - 1); pts[n - 1] = { x: pts[n - 1].x - dE.x * cut, y: pts[n - 1].y - dE.y * cut }; }
    if (hs) { const cut = Math.min(L * 0.8, dist(pts[0], pts[1]) - 1); pts[0] = { x: pts[0].x - dS.x * cut, y: pts[0].y - dS.y * cut }; }
    d = roundedPath(pts, 18);
  } else {
    let c1, c2;
    if (a.line === 'straight') { dE = unit(B.x - A.x, B.y - A.y); dS = { x: -dE.x, y: -dE.y }; }
    else {
      const k = clamp(dist(A, B) * 0.42, 30, 300);
      c1 = { x: A.x + A.nx * k, y: A.y + A.ny * k }; c2 = { x: B.x + B.nx * k, y: B.y + B.ny * k };
      dE = unit(B.x - c2.x, B.y - c2.y); dS = unit(A.x - c1.x, A.y - c1.y);
    }
    const A2 = hs ? { x: A.x - dS.x * L * 0.8, y: A.y - dS.y * L * 0.8 } : A;
    const B2 = he ? { x: B.x - dE.x * L * 0.8, y: B.y - dE.y * L * 0.8 } : B;
    d = c1 ? `M${rn(A2.x)},${rn(A2.y)} C${rn(c1.x)},${rn(c1.y)} ${rn(c2.x)},${rn(c2.y)} ${rn(B2.x)},${rn(B2.y)}` : `M${rn(A2.x)},${rn(A2.y)} L${rn(B2.x)},${rn(B2.y)}`;
  }
  const heads = [];
  if (he) heads.push(headPath(B, dE, L));
  if (hs) heads.push(headPath(A, dS, L));
  return { d, heads, A, B };
}
function arrowSvg(a) {
  const g = arrowGeom(a); if (!g) return '';
  const temp = a.id === '_tmp';
  let s = '<g>';
  if (selection.has(a.id)) s += `<path d="${g.d}" fill="none" style="stroke: var(--me)" stroke-opacity=".22" stroke-width="${a.width + 10}" stroke-linecap="round" stroke-linejoin="round"/>`;
  s += `<path d="${g.d}" fill="none" stroke="${a.color}" stroke-width="${a.width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  s += g.heads.map(h => `<path d="${h}" fill="${a.color}" stroke="${a.color}" stroke-width="${Math.max(1, a.width * 0.6)}" stroke-linejoin="round"/>`).join('');
  if (!temp) s += `<path class="arrow-hit" data-id="${a.id}" d="${g.d}" fill="none" stroke="transparent" stroke-width="${Math.max(20, a.width + 16)}"/>`;
  return s + '</g>';
}
function renderArrows() {
  const by = new Map();
  const list = Object.values(doc.objects).filter(o => o.type === 'arrow');
  if (tempArrow) list.push(tempArrow);
  for (const a of list) { if (!by.has(a.plan)) by.set(a.plan, []); by.get(a.plan).push(a); }
  for (const [pid, el] of areaEls) el._svg.innerHTML = (by.get(pid) || []).map(arrowSvg).join('');
}
function removeArrowsOf(id) { for (const o of Object.values(doc.objects)) if (o.type === 'arrow' && (o.from.id === id || o.to.id === id)) delete doc.objects[o.id]; }

// ───────── оверлей: выделение, ручки, точки для стрелок, Рада ─────────
function handlesHtml(o, b) {
  const hs = o.type === 'text' ? ['nw', 'ne', 'se', 'sw', 'e', 'w'] : o.type === 'shape' ? ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] : ['nw', 'ne', 'se', 'sw'];
  const P = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };
  return hs.map(h => `<div class="handle" data-h="${h}" style="left:${b.x + b.w * P[h][0]}px;top:${b.y + b.h * P[h][1]}px"></div>`).join('');
}
function dotsHtml(o, b, hot, target) {
  const off = target ? 0 : touchMode ? 30 : 18;
  const P = { top: [b.x + b.w / 2, b.y - off], right: [b.x + b.w + off, b.y + b.h / 2], bottom: [b.x + b.w / 2, b.y + b.h + off], left: [b.x - off, b.y + b.h / 2] };
  return Object.entries(P).map(([s, [x, y]]) => `<div class="cdot${hot === s ? ' hot' : ''}${target ? ' target' : ''}" data-dot="${s}" data-obj="${o.id}" style="left:${x}px;top:${y}px"></div>`).join('');
}
function renderOverlay() {
  if (!me) { ovDyn.innerHTML = ''; return; }
  let h = '';
  const ids = [...selection];
  const moving = drag && drag.kind === 'move' && drag.moved;
  for (const id of ids) {
    const o = doc.objects[id]; if (!o) continue;
    if (o.type === 'arrow') {
      if (ids.length !== 1 || moving) continue;
      const g = arrowGeom(o), r = rects[o.plan]; if (!g || !r) continue;
      for (const [k, P] of [['from', g.A], ['to', g.B]]) { const s = w2s(r.x + P.x, r.y + P.y); h += `<div class="ahandle" data-end="${k}" data-arrow="${o.id}" style="left:${s.x}px;top:${s.y}px"></div>`; }
      continue;
    }
    const b = screenBox(o); if (!b) continue;
    h += `<div class="sel" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"></div>`;
    // на телефоне у мелкого (на экране) объекта ручки не показываем — сначала приблизь
    if (ids.length === 1 && !editingId && !moving && (!touchMode || Math.max(b.w, b.h) > 56)) h += handlesHtml(o, b);
  }
  let dotObj = null, hot = null, target = false;
  if (drag && (drag.kind === 'connect' || drag.kind === 'endpoint')) { if (drag.moved && drag.hover) { dotObj = doc.objects[drag.hover.id]; hot = drag.hover.side; target = true; } }
  else if (!drag && !editingId && (tool === 'select' || tool === 'arrow')) {
    const single = ids.length === 1 ? doc.objects[ids[0]] : null;
    dotObj = doc.objects[hoverId] || (tool === 'select' && single && single.type !== 'arrow' ? single : null);
  }
  if (dotObj && dotObj.type !== 'arrow') { const b = screenBox(dotObj), minSide = touchMode ? 90 : 24; if (b && (target || Math.max(b.w, b.h) > minSide)) h += dotsHtml(dotObj, b, hot, target); }
  if (partner.sel && doc.objects[partner.sel]) { const b = screenBox(doc.objects[partner.sel]); if (b) h += `<div class="sel remote" style="left:${b.x - 3}px;top:${b.y - 3}px;width:${b.w + 6}px;height:${b.h + 6}px"><span class="tag">${esc(users[other()].name)}</span></div>`; }
  if (drag && drag.kind === 'marquee' && drag.cur) { const R = normRect(drag.start, drag.cur); h += `<div class="marquee" style="left:${R.x}px;top:${R.y}px;width:${R.w}px;height:${R.h}px"></div>`; }
  if (drag && drag.kind === 'create' && drag.tool === 'shape' && drag.moved) { const R = normRect(drag.start, drag.cur); h += `<div class="draft" style="left:${R.x}px;top:${R.y}px;width:${R.w}px;height:${R.h}px"></div>`; }
  ovDyn.innerHTML = h;
}

// ───────── контекстная панель ─────────
function styleState(o) {
  if (o && editingId === o.id) {
    const r = rangeIn(contentOf(o.id));
    if (r && !r.collapsed) {
      let n = r.startContainer; if (n.nodeType === 3) n = n.parentElement;
      const cs = getComputedStyle(n), fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      const q = c => { try { return document.queryCommandState(c); } catch { return false; } };
      return { bold: q('bold'), italic: q('italic'), underline: q('underline'), strike: q('strikeThrough'), font: (FONTS.find(f => f.id === fam) || fontOf(o.font)).id, size: Math.round(parseFloat(cs.fontSize)), color: toHex(cs.color), align: o.align };
    }
  }
  return { bold: o.bold, italic: o.italic, underline: o.underline, strike: o.strike, font: o.font, size: o.size, color: o.color, align: o.align };
}
const cbtn = (act, ic, tip, on) => `<button class="cbtn${on ? ' on' : ''}" data-act="${act}" data-tip="${tip}" aria-label="${tip}">${icon(ic)}</button>`;
function textBtns(o) {
  const st = styleState(o), f = fontOf(st.font);
  const al = st.align === 'center' ? 'alignC' : st.align === 'right' ? 'alignR' : 'alignL';
  return `<button class="cbtn font-btn" data-pop="font" data-tip="Шрифт"><span style="font-family:${f.css}">${f.label}</span>${icon('chev', 'sm')}</button>
    <button class="cbtn size-btn" data-pop="size" data-tip="Размер">${st.size}${icon('chev', 'sm')}</button>
    <button class="cbtn${st.bold ? ' on' : ''}" data-act="bold" data-tip="Жирный · ⌘B"><b>B</b></button>
    <button class="cbtn${st.italic ? ' on' : ''}" data-act="italic" data-tip="Курсив · ⌘I"><i class="serif">I</i></button>
    <button class="cbtn${st.underline ? ' on' : ''}" data-act="underline" data-tip="Подчёркнутый · ⌘U"><u>U</u></button>
    <button class="cbtn${st.strike ? ' on' : ''}" data-act="strike" data-tip="Зачёркнутый"><s>S</s></button>
    <button class="cbtn" data-pop="color" data-tip="Цвет текста"><span class="tcolor">A<i style="--c:${st.color}"></i></span></button>
    <button class="cbtn" data-pop="align" data-tip="Выравнивание">${icon(al)}</button>`;
}
const fillBtn = o => `<button class="cbtn" data-pop="fill" data-tip="${o.type === 'sticky' ? 'Цвет стикера' : 'Фон'}"><span class="swatch${o.fill === 'transparent' ? ' none' : ''}" style="--c:${o.fill}"></span></button>`;
const strokeBtn = o => `<button class="cbtn" data-pop="stroke" data-tip="Рамка: цвет и толщина"><span class="swatch ${borderW(o) ? 'ring' : 'none'}" style="--c:${o.stroke}"></span></button>`;
const moreBtn = () => `<button class="cbtn" data-pop="more" data-tip="Ещё" aria-label="Ещё">${icon('more')}</button>`;
function arrowBtns(a) {
  const li = { straight: 'lineStraight', elbow: 'lineElbow', curve: 'lineCurve' }[a.line];
  const hi = { none: 'headNone', end: 'headEnd', both: 'headBoth' }[a.heads];
  return `<button class="cbtn" data-pop="line" data-tip="Тип линии">${icon(li)}${icon('chev', 'sm')}</button>
    <button class="cbtn" data-pop="acolor" data-tip="Цвет"><span class="swatch" style="--c:${a.color}"></span></button>
    <button class="cbtn size-btn" data-pop="awidth" data-tip="Толщина">${a.width} px</button>
    <button class="cbtn" data-pop="heads" data-tip="Наконечники">${icon(hi)}${icon('chev', 'sm')}</button>`;
}
function renderCtx() {
  const objs = selectedObjs();
  if (!me || !objs.length || (drag && ['move', 'resize', 'connect', 'endpoint', 'marquee', 'pinch'].includes(drag.kind) && drag.moved !== false)) { ctx.hidden = true; return; }
  const S = '<span class="sep"></span>';
  let h;
  if (objs.length === 1) {
    const o = objs[0];
    if (o.type === 'sticky') h = fillBtn(o) + S + textBtns(o) + S + moreBtn();
    else if (o.type === 'text') h = textBtns(o) + S + moreBtn();
    else if (o.type === 'shape') h = cbtn('round', 'corner', 'Скруглённые углы', o.round) + fillBtn(o) + strokeBtn(o) + S + textBtns(o) + S + moreBtn();
    else if (o.type === 'image') h = cbtn('dup', 'copy', 'Дублировать · ⌘D') + cbtn('front', 'front', 'На передний план') + cbtn('back', 'back', 'На задний план') + S + cbtn('delete', 'trash', 'Удалить');
    else h = arrowBtns(o) + S + cbtn('delete', 'trash', 'Удалить');
  } else {
    const texty = objs.filter(canEdit);
    h = `<span class="cnt">${objs.length} ${plural(objs.length, ['объект', 'объекта', 'объектов'])}</span>` + S + (texty.length ? textBtns(texty[0]) + S : '') + cbtn('dup', 'copy', 'Дублировать · ⌘D') + cbtn('delete', 'trash', 'Удалить');
  }
  ctx.innerHTML = h; ctx.hidden = false;
  positionCtx();
}
function selBBox() { let R = null; for (const o of selectedObjs()) { const b = o.type === 'arrow' ? arrowScreenBox(o) : screenBox(o); if (b) R = R ? union(R, b) : { ...b }; } return R; }
function positionCtx() {
  if (ctx.hidden) return;
  if (isMobile()) { ctx.style.left = ''; ctx.style.top = ''; return; }
  const bb = selBBox(); if (!bb) { ctx.hidden = true; return; }
  const v = vp(), cw = ctx.offsetWidth, ch = ctx.offsetHeight;
  const x = clamp(bb.x + bb.w / 2 - cw / 2, 8, Math.max(8, v.width - cw - 8));
  let y = bb.y - ch - 16;
  if (y < 8) y = bb.y + bb.h + 16;
  y = clamp(y, 8, Math.max(8, v.height - ch - 80));
  ctx.style.left = x + 'px'; ctx.style.top = y + 'px';
}

// ───────── всплывающие меню ─────────
function swatches(list, cur, prop) {
  return `<div class="sw-row">${list.map(c => `<button class="sw${c === 'transparent' ? ' none' : ''}${sameColor(c, cur) ? ' on' : ''}" style="--c:${c}" data-set="${prop}" data-v="${c}" title="${c === 'transparent' ? 'Без цвета' : c}"></button>`).join('')}<label class="sw custom" title="Свой цвет"><input type="color" data-prop="${prop}" value="${toHex(cur)}"></label></div>`;
}
function popHtml(kind) {
  const o = selectedObjs()[0];
  switch (kind) {
    case 'font': { const st = styleState(o); return FONTS.map(f => `<button class="item${st.font === f.id ? ' on' : ''}" data-set="font" data-v="${f.id}" style="font-family:${f.css}">${f.label}</button>`).join(''); }
    case 'size': { const st = styleState(o); return `<div class="sizes">${SIZES.map(s => `<button class="chipbtn${st.size === s ? ' on' : ''}" data-set="size" data-v="${s}">${s}</button>`).join('')}</div><label class="num">Свой размер <input type="number" min="6" max="400" value="${st.size}" data-prop="size"></label>`; }
    case 'color': return swatches(INK, styleState(o).color, 'color');
    case 'fill': return swatches(o.type === 'sticky' ? STICKY : FILLS, o.fill, 'fill');
    case 'stroke': return `<div class="label">Цвет рамки</div>${swatches(STROKES, borderW(o) ? o.stroke : 'transparent', 'stroke')}<div class="label" style="margin-top:8px">Толщина</div><div class="sizes">${WIDTHS.map(w => `<button class="chipbtn${o.strokeW === w ? ' on' : ''}" data-set="strokeW" data-v="${w}">${w}</button>`).join('')}</div>`;
    case 'align': { const a = styleState(o).align; return `<div class="row">${[['left', 'alignL', 'Влево'], ['center', 'alignC', 'По центру'], ['right', 'alignR', 'Вправо']].map(([v, ic, t]) => `<button class="ibtn${a === v ? ' on' : ''}" data-set="align" data-v="${v}" title="${t}">${icon(ic)}</button>`).join('')}</div>`; }
    case 'more': return `<button class="item" data-act="dup">${icon('copy')}Дублировать</button><button class="item" data-act="front">${icon('front')}На передний план</button><button class="item" data-act="back">${icon('back')}На задний план</button><div class="divider"></div><button class="item danger" data-act="delete">${icon('trash')}Удалить</button>`;
    case 'line': return `<div class="row">${[['curve', 'lineCurve', 'Плавная'], ['straight', 'lineStraight', 'Прямая'], ['elbow', 'lineElbow', 'Ломаная']].map(([v, ic, t]) => `<button class="ibtn${o.line === v ? ' on' : ''}" data-set="line" data-v="${v}" title="${t}">${icon(ic)}</button>`).join('')}</div>`;
    case 'heads': return `<div class="row">${[['none', 'headNone', 'Без наконечника'], ['end', 'headEnd', 'В конце'], ['both', 'headBoth', 'С двух сторон']].map(([v, ic, t]) => `<button class="ibtn${o.heads === v ? ' on' : ''}" data-set="heads" data-v="${v}" title="${t}">${icon(ic)}</button>`).join('')}</div>`;
    case 'awidth': return `<div class="sizes">${ARROW_W.map(w => `<button class="chipbtn${o.width === w ? ' on' : ''}" data-set="awidth" data-v="${w}">${w}</button>`).join('')}</div>`;
    case 'acolor': return swatches(INK.filter(c => c !== '#ffffff'), o.color, 'acolor');
    case 'profile': {
      const u = users[me], ou = users[other()];
      return `<div class="label">Мой цвет</div><div class="sw-row">${USER_COLORS.map(c => { const taken = sameColor(c, ou.color); return `<button class="sw${sameColor(c, u.color) ? ' on' : ''}" style="--c:${c}" data-set="mycolor" data-v="${c}"${taken ? ` disabled title="Этот цвет у ${esc(ou.gen)}"` : ''}></button>`; }).join('')}<label class="sw custom" title="Свой цвет"><input type="color" data-prop="mycolor" value="${toHex(u.color)}"></label></div>
        <div class="note" id="color-note"></div><div class="divider"></div>
        <button class="item" data-act="switch-user">${icon('logout')}Сменить пользователя</button>`;
    }
    case 'plan': {
      const p = planById(popPlan); if (!p) return '';
      const mine = p.author === me;
      return `<button class="item" data-act="rename-plan">${icon('pencil')}Переименовать</button><button class="item danger" data-act="delete-plan"${mine ? '' : ' disabled'}>${icon('trash')}Удалить</button>${mine ? '' : `<div class="note">Удалить может только автор — ${esc(users[p.author].name)}</div>`}`;
    }
  }
  return '';
}
const SHEET_KINDS = new Set(['font', 'size', 'color', 'fill', 'stroke', 'align', 'more', 'line', 'heads', 'awidth', 'acolor']);
function openPop(kind, anchor) {
  if (popKind === kind) { closePop(); return; }
  saveRange();
  popKind = kind;
  pop.innerHTML = popHtml(kind);
  pop.hidden = false; pop.classList.remove('sheet'); pop.style.left = '0px'; pop.style.top = '0px';
  if (isMobile() && SHEET_KINDS.has(kind)) { pop.classList.add('sheet'); return; }
  const a = anchor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
  const x = clamp(a.left + a.width / 2 - pw / 2, 8, innerWidth - pw - 8);
  let y = a.bottom + 8; if (y + ph > innerHeight - 8) y = a.top - ph - 8;
  pop.style.left = x + 'px'; pop.style.top = Math.max(8, y) + 'px';
}
function closePop() { if (pop.hidden) return; pop.hidden = true; popKind = null; }
function refreshPop() { if (!pop.hidden && popKind) pop.innerHTML = popHtml(popKind); }

// ───────── форматирование текста: выделен кусок → меняется кусок, иначе → весь текст объекта ─────────
const FLAGS = ['bold', 'italic', 'underline', 'strike'];
const TAGS = { bold: ['B', 'STRONG'], italic: ['I', 'EM'], underline: ['U'], strike: ['S', 'STRIKE', 'DEL'] };
const CSSP = { bold: 'font-weight', italic: 'font-style', color: 'color', font: 'font-family', size: 'font-size', align: 'text-align' };
function unwrap(el) { el.replaceWith(...el.childNodes); }
function stripProps(root, prop) {
  root.querySelectorAll('*').forEach(el => {
    if (prop === 'underline' || prop === 'strike') {
      const kill = prop === 'underline' ? 'underline' : 'line-through';
      for (const k of ['text-decoration', 'text-decoration-line']) {
        const v = el.style.getPropertyValue(k);
        if (v && v.includes(kill)) { const rest = v.split(/\s+/).filter(t => t !== kill && t !== 'none' && t !== 'solid'); el.style.removeProperty(k); if (rest.length && k === 'text-decoration-line') el.style.setProperty(k, rest.join(' ')); }
      }
    } else if (CSSP[prop]) el.style.removeProperty(CSSP[prop]);
    if (el.tagName === 'FONT') { if (prop === 'color') el.removeAttribute('color'); if (prop === 'font') el.removeAttribute('face'); if (prop === 'size') el.removeAttribute('size'); }
    if (el.getAttribute('style') === '') el.removeAttribute('style');
  });
  for (const t of TAGS[prop] || []) root.querySelectorAll(t).forEach(unwrap);
  root.querySelectorAll('span, font').forEach(el => { if (!el.attributes.length) unwrap(el); });
}
function stripHtml(html, prop) { const t = document.createElement('div'); t.innerHTML = html; stripProps(t, prop); return t.innerHTML; }
function scaleFontSizes(html, k) { const t = document.createElement('div'); t.innerHTML = html; t.querySelectorAll('[style]').forEach(el => { const fs = el.style.fontSize; if (/px$/.test(fs)) el.style.fontSize = Math.round(parseFloat(fs) * k) + 'px'; }); return t.innerHTML; }
function contentOf(id) { const el = objEls.get(id); return el ? el.querySelector('.content') : null; }
function rangeIn(c) { const s = getSelection(); if (!c || !s.rangeCount) return null; const r = s.getRangeAt(0); return c.contains(r.commonAncestorContainer) ? r : null; }
function saveRange() { savedRange = null; if (!editingId) return; const r = rangeIn(contentOf(editingId)); if (r) savedRange = r.cloneRange(); }
function restoreRange() {
  if (!editingId) return;
  const c = contentOf(editingId); if (!c) return;
  if (document.activeElement !== c) c.focus({ preventScroll: true });
  if (savedRange && c.contains(savedRange.commonAncestorContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); }
}
function exec(cmd, val) { try { document.execCommand(cmd, false, val); } catch { /* ignore */ } }
function rangeFontSize(px) {
  exec('styleWithCSS', false); exec('fontSize', '7'); exec('styleWithCSS', true);
  const c = contentOf(editingId), made = [];
  c.querySelectorAll('font[size="7"]').forEach(f => { const s = document.createElement('span'); s.style.fontSize = px + 'px'; s.append(...f.childNodes); f.replaceWith(s); made.push(s); });
  c.querySelectorAll('span').forEach(s => { if (/xxx-large/.test(s.style.fontSize)) { s.style.fontSize = px + 'px'; made.push(s); } });
  made.forEach(s => s.querySelectorAll('[style]').forEach(n => { n.style.removeProperty('font-size'); if (n.getAttribute('style') === '') n.removeAttribute('style'); }));
  if (made.length) { const r = document.createRange(); r.setStartBefore(made[0]); r.setEndAfter(made[made.length - 1]); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
}
function applyToRange(prop, value) {
  exec('styleWithCSS', true);
  if (prop === 'bold') exec('bold');
  else if (prop === 'italic') exec('italic');
  else if (prop === 'underline') exec('underline');
  else if (prop === 'strike') exec('strikeThrough');
  else if (prop === 'color') exec('foreColor', value);
  else if (prop === 'font') exec('fontName', value);
  else if (prop === 'size') rangeFontSize(value);
}
function applyStyle(prop, value) {
  if (editingId) {
    restoreRange();
    const r = rangeIn(contentOf(editingId));
    if (r && !r.collapsed && prop !== 'align') { applyToRange(prop, value); afterEdit(); saveRange(); renderCtx(); refreshPop(); return; }
  }
  const objs = selectedObjs().filter(canEdit); if (!objs.length) return;
  const target = FLAGS.includes(prop) ? !objs.every(o => o[prop]) : value;
  for (const o of objs) {
    o[prop] = target;
    const live = editingId === o.id ? contentOf(o.id) : null;
    if (live) { stripProps(live, prop); o.html = live.innerHTML; live.dataset.html = o.html; applyBase(o, live); }
    else o.html = stripHtml(o.html, prop);
  }
  if (editingId) afterEdit(); else { commit(); refresh(); }
  renderCtx(); refreshPop();
}
function setProp(k, v, live) {
  if (k === 'font' || k === 'size' || k === 'color' || k === 'align') { applyStyle(k, k === 'size' ? clamp(Math.round(+v) || 12, 6, 400) : v); return; }
  if (k === 'mycolor') { setMyColor(v, live); return; }
  for (const o of selectedObjs()) {
    if (k === 'fill' && (o.type === 'sticky' || o.type === 'shape')) {
      const wasDark = isDark(o.fill); o.fill = v;
      if (o.type === 'sticky') lastSticky = v;
      if (isDark(v) && !wasDark && sameColor(o.color, '#1a1a1a')) o.color = '#ffffff';
      if (!isDark(v) && wasDark && sameColor(o.color, '#ffffff')) o.color = '#1a1a1a';
    }
    if (k === 'stroke' && o.type === 'shape') { o.stroke = v; if (v !== 'transparent' && !o.strokeW) o.strokeW = 2; }
    if (k === 'strokeW' && o.type === 'shape') { o.strokeW = +v; if (+v && o.stroke === 'transparent') o.stroke = '#1a1a1a'; }
    if (o.type === 'arrow' && ['line', 'heads', 'acolor', 'awidth'].includes(k)) { const p = { acolor: 'color', awidth: 'width' }[k] || k; o[p] = p === 'width' ? +v : v; lastArrow[p] = o[p]; }
  }
  if (!live) commit();
  refresh();
}

// ───────── редактирование текста ─────────
function caretAt(x, y) {
  if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
  const p = document.caretPositionFromPoint && document.caretPositionFromPoint(x, y);
  if (!p) return null;
  const r = document.createRange(); r.setStart(p.offsetNode, p.offset); r.collapse(true); return r;
}
function startEditing(id, at) {
  const o = doc.objects[id]; if (!canEdit(o)) return;
  if (editingId && editingId !== id) stopEditing();
  const el = objEls.get(id), c = contentOf(id); if (!el || !c) return;
  editingId = id; selection = new Set([id]); hoverId = null; closePop();
  el.classList.add('editing');
  c.contentEditable = 'true'; c.spellcheck = false; c.dataset.ph = o.type === 'sticky' ? 'Пиши…' : 'Текст';
  c.focus({ preventScroll: true });
  let r = null;
  if (at) { const cr = caretAt(at.x, at.y); if (cr && c.contains(cr.startContainer)) r = cr; }
  if (!r) { r = document.createRange(); r.selectNodeContents(c); r.collapse(false); }
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  exec('styleWithCSS', true);
  renderArrows(); renderOverlay(); renderCtx();
}
function afterEdit() {
  const o = doc.objects[editingId], c = contentOf(editingId); if (!o || !c) return;
  o.html = c.innerHTML; c.dataset.html = o.html;
  const el = objEls.get(o.id);
  if (o.type === 'text') measured.set(o.id, { w: el.offsetWidth, h: el.offsetHeight });
  else { fitText(o, el); fitKeys.set(o.id, fitKey(o)); }
  renderArrows(); renderOverlay(); positionCtx();
}
function stopEditing() {
  const id = editingId; if (!id) return;
  editingId = null; listJust = null; closePop();
  const el = objEls.get(id), c = contentOf(id), o = doc.objects[id];
  if (c) {
    if (o) { o.html = c.textContent.trim() ? c.innerHTML.trim() : ''; c.innerHTML = o.html; c.dataset.html = o.html; }
    c.contentEditable = 'false'; c.blur();
  }
  if (el) el.classList.remove('editing');
  const s = getSelection(); if (s.rangeCount && c && c.contains(s.anchorNode)) s.removeAllRanges();
  if (o && o.type === 'text' && !(c && c.textContent.trim())) { delete doc.objects[id]; removeArrowsOf(id); selection.delete(id); }
  else if (o) clampObj(o);
  commit(); refresh();
}
world.addEventListener('input', e => {
  if (!editingId || !e.target.closest('.obj.editing')) return;
  if (suppressAuto) { suppressAuto = false; afterEdit(); return; }
  const converted = e.inputType === 'insertText' && /[  ]$/.test(e.data || '') && autoList();
  if (!converted) listJust = null;
  afterEdit();
});

// ───────── списки: «- » или «* » в начале строки → маркированный пункт (как в Notion / Google Docs) ─────────
const caretEl = () => { const s = getSelection(); if (!s.rangeCount || !s.anchorNode) return null; return s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement; };
function caretLi() { const c = contentOf(editingId), n = caretEl(), li = n && n.closest('li'); return li && c && c.contains(li) ? li : null; }
function autoList() {
  const c = contentOf(editingId), s = getSelection();
  if (!c || !s.rangeCount || !s.isCollapsed) return false;
  const r = s.getRangeAt(0), n = caretEl();
  if (!n || !c.contains(r.startContainer) || caretLi()) return false;
  let block = n; while (block !== c && !/^(DIV|P)$/.test(block.tagName)) block = block.parentElement;
  const pre = document.createRange(); pre.setStart(block, 0); pre.setEnd(r.startContainer, r.startOffset);
  const tmp = document.createElement('div'); tmp.appendChild(pre.cloneContents());
  let line = '';  // текст текущей строки до курсора (строки разделяют <br> и блоки)
  (function walk(node) { for (const ch of node.childNodes) { if (ch.nodeName === 'BR') line = ''; else if (ch.nodeType === 3) line += ch.data; else { if (/^(DIV|P)$/.test(ch.nodeName)) line = ''; walk(ch); } } })(tmp);
  if (!/^[-*][  ]$/.test(line)) return false;
  s.modify('extend', 'backward', 'character'); s.modify('extend', 'backward', 'character');
  exec('delete');
  exec('insertUnorderedList');
  listJust = caretLi();
  return !!listJust;
}
// Enter на пустом пункте — выйти из списка; Backspace в начале пункта — снять маркер
// (а сразу после автозамены — вернуть «- »); Tab / Shift+Tab — уровень вложенности
function listKeys(e) {
  const li = caretLi(), s = getSelection();
  if (e.key === 'Tab') { e.preventDefault(); if (li) { exec(e.shiftKey ? 'outdent' : 'indent'); listJust = null; afterEdit(); } return; }
  if (!li || !s.isCollapsed) return;
  if (e.key === 'Enter') {
    if (e.shiftKey || li.textContent !== '' || li.querySelector('ul, ol')) return;
    e.preventDefault(); liftItem(li); listJust = null; afterEdit(); return;
  }
  if (e.key === 'Backspace') {
    const pre = document.createRange(); pre.setStart(li, 0); pre.setEnd(s.anchorNode, s.anchorOffset);
    if (pre.toString() !== '') return;
    e.preventDefault();
    const undoAuto = listJust === li && li.textContent === '';
    liftItem(li);
    if (undoAuto) { suppressAuto = true; exec('insertText', '- '); }
    listJust = null; afterEdit();
  }
}
function liftItem(li) {
  const depth = el => { let d = 0; for (let n = el; n; n = n.parentElement) if (n.tagName === 'LI') d++; return d; };
  const d0 = depth(li);
  exec('outdent');
  const now = caretLi();
  if (now && depth(now) >= d0) exec('insertUnorderedList');  // запасной путь, если outdent не вынул пункт
}
document.addEventListener('selectionchange', () => { if (editingId && !ctx.hidden) { cancelAnimationFrame(selT); selT = requestAnimationFrame(renderCtx); } });

// ───────── действия с объектами ─────────
function setSelection(ids) { selection = new Set(ids); renderArrows(); renderOverlay(); renderCtx(); }
function toggleSel(id) { if (selection.has(id)) selection.delete(id); else selection.add(id); renderArrows(); renderOverlay(); renderCtx(); }
function deleteSelection() {
  if (!selection.size) return;
  if (editingId) { editingId = null; }
  for (const id of selection) { delete doc.objects[id]; removeArrowsOf(id); }
  selection = new Set(); commit(); refresh();
}
function cloneObjs(objs, plan, dx, dy) {
  const map = {}, out = [];
  for (const o of objs) if (o.type !== 'arrow') { const n = structuredClone(o); n.id = uid(); n.plan = plan; n.x += dx; n.y += dy; n.z = nextZ(plan) + out.length; map[o.id] = n.id; out.push(n); }
  for (const o of objs) if (o.type === 'arrow') {
    const fix = e => (e.id ? (map[e.id] ? { ...e, id: map[e.id] } : null) : { x: e.x + dx, y: e.y + dy });
    const n = structuredClone(o); n.id = uid(); n.plan = plan; n.from = fix(o.from); n.to = fix(o.to);
    if (n.from && n.to) out.push(n);
  }
  return out;
}
function placeCopies(copies) {
  for (const n of copies) { doc.objects[n.id] = n; }
  refresh();
  for (const n of copies) if (n.type !== 'arrow') { clampObj(n); placeObj(n); }
  selection = new Set(copies.map(n => n.id)); commit(); refresh();
}
function duplicate() {
  const objs = selectedObjs(); if (!objs.length) return;
  const plan = objs[0].plan;
  placeCopies(cloneObjs(objs.filter(o => o.plan === plan), plan, 32, 32));
}
function copySel() { const objs = selectedObjs(); if (objs.length) { clip = structuredClone(objs); toast(`Скопировано: ${objs.length} ${plural(objs.length, ['объект', 'объекта', 'объектов'])}`); } }
function pasteClip() {
  if (!clip || !clip.length) return;
  const plan = planById(current); if (!plan) return;
  const solid = clip.filter(o => o.type !== 'arrow'); if (!solid.length) return;
  let R = null; for (const o of solid) { const b = box(o); R = R ? union(R, b) : { ...b }; }
  const v = vp(), c = relTo(plan.id, s2w({ x: v.width / 2, y: v.height / 2 }));
  const tx = clamp(c.x, 0, plan.w), ty = clamp(c.y, 0, plan.h);
  placeCopies(cloneObjs(clip, plan.id, Math.round(tx - (R.x + R.w / 2)), Math.round(ty - (R.y + R.h / 2))));
}
function placeObj(o) { const el = objEls.get(o.id); if (el) { el.style.left = o.x + 'px'; el.style.top = o.y + 'px'; } }
function nudge(key, step) {
  const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0, dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
  for (const o of selectedObjs()) { if (o.type === 'arrow') continue; o.x += dx; o.y += dy; clampObj(o); placeObj(o); }
  renderArrows(); renderOverlay(); positionCtx();
  clearTimeout(nudgeT); nudgeT = setTimeout(commit, 400);
}
function doAct(act) {
  switch (act) {
    case 'dup': duplicate(); break;
    case 'front': case 'back': for (const o of selectedObjs()) o.z = act === 'front' ? nextZ(o.plan) : minZ(o.plan); commit(); refresh(); break;
    case 'delete': deleteSelection(); break;
    case 'round': for (const o of selectedObjs()) if (o.type === 'shape') o.round = !o.round; commit(); refresh(); break;
    case 'bold': case 'italic': case 'underline': case 'strike': applyStyle(act); break;
    case 'switch-user': switchUser(); break;
    case 'rename-plan': startRename(popPlan); break;
    case 'delete-plan': askDeletePlan(popPlan); break;
  }
}
// объект упёрся в край → кнопка «Расширить» мигает прямо напротив него
function markEdges(edges) {
  for (const [pid, el] of areaEls) {
    const e = edges && edges.get(pid);
    el._ex.classList.toggle('pulse', !!(e && e.x));
    el._ey.classList.toggle('pulse', !!(e && e.y));
    if (e && e.x) el._ex.style.top = e.py + 'px';
    if (e && e.y) el._ey.style.left = e.px + 'px';
  }
}
function expandArea(id, dir) {
  const p = planById(id); if (!p) return;
  const r = rects[id], v = vp(), a = w2s(r.x, r.y), b = w2s(r.x + r.w, r.y + r.h);
  const wasWhole = a.x >= -2 && a.y >= -2 && b.x <= v.width + 2 && b.y <= v.height + 2;
  if (dir === 'x') p.w += STEP_X; else p.h += STEP_Y;
  commit(); refresh();
  toast(dir === 'x' ? 'Место добавлено справа — соседние планы подвинулись' : 'Место добавлено снизу');
  if (wasWhole) setTimeout(() => flyTo(camFor(fitRect(id)), null, 600), 80);
}
world.addEventListener('click', e => { const b = e.target.closest('.expand'); if (b) expandArea(b.closest('.area').dataset.area, b.dataset.expand); });

// ───────── жесты на доске ─────────
board.addEventListener('pointerdown', e => {
  if (!me || e.target.closest('.ui, .expand')) return;
  if (editingId && e.target.closest('.obj.editing')) return;
  cancelFlight(); closePop();
  const p = pt(e);
  pointers.set(e.pointerId, p);
  edgeHover = null; edgeKey = '';
  try { board.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  if (pointers.size === 2) { startPinch(); return; }
  if (pointers.size > 2) return;
  if (editingId) stopEditing();
  const w = s2w(p), t = e.target;
  if (e.button === 1 || spaceDown || tool === 'hand') { e.preventDefault(); startPan(p, false); return; }
  if (e.button !== 0) return;
  const hd = t.closest('[data-h]'); if (hd) { startResize(p, hd.dataset.h); return; }
  const dot = t.closest('[data-dot]'); if (dot) { startConnect(p, { id: dot.dataset.obj, side: dot.dataset.dot }); return; }
  const eh = t.closest('[data-end]'); if (eh) { startEndDrag(p, eh.dataset.arrow, eh.dataset.end); return; }
  const objEl = t.closest('.obj'), hit = t.closest('.arrow-hit');
  if (tool === 'sticky' || tool === 'text' || tool === 'shape') { startCreate(p, w); return; }
  if (tool === 'arrow') {
    if (objEl) { startConnect(p, { id: objEl.dataset.id, side: 'auto' }); return; }
    const a = areaAt(w) || nearestArea(w); if (!a) return;
    const r = relTo(a.id, w); startConnect(p, { x: clamp(r.x, 0, a.w), y: clamp(r.y, 0, a.h), plan: a.id }); return;
  }
  if (objEl) {
    const id = objEl.dataset.id;
    if (e.shiftKey) { toggleSel(id); if (!selection.has(id)) { drag = { kind: 'noop' }; return; } }
    else if (!selection.has(id)) setSelection([id]);
    startMove(p, id); return;
  }
  if (hit) { if (e.shiftKey) toggleSel(hit.dataset.id); else setSelection([hit.dataset.id]); drag = { kind: 'noop' }; return; }
  if (!e.shiftKey && selection.size) setSelection([]);
  if (e.pointerType === 'touch') startPan(p, true); else startMarquee(p, e.shiftKey);
});
board.addEventListener('pointermove', e => {
  if (!me) return;
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, pt(e));
  if (!drag) { if (e.pointerType !== 'touch') updateHover(e); return; }
  const p = pt(e);
  switch (drag.kind) {
    case 'pan': onPan(p); break;
    case 'pinch': onPinch(); break;
    case 'move': onDragMove(p); break;
    case 'resize': onResize(p, e.shiftKey); break;
    case 'connect': case 'endpoint': onConnectMove(p, e); break;
    case 'create': if (!drag.moved && dist(p, drag.start) > 6) drag.moved = true; drag.cur = p; if (drag.tool === 'shape') renderOverlay(); break;
    case 'marquee': onMarquee(p); break;
  }
});
board.addEventListener('pointerup', onUp);
board.addEventListener('pointercancel', onUp);
board.addEventListener('lostpointercapture', e => { if (pointers.has(e.pointerId)) onUp(e); });
board.addEventListener('contextmenu', e => { if (!e.target.closest('.obj.editing')) e.preventDefault(); });
board.addEventListener('pointerleave', () => { if (edgeHover) { edgeHover = null; edgeKey = ''; updateBounds(); } });
function onUp(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (!drag) return;
  if (drag.kind === 'pinch') {
    if (pointers.size === 1) { const [q] = [...pointers.values()]; drag = { kind: 'pan', start: q, cam0: { ...cam }, moved: true }; }
    else if (!pointers.size) { drag = null; world.classList.remove('moving'); scheduleDetect(); }
    return;
  }
  if (pointers.size) return;
  const d = drag; drag = null;
  board.classList.remove('panning');
  if (d.kind === 'move') markEdges(null);
  updateBounds();
  switch (d.kind) {
    case 'pan': clearTimeout(d.lp); world.classList.remove('moving'); scheduleDetect(); break;
    case 'move':
      markEdges(null);
      if (d.moved) {
        commit();
        // на телефоне кнопка за краем плана часто за экраном — предлагаем расширить прямо в подсказке
        if (touchMode && d.edges && d.edges.size) {
          const [pid, ed] = [...d.edges][0];
          toast('Упёрлись в край плана', { label: ed.x ? 'Расширить →' : 'Расширить ↓', fn: () => expandArea(pid, ed.x ? 'x' : 'y') });
        }
      }
      else {
        const now = performance.now();
        if (lastTap.id === d.id && now - lastTap.t < 380 && canEdit(doc.objects[d.id])) { lastTap = { id: null, t: 0 }; startEditing(d.id, { x: e.clientX, y: e.clientY }); return; }
        lastTap = { id: d.id, t: now };
        if (!e.shiftKey && selection.size > 1) setSelection([d.id]);
      }
      break;
    case 'resize': finishResize(d); break;
    case 'connect': if (d.moved) createArrowFromTemp(); tempArrow = null; break;
    case 'endpoint': if (d.moved) commit(); break;
    case 'create': finishCreate(d, pt(e)); return;
  }
  renderArrows(); renderOverlay(); renderCtx();
}
function updateHover(e) {
  let id = null;
  if (tool === 'select' || tool === 'arrow') {
    const oe = e.target.closest && e.target.closest('.obj');
    if (oe && !oe.classList.contains('editing')) id = oe.dataset.id;
    else if (hoverId && doc.objects[hoverId]) {
      const b = screenBox(doc.objects[hoverId]), p = pt(e), m = touchMode ? 44 : 32;
      if (b && p.x > b.x - m && p.x < b.x + b.w + m && p.y > b.y - m && p.y < b.y + b.h + m) id = hoverId;
    }
  }
  if (id !== hoverId) { hoverId = id; renderOverlay(); }
  const eh = tool === 'hand' ? null : detectEdge(pt(e));
  const key = eh ? [eh.plan, eh.x, eh.y, Math.round(eh.px), Math.round(eh.py)].join('|') : '';
  if (key !== edgeKey) { edgeKey = key; edgeHover = eh; updateBounds(); }
}
function startPan(p, touch) {
  drag = { kind: 'pan', start: p, cam0: { ...cam }, moved: false };
  board.classList.add('panning'); world.classList.add('moving');
  if (touch) drag.lp = setTimeout(() => { if (drag && drag.kind === 'pan' && !drag.moved) { board.classList.remove('panning'); world.classList.remove('moving'); startMarquee(drag.start, false); if (navigator.vibrate) navigator.vibrate(8); } }, 450);
}
function onPan(p) {
  if (!drag.moved) { if (dist(p, drag.start) < 4) return; drag.moved = true; clearTimeout(drag.lp); }
  cam.x = drag.cam0.x + p.x - drag.start.x; cam.y = drag.cam0.y + p.y - drag.start.y; applyCam();
}
function startPinch() {
  if (drag) { clearTimeout(drag.lp); if (drag.kind === 'move' && drag.moved) commit(); if (drag.kind === 'resize') finishResize(drag); }
  tempArrow = null; markEdges(null);
  const [a, b] = [...pointers.values()];
  drag = { kind: 'pinch', d0: Math.max(10, dist(a, b)), c0: midp(a, b), cam0: { ...cam } };
  world.classList.add('moving'); renderArrows(); renderOverlay(); ctx.hidden = true;
}
function onPinch() {
  const [a, b] = [...pointers.values()]; if (!a || !b) return;
  const c = midp(a, b), s = clamp(drag.cam0.s * dist(a, b) / drag.d0, MIN_S, MAX_S);
  const wx = (drag.c0.x - drag.cam0.x) / drag.cam0.s, wy = (drag.c0.y - drag.cam0.y) / drag.cam0.s;
  cam.s = s; cam.x = c.x - wx * s; cam.y = c.y - wy * s; applyCam();
}
function startMove(p, id) {
  const items = selectedObjs().filter(o => o.type !== 'arrow').map(o => ({ o, x: o.x, y: o.y }));
  drag = { kind: 'move', start: p, id, items, moved: false };
}
function onDragMove(p) {
  if (!drag.moved) { if (dist(p, drag.start) < 4) return; drag.moved = true; ctx.hidden = true; closePop(); updateBounds(); }
  const dx = (p.x - drag.start.x) / cam.s, dy = (p.y - drag.start.y) / cam.s, edges = new Map();
  for (const it of drag.items) {
    it.o.x = it.x + dx; it.o.y = it.y + dy;
    const c = clampObj(it.o);
    if (c.x || c.y) {
      const e = edges.get(it.o.plan) || { x: false, y: false }, b = box(it.o);
      if (c.x) { e.x = true; e.py = it.o.y + b.h / 2; }
      if (c.y) { e.y = true; e.px = it.o.x + b.w / 2; }
      edges.set(it.o.plan, e);
    }
    placeObj(it.o);
  }
  drag.edges = edges;
  markEdges(edges); renderArrows(); renderOverlay();
}
function startResize(p, h) {
  const o = selectedObjs()[0]; if (!o) return;
  drag = { kind: 'resize', o, h, start: p, b0: { ...box(o) }, size0: o.size, w0: o.w, k: 1, moved: true };
  ctx.hidden = true; closePop();
}
function onResize(p, shift) {
  const { o, h, b0 } = drag, pl = planById(o.plan); if (!pl) return;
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
    if (corner) {
      drag.nb = { x, y, w, h: hh }; preview.set(o.id, drag.nb);
      el.style.transformOrigin = `${h.includes('w') ? '100%' : '0'} ${h.includes('n') ? '100%' : '0'}`;
      el.style.transform = `scale(${drag.k})`;
    } else {
      o.w = Math.round(clamp(w, 60, maxW)); o.x = Math.round(h.includes('w') ? b0.x + b0.w - o.w : b0.x);
      updateObjEl(o, el); measured.set(o.id, { w: el.offsetWidth, h: el.offsetHeight });
    }
  } else {
    o.x = Math.round(x); o.y = Math.round(y); o.w = Math.round(w); o.h = Math.round(hh);
    updateObjEl(o, el);
    if (o.type !== 'image') { fitText(o, el); fitKeys.set(o.id, fitKey(o)); }
  }
  renderArrows(); renderOverlay();
}
function finishResize(d) {
  const o = d.o;
  if (o.type === 'text' && d.nb) {
    const el = objEls.get(o.id); el.style.transform = ''; el.style.transformOrigin = '';
    preview.delete(o.id);
    o.size = clamp(Math.round(d.size0 * d.k), 6, 400);
    o.html = scaleFontSizes(o.html, d.k);
    if (d.w0) o.w = Math.round(d.w0 * d.k);
    o.x = Math.round(d.nb.x); o.y = Math.round(d.nb.y);
  }
  refresh(); clampObj(o); placeObj(o); commit(); renderArrows(); renderOverlay(); renderCtx();
}
function startConnect(p, from) {
  const o = from.id ? doc.objects[from.id] : null, plan = o ? o.plan : from.plan;
  if (!plan || !rects[plan]) return;
  const r = relTo(plan, s2w(p));
  tempArrow = { id: '_tmp', type: 'arrow', plan, from: o ? { id: o.id, side: from.side || 'auto' } : { x: from.x, y: from.y }, to: { x: r.x, y: r.y }, ...lastArrow };
  drag = { kind: 'connect', plan, start: p, arrow: tempArrow, key: 'to', exclude: o ? o.id : null, moved: false, hover: null };
  ctx.hidden = true; closePop(); hoverId = null;
}
function startEndDrag(p, id, key) {
  const a = doc.objects[id]; if (!a) return;
  drag = { kind: 'endpoint', plan: a.plan, start: p, arrow: a, key, exclude: a[key === 'from' ? 'to' : 'from'].id || null, moved: false, hover: null };
  ctx.hidden = true;
}
function objectAt(cx, cy, plan, exclude) {
  for (const el of document.elementsFromPoint(cx, cy)) {
    const oe = el.closest && el.closest('.obj'); if (!oe) continue;
    const o = doc.objects[oe.dataset.id]; if (o && o.plan === plan && o.id !== exclude) return o;
  }
  return null;
}
function nearSide(o, p) {
  const b = screenBox(o); let best = null, bd = touchMode ? 44 : 30;
  const P = { top: { x: b.x + b.w / 2, y: b.y }, right: { x: b.x + b.w, y: b.y + b.h / 2 }, bottom: { x: b.x + b.w / 2, y: b.y + b.h }, left: { x: b.x, y: b.y + b.h / 2 } };
  for (const s in P) { const d = dist(P[s], p); if (d < bd) { bd = d; best = s; } }
  return best;
}
function onConnectMove(p, e) {
  if (!drag.moved) { if (dist(p, drag.start) < 6) return; drag.moved = true; updateBounds(); }
  const pl = planById(drag.plan), r = rects[drag.plan]; if (!pl || !r) return;
  const w = s2w(p), tgt = objectAt(e.clientX, e.clientY, drag.plan, drag.exclude);
  if (tgt) { const side = nearSide(tgt, p); drag.arrow[drag.key] = { id: tgt.id, side: side || 'auto' }; drag.hover = { id: tgt.id, side }; }
  else { drag.arrow[drag.key] = { x: Math.round(clamp(w.x - r.x, 0, pl.w)), y: Math.round(clamp(w.y - r.y, 0, pl.h)) }; drag.hover = null; }
  renderArrows(); renderOverlay();
}
function createArrowFromTemp() {
  const t = tempArrow; if (!t || (t.to.id && t.to.id === t.from.id)) return;
  const g = arrowGeom(t); if (!g || dist(g.A, g.B) < 12) return;
  const a = structuredClone(t); a.id = uid(); a.z = 0;
  doc.objects[a.id] = a;
  setTool('select'); selection = new Set([a.id]); commit();
}
function startCreate(p, w) {
  const a = areaAt(w) || nearestArea(w); if (!a) return;
  drag = { kind: 'create', tool, area: a, start: p, cur: p, w0: w, moved: false };
}
function finishCreate(d, p) {
  const pl = planById(d.area.id); if (!pl) return;
  const c0 = relTo(pl.id, d.w0), c = { x: clamp(c0.x, 0, pl.w), y: clamp(c0.y, 0, pl.h) };
  const o = { id: uid(), plan: pl.id, type: d.tool, z: nextZ(pl.id), bold: false, italic: false, underline: false, strike: false, html: '', ...structuredClone(DEF[d.tool]) };
  if (o.type === 'sticky') { o.fill = lastSticky; if (isDark(o.fill)) o.color = '#ffffff'; o.x = c.x - o.w / 2; o.y = c.y - o.h / 2; }
  else if (o.type === 'text') { o.x = c.x; o.y = c.y - o.size * 0.7; }
  else if (d.moved) {
    const e = relTo(pl.id, s2w(p)); e.x = clamp(e.x, 0, pl.w); e.y = clamp(e.y, 0, pl.h);
    o.x = Math.min(c.x, e.x); o.y = Math.min(c.y, e.y); o.w = Math.max(40, Math.abs(e.x - c.x)); o.h = Math.max(40, Math.abs(e.y - c.y));
  } else { o.x = c.x - o.w / 2; o.y = c.y - o.h / 2; }
  if (o.w) o.w = Math.round(Math.min(o.w, pl.w));
  if (o.h) o.h = Math.round(Math.min(o.h, pl.h));
  doc.objects[o.id] = o;
  setTool('select');
  refresh(); clampObj(o); placeObj(o);
  selection = new Set([o.id]);
  // как в Google Slides: новый объект сразу готов к вводу текста (пустой прямоугольник остаётся, пустой текст — удаляется)
  startEditing(o.id);
}
function startMarquee(p, add) { drag = { kind: 'marquee', start: p, cur: p, base: add ? new Set(selection) : new Set(), moved: true }; }
function onMarquee(p) {
  drag.cur = p;
  const R = normRect(drag.start, p), ids = new Set(drag.base);
  if (R.w > 3 || R.h > 3) for (const o of Object.values(doc.objects)) { const b = o.type === 'arrow' ? arrowScreenBox(o) : screenBox(o); if (b && intersects(R, { x: b.x, y: b.y, w: Math.max(b.w, 1), h: Math.max(b.h, 1) })) ids.add(o.id); }
  selection = ids; renderArrows(); renderOverlay();
}

// колесо: прокрутка двигает доску, Ctrl/⌘ + колесо или щипок трекпада — зум
board.addEventListener('wheel', e => {
  if (!me || e.target.closest('.ctx, .pop')) return;
  e.preventDefault(); cancelFlight();
  world.classList.add('moving'); clearTimeout(wheelT); wheelT = setTimeout(() => world.classList.remove('moving'), 160);
  const k = e.deltaMode === 1 ? 16 : 1;
  if (e.ctrlKey || e.metaKey) zoomAt(pt(e), cam.s * Math.exp(-clamp(e.deltaY * k, -60, 60) * 0.0065));
  else { cam.x -= e.deltaX * k; cam.y -= e.deltaY * k; applyCam(); }
}, { passive: false });
let gs0 = 1;
board.addEventListener('gesturestart', e => { e.preventDefault(); gs0 = cam.s; });
board.addEventListener('gesturechange', e => { e.preventDefault(); if (pointers.size < 2) zoomAt(pt(e), gs0 * e.scale); });

// ───────── клавиатура и буфер ─────────
window.addEventListener('keydown', e => {
  if (!me) return;
  if (!modal.hidden) { if (e.key === 'Escape') closeModal(false); return; }
  if (e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]')) {
    if (editingId && e.key === 'Escape') { e.preventDefault(); stopEditing(); }
    else if (editingId && (e.key === 'Tab' || e.key === 'Enter' || e.key === 'Backspace')) listKeys(e);
    return;
  }
  const mod = e.metaKey || e.ctrlKey;
  if (e.code === 'Space') { if (!spaceDown) { spaceDown = true; board.classList.add('grab'); } e.preventDefault(); return; }
  if (e.key === 'Escape') { if (!pop.hidden) closePop(); else if (appEl.classList.contains('sb-open')) closeDrawer(); else if (tool !== 'select') setTool('select'); else setSelection([]); return; }
  if (mod && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (mod && e.code === 'KeyY') { e.preventDefault(); redo(); return; }
  if (mod && e.code === 'KeyD') { e.preventDefault(); duplicate(); return; }
  if (mod && e.code === 'KeyC') { copySel(); return; }
  if (mod && e.code === 'KeyA') { e.preventDefault(); setSelection(Object.values(doc.objects).filter(o => o.plan === current).map(o => o.id)); return; }
  if (mod && (e.code === 'Equal' || e.code === 'NumpadAdd')) { e.preventDefault(); zoomCenter(1.25); return; }
  if (mod && (e.code === 'Minus' || e.code === 'NumpadSubtract')) { e.preventDefault(); zoomCenter(0.8); return; }
  if (mod && e.code === 'Digit0') { e.preventDefault(); zoomTo(1); return; }
  if (e.shiftKey && e.code === 'Digit1') { e.preventDefault(); fitCurrent(); return; }
  if (mod || e.altKey) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { if (selection.size) { e.preventDefault(); deleteSelection(); } return; }
  if (e.key.startsWith('Arrow') && selection.size) { e.preventDefault(); nudge(e.key, e.shiftKey ? 10 : 1); return; }
  const single = selection.size === 1 ? doc.objects[[...selection][0]] : null;
  // буквы — всегда хоткеи инструментов; редактировать существующий текст — Enter или двойной клик
  if (e.key === 'Enter' && canEdit(single) && onScreen(single)) { e.preventDefault(); startEditing(single.id); return; }
  if (e.code === 'KeyI') { fileInput.click(); return; }
  const map = { KeyV: 'select', KeyH: 'hand', KeyN: 'sticky', KeyS: 'sticky', KeyT: 'text', KeyR: 'shape', KeyA: 'arrow', KeyL: 'arrow' };
  if (map[e.code]) setTool(map[e.code]);
});
window.addEventListener('keyup', e => { if (e.code === 'Space') { spaceDown = false; board.classList.remove('grab'); } });
window.addEventListener('blur', () => { spaceDown = false; board.classList.remove('grab'); });
window.addEventListener('paste', e => {
  if (!me) return;
  if (editingId && e.target.closest && e.target.closest('.obj.editing')) { e.preventDefault(); exec('insertText', e.clipboardData.getData('text/plain')); return; }
  if (e.target.closest && e.target.closest('input, textarea')) return;
  const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter(f => f.type.startsWith('image/'));
  if (files.length) { e.preventDefault(); addImages(files, null); return; }
  if (clip) { e.preventDefault(); pasteClip(); }
});

// ───────── картинки: перетащить на доску, вставить из буфера или кнопкой ─────────
const readFile = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
const imgDims = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth || 800, h: i.naturalHeight || 600 }); i.onerror = rej; i.src = src; });
async function addImages(files, w) {
  let area = w ? areaAt(w) || nearestArea(w) : null;
  if (!area) {
    area = planById(current);
    const v = vp(); w = s2w({ x: v.width / 2, y: v.height / 2 });
    if (areaAt(w) !== area) { const r = rects[area.id]; w = { x: r.x + r.w / 2, y: r.y + r.h / 2 }; }
  }
  const ids = []; let off = 0;
  for (const f of files) {
    if (/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name)) { toast('HEIC в прототипе не открывается — в приложении сконвертирую сам'); continue; }
    if (f.size > 25 * 1024 * 1024) { toast(`«${f.name}» больше 25 МБ`); continue; }
    let src, dim;
    try { src = await readFile(f); dim = await imgDims(src); } catch { toast('Не получилось открыть картинку'); continue; }
    let W = Math.min(dim.w, 640), H = W * dim.h / dim.w;
    const k = Math.min(1, (area.w * 0.8) / W, (area.h * 0.8) / H); W *= k; H *= k;
    const c = relTo(area.id, w);
    const o = { id: uid(), plan: area.id, type: 'image', x: c.x - W / 2 + off, y: c.y - H / 2 + off, w: Math.round(W), h: Math.round(H), src, z: nextZ(area.id) };
    clampObj(o); doc.objects[o.id] = o; ids.push(o.id); off += 36;
  }
  if (!ids.length) return;
  selection = new Set(ids); commit(); refresh();
}
function setDropTarget(id) { for (const [pid, el] of areaEls) el.classList.toggle('drop', pid === id); }
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => e.preventDefault());
board.addEventListener('dragover', e => {
  if (!me || !e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
  const w = s2w(pt(e)), a = areaAt(w) || nearestArea(w); setDropTarget(a ? a.id : current);
});
board.addEventListener('dragleave', e => { if (!board.contains(e.relatedTarget)) setDropTarget(null); });
board.addEventListener('drop', e => {
  e.preventDefault(); setDropTarget(null);
  if (!me) return;
  const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name));
  if (!files.length) { toast('Сюда можно перетащить только картинки'); return; }
  addImages(files, s2w(pt(e)));
});
fileInput.addEventListener('change', () => { const files = [...fileInput.files]; fileInput.value = ''; if (files.length) addImages(files, null); });

// ───────── инструменты, зум, история ─────────
function setTool(t) {
  tool = t;
  $$('#tools .tool').forEach(b => b.classList.toggle('active', b.dataset.tool === t));
  board.dataset.tool = t;
  if (t !== 'select' && t !== 'arrow') hoverId = null;
  renderOverlay(); updateBounds();
}
$('#tools').addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (!b) return; if (b.dataset.tool === 'image') fileInput.click(); else setTool(b.dataset.tool); });
$('#zoom-in').addEventListener('click', () => zoomCenter(1.25));
$('#zoom-out').addEventListener('click', () => zoomCenter(0.8));
$('#zoom-val').addEventListener('click', () => zoomTo(1));
$('#zoom-fit').addEventListener('click', fitCurrent);
$('#fit-m').addEventListener('click', fitCurrent);
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);

const hist = { past: [], future: [] };
let lastSnap = '';
const snap = () => JSON.stringify({ plans: doc.plans, objects: doc.objects });
function commit() { const s = snap(); if (s === lastSnap) return; hist.past.push(lastSnap); if (hist.past.length > 150) hist.past.shift(); hist.future.length = 0; lastSnap = s; updateHistory(); }
function undo() { if (editingId) stopEditing(); if (!hist.past.length) return; hist.future.push(lastSnap); restoreSnap(hist.past.pop()); }
function redo() { if (editingId) stopEditing(); if (!hist.future.length) return; hist.past.push(lastSnap); restoreSnap(hist.future.pop()); }
function restoreSnap(s) {
  const d = JSON.parse(s); doc.plans = d.plans; doc.objects = d.objects; lastSnap = s;
  selection = new Set([...selection].filter(id => doc.objects[id]));
  fitKeys.clear(); renderAll();
  if (!planById(current)) setCurrent('hello', true);
}
function updateHistory() { $('#undo').disabled = !hist.past.length; $('#redo').disabled = !hist.future.length; }

// ───────── список планов ─────────
function renderList(force) {
  if (!me) return;
  if (!force && document.activeElement && document.activeElement.tagName === 'INPUT' && plansEl.contains(document.activeElement)) { lightUpdateList(); return; }
  const items = doc.plans.filter(p => !p.hello), pu = users[other()];
  let h = items.map(p => {
    const u = users[p.author];
    return `<div class="plan${p.id === current ? ' active' : ''}" data-plan="${p.id}" style="--c:${u.color}" role="button" tabindex="0" title="${esc(p.title)} — добавил${p.author === 'rada' ? 'а' : ''} ${esc(u.name)}">
      <span class="t">${esc(p.title)}</span>${partner.plan === p.id ? `<span class="presence" style="--partner:${pu.color}" title="${esc(pu.name)} сейчас здесь">${esc(pu.name[0])}</span>` : ''}<button class="more" data-plan-menu="${p.id}" aria-label="Действия с планом">${icon('more')}</button></div>`;
  }).join('');
  if (creatingPlan) h += `<div class="plan new" style="--c:${users[me].color}"><input class="plan-input" id="new-plan-input" placeholder="Например: открыть кофейню" maxlength="120"></div>`;
  if (!items.length && !creatingPlan) h = '<div class="list-empty">Пока ни одного плана.<br>Добавьте первый ↓</div>';
  plansEl.innerHTML = h;
}
function lightUpdateList() {
  const pu = users[other()];
  $$('.plan[data-plan]', plansEl).forEach(el => {
    const id = el.dataset.plan;
    el.classList.toggle('active', id === current);
    let dot = el.querySelector('.presence');
    if (partner.plan === id) {
      if (!dot) { dot = document.createElement('span'); dot.className = 'presence'; el.insertBefore(dot, el.querySelector('.more')); }
      dot.style.setProperty('--partner', pu.color); dot.textContent = pu.name[0]; dot.title = pu.name + ' сейчас здесь';
    } else if (dot) dot.remove();
  });
}
function renderTopbar() {
  const p = planById(current);
  $('#cur').textContent = !p || p.hello ? 'Привет' : p.title;
  $('#cur-dot').style.setProperty('--c', p && !p.hello ? users[p.author].color : '#a3a39e');
  $('#badge').textContent = me ? `Прототип · ничего не сохраняется · ${users[other()].name} — симуляция` : '';
}
function renderMe() {
  if (!me) return;
  const u = users[me], ou = users[other()], pp = planById(partner.plan);
  const where = pp ? (pp.hello ? ' · на приветствии' : ` · «${esc(pp.title)}»`) : '';
  $('#me').innerHTML = `<span class="ava" style="--c:${u.color}">${esc(u.name[0])}</span>
    <div class="me-info"><div class="me-name">${esc(u.name)}</div><button class="me-status" id="follow" title="Перелететь к ${esc(ou.gen)}"><i class="online"></i><span>${esc(ou.name)} онлайн${where}</span></button></div>
    <button class="icon-btn" data-pop="profile" title="Профиль" aria-label="Профиль">${icon('settings')}</button>`;
}
function closeDrawer() { appEl.classList.remove('sb-open'); }
$('#home').addEventListener('click', () => { setCurrent('hello', true); closeDrawer(); });
$('#new-plan').addEventListener('click', startNewPlan);
$('#sb-collapse').addEventListener('click', () => appEl.classList.add('sb-collapsed'));
$('#sb-close').addEventListener('click', closeDrawer);
$('#backdrop').addEventListener('click', closeDrawer);
$('#menu-btn').addEventListener('click', () => { if (isMobile()) appEl.classList.add('sb-open'); else appEl.classList.remove('sb-collapsed'); });
$('#me').addEventListener('click', e => {
  if (e.target.closest('#follow')) { setCurrent(partner.plan, true); closeDrawer(); return; }
  const b = e.target.closest('[data-pop]'); if (b) openPop(b.dataset.pop, b);
});
plansEl.addEventListener('click', e => {
  if (e.target.closest('input')) return;
  const more = e.target.closest('[data-plan-menu]');
  if (more) { popPlan = more.dataset.planMenu; openPop('plan', more); return; }
  const item = e.target.closest('.plan[data-plan]');
  if (item) { setCurrent(item.dataset.plan, true); closeDrawer(); }
});
plansEl.addEventListener('dblclick', e => { const item = e.target.closest('.plan[data-plan]'); if (item && !e.target.closest('input, .more')) startRename(item.dataset.plan); });
plansEl.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.plan[data-plan]')) { setCurrent(e.target.dataset.plan, true); closeDrawer(); } });
function startNewPlan() {
  if (creatingPlan) { const i = $('#new-plan-input'); if (i) i.focus(); return; }
  creatingPlan = true; renderList(true);
  const inp = $('#new-plan-input'); inp.focus(); inp.scrollIntoView({ block: 'nearest' });
  let done = false;
  const finish = ok => {
    if (done) return; done = true; creatingPlan = false;
    const v = inp.value.trim(); renderList(true);
    if (ok && v) createPlan(v);
  };
  inp.addEventListener('keydown', e => { if (e.isComposing) return; if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
  inp.addEventListener('blur', () => finish(true));
}
function createPlan(title) {
  const p = { id: uid(), title, author: me, w: AREA_W, h: AREA_H };
  doc.plans.push(p); commit(); renderAll();
  closeDrawer(); setCurrent(p.id, true);
}
function startRename(id) {
  const p = planById(id), item = plansEl.querySelector(`[data-plan="${id}"]`); if (!p || !item) return;
  const inp = document.createElement('input');
  inp.className = 'plan-input'; inp.value = p.title; inp.maxLength = 120;
  item.querySelector('.t').replaceWith(inp); inp.focus(); inp.select();
  let done = false;
  const finish = save => {
    if (done) return; done = true;
    const v = inp.value.trim();
    if (save && v && v !== p.title) { p.title = v; commit(); }
    renderAll();
  };
  inp.addEventListener('keydown', e => { if (e.isComposing) return; if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
  inp.addEventListener('blur', () => finish(true));
}
async function askDeletePlan(id) {
  const p = planById(id); if (!p) return;
  if (p.author !== me) { toast(`Удалить может только автор — ${users[p.author].name}`); return; }
  const n = Object.values(doc.objects).filter(o => o.plan === id && o.type !== 'arrow').length;
  const ok = await confirmBox(`Удалить «${p.title}»?`, (n ? `Вместе с доской: ${n} ${plural(n, ['объект', 'объекта', 'объектов'])}. ` : 'Доска пустая. ') + 'Соседние планы сдвинутся на освободившееся место.', 'Удалить');
  if (!ok) return;
  const idx = doc.plans.indexOf(p);
  doc.plans.splice(idx, 1);
  for (const o of Object.values(doc.objects)) if (o.plan === id) delete doc.objects[o.id];
  selection = new Set(); editingId = null;
  if (partner.plan === id) partner.plan = 'hello';
  commit(); renderAll();
  if (current === id) setCurrent((doc.plans[idx - 1] || doc.plans[0]).id, true);
  toast(`План «${p.title}» удалён`, { label: 'Вернуть', fn: undo });
}

// ───────── профиль ─────────
function applyUserColors() {
  if (!me) return;
  const r = document.documentElement.style;
  r.setProperty('--me', users[me].color); r.setProperty('--partner', users[other()].color);
}
function setMyColor(v, live) {
  let c = toHex(v), note = '';
  if (contrastWithWhite(c) < 4.5) { c = darkenForWhite(c); note = 'Чуть затемнили — чтобы белый текст на нём читался'; }
  const a = hexToRgb(users[other()].color), b = hexToRgb(c);
  if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 48) { const n = $('#color-note'); if (n) n.textContent = `Слишком похож на цвет ${users[other()].gen} — вас будет не различить`; return; }
  users[me].color = c;
  const saved = store.get('colors', {}); saved[me] = c; store.set('colors', saved);
  applyUserColors();
  renderList(true); renderAreas(); renderHello(); renderMe(); renderTopbar(); renderOverlay();
  if (!live) refreshPop();
  const n = $('#color-note'); if (n) n.textContent = note;
}
function switchUser() { stopPartner(); if (editingId) stopEditing(); me = null; store.del('me'); ovCursor.hidden = true; closePop(); showLogin('who'); }

ctx.addEventListener('pointerdown', e => { if (!e.target.closest('input')) e.preventDefault(); });
ctx.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.pop) openPop(b.dataset.pop, b); else if (b.dataset.act) doAct(b.dataset.act); });
pop.addEventListener('pointerdown', e => { if (!e.target.closest('input, label')) e.preventDefault(); });
pop.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.act) { const a = b.dataset.act; closePop(); doAct(a); return; }
  if (b.dataset.set) { const k = b.dataset.set; setProp(k, b.dataset.v); if (['color', 'fill', 'stroke', 'strokeW', 'acolor', 'mycolor'].includes(k)) refreshPop(); else closePop(); }
});
pop.addEventListener('input', e => { if (e.target.type === 'color') setProp(e.target.dataset.prop, e.target.value, true); });
pop.addEventListener('change', e => {
  const t = e.target;
  if (t.type === 'color') setProp(t.dataset.prop, t.value);
  else if (t.dataset.prop === 'size') { setProp('size', t.value); closePop(); }
});
pop.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && e.target.dataset.prop === 'size') { e.preventDefault(); setProp('size', e.target.value); closePop(); } });
document.addEventListener('pointerdown', e => { if (!pop.hidden && !e.target.closest('#pop, [data-pop]')) closePop(); }, true);

// ───────── тосты и подтверждение ─────────
function toast(msg, action) {
  toastEl.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button>${esc(action.label)}</button>` : '');
  if (action) toastEl.querySelector('button').onclick = () => { toastEl.classList.remove('show'); action.fn(); };
  toastEl.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), action ? 5200 : 2600);
}
let modalResolve = null;
function confirmBox(title, text, ok) {
  return new Promise(res => {
    modalResolve = res;
    modal.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="actions"><button class="btn ghost" data-r="0">Отмена</button><button class="btn danger" data-r="1">${esc(ok)}</button></div></div>`;
    modal.hidden = false; modal.querySelector('[data-r="1"]').focus();
  });
}
function closeModal(v) { modal.hidden = true; if (modalResolve) { const r = modalResolve; modalResolve = null; r(v); } }
modal.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) closeModal(b.dataset.r === '1'); else if (e.target === modal) closeModal(false); });

// ───────── симуляция второго человека (в приложении это будет живой курсор через Yjs awareness) ─────────
const partner = { plan: 'coffee', x: 1000, y: 520, sel: null, timer: 0, anim: 0 };
function placePartnerCursor() {
  const r = rects[partner.plan];
  if (!r || !me) { ovCursor.hidden = true; return; }
  const p = w2s(r.x + partner.x, r.y + partner.y), v = vp();
  ovCursor.hidden = !(p.x > -30 && p.y > -30 && p.x < v.width + 30 && p.y < v.height + 30);
  ovCursor.style.transform = `translate(${p.x}px, ${p.y}px)`;
}
function stopPartner() { clearTimeout(partner.timer); cancelAnimationFrame(partner.anim); partner.sel = null; }
function startPartner() {
  stopPartner();
  if (!planById(partner.plan)) partner.plan = 'hello';
  ovCursor.querySelector('.name').textContent = users[other()].name;
  placePartnerCursor();
  partner.timer = setTimeout(partnerStep, 900);
}
function partnerStep() {
  if (!me) return;
  if (!planById(partner.plan)) { partner.plan = 'hello'; lightUpdateList(); renderMe(); }
  const p = planById(partner.plan), objs = Object.values(doc.objects).filter(o => o.plan === partner.plan && o.type !== 'arrow');
  let tx, ty, sel = null;
  if (objs.length && Math.random() < 0.65) {
    const o = objs[Math.floor(Math.random() * objs.length)], b = box(o);
    tx = b.x + b.w * (0.25 + Math.random() * 0.5); ty = b.y + b.h * (0.25 + Math.random() * 0.5);
    if (Math.random() < 0.45) sel = o.id;
  } else { tx = 80 + Math.random() * (p.w - 160); ty = 80 + Math.random() * (p.h - 160); }
  const x0 = partner.x, y0 = partner.y, t0 = performance.now(), dur = 700 + Math.random() * 700;
  partner.sel = null; renderOverlay();
  const step = now => {
    const t = Math.min(1, (now - t0) / dur), k = ease(t);
    partner.x = x0 + (tx - x0) * k; partner.y = y0 + (ty - y0) * k + Math.sin(k * Math.PI) * 24;
    placePartnerCursor();
    if (t < 1) partner.anim = requestAnimationFrame(step);
    else { partner.sel = sel; renderOverlay(); partner.timer = setTimeout(partnerStep, 1600 + Math.random() * 2400); }
  };
  partner.anim = requestAnimationFrame(step);
}

// ───────── вход ─────────
function showLogin(step) {
  appEl.hidden = true; loginEl.hidden = false;
  $('#step-pw').hidden = step !== 'pw'; $('#step-who').hidden = step !== 'who';
  $$('.who-btn').forEach(b => b.style.setProperty('--c', users[b.dataset.user].color));
  if (step === 'pw') setTimeout(() => $('#pw').focus(), 50);
}
$('#pw-form').addEventListener('submit', e => {
  e.preventDefault();
  const f = $('#pw');
  if (!f.value.trim()) { f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); f.focus(); return; }
  store.set('authed', true); f.value = ''; showLogin('who');
});
$$('.who-btn').forEach(b => b.addEventListener('click', () => enter(b.dataset.user)));
function enter(who) {
  me = who; store.set('me', who); applyUserColors();
  loginEl.hidden = true; appEl.hidden = false; appEl.classList.remove('sb-open');
  boardRect = null; current = 'hello'; selection = new Set(); editingId = null; hoverId = null;
  setTool('select'); renderAll();
  // при входе доска всегда на приветствии
  const t = camFor(fitRect('hello')), v = vp();
  const cx = (v.width / 2 - t.x) / t.s, cy = (v.height / 2 - t.y) / t.s;
  cam.s = t.s * 0.86; cam.x = v.width / 2 - cx * cam.s; cam.y = v.height / 2 - cy * cam.s; applyCam();
  flyTo(t, null, 700);
  startPartner();
}

// ───────── старт ─────────
layout(); lastSnap = snap(); updateHistory(); setTool('select');
const refit = () => { fitKeys.clear(); if (me) { measureAll(); renderArrows(); renderOverlay(); positionCtx(); } };
if (document.fonts) {
  document.fonts.ready.then(() => { fontsReady = true; refit(); });
  document.fonts.addEventListener('loadingdone', refit);
}
if (!store.get('authed', false)) showLogin('pw');
else { const who = store.get('me', null); if (who && users[who]) enter(who); else showLogin('who'); }

// для автопроверки прототипа
window.__proto = { doc: () => doc, cam, rects, selection: () => [...selection], current: () => current, editing: () => editingId };
})();
