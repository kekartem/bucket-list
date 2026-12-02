// Восстановление доски из почасового снимка.
//   npm run restore -- list        — показать снимки
//   npm run restore -- <id>        — восстановить снимок
// Снимок кладётся как НОВЫЙ документ (у клиентов в офлайн-кэше лежит новая версия старого —
// если вернуть старый документ под тем же именем, Yjs честно сольёт их обратно).
// Клиенты переключатся на новый документ при следующем подключении. После восстановления перезапусти сервис.
import path from 'node:path';
import { openDb } from './db';

const db = openDb(path.join(path.resolve(process.env.DATA_DIR || 'data'), 'board.sqlite'));
const arg = process.argv[2];

if (!arg || arg === 'list') {
  const rows = db.listSnapshots();
  if (!rows.length) console.log('Снимков пока нет (делаются раз в час, если доска менялась).');
  for (const r of rows) console.log(`${String(r.id).padStart(5)}  ${new Date(r.created_at).toLocaleString('ru-RU')}  ${r.name}  ${(r.size / 1024).toFixed(1)} КБ`);
  console.log(`\nАктивный документ: ${db.activeDoc()}`);
} else {
  const s = db.getSnapshot(Number(arg));
  if (!s) { console.error(`Снимок ${arg} не найден`); process.exit(1); }
  const name = `board-r${Date.now()}`;
  db.putDoc(name, s.data);
  db.setConfig('active_doc', name);
  console.log(`Готово: доска из снимка ${s.id} (${new Date(s.created_at).toLocaleString('ru-RU')}) теперь документ «${name}».`);
  console.log('Перезапусти сервис — клиенты переключатся сами.');
}
db.close();
