import * as fs from 'fs';

export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.bmp',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.log',
  '.zip',
]);

export const SAFE_INLINE_IMAGES = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp']);

/**
 * Canonical safe MIME map derived strictly from extension (never trust client multipart Content-Type).
 * All non-image documents are forced to application/octet-stream + Content-Disposition: attachment.
 */
export const SAFE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.zip': 'application/zip',
};

export function getCanonicalSafeMime(ext: string): string {
  const lower = ext.toLowerCase();
  if (SAFE_INLINE_IMAGES.has(lower)) {
    return SAFE_MIME_BY_EXT[lower] || 'application/octet-stream';
  }
  return 'application/octet-stream';
}

/**
 * Verify binary magic bytes for inline image extensions to block disguised HTML/JS/script payloads.
 */
export function verifyImageMagicBytes(filePath: string, ext: string): boolean {
  const lower = ext.toLowerCase();
  if (!SAFE_INLINE_IMAGES.has(lower)) return true;

  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    if (bytesRead < 4) return false;

    switch (lower) {
      case '.png':
        return (
          bytesRead >= 8 &&
          buf[0] === 0x89 &&
          buf[1] === 0x50 &&
          buf[2] === 0x4e &&
          buf[3] === 0x47 &&
          buf[4] === 0x0d &&
          buf[5] === 0x0a &&
          buf[6] === 0x1a &&
          buf[7] === 0x0a
        );
      case '.jpg':
      case '.jpeg':
        return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      case '.gif': {
        const sig = buf.subarray(0, 6).toString('ascii');
        return sig === 'GIF87a' || sig === 'GIF89a';
      }
      case '.webp':
        return (
          bytesRead >= 12 &&
          buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buf.subarray(8, 12).toString('ascii') === 'WEBP'
        );
      case '.bmp':
        return buf[0] === 0x42 && buf[1] === 0x4d;
      default:
        return false;
    }
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
  }
}

export const UPLOAD_FOLDER_RE = /^\d{4}-\d{2}$/;
export const UPLOAD_FILENAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{1,8}$/i;
