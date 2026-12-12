import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'text/plain',
  'application/json',
  'text/json',
  'application/octet-stream', // Some browsers/OS send octet-stream for .txt/.json
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.txt', '.json']);

export function ensureUploadsDir(): void {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureUploadsDir();
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const uploadInstance = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mimeOk = !file.mimetype || ALLOWED_MIME_TYPES.has(file.mimetype);
    if (!ALLOWED_EXTENSIONS.has(ext) || !mimeOk) {
      cb(
        new Error(
          'Unsupported file format. Please upload PDF, TXT, JPG, JPEG, PNG, or JSON files.'
        )
      );
      return;
    }
    cb(null, true);
  },
});

export function verifyFileMagicBytes(
  filePath: string,
  mimeType: string,
  originalFilename?: string
): boolean {
  try {
    const ext = originalFilename ? path.extname(originalFilename).toLowerCase() : '';
    const stat = fs.statSync(filePath);
    if (stat.size === 0) return false;

    if (ext === '.txt' || mimeType === 'text/plain') {
      const sample = fs.readFileSync(filePath).subarray(0, 4096);
      // Reject binary files disguised as .txt (null bytes)
      return !sample.includes(0x00);
    }

    if (ext === '.json' || mimeType === 'application/json' || mimeType === 'text/json') {
      const raw = fs.readFileSync(filePath, 'utf-8');
      JSON.parse(raw);
      return true;
    }

    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(1024);
    const bytesRead = fs.readSync(fd, buf, 0, 1024, 0);
    fs.closeSync(fd);
    if (bytesRead < 4) return false;

    if (ext === '.pdf' || mimeType === 'application/pdf') {
      return buf.subarray(0, bytesRead).toString('latin1').includes('%PDF-');
    }
    if (ext === '.png' || mimeType === 'image/png') {
      return (
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47
      );
    }
    if (ext === '.jpg' || ext === '.jpeg' || mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    return false;
  } catch {
    return false;
  }
}

export function safeResolveUploadPath(storageKey: string): string | null {
  if (!storageKey || !/^[a-zA-Z0-9._-]+$/.test(storageKey)) {
    return null;
  }
  const resolved = path.resolve(UPLOADS_DIR, storageKey);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function deleteUploadedFileSafely(storageKey: string | null | undefined): void {
  if (!storageKey) return;
  const resolved = safeResolveUploadPath(storageKey);
  if (resolved && fs.existsSync(resolved)) {
    try {
      fs.unlinkSync(resolved);
    } catch {
      // ignore cleanup failure
    }
  }
}

export function handleInvoiceUpload(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  uploadInstance.single('file')(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({
          error: 'File exceeds the 15 MB size limit. Please upload a smaller invoice file.',
        });
        return;
      }
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }
    if (err instanceof Error) {
      res.status(400).json({ error: err.message });
      return;
    }
    next();
  });
}
