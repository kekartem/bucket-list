// Запуск: сессия → пароль (если нужно) → подключение к доске → «Кто ты?» → приветствие
import './styles.css';
import { getSession } from './api';
import { connect, net, um } from './sync';
import { initModel, ensureSkeleton, onChange, M } from './model';
import { initPresence, setPresence, myUser } from './presence';
import { initBoard, enterBoard, onModelChange, rects } from './board';
import { editor } from './text';
import { initImages } from './images';
import { initUI, enterUI, onUiChange, showScreen, askPassword, askWho, applyUserColors } from './ui';
import { initCommon } from './ui-common';
import { S } from './state';
import { $, store } from './util';
import { USER_IDS, type UserId } from './consts';

async function boot() {
  initCommon();
  document.body.classList.toggle('touch', S.touch);
  let docName = store.get<string>('doc', 'board');
  let offline = false;
  try {
    const s = await getSession();
    if (!s.authed) await askPassword();
    docName = s.doc;
    store.set('doc', docName);
  } catch {
    offline = true; // нет связи — откроем офлайн-кэш, если он есть
  }
  showScreen('loading');
  const slow = setTimeout(() => {
    $('#loading').insertAdjacentHTML('beforeend', `<p class="hint" style="position:absolute;bottom:40%;width:100%;text-align:center">${offline || !navigator.onLine ? 'Нет сети — доска откроется, как только появится интернет' : 'Подключаюсь к доске…'}</p>`);
  }, 4000);
  await connect(docName, { onAuthLost: () => location.reload(), onDocMoved: () => location.reload() });
  clearTimeout(slow);

  initModel();
  if (net.synced) ensureSkeleton();
  initPresence();
  initBoard();
  initImages();
  initUI({ onSwitchUser: switchUser });
  onChange(c => { onModelChange(c); onUiChange(c); });

  let me = store.get<UserId | null>('me', null);
  if (!me || !USER_IDS.includes(me)) me = await askWho();
  enter(me);
}

function enter(me: UserId) {
  S.me = me;
  store.set('me', me);
  showScreen('app');
  applyUserColors();
  setPresence({ user: myUser() });
  enterBoard();
  enterUI();
}

async function switchUser() {
  setPresence({ user: null, plan: null, ptr: null, sel: [], editing: null });
  S.me = null;
  store.del('me');
  enter(await askWho());
}

// отладочный доступ из консоли и для автотестов (ничего секретного: только состояние этой вкладки)
Object.defineProperty(window, '__bl', { value: { S, M, rects, um, get editor() { return editor; } } });

void boot();
