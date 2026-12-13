import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { User, UserStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { randomBytes } from 'crypto';
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { sanitizeUser } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';

@Injectable()
export class SystemAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    if (!req.user?.isSystemAdmin) {
      throw new ForbiddenException('仅系统管理员可执行此操作');
    }
    return true;
  }
}

export class AdminUpdateUserDto {
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsBoolean()
  canCreateProject?: boolean;

  @IsOptional()
  @IsBoolean()
  isSystemAdmin?: boolean;
}

export class CreateInviteDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  maxUses?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  expiresInDays?: number;
}

@UseGuards(JwtAuthGuard, SystemAdminGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('users')
  async listUsers() {
    const list = await this.prisma.user.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
    return list.map(sanitizeUser);
  }

  @Patch('users/:id')
  async updateUser(
    @CurrentUser() admin: User,
    @Param('id') id: string,
    @Body() dto: AdminUpdateUserDto,
  ) {
    if (
      id === admin.id &&
      ((dto.status !== undefined && dto.status !== 'APPROVED') || dto.isSystemAdmin === false)
    ) {
      throw new BadRequestException('不能停用/降级自己或移除自身的系统管理员权限');
    }

    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('用户不存在');

    const shouldRevokeTokens = dto.status !== undefined && dto.status !== 'APPROVED';

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.canCreateProject !== undefined ? { canCreateProject: dto.canCreateProject } : {}),
        ...(dto.isSystemAdmin !== undefined ? { isSystemAdmin: dto.isSystemAdmin } : {}),
        ...(shouldRevokeTokens ? { tokenVersion: { increment: 1 } } : {}),
      },
    });
    return sanitizeUser(updated);
  }

  @Get('invites')
  async listInvites() {
    return this.prisma.inviteCode.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  @Post('invites')
  async createInvite(@CurrentUser() admin: User, @Body() dto: CreateInviteDto) {
    // 64-bit cryptographic entropy (16 hex chars) prevents invite-code brute forcing
    const raw = randomBytes(8).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
    const code = `DD-${new Date().getFullYear()}-${formatted}`;
    const expiresAt = dto.expiresInDays
      ? new Date(Date.now() + dto.expiresInDays * 86400000)
      : null;

    return this.prisma.inviteCode.create({
      data: {
        code,
        maxUses: dto.maxUses ?? 5,
        expiresAt,
        createdById: admin.id,
      },
    });
  }
}

@Module({
  controllers: [AdminController],
  providers: [SystemAdminGuard],
})
export class AdminModule {}
