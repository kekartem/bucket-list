// HTTP: сессия, вход, загрузка картинок

export interface Session { authed: boolean; doc: string }

export async function getSession(): Promise<Session> {
  const r = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' });
  if (!r.ok) throw new Error('session ' + r.status);
  return r.json();
}

export async function login(password: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await fetch('/api/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    if (r.ok) return { ok: true };
    const j = await r.json().catch(() => ({}));
    return { ok: false, error: j.error || 'Не получилось войти' };
  } catch {
    return { ok: false, error: 'Нет связи с сервером' };
  }
}

export interface Uploaded { src: string; thumb: string; w: number; h: number }
export class UploadError extends Error { constructor(msg: string, public status: number) { super(msg); } }

/** Загрузка с прогрессом (XHR — у fetch до сих пор нет прогресса отправки) */
export function upload(file: Blob, name: string, onProgress?: (p: number) => void): Promise<Uploaded> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');
    xhr.withCredentials = true;
    xhr.responseType = 'json';
    xhr.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response?.src) resolve(xhr.response as Uploaded);
      else reject(new UploadError(xhr.response?.error || 'Не загрузилось', xhr.status));
    };
    xhr.onerror = () => reject(new UploadError('Нет связи', 0));
    const fd = new FormData();
    fd.append('file', file, name);
    xhr.send(fd);
  });
}
