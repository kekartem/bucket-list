// Картинки: перетаскивание на доску, вставка из буфера, кнопка. HEIC с айфона — в JPEG прямо в браузере.
// Пока грузится: у меня локальное превью с прогрессом, у партнёра — заглушка «Загружается…».
import { upload, UploadError } from './api';
import { M, addObj, nextZ, patchQuiet, type Obj } from './model';
import { S } from './state';
import { um } from './sync';
import { MAX_UPLOAD_BYTES } from './consts';
import { $, clamp, uid } from './util';
import { localPreviews, uploadProgress, requestRender, setSelection, viewCenterWorld, worldPointFromClient, dropTargetAt, setDropTarget, pasteObjectsIfAny } from './board';
import { toast } from './ui-common';

const pending = new Map<string, { blob: Blob; name: string }>();
const isHeic = (f: File) => /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);
const isImage = (f: File) => f.type.startsWith('image/') || /\.(hei[cf]|jpe?g|png|gif|webp|avif|svg)$/i.test(f.name);

function imgDims(url: string): Promise<{ w: number; h: number }> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth || 800, h: i.naturalHeight || 600 }); i.onerror = rej; i.src = url; });
}
async function heicToJpeg(f: File): Promise<Blob> {
  const { default: heic2any } = await import('heic2any');
  const out = await heic2any({ blob: f, toType: 'image/jpeg', quality: 0.9 });
  return Array.isArray(out) ? out[0] : out;
}

export async function addImages(files: File[], at: { plan: string; x: number; y: number } | null) {
  const target = at || viewCenterWorld();
  const plan = M.plans.get(target.plan);
  if (!plan || !S.me) return;
  const ids: string[] = [];
  let off = 0;
  for (const f of files) {
    if (!isImage(f)) { toast('Это не картинка'); continue; }
    if (f.size > MAX_UPLOAD_BYTES) { toast(`«${f.name}» больше 25 МБ`); continue; }
    let blob: Blob = f, name = f.name || 'image';
    if (isHeic(f)) {
      try { blob = await heicToJpeg(f); name = name.replace(/\.hei[cf]$/i, '') + '.jpg'; }
      catch { toast('Не получилось открыть HEIC'); continue; }
    }
    const url = URL.createObjectURL(blob);
    let dim: { w: number; h: number };
    try { dim = await imgDims(url); } catch { URL.revokeObjectURL(url); toast(`«${name}» не открывается`); continue; }
    let W = Math.min(dim.w, 640), H = (W * dim.h) / dim.w;
    const k = Math.min(1, (plan.w * 0.8) / W, (plan.h * 0.8) / H);
    W = Math.round(W * k); H = Math.round(H * k);
    const id = uid();
    const o: Obj = {
      id, plan: plan.id, type: 'image', w: W, h: H, z: nextZ(plan.id),
      x: Math.round(clamp(target.x - W / 2 + off, 0, Math.max(0, plan.w - W))), y: Math.round(clamp(target.y - H / 2 + off, 0, Math.max(0, plan.h - H))),
      status: 'uploading', upBy: S.me, upAt: Date.now(),
    };
    localPreviews.set(id, url); uploadProgress.set(id, 0); pending.set(id, { blob, name });
    um.stopCapturing(); addObj(o); um.stopCapturing();
    ids.push(id); off += 36;
    void send(id);
  }
  if (ids.length) setSelection(ids);
}

function cleanup(id: string) {
  const url = localPreviews.get(id);
  if (url) URL.revokeObjectURL(url);
  localPreviews.delete(id); uploadProgress.delete(id); pending.delete(id);
}
const preload = (src: string) => new Promise<void>(res => { const i = new Image(); i.onload = () => res(); i.onerror = () => res(); i.src = src; });

async function send(id: string) {
  const p = pending.get(id); if (!p) return;
  if (!navigator.onLine) { addEventListener('online', () => void send(id), { once: true }); return; }
  try {
    const r = await upload(p.blob, p.name, frac => { uploadProgress.set(id, frac); requestRender({ objs: [id] }); });
    if (!M.objs.has(id)) { cleanup(id); return; } // пока грузилось — удалили
    await preload(r.thumb);
    patchQuiet(id, { src: r.src, thumb: r.thumb, status: undefined, upAt: undefined, err: undefined });
    await preload(r.src);
    cleanup(id);
    requestRender({ objs: [id] });
  } catch (e) {
    const err = e as UploadError;
    if (err.status === 0) { addEventListener('online', () => void send(id), { once: true }); return; }
    if (M.objs.has(id)) patchQuiet(id, { status: 'error', err: err.message });
    toast(err.message || 'Картинка не загрузилась');
  }
}
export function retryUpload(id: string) {
  if (!pending.has(id)) { toast('Файл уже недоступен — добавь картинку заново'); return; }
  patchQuiet(id, { status: 'uploading', upAt: Date.now(), err: undefined });
  uploadProgress.set(id, 0);
  void send(id);
}

export function initImages() {
  const board = $('#board'), file = $('#file') as HTMLInputElement;
  file.addEventListener('change', () => { const fs = [...(file.files || [])]; file.value = ''; if (fs.length) void addImages(fs, null); });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => e.preventDefault());
  board.addEventListener('dragover', e => {
    if (!S.me || !e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    setDropTarget(dropTargetAt(e.clientX, e.clientY));
  });
  board.addEventListener('dragleave', e => { if (!board.contains(e.relatedTarget as Node)) setDropTarget(null); });
  board.addEventListener('drop', e => {
    e.preventDefault(); setDropTarget(null);
    if (!S.me || !e.dataTransfer) return;
    const fs = [...e.dataTransfer.files];
    if (!fs.length) return;
    if (!fs.some(isImage)) { toast('Сюда можно перетащить только картинки'); return; }
    void addImages(fs.filter(isImage), worldPointFromClient(e.clientX, e.clientY));
  });
  addEventListener('paste', e => {
    if (!S.me) return;
    const t = e.target as HTMLElement;
    if (S.editingId || t.closest?.('input, textarea, [contenteditable="true"]')) return;
    const fs = [...(e.clipboardData?.files || [])].filter(isImage);
    if (fs.length) { e.preventDefault(); void addImages(fs, null); return; }
    if (pasteObjectsIfAny()) e.preventDefault();
  });
  $('#world').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('[data-retry]');
    if (!b) return;
    const id = (b.closest('.obj') as HTMLElement | null)?.dataset.id;
    if (id) retryUpload(id);
  });
  // не теряем картинки, которые ещё грузятся
  addEventListener('beforeunload', e => { if (pending.size) { e.preventDefault(); e.returnValue = ''; } });
}
