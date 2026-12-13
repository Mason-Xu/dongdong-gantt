import { Request, Response } from 'express';

const WEAK_PLACEHOLDER_SECRETS = new Set([
  'dongdong-gantt-jwt-secret-change-in-prod',
  'dongdong-prod-jwt-secret-please-customize',
  'change-me',
  'secret',
  'jwt-secret',
  '123456',
]);

let cachedJwtSecret: string | null = null;

export function getJwtSecret(): string {
  if (cachedJwtSecret) return cachedJwtSecret;

  const envSecret = (process.env.JWT_SECRET || '').trim();
  const isProd = process.env.NODE_ENV === 'production';

  if (envSecret && envSecret.length >= 32 && !WEAK_PLACEHOLDER_SECRETS.has(envSecret)) {
    cachedJwtSecret = envSecret;
    return cachedJwtSecret;
  }

  if (isProd) {
    throw new Error(
      '[SECURITY FATAL] 生产环境禁止使用缺失、过短(<32位)或默认占位符 JWT_SECRET！' +
        '请先运行 scripts/init-env.sh (Linux) 或 scripts/init-env.ps1 (Windows) 生成强随机密钥后重启。',
    );
  }

  // Dev / Jest test fallback only (never allowed when NODE_ENV=production)
  cachedJwtSecret = envSecret || 'dev-only-non-prod-jwt-secret-do-not-use-on-internet-0001';
  return cachedJwtSecret;
}

export const MEDIA_COOKIE_NAME = 'dd_gantt_media';

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function isRequestHttps(req: Request): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return Boolean(req.secure || proto === 'https');
}

export function setMediaSessionCookie(req: Request, res: Response, mediaToken: string): void {
  const secure = isRequestHttps(req);
  const parts = [
    `${MEDIA_COOKIE_NAME}=${encodeURIComponent(mediaToken)}`,
    'Path=/uploads',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${14 * 24 * 3600}`,
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearMediaSessionCookie(req: Request, res: Response): void {
  const secure = isRequestHttps(req);
  const parts = [
    `${MEDIA_COOKIE_NAME}=`,
    'Path=/uploads',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function getClientIp(req: Request): string {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return ip.replace(/^::ffff:/, '');
}
