// Начальная структура документа. Ключи фиксированные (hello, artem, rada) —
// поэтому повторный засев или старый офлайн-кэш клиента не создают дублей.
import * as Y from 'yjs';
import { AREA_H, AREA_W, BOARD_TITLE_DEFAULT, DEFAULT_USERS, HELLO_ID } from '../shared/consts';

export function seedBoard(doc: Y.Doc): boolean {
  let changed = false;
  doc.transact(() => {
    const meta = doc.getMap('meta');
    if (!meta.has('title')) { meta.set('title', BOARD_TITLE_DEFAULT); changed = true; }
    const users = doc.getMap('users');
    for (const [id, u] of Object.entries(DEFAULT_USERS)) {
      if (users.has(id)) continue;
      const m = new Y.Map<unknown>();
      m.set('name', u.name); m.set('gen', u.gen); m.set('color', u.color);
      users.set(id, m);
      changed = true;
    }
    const plans = doc.getMap('plans');
    if (!plans.has(HELLO_ID)) {
      const p = new Y.Map<unknown>();
      p.set('hello', true); p.set('title', ''); p.set('author', ''); p.set('w', AREA_W); p.set('h', AREA_H); p.set('order', ''); p.set('createdAt', Date.now());
      plans.set(HELLO_ID, p);
      changed = true;
    }
  }, 'seed');
  return changed;
}
