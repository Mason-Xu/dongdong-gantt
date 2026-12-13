import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { RequirementStatus, TaskPriority, User } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionService } from '../common/permissions/permission.service';
import {
  fmtDateOnly,
  normalizeSafeHttpUrl,
  serializeAttachment,
  toDateOnly,
  toNum,
} from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsModule, ProjectsService } from '../projects/projects.module';

export class CreateRequirementDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  externalUrl?: string;

  @IsOptional()
  @IsString()
  iterationId?: string | null;

  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @IsOptional()
  @IsEnum(RequirementStatus)
  status?: RequirementStatus;

  @IsOptional()
  @IsString()
  phaseId?: string | null;

  @IsOptional()
  @IsString()
  milestoneId?: string | null;

  @IsOptional()
  @IsString()
  targetDate?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  attachmentIds?: string[];
}

export class UpdateRequirementDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  externalUrl?: string | null;

  @IsOptional()
  @IsString()
  iterationId?: string | null;

  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @IsOptional()
  @IsEnum(RequirementStatus)
  status?: RequirementStatus;

  @IsOptional()
  @IsString()
  phaseId?: string | null;

  @IsOptional()
  @IsString()
  milestoneId?: string | null;

  @IsOptional()
  @IsString()
  targetDate?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  attachmentIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  removeAttachmentIds?: string[];
}

@Injectable()
export class RequirementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    private readonly perms: PermissionService,
  ) {}

  private serializeReq(r: any) {
    const activeTasks = (r.tasks ?? []).filter(
      (t: any) => !t.deletedAt && t.projectId === r.projectId,
    );
    const doneTasks = activeTasks.filter((t: any) => t.status === 'DONE');
    const est = activeTasks.reduce((s: number, t: any) => s + toNum(t.estimatedHours), 0);
    const act = activeTasks.reduce((s: number, t: any) => s + toNum(t.actualHours), 0);
    const avg = activeTasks.length
      ? Math.round(activeTasks.reduce((s: number, t: any) => s + t.progress, 0) / activeTasks.length)
      : r.status === 'DONE'
        ? 100
        : 0;

    return {
      id: r.id,
      projectId: r.projectId,
      iterationId: r.iterationId,
      code: r.code,
      title: r.title,
      description: r.description,
      externalUrl: r.externalUrl,
      priority: r.priority,
      status: r.status,
      phaseId: r.phaseId,
      milestoneId: r.milestoneId,
      targetDate: fmtDateOnly(r.targetDate),
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      creator: r.creator,
      attachments: (r.attachments ?? []).map(serializeAttachment),
      taskCount: activeTasks.length,
      doneTaskCount: doneTasks.length,
      avgProgress: avg,
      estimatedHours: +est.toFixed(1),
      actualHours: +act.toFixed(1),
    };
  }

  async getById(reqId: string) {
    const req = await this.prisma.requirement.findFirst({
      where: { id: reqId, deletedAt: null },
      include: {
        creator: { select: { id: true, displayName: true, username: true } },
        attachments: true,
        tasks: {
          where: { deletedAt: null },
          select: {
            id: true,
            projectId: true,
            status: true,
            progress: true,
            estimatedHours: true,
            actualHours: true,
            deletedAt: true,
          },
        },
      },
    });
    if (!req) throw new NotFoundException('需求不存在');
    return this.serializeReq(req);
  }

  async listByProject(
    projectId: string,
    opts: { iterationId?: string; statusScope?: string; q?: string },
  ) {
    const where: any = { projectId, deletedAt: null };
    if (opts.iterationId && opts.iterationId !== 'ALL') {
      where.iterationId = opts.iterationId === 'UNASSIGNED' ? null : opts.iterationId;
    }
    if (opts.statusScope === 'ACTIVE') {
      where.status = { notIn: ['DONE', 'REJECTED'] };
    } else if (opts.statusScope === 'HISTORY') {
      where.status = { in: ['DONE', 'REJECTED'] };
    }
    if (opts.q?.trim()) {
      const kw = opts.q.trim();
      where.OR = [
        { title: { contains: kw, mode: 'insensitive' } },
        { code: { contains: kw, mode: 'insensitive' } },
        { description: { contains: kw, mode: 'insensitive' } },
      ];
    }

    const list = await this.prisma.requirement.findMany({
      where,
      include: {
        creator: { select: { id: true, displayName: true, username: true } },
        attachments: true,
        tasks: {
          where: { deletedAt: null, projectId },
          select: {
            id: true,
            projectId: true,
            status: true,
            progress: true,
            estimatedHours: true,
            actualHours: true,
            deletedAt: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return list.map((r) => this.serializeReq(r));
  }

  async create(projectId: string, user: User, dto: CreateRequirementDto) {
    const ctx = await this.projects.getPermContext(projectId, user);
    if (!this.perms.canManageRequirements(ctx)) {
      throw new ForbiddenException('仅项目经理或产品经理可提出项目需求');
    }

    const title = dto.title.trim();
    if (title.length < 2) throw new BadRequestException('需求标题至少 2 个有效字符');

    const safeExternalUrl = normalizeSafeHttpUrl(dto.externalUrl, 'PRD 外链');
    await this.projects.assertProjectRefsBelong(projectId, {
      iterationId: dto.iterationId || null,
      phaseId: dto.phaseId || null,
      milestoneId: dto.milestoneId || null,
    });

    const targetDate = toDateOnly(dto.targetDate);

    const req = await this.prisma.$transaction(async (tx) => {
      const count = await tx.requirement.count({ where: { projectId } });
      const code = dto.code?.trim() || `REQ-${String(count + 1).padStart(2, '0')}`;

      const created = await tx.requirement.create({
        data: {
          projectId,
          iterationId: dto.iterationId || null,
          code,
          title,
          description: dto.description ?? null,
          externalUrl: safeExternalUrl,
          priority: dto.priority ?? 'MEDIUM',
          status: dto.status ?? 'APPROVED',
          phaseId: dto.phaseId || null,
          milestoneId: dto.milestoneId || null,
          targetDate,
          completedAt: dto.status === 'DONE' ? new Date() : null,
          creatorId: user.id,
        },
      });

      await this.projects.bindUnattachedFiles(tx, dto.attachmentIds, user.id, {
        requirementId: created.id,
      });

      return tx.requirement.findUnique({
        where: { id: created.id },
        include: {
          creator: { select: { id: true, displayName: true, username: true } },
          attachments: true,
          tasks: { where: { deletedAt: null, projectId } },
        },
      });
    });

    return this.serializeReq(req);
  }

  async update(reqId: string, user: User, dto: UpdateRequirementDto) {
    const existing = await this.prisma.requirement.findFirst({
      where: { id: reqId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('需求不存在');

    const ctx = await this.projects.getPermContext(existing.projectId, user);
    if (!this.perms.canManageRequirements(ctx)) {
      throw new ForbiddenException('仅项目经理或产品经理可编辑需求');
    }

    const safeExternalUrl =
      dto.externalUrl !== undefined
        ? normalizeSafeHttpUrl(dto.externalUrl, 'PRD 外链')
        : undefined;

    await this.projects.assertProjectRefsBelong(existing.projectId, {
      iterationId: dto.iterationId !== undefined ? dto.iterationId || null : undefined,
      phaseId: dto.phaseId !== undefined ? dto.phaseId || null : undefined,
      milestoneId: dto.milestoneId !== undefined ? dto.milestoneId || null : undefined,
    });

    const targetDate = dto.targetDate !== undefined ? toDateOnly(dto.targetDate) : undefined;
    const completedAt =
      dto.status === 'DONE' && existing.status !== 'DONE'
        ? new Date()
        : dto.status && dto.status !== 'DONE'
          ? null
          : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.requirement.update({
        where: { id: reqId },
        data: {
          ...(dto.title ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(safeExternalUrl !== undefined ? { externalUrl: safeExternalUrl } : {}),
          ...(dto.iterationId !== undefined ? { iterationId: dto.iterationId || null } : {}),
          ...(dto.priority ? { priority: dto.priority } : {}),
          ...(dto.status ? { status: dto.status } : {}),
          ...(dto.phaseId !== undefined ? { phaseId: dto.phaseId || null } : {}),
          ...(dto.milestoneId !== undefined ? { milestoneId: dto.milestoneId || null } : {}),
          ...(targetDate !== undefined ? { targetDate } : {}),
          ...(completedAt !== undefined ? { completedAt } : {}),
        },
      });

      if (dto.removeAttachmentIds?.length) {
        await tx.attachment.updateMany({
          where: {
            id: { in: dto.removeAttachmentIds },
            requirementId: reqId,
          },
          data: { requirementId: null },
        });
      }

      await this.projects.bindUnattachedFiles(tx, dto.attachmentIds, user.id, {
        requirementId: reqId,
      });

      return tx.requirement.findUnique({
        where: { id: reqId },
        include: {
          creator: { select: { id: true, displayName: true, username: true } },
          attachments: true,
          tasks: { where: { deletedAt: null, projectId: existing.projectId } },
        },
      });
    });

    return this.serializeReq(updated);
  }

  async softDelete(reqId: string, user: User) {
    const existing = await this.prisma.requirement.findFirst({
      where: { id: reqId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('需求不存在');

    const ctx = await this.projects.getPermContext(existing.projectId, user);
    if (!this.perms.canManageRequirements(ctx)) {
      throw new ForbiddenException('仅项目经理或产品经理可归档/移除需求');
    }

    await this.prisma.requirement.update({
      where: { id: reqId },
      data: { deletedAt: new Date() },
    });
    return { deleted: true };
  }
}

@UseGuards(JwtAuthGuard)
@Controller()
export class RequirementsController {
  constructor(private readonly service: RequirementsService) {}

  @Get('projects/:projectId/requirements')
  list(
    @Param('projectId') projectId: string,
    @Query('iterationId') iterationId?: string,
    @Query('statusScope') statusScope?: string,
    @Query('q') q?: string,
  ) {
    return this.service.listByProject(projectId, { iterationId, statusScope, q });
  }

  @Get('requirements/:id')
  get(@Param('id') id: string) {
    return this.service.getById(id);
  }

  @Post('projects/:projectId/requirements')
  create(
    @Param('projectId') projectId: string,
    @CurrentUser() user: User,
    @Body() dto: CreateRequirementDto,
  ) {
    return this.service.create(projectId, user, dto);
  }

  @Patch('requirements/:id')
  update(@Param('id') id: string, @CurrentUser() user: User, @Body() dto: UpdateRequirementDto) {
    return this.service.update(id, user, dto);
  }

  @Delete('requirements/:id')
  remove(@Param('id') id: string, @CurrentUser() user: User) {
    return this.service.softDelete(id, user);
  }
}

@Module({
  imports: [ProjectsModule],
  controllers: [RequirementsController],
  providers: [RequirementsService],
})
export class RequirementsModule {}
