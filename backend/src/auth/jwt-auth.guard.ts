import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import {
  getJwtSecret,
  MEDIA_COOKIE_NAME,
  parseCookies,
} from '../common/security/security.config';
import { PrismaService } from '../prisma/prisma.module';

export interface JwtPayload {
  sub: string;
  tv?: number;
  purpose?: 'api' | 'media';
}

async function verifyTokenAndLoadUser(
  jwt: JwtService,
  prisma: PrismaService,
  token: string,
  allowMediaToken: boolean,
) {
  let payload: JwtPayload;
  try {
    payload = await jwt.verifyAsync<JwtPayload>(token, {
      secret: getJwtSecret(),
    });
  } catch {
    throw new UnauthorizedException('登录凭证已过期或无效，请重新登录');
  }

  if (!payload?.sub) {
    throw new UnauthorizedException('无效的登录凭证');
  }
  if (!allowMediaToken && payload.purpose === 'media') {
    throw new UnauthorizedException('该凭证仅限媒体附件访问');
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) throw new UnauthorizedException('账号不存在或已失效');

  // Revoke tokens issued before password change / security reset
  const tokenVersion = typeof payload.tv === 'number' ? payload.tv : 0;
  if (tokenVersion !== user.tokenVersion) {
    throw new UnauthorizedException('登录状态已失效（密码已修改），请重新登录');
  }

  if (user.status === 'PENDING') {
    throw new ForbiddenException('账号正在等待系统管理员审核');
  }
  if (user.status === 'DISABLED') {
    throw new ForbiddenException('账号已被停用，请联系管理员');
  }
  return user;
}

/**
 * Primary API guard: accepts ONLY Authorization: Bearer <token> header.
 * Never reads URL query strings or cookies (prevents log leakage & CSRF).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: any }>();
    const header = req.headers['authorization'];
    const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';

    if (!token) {
      throw new UnauthorizedException('请先登录');
    }

    req.user = await verifyTokenAndLoadUser(this.jwt, this.prisma, token, false);
    return true;
  }
}

/**
 * Read-only attachment guard for GET /uploads/:folder/:filename.
 * Accepts Authorization: Bearer <token> OR the Path=/uploads HttpOnly SameSite=Lax media cookie.
 */
@Injectable()
export class UploadAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: any }>();
    const header = req.headers['authorization'];
    let token = '';
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      token = header.slice(7).trim();
    } else {
      const cookies = parseCookies(req.headers['cookie']);
      token = cookies[MEDIA_COOKIE_NAME] || '';
    }

    if (!token) {
      throw new UnauthorizedException('请先登录后查看附件');
    }

    req.user = await verifyTokenAndLoadUser(this.jwt, this.prisma, token, true);
    return true;
  }
}

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest();
  return req.user;
});
