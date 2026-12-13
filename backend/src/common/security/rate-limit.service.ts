import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleDestroy,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { getClientIp } from './security.config';

export interface RateLimitRule {
  max: number;
  windowMs: number;
  keyPrefix?: string;
}

export const RATE_LIMIT_META = 'dd_rate_limit';

export const RateLimit = (max: number, windowMs: number, keyPrefix?: string) =>
  SetMetadata(RATE_LIMIT_META, { max, windowMs, keyPrefix } as RateLimitRule);

interface Bucket {
  count: number;
  resetAt: number;
}

interface LoginFailureState {
  failures: number;
  lockedUntil: number;
  windowResetAt: number;
}

@Injectable()
export class RateLimitService implements OnModuleDestroy {
  private readonly buckets = new Map<string, Bucket>();
  private readonly loginFailures = new Map<string, LoginFailureState>();
  private readonly cleanupTimer: NodeJS.Timeout;

  // Brute-force lockout thresholds
  private readonly MAX_ACCOUNT_FAILURES = 5;
  private readonly MAX_IP_LOGIN_FAILURES = 15;
  private readonly LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

  constructor() {
    this.cleanupTimer = setInterval(() => this.prune(), 5 * 60 * 1000);
    this.cleanupTimer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.cleanupTimer);
  }

  consume(key: string, max: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const cur = this.buckets.get(key);
    if (!cur || cur.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }
    if (cur.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((cur.resetAt - now) / 1000));
      return { allowed: false, retryAfterSec };
    }
    cur.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  assertLoginNotLocked(account: string, ip: string): void {
    const now = Date.now();
    const accKey = `acc:${account.trim().toLowerCase()}`;
    const ipKey = `ip:${ip}`;

    for (const key of [accKey, ipKey]) {
      const st = this.loginFailures.get(key);
      if (st && st.lockedUntil > now) {
        const mins = Math.max(1, Math.ceil((st.lockedUntil - now) / 60000));
        throw new HttpException(
          `登录失败次数过多，已触发防暴力破解保护，请约 ${mins} 分钟后再试`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  recordLoginFailure(account: string, ip: string): void {
    const now = Date.now();
    this.bumpFailure(`acc:${account.trim().toLowerCase()}`, this.MAX_ACCOUNT_FAILURES, now);
    this.bumpFailure(`ip:${ip}`, this.MAX_IP_LOGIN_FAILURES, now);
  }

  clearLoginFailure(account: string): void {
    this.loginFailures.delete(`acc:${account.trim().toLowerCase()}`);
  }

  private bumpFailure(key: string, limit: number, now: number): void {
    const cur = this.loginFailures.get(key);
    if (!cur || cur.windowResetAt <= now) {
      this.loginFailures.set(key, {
        failures: 1,
        lockedUntil: 0,
        windowResetAt: now + this.LOCKOUT_MS,
      });
      return;
    }
    cur.failures += 1;
    if (cur.failures >= limit) {
      cur.lockedUntil = now + this.LOCKOUT_MS;
      cur.windowResetAt = cur.lockedUntil;
    }
  }

  private prune(): void {
    const now = Date.now();
    for (const [k, v] of this.buckets.entries()) {
      if (v.resetAt <= now) this.buckets.delete(k);
    }
    for (const [k, v] of this.loginFailures.entries()) {
      if (v.windowResetAt <= now && v.lockedUntil <= now) this.loginFailures.delete(k);
    }
  }
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimitService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true') {
      return true;
    }
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse();
    const ip = getClientIp(req);

    const rule = this.reflector.getAllAndOverride<RateLimitRule | undefined>(RATE_LIMIT_META, [
      context.getHandler(),
      context.getClass(),
    ]);

    // Global baseline: 300 req/min per IP; tighter when route declares @RateLimit
    const max = rule?.max ?? 300;
    const windowMs = rule?.windowMs ?? 60_000;
    const prefix = rule?.keyPrefix ?? (rule ? `${req.method}:${req.route?.path || req.path}` : 'global');
    const key = `${prefix}:${ip}`;

    const result = this.limiter.consume(key, max, windowMs);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      throw new HttpException(
        `请求过于频繁，请 ${result.retryAfterSec} 秒后再试`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
