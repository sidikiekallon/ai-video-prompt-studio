import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
const UPLOADS_DIR = path.resolve(STORAGE_ROOT, 'uploads');
const OUTPUTS_DIR = path.resolve(STORAGE_ROOT, 'outputs');

for (const dir of [STORAGE_ROOT, UPLOADS_DIR, OUTPUTS_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const SIGNING_SECRET =
  process.env['MEDIA_SIGNING_SECRET'] || crypto.randomBytes(32).toString('hex');

export type MediaBucket = 'uploads' | 'outputs';

function getBucketDir(bucket: MediaBucket): string {
  return bucket === 'uploads' ? UPLOADS_DIR : OUTPUTS_DIR;
}

export function sanitizeFilename(raw: string): string {
  const base = path.basename(raw).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!base || base === '.' || base === '..') {
    throw new Error('Invalid filename.');
  }
  return base;
}

export function resolveSafeMediaPath(bucket: MediaBucket, filename: string): string {
  const safeName = sanitizeFilename(filename);
  const baseDir = getBucketDir(bucket);
  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Forbidden path traversal attempt.');
  }
  return resolved;
}

export function saveMediaBuffer(
  bucket: MediaBucket,
  buffer: Buffer,
  ext: string,
  prefix = 'smk',
): string {
  const cleanExt = ext.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
  const filename = `${prefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${cleanExt}`;
  const filePath = resolveSafeMediaPath(bucket, filename);
  fs.writeFileSync(filePath, buffer);
  return filename;
}

export function readMediaBuffer(bucket: MediaBucket, filename: string): Buffer | null {
  try {
    const filePath = resolveSafeMediaPath(bucket, filename);
    if (!fs.existsSync(filePath)) return null;
    return fs.readFileSync(filePath);
  } catch {
    return null;
  }
}

export function deleteMediaFile(bucket: MediaBucket, filename: string): void {
  try {
    const filePath = resolveSafeMediaPath(bucket, filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    console.warn('Could not remove media file:', err);
  }
}

export function detectImageMimeFromBytes(buffer: Buffer): { mime: string; ext: string } | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

export function detectVideoMimeFromBytes(buffer: Buffer): { mime: string; ext: string } | null {
  if (buffer.length < 12) return null;
  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return { mime: 'video/webm', ext: 'webm' };
  }
  // MP4 / ISO BMFF ftyp box at bytes 4..8
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { mime: 'video/mp4', ext: 'mp4' };
  }
  return null;
}

export function signMediaUrl(
  bucket: MediaBucket,
  filename: string,
  ttlSeconds = 60 * 60 * 6,
): string {
  const safeName = sanitizeFilename(filename);
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${bucket}:${safeName}:${expires}`;
  const sig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(payload)
    .digest('hex');
  return `/api/media/${bucket}/${encodeURIComponent(safeName)}?expires=${expires}&sig=${sig}`;
}

export function verifyMediaSignature(
  bucket: MediaBucket,
  filename: string,
  expiresStr: string,
  sig: string,
): boolean {
  const expires = Number.parseInt(expiresStr, 10);
  if (!Number.isFinite(expires) || expires < Math.floor(Date.now() / 1000)) {
    return false;
  }
  try {
    const safeName = sanitizeFilename(filename);
    const payload = `${bucket}:${safeName}:${expires}`;
    const expected = crypto
      .createHmac('sha256', SIGNING_SECRET)
      .update(payload)
      .digest('hex');
    const a = Buffer.from(sig, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length || a.length === 0) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function getMimeFromExt(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'application/octet-stream';
}
