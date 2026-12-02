// Тосты и окно подтверждения
import { $, esc } from './util';

let toastT = 0;
export function toast(msg: string, action?: { label: string; fn: () => void }) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button>${esc(action.label)}</button>` : '');
  if (action) (el.querySelector('button') as HTMLButtonElement).onclick = () => { el.classList.remove('show'); action.fn(); };
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = window.setTimeout(() => el.classList.remove('show'), action ? 5200 : 2800);
}

let modalResolve: ((v: boolean) => void) | null = null;
export function confirmBox(title: string, text: string, ok: string): Promise<boolean> {
  const modal = $('#modal');
  return new Promise(res => {
    modalResolve = res;
    modal.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="actions"><button class="btn ghost" data-r="0">Отмена</button><button class="btn danger" data-r="1">${esc(ok)}</button></div></div>`;
    modal.hidden = false;
    (modal.querySelector('[data-r="1"]') as HTMLButtonElement).focus();
  });
}
export function closeModal(v: boolean) {
  const modal = $('#modal');
  modal.hidden = true;
  if (modalResolve) { const r = modalResolve; modalResolve = null; r(v); }
}
export function initCommon() {
  const modal = $('#modal');
  modal.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('[data-r]') as HTMLElement | null;
    if (b) closeModal(b.dataset.r === '1'); else if (e.target === modal) closeModal(false);
  });
  addEventListener('keydown', e => { if (!modal.hidden && e.key === 'Escape') { e.preventDefault(); closeModal(false); } }, true);
}
