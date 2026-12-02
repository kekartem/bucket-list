// Мелкие помощники без зависимостей

export const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
export const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as T[];
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const midp = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const unit = (x: number, y: number): Pt => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
export const rn = (v: number) => Math.round(v * 10) / 10;
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const plural = (n: number, f: [string, string, string]) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? f[0] : a >= 2 && a <= 4 && (b < 12 || b > 14) ? f[1] : f[2]; };
export const isMobile = () => matchMedia('(max-width: 760px)').matches;
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const normRect = (a: Pt, b: Pt): Rect => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
export const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export const union = (a: Rect, b: Rect): Rect => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };

export function uid(): string {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return Array.from(a, b => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-3);
}

export const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem('bl:' + k); return v == null ? d : JSON.parse(v) as T; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem('bl:' + k, JSON.stringify(v)); } catch { /* приватный режим */ } },
  del(k: string) { try { localStorage.removeItem('bl:' + k); } catch { /* ignore */ } },
};

// поиск: без регистра, ё = е
export const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

// ───────── цвета ─────────
export function rgbToHex(r: number, g: number, b: number) { return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
export function toHex(c: string | undefined | null): string {
  if (!c || c === 'transparent') return '#ffffff';
  if (c[0] === '#') return c.length === 4 ? '#' + [...c.slice(1)].map(x => x + x).join('') : c.slice(0, 7).toLowerCase();
  const m = c.match(/\d+(\.\d+)?/g);
  return m && m.length >= 3 ? rgbToHex(+m[0], +m[1], +m[2]) : '#1a1a1a';
}
export function hexToRgb(h: string): [number, number, number] { const x = toHex(h).slice(1); return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)) as [number, number, number]; }
export const sameColor = (a?: string | null, b?: string | null) => !!a && !!b && (a === b || (a !== 'transparent' && b !== 'transparent' && toHex(a) === toHex(b)));
export function luminance(c: string) { return hexToRgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); }
export const contrastWithWhite = (c: string) => 1.05 / (luminance(c) + 0.05);
export const isDark = (c?: string | null) => !!c && c !== 'transparent' && luminance(c) < 0.22;
export function darkenForWhite(c: string) { let [r, g, b] = hexToRgb(c); for (let i = 0; i < 60 && contrastWithWhite(rgbToHex(r, g, b)) < 4.5; i++) { r *= 0.93; g *= 0.93; b *= 0.93; } return rgbToHex(r, g, b); }
export const colorDistance = (a: string, b: string) => { const x = hexToRgb(a), y = hexToRgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
