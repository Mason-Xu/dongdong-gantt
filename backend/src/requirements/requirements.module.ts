import {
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
import { IsArray, IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionService } from '../common/permissions/permission.service';
import { fmtDateOnly, serializeAttachment, toDateOnly, toNum } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsModule, ProjectsService } from '../projects/projects.module';

export class CreateRequirementDto {
  @IsString()
  @MinLength(2)
  title: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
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
  @IsString({ each: true })
  attachmentIds?: string[];
}

export class UpdateRequirementDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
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
  @IsString({ each: true })
  attachmentIds?: string[];
}

@Injectable()
export class RequirementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    private readonly perms: PermissionService,
  ) {}

  private serializeReq(r: any) {
    const activeTasks = (r.tasks ?? []).filter((t: any) => !t.deletedAt);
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
          where: { deletedAt: null },
          select: {
            id: true,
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

    const count = await this.prisma.requirement.count({ where: { projectId } });
    const code = dto.code?.trim() || `REQ-${String(count + 1).padStart(2, '0')}`;

    const req = await this.prisma.$transaction(async (tx) => {
      const created = await tx.requirement.create({
        data: {
          projectId,
          iterationId: dto.iterationId || null,
          code,
          title: dto.title.trim(),
          description: dto.description ?? null,
          externalUrl: dto.externalUrl ?? null,
          priority: dto.priority ?? 'MEDIUM',
          status: dto.status ?? 'APPROVED',
          phaseId: dto.phaseId || null,
          milestoneId: dto.milestoneId || null,
          targetDate: toDateOnly(dto.targetDate),
          completedAt: dto.status === 'DONE' ? new Date() : null,
          creatorId: user.id,
        },
      });
      if (dto.attachmentIds?.length) {
        await tx.attachment.updateMany({
          where: { id: { in: dto.attachmentIds } },
          data: { requirementId: created.id },
        });
      }
      return tx.requirement.findUnique({
        where: { id: created.id },
        include: {
          creator: { select: { id: true, displayName: true, username: true } },
          attachments: true,
          tasks: { where: { deletedAt: null } },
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
          ...(dto.externalUrl !== undefined ? { externalUrl: dto.externalUrl } : {}),
          ...(dto.iterationId !== undefined ? { iterationId: dto.iterationId || null } : {}),
          ...(dto.priority ? { priority: dto.priority } : {}),
          ...(dto.status ? { status: dto.status } : {}),
          ...(dto.phaseId !== undefined ? { phaseId: dto.phaseId || null } : {}),
          ...(dto.milestoneId !== undefined ? { milestoneId: dto.milestoneId || null } : {}),
          ...(dto.targetDate !== undefined ? { targetDate: toDateOnly(dto.targetDate) } : {}),
          ...(completedAt !== undefined ? { completedAt } : {}),
        },
      });
      if (dto.attachmentIds?.length) {
        await tx.attachment.updateMany({
          where: { id: { in: dto.attachmentIds } },
          data: { requirementId: reqId },
        });
      }
      return tx.requirement.findUnique({
        where: { id: reqId },
        include: {
          creator: { select: { id: true, displayName: true, username: true } },
          attachments: true,
          tasks: { where: { deletedAt: null } },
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
