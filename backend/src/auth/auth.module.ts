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
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import { sanitizeUser } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';
import { CurrentUser, JWT_SECRET, JwtAuthGuard } from './jwt-auth.guard';

export class RegisterDto {
  @IsEmail({}, { message: '请输入有效的邮箱地址' })
  email: string;

  @IsString()
  @MinLength(2, { message: '用户名至少 2 个字符' })
  username: string;

  @IsString()
  @MinLength(2, { message: '姓名/昵称至少 2 个字符' })
  displayName: string;

  @IsString()
  @MinLength(6, { message: '密码至少 6 位' })
  password: string;

  @IsOptional()
  @IsString()
  inviteCode?: string;
}

export class LoginDto {
  @IsString()
  account: string; // username or email

  @IsString()
  password: string;
}

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  displayName?: string;

  @IsOptional()
  @IsString()
  avatarUrl?: string;
}

export class ChangePasswordDto {
  @IsString()
  oldPassword: string;

  @IsString()
  @MinLength(6)
  newPassword: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim();
    const exists = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
    });
    if (exists) {
      throw new ConflictException('邮箱或用户名已被注册');
    }

    const totalUsers = await this.prisma.user.count();
    const isFirstUser = totalUsers === 0;
    let approvedByInvite = false;
    let inviteId: string | null = null;

    if (!isFirstUser && dto.inviteCode?.trim()) {
      const code = dto.inviteCode.trim();
      const invite = await this.prisma.inviteCode.findUnique({ where: { code } });
      if (!invite) {
        throw new BadRequestException('邀请码无效');
      }
      if (invite.usedCount >= invite.maxUses) {
        throw new BadRequestException('该邀请码使用次数已用尽');
      }
      if (invite.expiresAt && invite.expiresAt < new Date()) {
        throw new BadRequestException('该邀请码已过期');
      }
      approvedByInvite = true;
      inviteId = invite.id;
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const status = isFirstUser || approvedByInvite ? 'APPROVED' : 'PENDING';

    const user = await this.prisma.$transaction(async (tx) => {
      if (inviteId) {
        await tx.inviteCode.update({
          where: { id: inviteId },
          data: { usedCount: { increment: 1 } },
        });
      }
      return tx.user.create({
        data: {
          email,
          username,
          displayName: dto.displayName.trim(),
          passwordHash,
          status,
          isSystemAdmin: isFirstUser,
          canCreateProject: isFirstUser,
        },
      });
    });

    if (user.status !== 'APPROVED') {
      return {
        pendingApproval: true,
        message: '注册申请已提交，请等待系统管理员审核通过后登录',
        user: sanitizeUser(user),
      };
    }

    const accessToken = await this.jwt.signAsync({ sub: user.id });
    return {
      pendingApproval: false,
      accessToken,
      user: sanitizeUser(user),
    };
  }

  async login(dto: LoginDto) {
    const account = dto.account.trim();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ username: account }, { email: account.toLowerCase() }],
      },
    });
    if (!user) {
      throw new UnauthorizedException('账号或密码错误');
    }

    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('账号或密码错误');
    }

    if (user.status === 'PENDING') {
      throw new ForbiddenException('您的注册申请正在等待系统管理员审核，审核通过后即可登录');
    }
    if (user.status === 'DISABLED') {
      throw new ForbiddenException('该账号已被管理员停用');
    }

    const accessToken = await this.jwt.signAsync({ sub: user.id });
    return {
      accessToken,
      user: sanitizeUser(user),
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.displayName ? { displayName: dto.displayName.trim() } : {}),
        ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl } : {}),
      },
    });
    return sanitizeUser(updated);
  }

  async changePassword(user: User, dto: ChangePasswordDto) {
    const ok = await bcrypt.compare(dto.oldPassword, user.passwordHash);
    if (!ok) throw new BadRequestException('原密码不正确');
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });
    return { message: '密码修改成功' };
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

  @Post('auth/register')
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('auth/login')
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('auth/me')
  me(@CurrentUser() user: User) {
    return sanitizeUser(user);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('auth/profile')
  updateProfile(@CurrentUser() user: User, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(user.id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('auth/password')
  changePassword(@CurrentUser() user: User, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user, dto);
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
    JwtModule.register({
      secret: JWT_SECRET,
      signOptions: { expiresIn: '14d' },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard],
  exports: [JwtModule, JwtAuthGuard, AuthService],
})
export class AuthModule {}
