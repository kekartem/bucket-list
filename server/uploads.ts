// Загрузка картинок: поворот по EXIF, без метаданных (геоданные), WebP ≤2560px + превью 512px.
// Имя файла — хэш содержимого: одинаковые картинки не дублируются, кэш можно держать вечно.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { MAX_UPLOAD_BYTES } from '../shared/consts';

export function uploadRouter(dir: string) {
  const router = express.Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });

  router.post('/', upload.single('file'), async (req, res) => {
    const f = req.file;
    if (!f) { res.status(400).json({ error: 'Нет файла' }); return; }
    try {
      const hash = crypto.createHash('sha256').update(f.buffer).digest('hex').slice(0, 32);
      const full = path.join(dir, `${hash}.webp`);
      const thumb = path.join(dir, `${hash}_512.webp`);
      if (!fs.existsSync(full) || !fs.existsSync(thumb)) {
        const base = sharp(f.buffer, { animated: true, failOn: 'none' }).rotate();
        await base.metadata(); // бросит ошибку, если это не картинка
        const tmpFull = `${full}.${process.pid}.tmp`, tmpThumb = `${thumb}.${process.pid}.tmp`;
        await base.clone().resize({ width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(tmpFull);
        await base.clone().resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true }).webp({ quality: 72 }).toFile(tmpThumb);
        fs.renameSync(tmpFull, full);
        fs.renameSync(tmpThumb, thumb);
      }
      const m = await sharp(full).metadata();
      res.json({ src: `/u/${hash}.webp`, thumb: `/u/${hash}_512.webp`, w: m.width, h: m.pageHeight || m.height });
    } catch {
      res.status(415).json({ error: 'Это не картинка или формат не поддерживается' });
    }
  });

  router.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Файл больше 25 МБ' : 'Не удалось принять файл' });
      return;
    }
    next(err);
  });
  return router;
}
