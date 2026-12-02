// Yjs-документ, связь с сервером (Hocuspocus), офлайн-кэш (IndexedDB), история отмены
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { IndexeddbPersistence } from 'y-indexeddb';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { getSession } from './api';

/** Происхождение локальных правок доски: их отслеживает отмена, чужие — нет */
export const LOCAL = { local: true };
export const doc = new Y.Doc();
export const yMeta = doc.getMap<unknown>('meta');
export const yUsers = doc.getMap<Y.Map<unknown>>('users');
export const yPlans = doc.getMap<Y.Map<unknown>>('plans');
export const yObjects = doc.getMap<Y.Map<unknown>>('objects');

/** Одна история отмены на всю доску: правки объектов, планов и текста (ySyncPluginKey — правки из редактора) */
export const um = new Y.UndoManager([yPlans, yObjects, yMeta], { trackedOrigins: new Set<unknown>([LOCAL, ySyncPluginKey]), captureTimeout: 450 });
// y-tiptap при закрытии редактора вызывает destroy() у переданного менеджера.
// Наш менеджер общий — вместо уничтожения снимаем только подписки, которые вешает редактор.
(um as unknown as { destroy: () => void }).destroy = () => { (um as unknown as { _observers?: Map<string, unknown> })._observers?.delete('stack-item-added'); };

export function transact(fn: () => void) { doc.transact(fn, LOCAL); }

export let provider: HocuspocusProvider | null = null;
export const net = { online: navigator.onLine, connected: false, synced: false };
const netListeners = new Set<() => void>();
export const onNet = (f: () => void) => { netListeners.add(f); };
const emitNet = () => netListeners.forEach(f => f());

/**
 * Подключение. Промис разрешается, когда есть что показать:
 * сервер прислал документ — или (офлайн) в IndexedDB уже лежит доска.
 */
export function connect(docName: string, h: { onAuthLost: () => void; onDocMoved: () => void }): Promise<void> {
  const idb = new IndexeddbPersistence(`bucket-list:${docName}`, doc);
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/collab`;
  let checking = false;
  const checkSession = async () => {
    if (checking) return;
    checking = true;
    try {
      const s = await getSession();
      if (!s.authed) h.onAuthLost();
      else if (s.doc !== docName) h.onDocMoved();
    } catch { /* нет сети — просто ждём */ }
    setTimeout(() => { checking = false; }, 5000);
  };
  return new Promise(resolve => {
    let done = false;
    const ready = () => { if (!done) { done = true; resolve(); } };
    provider = new HocuspocusProvider({
      url,
      name: docName,
      document: doc,
      onStatus: ({ status }) => { net.connected = status === 'connected'; emitNet(); },
      onSynced: ({ state }) => { net.synced = state; emitNet(); if (state) ready(); },
      onClose: () => { net.connected = false; emitNet(); if (navigator.onLine) checkSession(); },
    });
    idb.once('synced', () => { if (yPlans.size > 0 && !navigator.onLine) ready(); });
    addEventListener('online', () => { net.online = true; emitNet(); });
    addEventListener('offline', () => { net.online = false; emitNet(); });
    // офлайн с кэшем — показываем кэш, не дожидаясь сервера
    setTimeout(() => { if (yPlans.size > 0) ready(); }, 2500);
  });
}
