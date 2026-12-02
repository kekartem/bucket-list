// Константы интерфейса: шрифты, палитры, размеры, иконки
export { AREA_W, AREA_H, HELLO_ID, USER_IDS, DEFAULT_USERS, BOARD_TITLE_DEFAULT, MAX_UPLOAD_BYTES } from '../../shared/consts';
export type { UserId } from '../../shared/consts';

export const GAP = 420;
export const STEP_X = 800;
export const STEP_Y = 500;
export const MIN_S = 0.03;
export const MAX_S = 4;

export const FONTS = [
  { id: 'Inter', label: 'Обычный', css: "'Inter', system-ui, sans-serif" },
  { id: 'Lora', label: 'С засечками', css: "'Lora', Georgia, serif" },
  { id: 'Caveat', label: 'Рукописный', css: "'Caveat', cursive" },
  { id: 'Unbounded', label: 'Заголовочный', css: "'Unbounded', sans-serif" },
  { id: 'Comfortaa', label: 'Округлый', css: "'Comfortaa', sans-serif" },
  { id: 'JetBrains Mono', label: 'Моноширинный', css: "'JetBrains Mono', monospace" },
];
export const fontOf = (id?: string | null) => FONTS.find(f => f.id === id) || FONTS[0];
export const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 56, 64, 80, 96, 128];
export const INK = ['#1a1a1a', '#6b6b6b', '#ffffff', '#d63a2f', '#e8790c', '#d9a400', '#2e8b57', '#1f6fd1', '#5a2391', '#b5421a'];
export const STICKY = ['#fff4a3', '#ffd9ad', '#ffc9d7', '#e6d3f8', '#c7e3ff', '#ccefd8', '#ececea', '#2b2b2b'];
export const FILLS = ['transparent', '#ffffff', '#f2f2ef', '#fff4a3', '#ffd9ad', '#ffc9d7', '#e6d3f8', '#c7e3ff', '#ccefd8', '#1a1a1a'];
export const STROKES = ['transparent', '#1a1a1a', '#6b6b6b', '#cfcfca', '#d63a2f', '#e8790c', '#2e8b57', '#1f6fd1', '#5a2391', '#b5421a'];
export const USER_COLORS = ['#b5421a', '#5a2391', '#1d3b8b', '#1f6b4a', '#8a1c4a', '#0f5e6e', '#7a4b1d', '#333333'];
export const WIDTHS = [0, 1, 2, 3, 4, 6, 8, 12];
export const ARROW_W = [1, 2, 3, 4, 6, 8];

export type ObjType = 'sticky' | 'text' | 'shape' | 'image' | 'arrow';
export const TEXTY = new Set<ObjType>(['sticky', 'text', 'shape']);

export const DEF = {
  sticky: { w: 220, h: 220, fill: '#fff4a3', font: 'Inter', size: 30, color: '#1a1a1a', align: 'center' },
  text: { w: null, h: 0, font: 'Inter', size: 32, color: '#1a1a1a', align: 'left' },
  shape: { w: 280, h: 160, fill: '#ffffff', stroke: '#1a1a1a', strokeW: 2, round: true, font: 'Inter', size: 26, color: '#1a1a1a', align: 'center' },
  arrow: { line: 'curve', color: '#1a1a1a', width: 2, heads: 'end' },
} as const;

// ───────── иконки (контуры в стиле Lucide) ─────────
const I: Record<string, string> = {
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
  panel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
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
  retry: '<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/>',
};
export const icon = (n: string, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[n] || ''}</svg>`;
