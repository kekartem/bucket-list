// Вход по общему паролю: подписанная httpOnly-кука на год, привязанная к версии пароля.
// Сменили APP_PASSWORD → версия другая → все устройства разлогинены.
import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

const COOKIE = 'bl_session';
const YEAR_MS = 365 * 24 * 3600 * 1000;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 10;

const sha = (s: string) => crypto.createHash('sha256').update(s).digest();

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* битая кука */ }
  }
  return out;
}

export function createAuth(opts: { password: string; secret: string }) {
  const pwHash = sha(opts.password);
  const pwVersion = crypto.createHmac('sha256', opts.secret).update(opts.password).digest('base64url').slice(0, 12);
  const sign = (data: string) => crypto.createHmac('sha256', opts.secret).update(data).digest('base64url');
  const fails = new Map<string, { n: number; first: number }>();

  function token(): string {
    const data = `${pwVersion}.${Date.now()}`;
    return `${data}.${sign(data)}`;
  }
  function valid(tok: string | undefined): boolean {
    if (!tok) return false;
    const i = tok.lastIndexOf('.');
    if (i < 0) return false;
    const data = tok.slice(0, i), sig = tok.slice(i + 1);
    const good = sign(data);
    if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return false;
    const [ver, iat] = data.split('.');
    return ver === pwVersion && Date.now() - Number(iat) < YEAR_MS;
  }
  const check = (cookieHeader: string | undefined) => valid(parseCookies(cookieHeader)[COOKIE]);
  const secureReq = (req: Request) => req.secure || req.headers['x-forwarded-proto'] === 'https';

  return {
    check,
    require(req: Request, res: Response, next: NextFunction) {
      if (check(req.headers.cookie)) return next();
      res.status(401).json({ error: 'auth' });
    },
    login(req: Request, res: Response) {
      const ip = req.ip || 'unknown';
      const now = Date.now();
      const f = fails.get(ip);
      if (f && now - f.first < WINDOW_MS && f.n >= MAX_FAILS) {
        res.status(429).json({ error: 'Слишком много попыток — подожди 10 минут' });
        return;
      }
      const given = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!given || !crypto.timingSafeEqual(sha(given), pwHash)) {
        if (!f || now - f.first >= WINDOW_MS) fails.set(ip, { n: 1, first: now });
        else f.n++;
        res.status(401).json({ error: 'Не тот пароль' });
        return;
      }
      fails.delete(ip);
      res.cookie(COOKIE, token(), { httpOnly: true, sameSite: 'lax', secure: secureReq(req), maxAge: YEAR_MS, path: '/' });
      res.json({ ok: true });
    },
    logout(req: Request, res: Response) {
      res.clearCookie(COOKIE, { path: '/', sameSite: 'lax', secure: secureReq(req), httpOnly: true });
      res.json({ ok: true });
    },
  };
}
