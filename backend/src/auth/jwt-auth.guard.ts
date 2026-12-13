import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.module';

export const JWT_SECRET = process.env.JWT_SECRET || 'dongdong-gantt-jwt-secret-change-in-prod';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    const queryToken: string | undefined = req.query?.token;
    let token = '';
    if (header && header.startsWith('Bearer ')) {
      token = header.slice(7);
    } else if (queryToken) {
      token = queryToken;
    }
    if (!token) {
      throw new UnauthorizedException('请先登录');
    }

    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token, {
        secret: JWT_SECRET,
      });
      const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user) throw new UnauthorizedException('账号不存在或已失效');
      if (user.status === 'PENDING') {
        throw new ForbiddenException('账号正在等待系统管理员审核');
      }
      if (user.status === 'DISABLED') {
        throw new ForbiddenException('账号已被停用，请联系管理员');
      }
      req.user = user;
      return true;
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      throw new UnauthorizedException('登录凭证已过期，请重新登录');
    }
  }
}

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest();
  return req.user;
});
