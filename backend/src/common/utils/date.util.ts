import { BadRequestException } from '@nestjs/common';

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CN_OFFSET_MS = 8 * 3600 * 1000;

export function toDateOnly(dateStr?: string | null): Date | null {
  if (dateStr === undefined || dateStr === null) return null;
  const trimmed = String(dateStr).trim();
  if (!trimmed) return null;
  const clean = trimmed.slice(0, 10);
  const match = DATE_ONLY_RE.exec(clean);
  if (!match) {
    throw new BadRequestException(`无效日期格式: ${dateStr}（应为 YYYY-MM-DD）`);
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new BadRequestException(`无效日历日期: ${clean}`);
  }
  return dt;
}

export function fmtDateOnly(date?: Date | string | null): string | null {
  if (!date) return null;
  if (typeof date === 'string') return date.slice(0, 10);
  return date.toISOString().slice(0, 10);
}

/** Current YYYY-MM-DD date string in Asia/Shanghai (UTC+8) */
export function todayDateStrCN(now = new Date()): string {
  return new Date(now.getTime() + CN_OFFSET_MS).toISOString().slice(0, 10);
}

/** Format a UTC timestamp as YYYY-MM-DD in Asia/Shanghai (UTC+8) */
export function fmtTimestampDateCN(date?: Date | string | null): string | null {
  if (!date) return null;
  const dt = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(dt.getTime())) return null;
  return new Date(dt.getTime() + CN_OFFSET_MS).toISOString().slice(0, 10);
}

/** Start of day (00:00:00.000+08:00) for a validated YYYY-MM-DD string */
export function startOfDayCN(dateStr: string): Date {
  const valid = toDateOnly(dateStr);
  if (!valid) throw new BadRequestException(`无效开始日期: ${dateStr}`);
  return new Date(`${fmtDateOnly(valid)}T00:00:00.000+08:00`);
}

/** End of day (23:59:59.999+08:00) for a validated YYYY-MM-DD string */
export function endOfDayCN(dateStr: string): Date {
  const valid = toDateOnly(dateStr);
  if (!valid) throw new BadRequestException(`无效结束日期: ${dateStr}`);
  return new Date(`${fmtDateOnly(valid)}T23:59:59.999+08:00`);
}

export function toNum(val: unknown): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return val;
  return Number(val.toString());
}

export function sanitizeUser<T extends { passwordHash?: string; tokenVersion?: number }>(
  user: T,
): Omit<T, 'passwordHash' | 'tokenVersion'> {
  const { passwordHash: _pw, tokenVersion: _tv, ...rest } = user;
  return rest;
}

export function sanitizeCsvCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function normalizeSafeHttpUrl(raw?: string | null, fieldLabel = '链接'): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException(`${fieldLabel}仅支持 http:// 或 https:// 协议`);
    }
    return trimmed;
  } catch (err) {
    if (err instanceof BadRequestException) throw err;
    throw new BadRequestException(`${fieldLabel}格式无效，请以 http:// 或 https:// 开头`);
  }
}

export function serializeAttachment(att: {
  id: string;
  originalName: string;
  storedPath: string;
  mimeType: string;
  sizeBytes: number;
  isImage: boolean;
  createdAt: Date;
}) {
  return {
    id: att.id,
    originalName: att.originalName,
    storedPath: att.storedPath,
    url: `/uploads/${att.storedPath.replace(/\\/g, '/')}`,
    mimeType: att.mimeType,
    sizeBytes: att.sizeBytes,
    isImage: att.isImage,
    createdAt: att.createdAt.toISOString(),
  };
}
