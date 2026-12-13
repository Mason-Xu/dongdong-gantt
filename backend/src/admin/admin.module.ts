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
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { User, UserStatus } from '@prisma/client';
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
  @IsInt()
  @Min(1)
  @Max(500)
  maxUses?: number;

  @IsOptional()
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
    if (id === admin.id && (dto.status === 'DISABLED' || dto.isSystemAdmin === false)) {
      throw new BadRequestException('不能停用自己或移除自身的系统管理员权限');
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.canCreateProject !== undefined ? { canCreateProject: dto.canCreateProject } : {}),
        ...(dto.isSystemAdmin !== undefined ? { isSystemAdmin: dto.isSystemAdmin } : {}),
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
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    const code = `DD-${new Date().getFullYear()}-${suffix}`;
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
