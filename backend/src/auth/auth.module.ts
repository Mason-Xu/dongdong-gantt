import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Global,
  Injectable,
  Module,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Prisma, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Request, Response } from 'express';
import { RateLimit, RateLimitService } from '../common/security/rate-limit.service';
import {
  clearMediaSessionCookie,
  getClientIp,
  getJwtSecret,
  setMediaSessionCookie,
} from '../common/security/security.config';
import { normalizeSafeHttpUrl, sanitizeUser } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';
import { CurrentUser, JwtAuthGuard, UploadAuthGuard } from './jwt-auth.guard';

// Constant dummy hash for timing-attack resistance when username does not exist
const DUMMY_BCRYPT_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8hX4sS2g5C8j5h5j5h5j5h5j5h5j5.';

const PASSWORD_POLICY_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
const PASSWORD_POLICY_MSG = '密码需 8~72 位且同时包含字母与数字';

export class RegisterDto {
  @IsEmail({}, { message: '请输入有效的邮箱地址' })
  @MaxLength(120)
  email: string;

  @IsString()
  @MinLength(2, { message: '用户名至少 2 个字符' })
  @MaxLength(40, { message: '用户名最多 40 个字符' })
  @Matches(/^[a-zA-Z0-9_.-]+$/, { message: '用户名仅支持字母、数字、下划线、点或中划线' })
  username: string;

  @IsString()
  @MinLength(2, { message: '姓名/昵称至少 2 个字符' })
  @MaxLength(40, { message: '姓名/昵称最多 40 个字符' })
  displayName: string;

  @IsString()
  @MinLength(8, { message: PASSWORD_POLICY_MSG })
  @MaxLength(72, { message: PASSWORD_POLICY_MSG })
  @Matches(PASSWORD_POLICY_RE, { message: PASSWORD_POLICY_MSG })
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  inviteCode?: string;
}

export class LoginDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  account: string; // username or email

  @IsString()
  @MinLength(1)
  @MaxLength(72)
  password: string;
}

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  displayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  avatarUrl?: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  oldPassword: string;

  @IsString()
  @MinLength(8, { message: PASSWORD_POLICY_MSG })
  @MaxLength(72, { message: PASSWORD_POLICY_MSG })
  @Matches(PASSWORD_POLICY_RE, { message: PASSWORD_POLICY_MSG })
  newPassword: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async issueTokens(user: Pick<User, 'id' | 'tokenVersion'>) {
    const secret = getJwtSecret();
    const [accessToken, mediaToken] = await Promise.all([
      this.jwt.signAsync(
        { sub: user.id, tv: user.tokenVersion, purpose: 'api' },
        { secret, expiresIn: '14d' },
      ),
      this.jwt.signAsync(
        { sub: user.id, tv: user.tokenVersion, purpose: 'media' },
        { secret, expiresIn: '14d' },
      ),
    ]);
    return { accessToken, mediaToken };
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim();
    const displayName = dto.displayName.trim();
    if (displayName.length < 2) {
      throw new BadRequestException('姓名/昵称至少 2 个有效字符');
    }

    // Hash password outside transaction so advisory lock is held minimally
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const trimmedCode = dto.inviteCode?.trim() || '';

    let user: User;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        // Serialize first-user admin check across concurrent registrations
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(784201)`;

        const exists = await tx.user.findFirst({
          where: { OR: [{ email }, { username }] },
        });
        if (exists) {
          throw new ConflictException('邮箱或用户名已被注册');
        }

        const totalUsers = await tx.user.count();
        const isFirstUser = totalUsers === 0;
        let approvedByInvite = false;

        if (!isFirstUser && trimmedCode) {
          // Atomic conditional invite-code consumption prevents concurrent maxUses bypass
          const updatedCount = await tx.$executeRaw`
            UPDATE "invite_codes"
            SET "used_count" = "used_count" + 1
            WHERE "code" = ${trimmedCode}
              AND "used_count" < "max_uses"
              AND ("expires_at" IS NULL OR "expires_at" > NOW())
          `;
          if (Number(updatedCount) === 0) {
            throw new BadRequestException('邀请码无效、使用次数已用尽或已过期');
          }
          approvedByInvite = true;
        }

        const status = isFirstUser || approvedByInvite ? 'APPROVED' : 'PENDING';
        return tx.user.create({
          data: {
            email,
            username,
            displayName,
            passwordHash,
            status,
            isSystemAdmin: isFirstUser,
            canCreateProject: isFirstUser,
          },
        });
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('邮箱或用户名已被注册');
      }
      throw err;
    }

    if (user.status !== 'APPROVED') {
      return {
        pendingApproval: true,
        message: '注册申请已提交，请等待系统管理员审核通过后登录',
        user: sanitizeUser(user),
        mediaToken: null as string | null,
      };
    }

    const { accessToken, mediaToken } = await this.issueTokens(user);
    return {
      pendingApproval: false,
      accessToken,
      mediaToken,
      user: sanitizeUser(user),
    };
  }

  async login(dto: LoginDto, clientIp = 'unknown') {
    const account = dto.account.trim();
    this.rateLimit.assertLoginNotLocked(account, clientIp);

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ username: account }, { email: account.toLowerCase() }],
      },
    });

    const hashToCompare = user ? user.passwordHash : DUMMY_BCRYPT_HASH;
    const ok = await bcrypt.compare(dto.password, hashToCompare);

    if (!user || !ok) {
      this.rateLimit.recordLoginFailure(account, clientIp);
      throw new UnauthorizedException('账号或密码错误');
    }

    if (user.status === 'PENDING') {
      throw new ForbiddenException('您的注册申请正在等待系统管理员审核，审核通过后即可登录');
    }
    if (user.status === 'DISABLED') {
      throw new ForbiddenException('该账号已被管理员停用');
    }

    this.rateLimit.clearLoginFailure(account);
    const { accessToken, mediaToken } = await this.issueTokens(user);
    return {
      accessToken,
      mediaToken,
      user: sanitizeUser(user),
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const data: Record<string, any> = {};
    if (dto.displayName !== undefined) {
      const trimmed = dto.displayName.trim();
      if (trimmed.length < 2) {
        throw new BadRequestException('姓名/昵称至少 2 个有效字符');
      }
      data.displayName = trimmed;
    }
    if (dto.avatarUrl !== undefined) {
      data.avatarUrl = normalizeSafeHttpUrl(dto.avatarUrl, '头像链接');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
    });
    return sanitizeUser(updated);
  }

  async changePassword(user: User, dto: ChangePasswordDto) {
    const ok = await bcrypt.compare(dto.oldPassword, user.passwordHash);
    if (!ok) throw new BadRequestException('原密码不正确');
    if (dto.oldPassword === dto.newPassword) {
      throw new BadRequestException('新密码不能与原密码相同');
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
    });
    const { accessToken, mediaToken } = await this.issueTokens(updated);
    return {
      message: '密码修改成功，旧设备登录态已自动失效',
      accessToken,
      mediaToken,
    };
  }

  async listDirectory() {
    return this.prisma.user.findMany({
      where: { status: 'APPROVED' },
      select: {
        id: true,
        username: true,
        displayName: true,
        email: true,
        avatarUrl: true,
        isSystemAdmin: true,
        canCreateProject: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }
}

@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @RateLimit(5, 15 * 60 * 1000, 'auth:register')
  @Post('auth/register')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.register(dto);
    if (result.mediaToken) {
      setMediaSessionCookie(req, res, result.mediaToken);
    }
    const { mediaToken: _mt, ...body } = result;
    return body;
  }

  @RateLimit(15, 5 * 60 * 1000, 'auth:login')
  @Post('auth/login')
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(dto, getClientIp(req));
    setMediaSessionCookie(req, res, result.mediaToken);
    const { mediaToken: _mt, ...body } = result;
    return body;
  }

  @Post('auth/logout')
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    clearMediaSessionCookie(req, res);
    return { message: '已安全退出登录' };
  }

  @UseGuards(JwtAuthGuard)
  @Get('auth/me')
  async me(
    @CurrentUser() user: User,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Keep media cookie synchronized for already logged-in SPA users
    const { mediaToken } = await this.auth.issueTokens(user);
    setMediaSessionCookie(req, res, mediaToken);
    return sanitizeUser(user);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('auth/profile')
  updateProfile(@CurrentUser() user: User, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(user.id, dto);
  }

  @RateLimit(5, 15 * 60 * 1000, 'auth:password')
  @UseGuards(JwtAuthGuard)
  @Patch('auth/password')
  async changePassword(
    @CurrentUser() user: User,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.changePassword(user, dto);
    setMediaSessionCookie(req, res, result.mediaToken);
    const { mediaToken: _mt, ...body } = result;
    return body;
  }

  @UseGuards(JwtAuthGuard)
  @Get('users')
  listDirectory() {
    return this.auth.listDirectory();
  }
}

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: getJwtSecret(),
        signOptions: { expiresIn: '14d' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, UploadAuthGuard],
  exports: [JwtModule, JwtAuthGuard, UploadAuthGuard, AuthService],
})
export class AuthModule {}
