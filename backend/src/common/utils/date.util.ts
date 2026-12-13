export function toDateOnly(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const clean = dateStr.slice(0, 10);
  return new Date(`${clean}T00:00:00.000Z`);
}

export function fmtDateOnly(date?: Date | string | null): string | null {
  if (!date) return null;
  if (typeof date === 'string') return date.slice(0, 10);
  return date.toISOString().slice(0, 10);
}

export function toNum(val: unknown): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return val;
  return Number(val.toString());
}

export function sanitizeUser<T extends { passwordHash?: string }>(user: T): Omit<T, 'passwordHash'> {
  const { passwordHash: _pw, ...rest } = user;
  return rest;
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
