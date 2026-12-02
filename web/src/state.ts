// Состояние интерфейса (не синхронизируется) и простая шина событий
import { HELLO_ID, type UserId } from './consts';

export type Tool = 'select' | 'hand' | 'sticky' | 'text' | 'shape' | 'arrow';

export const S = {
  me: null as UserId | null,
  current: HELLO_ID,
  tool: 'select' as Tool,
  selection: new Set<string>(),
  editingId: null as string | null,
  hoverId: null as string | null,
  cam: { x: 0, y: 0, s: 0.5 },
  touch: matchMedia('(pointer: coarse)').matches,
};

export const other = (): UserId => (S.me === 'rada' ? 'artem' : 'rada');

type Ev = 'selection' | 'current' | 'editing' | 'tool' | 'camera' | 'drag' | 'peers';
const subs = new Map<Ev, Set<() => void>>();
export function on(e: Ev, f: () => void) { if (!subs.has(e)) subs.set(e, new Set()); subs.get(e)!.add(f); }
export function fire(e: Ev) { subs.get(e)?.forEach(f => f()); }
