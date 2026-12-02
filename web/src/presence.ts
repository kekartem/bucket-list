// Присутствие через Yjs awareness: где партнёр, его курсор, выделение, что он печатает.
// Поле «cursor» занято кареткой TipTap — указатель на доске храним в «ptr».
import { provider } from './sync';
import { S, fire } from './state';
import { M } from './model';
import type { UserId } from './consts';

export interface Peer {
  clientId: number;
  user: { id: UserId; name: string; color: string };
  plan?: string;
  ptr?: { plan: string; x: number; y: number } | null;
  sel?: string[];
  editing?: string | null;
}
export let peers: Peer[] = [];

export function initPresence() {
  const aw = provider?.awareness;
  if (!aw) return;
  aw.on('change', () => {
    const list: Peer[] = [];
    aw.getStates().forEach((st, clientId) => {
      if (clientId === aw.clientID) return;
      const u = st.user as Peer['user'] | undefined;
      if (!u || !u.id || u.id === S.me) return; // своё же второе устройство не показываем
      list.push({ clientId, user: u, plan: st.plan, ptr: st.ptr, sel: st.sel, editing: st.editing });
    });
    peers = list;
    fire('peers');
  });
  addEventListener('beforeunload', () => { try { aw.setLocalState(null); } catch { /* ignore */ } });
}

export function myUser() {
  const u = S.me ? M.users[S.me] : null;
  return { id: S.me, name: u?.name || '', color: u?.color || '#333' };
}

export function setPresence(patch: Record<string, unknown>) {
  const aw = provider?.awareness;
  if (!aw) return;
  const cur = aw.getLocalState() || {};
  aw.setLocalState({ ...cur, ...patch });
}

let ptrTimer = 0, ptrPending: Peer['ptr'] | undefined;
/** Указатель шлём не чаще 25 раз в секунду */
export function setPtr(p: Peer['ptr']) {
  ptrPending = p;
  if (ptrTimer) return;
  ptrTimer = window.setTimeout(() => { ptrTimer = 0; setPresence({ ptr: ptrPending }); }, 40);
}

export const partnerPeer = (): Peer | undefined => peers[0];
