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
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  IterationStatus,
  PhaseStatus,
  Prisma,
  ProjectRole,
  ProjectStatus,
  ProjectType,
  TaskDomain,
  User,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Response } from 'express';
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  assertValidCategoryParent,
  buildCategoryFullPath,
  collectDescendantIds,
  orderCategoriesPreOrder,
} from '../common/categories/category-tree.util';
import { PermissionService, ProjectPermContext } from '../common/permissions/permission.service';
import {
  fmtDateOnly,
  fmtTimestampDateCN,
  sanitizeCsvCell,
  todayDateStrCN,
  toDateOnly,
  toNum,
} from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';

const STANDARD_CONTRACT_PHASES = [
  '项目前期准备',
  '项目评审',
  '项目开发中',
  '项目中期验收',
  '项目终验',
];

const DAY_MS = 86400000;

export class CreateProjectDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsEnum(ProjectType)
  type: ProjectType;

  @IsString()
  startDate: string;

  @IsString()
  endDate: string;
}

export class UpdateProjectDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;
}

export class MemberRoleItemDto {
  @IsString()
  userId: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(10)
  @IsEnum(ProjectRole, { each: true })
  roles: ProjectRole[];
}

export class UpdateMembersDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => MemberRoleItemDto)
  members: MemberRoleItemDto[];
}

export class UpdatePhaseDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsEnum(PhaseStatus)
  status?: PhaseStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string;
}

export class UpsertMilestoneDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  targetDate?: string;

  @IsOptional()
  @IsEnum(PhaseStatus)
  status?: PhaseStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string;
}

export class UpsertIterationDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  goal?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsEnum(IterationStatus)
  status?: IterationStatus;
}

export class UpsertCategoryDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  parentId?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: '色标需为 6 位十六进制颜色，例如 #1a73e8' })
  color?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
  ) {}

  async getPermContext(projectId: string, user: User): Promise<ProjectPermContext> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: {
        members: { where: { userId: user.id } },
      },
    });
    if (!project) throw new NotFoundException('项目不存在');
    const roles = project.members[0]?.roles ?? [];
    return {
      isSystemAdmin: user.isSystemAdmin,
      roles,
      projectStatus: project.status,
    };
  }

  /**
   * Validates that optional project-scoped foreign keys belong strictly to `projectId`
   * (preventing cross-project FK poisoning & archived/deleted record tampering).
   */
  async assertProjectRefsBelong(
    projectId: string,
    refs: {
      iterationId?: string | null;
      phaseId?: string | null;
      milestoneId?: string | null;
      categoryId?: string | null;
      requirementId?: string | null;
      relatedTaskId?: string | null;
      selfTaskId?: string;
    },
  ): Promise<{ requirementIterationId: string | null }> {
    let requirementIterationId: string | null = null;

    if (refs.iterationId) {
      const it = await this.prisma.projectIteration.findFirst({
        where: { id: refs.iterationId, projectId },
        select: { id: true },
      });
      if (!it) throw new BadRequestException('指定的项目迭代不存在或不属于当前项目');
    }

    if (refs.phaseId) {
      const ph = await this.prisma.projectPhase.findFirst({
        where: { id: refs.phaseId, projectId },
        select: { id: true },
      });
      if (!ph) throw new BadRequestException('指定的项目阶段不存在或不属于当前项目');
    }

    if (refs.milestoneId) {
      const ms = await this.prisma.projectMilestone.findFirst({
        where: { id: refs.milestoneId, projectId },
        select: { id: true },
      });
      if (!ms) throw new BadRequestException('指定的项目里程碑不存在或不属于当前项目');
    }

    if (refs.categoryId) {
      const cat = await this.prisma.taskCategory.findFirst({
        where: { id: refs.categoryId, projectId },
        select: { id: true },
      });
      if (!cat) throw new BadRequestException('指定的任务分类不存在或不属于当前项目');
    }

    if (refs.requirementId) {
      const req = await this.prisma.requirement.findFirst({
        where: { id: refs.requirementId, projectId, deletedAt: null },
        select: { id: true, iterationId: true },
      });
      if (!req) throw new BadRequestException('关联的需求不存在或不属于当前项目');
      requirementIterationId = req.iterationId;
    }

    if (refs.relatedTaskId) {
      if (refs.selfTaskId && refs.relatedTaskId === refs.selfTaskId) {
        throw new BadRequestException('不能将任务关联到自身');
      }
      const rt = await this.prisma.task.findFirst({
        where: { id: refs.relatedTaskId, projectId, deletedAt: null },
        select: { id: true },
      });
      if (!rt) throw new BadRequestException('关联的研发任务不存在或不属于当前项目');
    }

    return { requirementIterationId };
  }

  /**
   * Safely binds only unattached files uploaded by the current user,
   * preventing cross-task/archived/private-inbox attachment hijacking.
   */
  async bindUnattachedFiles(
    tx: Prisma.TransactionClient,
    attachmentIds: string[] | undefined,
    uploaderId: string,
    target: { taskId?: string | null; commentId?: string | null; requirementId?: string | null },
  ): Promise<void> {
    if (!attachmentIds?.length) return;
    const uniqueIds = Array.from(new Set(attachmentIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;

    const res = await tx.attachment.updateMany({
      where: {
        id: { in: uniqueIds },
        uploaderId,
        taskId: null,
        commentId: null,
        requirementId: null,
      },
      data: target,
    });
    if (res.count !== uniqueIds.length) {
      throw new BadRequestException('部分附件不存在、无权使用或已绑定到其他记录');
    }
  }

  private serializeProject(p: any) {
    return {
      id: p.id,
      name: p.name,
      description: p.description,
      type: p.type,
      status: p.status,
      startDate: fmtDateOnly(p.startDate),
      endDate: fmtDateOnly(p.endDate),
      archivedAt: p.archivedAt ? p.archivedAt.toISOString() : null,
      createdById: p.createdById,
      createdAt: p.createdAt?.toISOString?.() ?? p.createdAt,
      members: (p.members ?? []).map((m: any) => ({
        id: m.id,
        projectId: m.projectId,
        userId: m.userId,
        roles: m.roles,
        user: m.user,
      })),
      phases: (p.phases ?? []).map((ph: any) => ({
        id: ph.id,
        projectId: ph.projectId,
        stepOrder: ph.stepOrder,
        name: ph.name,
        startDate: fmtDateOnly(ph.startDate),
        endDate: fmtDateOnly(ph.endDate),
        status: ph.status,
        remark: ph.remark,
      })),
      milestones: (p.milestones ?? []).map((ms: any) => ({
        id: ms.id,
        projectId: ms.projectId,
        name: ms.name,
        targetDate: fmtDateOnly(ms.targetDate),
        status: ms.status,
        sortOrder: ms.sortOrder,
        remark: ms.remark,
      })),
      iterations: (p.iterations ?? []).map((it: any) => ({
        id: it.id,
        projectId: it.projectId,
        seqNo: it.seqNo,
        name: it.name,
        goal: it.goal,
        startDate: fmtDateOnly(it.startDate),
        endDate: fmtDateOnly(it.endDate),
        status: it.status,
        completedAt: it.completedAt ? it.completedAt.toISOString() : null,
      })),
      categories: orderCategoriesPreOrder(
        (p.categories ?? []).map((c: any) => ({
          id: c.id,
          projectId: c.projectId,
          parentId: c.parentId ?? null,
          name: c.name,
          color: c.color ?? null,
          sortOrder: c.sortOrder ?? 0,
          createdById: c.createdById,
          createdAt: c.createdAt?.toISOString?.() ?? c.createdAt,
        })),
      ),
    };
  }

  private projectInclude() {
    return {
      members: {
        include: {
          user: {
            select: { id: true, username: true, displayName: true, email: true, avatarUrl: true },
          },
        },
        orderBy: { joinedAt: 'asc' as const },
      },
      phases: { orderBy: { stepOrder: 'asc' as const } },
      milestones: { orderBy: [{ targetDate: 'asc' as const }, { sortOrder: 'asc' as const }] },
      iterations: { orderBy: { seqNo: 'asc' as const } },
      categories: { orderBy: [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }] },
    };
  }

  async listProjects(includeArchived: boolean) {
    const list = await this.prisma.project.findMany({
      where: includeArchived ? {} : { status: { not: 'ARCHIVED' } },
      include: this.projectInclude(),
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
    return list.map((p) => this.serializeProject(p));
  }

  async getProject(id: string) {
    const p = await this.prisma.project.findUnique({
      where: { id },
      include: this.projectInclude(),
    });
    if (!p) throw new NotFoundException('项目不存在');
    return this.serializeProject(p);
  }

  async createProject(user: User, dto: CreateProjectDto) {
    if (!user.isSystemAdmin && !user.canCreateProject) {
      throw new ForbiddenException('当前账号未开通「新建项目资格」，请联系系统管理员授权');
    }
    const name = dto.name.trim();
    if (name.length < 2) throw new BadRequestException('项目名称至少 2 个有效字符');

    const start = toDateOnly(dto.startDate);
    const end = toDateOnly(dto.endDate);
    if (!start || !end || end < start) {
      throw new BadRequestException('项目结束日期不能早于开始日期');
    }

    const totalDays = Math.max(5, Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1);
    const weights = [0.12, 0.1, 0.52, 0.13, 0.13];

    const created = await this.prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          name,
          description: dto.description?.trim() || null,
          type: dto.type,
          status: 'ACTIVE',
          startDate: start,
          endDate: end,
          createdById: user.id,
          members: {
            create: {
              userId: user.id,
              roles: ['PM'],
            },
          },
        },
      });

      if (dto.type === 'CONTRACT') {
        let dayOffset = 0;
        const maxOffset = Math.max(0, Math.round((end.getTime() - start.getTime()) / DAY_MS));
        for (let i = 0; i < STANDARD_CONTRACT_PHASES.length; i++) {
          const remainingPhases = STANDARD_CONTRACT_PHASES.length - 1 - i;
          const pStartOffset = Math.min(dayOffset, maxOffset);
          const plannedDays = Math.max(1, Math.round(totalDays * weights[i]));
          const pEndOffset =
            i === STANDARD_CONTRACT_PHASES.length - 1
              ? maxOffset
              : Math.min(
                  Math.max(pStartOffset, maxOffset - remainingPhases),
                  pStartOffset + plannedDays - 1,
                );

          const pStart = new Date(start.getTime() + pStartOffset * DAY_MS);
          const pEnd = new Date(start.getTime() + pEndOffset * DAY_MS);
          dayOffset = Math.min(maxOffset, pEndOffset + 1);

          await tx.projectPhase.create({
            data: {
              projectId: project.id,
              stepOrder: i + 1,
              name: STANDARD_CONTRACT_PHASES[i],
              startDate: pStart,
              endDate: pEnd,
              status: i === 0 ? 'IN_PROGRESS' : 'NOT_STARTED',
            },
          });
        }
      }

      // Create initial Iteration 1 by default so iterations work immediately
      await tx.projectIteration.create({
        data: {
          projectId: project.id,
          seqNo: 1,
          name: '第 1 次迭代 (V1.0)',
          goal: '核心基础能力研发与首轮联调交付',
          startDate: start,
          endDate: end,
          status: 'ACTIVE',
          createdById: user.id,
        },
      });

      return tx.project.findUnique({
        where: { id: project.id },
        include: this.projectInclude(),
      });
    });

    return this.serializeProject(created);
  }

  async updateProject(projectId: string, user: User, dto: UpdateProjectDto) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canManageProject(ctx)) {
      throw new ForbiddenException('仅项目经理或系统管理员可修改项目设置');
    }

    const existing = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!existing) throw new NotFoundException('项目不存在');

    // Enforce ARCHIVED read-only lock except explicit unarchive action by PM
    if (existing.status === 'ARCHIVED') {
      const isUnarchiving = dto.status !== undefined && dto.status !== 'ARCHIVED';
      if (!isUnarchiving) {
        throw new ForbiddenException('项目已归档处于历史只读保护状态，请先由项目经理「解除归档」后再编辑');
      }
    }

    const nextStart = dto.startDate ? toDateOnly(dto.startDate)! : existing.startDate;
    const nextEnd = dto.endDate ? toDateOnly(dto.endDate)! : existing.endDate;
    if (nextEnd < nextStart) {
      throw new BadRequestException('项目结束日期不能早于开始日期');
    }

    let archivedAt: Date | null | undefined = undefined;
    if (dto.status === 'ARCHIVED' && existing.status !== 'ARCHIVED') {
      archivedAt = new Date();
    } else if (dto.status && dto.status !== 'ARCHIVED' && existing.status === 'ARCHIVED') {
      archivedAt = null;
    }

    const updated = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        ...(archivedAt !== undefined ? { archivedAt } : {}),
        ...(dto.startDate ? { startDate: nextStart } : {}),
        ...(dto.endDate ? { endDate: nextEnd } : {}),
      },
      include: this.projectInclude(),
    });
    return this.serializeProject(updated);
  }

  async updateMembers(projectId: string, user: User, dto: UpdateMembersDto) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canManageProject(ctx)) {
      throw new ForbiddenException('仅项目经理或系统管理员可管理项目成员与角色');
    }
    this.perms.assertNotArchived(ctx);

    // Deduplicate member entries by userId (merging roles if duplicated)
    const mergedMap = new Map<string, ProjectRole[]>();
    for (const item of dto.members) {
      const prev = mergedMap.get(item.userId) ?? [];
      mergedMap.set(item.userId, Array.from(new Set([...prev, ...item.roles])));
    }
    const normalizedMembers = Array.from(mergedMap.entries()).map(([userId, roles]) => ({
      userId,
      roles,
    }));

    const hasAtLeastOnePm = normalizedMembers.some((m) => m.roles.includes('PM'));
    if (!hasAtLeastOnePm) {
      throw new BadRequestException('项目必须至少保留一名「项目经理」角色成员');
    }

    // Verify all userIds exist and are APPROVED accounts
    const userIds = normalizedMembers.map((m) => m.userId);
    const validUsers = await this.prisma.user.findMany({
      where: { id: { in: userIds }, status: 'APPROVED' },
      select: { id: true },
    });
    if (validUsers.length !== userIds.length) {
      throw new BadRequestException('部分成员不存在或尚未通过审核，无法加入项目');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.projectMember.deleteMany({ where: { projectId } });
      for (const item of normalizedMembers) {
        await tx.projectMember.create({
          data: {
            projectId,
            userId: item.userId,
            roles: item.roles,
          },
        });
      }
    });

    return this.getProject(projectId);
  }

  async updatePhase(projectId: string, phaseId: string, user: User, dto: UpdatePhaseDto) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canEditPhasesOrMilestones(ctx)) {
      throw new ForbiddenException('仅项目经理可设置项目阶段时间节点');
    }
    const phase = await this.prisma.projectPhase.findFirst({
      where: { id: phaseId, projectId },
    });
    if (!phase) throw new NotFoundException('项目阶段不存在');

    const nextStart = dto.startDate ? toDateOnly(dto.startDate)! : phase.startDate;
    const nextEnd = dto.endDate ? toDateOnly(dto.endDate)! : phase.endDate;
    if (nextEnd < nextStart) {
      throw new BadRequestException('阶段结束日期不能早于开始日期');
    }

    const updated = await this.prisma.projectPhase.update({
      where: { id: phaseId },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.startDate ? { startDate: nextStart } : {}),
        ...(dto.endDate ? { endDate: nextEnd } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.remark !== undefined ? { remark: dto.remark } : {}),
      },
    });
    return {
      ...updated,
      startDate: fmtDateOnly(updated.startDate),
      endDate: fmtDateOnly(updated.endDate),
    };
  }

  async createMilestone(projectId: string, user: User, dto: UpsertMilestoneDto) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canEditPhasesOrMilestones(ctx)) {
      throw new ForbiddenException('仅项目经理可管理项目里程碑节点');
    }
    if (!dto.name?.trim() || !dto.targetDate) {
      throw new BadRequestException('请填写里程碑名称与目标日期');
    }
    const targetDate = toDateOnly(dto.targetDate)!;
    const created = await this.prisma.projectMilestone.create({
      data: {
        projectId,
        name: dto.name.trim(),
        targetDate,
        status: dto.status ?? 'NOT_STARTED',
        sortOrder: dto.sortOrder ?? 0,
        remark: dto.remark ?? null,
      },
    });
    return { ...created, targetDate: fmtDateOnly(created.targetDate) };
  }

  async updateMilestone(projectId: string, msId: string, user: User, dto: UpsertMilestoneDto) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canEditPhasesOrMilestones(ctx)) {
      throw new ForbiddenException('仅项目经理可管理项目里程碑节点');
    }
    // Enforce project ownership (prevents cross-project IDOR & archive bypass)
    const existing = await this.prisma.projectMilestone.findFirst({
      where: { id: msId, projectId },
    });
    if (!existing) throw new NotFoundException('项目里程碑不存在');

    const updated = await this.prisma.projectMilestone.update({
      where: { id: msId },
      data: {
        ...(dto.name?.trim() ? { name: dto.name.trim() } : {}),
        ...(dto.targetDate ? { targetDate: toDateOnly(dto.targetDate)! } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.remark !== undefined ? { remark: dto.remark } : {}),
      },
    });
    return { ...updated, targetDate: fmtDateOnly(updated.targetDate) };
  }

  async deleteMilestone(projectId: string, msId: string, user: User) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canEditPhasesOrMilestones(ctx)) {
      throw new ForbiddenException('仅项目经理可删除里程碑节点');
    }
    // Enforce project ownership (prevents cross-project IDOR & archive bypass)
    const existing = await this.prisma.projectMilestone.findFirst({
      where: { id: msId, projectId },
    });
    if (!existing) throw new NotFoundException('项目里程碑不存在');

    await this.prisma.projectMilestone.delete({ where: { id: msId } });
    return { deleted: true };
  }

  async listIterations(projectId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });
    if (!project) throw new NotFoundException('项目不存在');

    const [iters, tasks, reqs] = await Promise.all([
      this.prisma.projectIteration.findMany({
        where: { projectId },
        orderBy: { seqNo: 'asc' },
      }),
      this.prisma.task.findMany({
        where: { projectId, deletedAt: null },
        select: { iterationId: true, estimatedHours: true, actualHours: true, progress: true },
      }),
      this.prisma.requirement.findMany({
        where: { projectId, deletedAt: null },
        select: { iterationId: true },
      }),
    ]);

    return iters.map((it) => {
      const iTasks = tasks.filter((t) => t.iterationId === it.id);
      const iReqs = reqs.filter((r) => r.iterationId === it.id);
      const est = iTasks.reduce((s, t) => s + toNum(t.estimatedHours), 0);
      const act = iTasks.reduce((s, t) => s + toNum(t.actualHours), 0);
      const avg = iTasks.length
        ? Math.round(iTasks.reduce((s, t) => s + t.progress, 0) / iTasks.length)
        : it.status === 'COMPLETED'
          ? 100
          : 0;
      return {
        id: it.id,
        projectId: it.projectId,
        seqNo: it.seqNo,
        name: it.name,
        goal: it.goal,
        startDate: fmtDateOnly(it.startDate),
        endDate: fmtDateOnly(it.endDate),
        status: it.status,
        completedAt: it.completedAt ? it.completedAt.toISOString() : null,
        taskCount: iTasks.length,
        requirementCount: iReqs.length,
        estimatedHours: +est.toFixed(1),
        actualHours: +act.toFixed(1),
        avgProgress: avg,
      };
    });
  }

  async createIteration(projectId: string, user: User, dto: UpsertIterationDto) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canManageIterations(ctx)) {
      throw new ForbiddenException('仅项目经理或产品经理可创建项目迭代');
    }
    if (!dto.startDate || !dto.endDate) {
      throw new BadRequestException('请设置迭代起止日期');
    }
    const start = toDateOnly(dto.startDate)!;
    const end = toDateOnly(dto.endDate)!;
    if (end < start) {
      throw new BadRequestException('迭代结束日期不能早于开始日期');
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const created = await this.prisma.$transaction(async (tx) => {
          const last = await tx.projectIteration.findFirst({
            where: { projectId },
            orderBy: { seqNo: 'desc' },
          });
          const seqNo = (last?.seqNo ?? 0) + 1;
          return tx.projectIteration.create({
            data: {
              projectId,
              seqNo,
              name: dto.name?.trim() || `第 ${seqNo} 次迭代`,
              goal: dto.goal?.trim() || null,
              startDate: start,
              endDate: end,
              status: dto.status ?? 'PLANNING',
              completedAt: dto.status === 'COMPLETED' ? new Date() : null,
              createdById: user.id,
            },
          });
        });
        return {
          ...created,
          startDate: fmtDateOnly(created.startDate),
          endDate: fmtDateOnly(created.endDate),
        };
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' && attempt < 2) {
          continue;
        }
        throw err;
      }
    }
    throw new BadRequestException('创建迭代并发冲突，请重试');
  }

  async updateIteration(projectId: string, iterId: string, user: User, dto: UpsertIterationDto) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canManageIterations(ctx)) {
      throw new ForbiddenException('仅项目经理或产品经理可修改项目迭代');
    }
    // Enforce project ownership (prevents cross-project IDOR & archive bypass)
    const existing = await this.prisma.projectIteration.findFirst({
      where: { id: iterId, projectId },
    });
    if (!existing) throw new NotFoundException('项目迭代不存在');

    const nextStart = dto.startDate ? toDateOnly(dto.startDate)! : existing.startDate;
    const nextEnd = dto.endDate ? toDateOnly(dto.endDate)! : existing.endDate;
    if (nextEnd < nextStart) {
      throw new BadRequestException('迭代结束日期不能早于开始日期');
    }

    let completedAt: Date | null | undefined = undefined;
    if (dto.status === 'COMPLETED' && existing.status !== 'COMPLETED') {
      completedAt = new Date();
    } else if (dto.status && dto.status !== 'COMPLETED') {
      completedAt = null;
    }

    const updated = await this.prisma.projectIteration.update({
      where: { id: iterId },
      data: {
        ...(dto.name?.trim() ? { name: dto.name.trim() } : {}),
        ...(dto.goal !== undefined ? { goal: dto.goal } : {}),
        ...(dto.startDate ? { startDate: nextStart } : {}),
        ...(dto.endDate ? { endDate: nextEnd } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        ...(completedAt !== undefined ? { completedAt } : {}),
      },
    });
    return {
      ...updated,
      startDate: fmtDateOnly(updated.startDate),
      endDate: fmtDateOnly(updated.endDate),
    };
  }

  async deleteIteration(projectId: string, iterId: string, user: User) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canManageIterations(ctx)) {
      throw new ForbiddenException('仅项目经理或产品经理可删除项目迭代');
    }
    const existing = await this.prisma.projectIteration.findFirst({
      where: { id: iterId, projectId },
    });
    if (!existing) throw new NotFoundException('项目迭代不存在');

    // Schema onDelete: SetNull preserves linked tasks & requirements in unassigned backlog
    await this.prisma.projectIteration.delete({ where: { id: iterId } });
    return { deleted: true };
  }

  async listCategories(projectId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });
    if (!project) throw new NotFoundException('项目不存在');

    const [rawCats, tasks] = await Promise.all([
      this.prisma.taskCategory.findMany({
        where: { projectId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.task.findMany({
        where: { projectId, deletedAt: null },
        select: {
          categoryId: true,
          estimatedHours: true,
          actualHours: true,
          progress: true,
          startDate: true,
          endDate: true,
        },
      }),
    ]);

    const ordered = orderCategoriesPreOrder(rawCats);
    return ordered.map((cat) => {
      const subTreeIds = new Set(collectDescendantIds(rawCats, cat.id));
      const directTasks = tasks.filter((t) => t.categoryId === cat.id);
      const treeTasks = tasks.filter((t) => t.categoryId && subTreeIds.has(t.categoryId));
      const est = treeTasks.reduce((s, t) => s + toNum(t.estimatedHours), 0);
      const act = treeTasks.reduce((s, t) => s + toNum(t.actualHours), 0);
      const avg = treeTasks.length
        ? Math.round(treeTasks.reduce((s, t) => s + t.progress, 0) / treeTasks.length)
        : 0;

      let minStart: string | null = null;
      let maxEnd: string | null = null;
      for (const t of treeTasks) {
        const s = fmtDateOnly(t.startDate);
        const e = fmtDateOnly(t.endDate);
        if (s && (!minStart || s < minStart)) minStart = s;
        if (e && (!maxEnd || e > maxEnd)) maxEnd = e;
      }

      return {
        id: cat.id,
        projectId: cat.projectId,
        parentId: cat.parentId,
        name: cat.name,
        color: cat.color,
        sortOrder: cat.sortOrder,
        createdById: cat.createdById,
        createdAt: cat.createdAt.toISOString(),
        depth: cat.depth,
        fullPath: cat.fullPath,
        directTaskCount: directTasks.length,
        taskCount: treeTasks.length,
        avgProgress: avg,
        estimatedHours: +est.toFixed(1),
        actualHours: +act.toFixed(1),
        startDate: minStart,
        endDate: maxEnd,
      };
    });
  }

  async createCategory(projectId: string, user: User, dto: UpsertCategoryDto) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canManageCategories(ctx)) {
      throw new ForbiddenException('仅项目经理、产品经理或各领域负责人可新建任务分类');
    }
    const name = dto.name?.trim();
    if (!name) throw new BadRequestException('分类名称不能为空');

    const parentId = dto.parentId?.trim() || null;
    const allCats = await this.prisma.taskCategory.findMany({ where: { projectId } });
    assertValidCategoryParent(allCats, null, parentId);

    const siblingCount = allCats.filter((c) => (c.parentId ?? null) === parentId).length;
    const created = await this.prisma.taskCategory.create({
      data: {
        projectId,
        parentId,
        name,
        color: dto.color ?? null,
        sortOrder: dto.sortOrder ?? siblingCount,
        createdById: user.id,
      },
    });

    const nextAll = [...allCats, created];
    return {
      ...created,
      createdAt: created.createdAt.toISOString(),
      fullPath: buildCategoryFullPath(nextAll, created.id),
    };
  }

  async updateCategory(projectId: string, catId: string, user: User, dto: UpsertCategoryDto) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canManageCategories(ctx)) {
      throw new ForbiddenException('仅项目经理、产品经理或各领域负责人可编辑任务分类');
    }

    const allCats = await this.prisma.taskCategory.findMany({ where: { projectId } });
    const existing = allCats.find((c) => c.id === catId);
    if (!existing) throw new NotFoundException('任务分类不存在');

    const nextName = dto.name !== undefined ? dto.name.trim() : undefined;
    if (nextName !== undefined && !nextName) {
      throw new BadRequestException('分类名称不能为空');
    }

    const nextParentId =
      dto.parentId !== undefined ? dto.parentId?.trim() || null : existing.parentId;
    if (dto.parentId !== undefined) {
      assertValidCategoryParent(allCats, catId, nextParentId);
    }

    const updated = await this.prisma.taskCategory.update({
      where: { id: catId },
      data: {
        ...(nextName !== undefined ? { name: nextName } : {}),
        ...(dto.parentId !== undefined ? { parentId: nextParentId } : {}),
        ...(dto.color !== undefined ? { color: dto.color } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });
    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async deleteCategory(projectId: string, catId: string, user: User) {
    const ctx = await this.getPermContext(projectId, user);
    const existing = await this.prisma.taskCategory.findFirst({
      where: { id: catId, projectId },
    });
    if (!existing) throw new NotFoundException('任务分类不存在');

    if (!this.perms.canDeleteCategory(ctx, existing.createdById, user.id)) {
      throw new ForbiddenException('仅项目经理、产品经理或该分类创建人可删除任务分类');
    }

    // Safely promote direct child categories to existing.parentId; linked tasks become uncategorized (SetNull)
    await this.prisma.$transaction(async (tx) => {
      await tx.taskCategory.updateMany({
        where: { projectId, parentId: catId },
        data: { parentId: existing.parentId },
      });
      await tx.taskCategory.delete({ where: { id: catId } });
    });

    return { deleted: true };
  }

  async getHoursSummary(projectId: string, user: User, iterationId?: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: {
        members: {
          include: { user: { select: { id: true, displayName: true } } },
        },
      },
    });
    if (!project) throw new NotFoundException('项目不存在');

    const tasks = await this.prisma.task.findMany({
      where: {
        projectId,
        deletedAt: null,
        ...(iterationId && iterationId !== 'ALL'
          ? iterationId === 'UNASSIGNED'
            ? { iterationId: null }
            : { iterationId }
          : {}),
      },
      include: {
        assignee: { select: { id: true, displayName: true } },
      },
    });

    const todayStr = todayDateStrCN();
    let totalEst = 0;
    let totalAct = 0;
    let overdueCount = 0;

    const memberMap = new Map<
      string,
      {
        userId: string;
        displayName: string;
        roles: ProjectRole[];
        domains: Set<TaskDomain>;
        est: number;
        act: number;
        count: number;
      }
    >();

    for (const pm of project.members) {
      memberMap.set(pm.userId, {
        userId: pm.userId,
        displayName: pm.user.displayName,
        roles: pm.roles,
        domains: new Set(),
        est: 0,
        act: 0,
        count: 0,
      });
    }

    const domainOrder: TaskDomain[] = [
      'PRODUCT',
      'UI',
      'FRONTEND',
      'BACKEND',
      'INTEGRATION',
      'GENERAL',
    ];
    const domMap = new Map<TaskDomain, { est: number; act: number; count: number }>();
    for (const d of domainOrder) domMap.set(d, { est: 0, act: 0, count: 0 });

    for (const t of tasks) {
      const est = toNum(t.estimatedHours);
      const act = toNum(t.actualHours);
      totalEst += est;
      totalAct += act;
      const endStr = fmtDateOnly(t.endDate);
      if (t.status !== 'DONE' && endStr && endStr < todayStr) {
        overdueCount++;
      }

      const dEntry = domMap.get(t.domain)!;
      dEntry.est += est;
      dEntry.act += act;
      dEntry.count += 1;

      if (t.assigneeId && t.assignee) {
        if (!memberMap.has(t.assigneeId)) {
          memberMap.set(t.assigneeId, {
            userId: t.assigneeId,
            displayName: t.assignee.displayName,
            roles: [],
            domains: new Set(),
            est: 0,
            act: 0,
            count: 0,
          });
        }
        const m = memberMap.get(t.assigneeId)!;
        m.est += est;
        m.act += act;
        m.count += 1;
        m.domains.add(t.domain);
      }
    }

    const myEntry = memberMap.get(user.id);
    const myEst = myEntry?.est ?? 0;
    const myAct = myEntry?.act ?? 0;

    return {
      total: {
        estimatedHours: +totalEst.toFixed(1),
        actualHours: +totalAct.toFixed(1),
        varianceHours: +(totalAct - totalEst).toFixed(1),
        taskCount: tasks.length,
        overdueCount,
      },
      mine: {
        userId: user.id,
        displayName: user.displayName,
        estimatedHours: +myEst.toFixed(1),
        actualHours: +myAct.toFixed(1),
        varianceHours: +(myAct - myEst).toFixed(1),
        taskCount: myEntry?.count ?? 0,
        sharePercent: totalEst > 0 ? Math.round((myEst / totalEst) * 100) : 0,
      },
      byMember: Array.from(memberMap.values()).map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        roles: m.roles,
        domains: Array.from(m.domains),
        estimatedHours: +m.est.toFixed(1),
        actualHours: +m.act.toFixed(1),
        varianceHours: +(m.act - m.est).toFixed(1),
        taskCount: m.count,
      })),
      byDomain: domainOrder
        .map((d) => {
          const v = domMap.get(d)!;
          return {
            domain: d,
            estimatedHours: +v.est.toFixed(1),
            actualHours: +v.act.toFixed(1),
            varianceHours: +(v.act - v.est).toFixed(1),
            taskCount: v.count,
          };
        })
        .filter((x) => x.taskCount > 0 || x.estimatedHours > 0),
    };
  }

  async exportCsv(projectId: string, iterationId?: string): Promise<{ filename: string; csv: string }> {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw new NotFoundException('项目不存在');

    const [tasks, allCats] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          projectId,
          deletedAt: null,
          ...(iterationId && iterationId !== 'ALL'
            ? iterationId === 'UNASSIGNED'
              ? { iterationId: null }
              : { iterationId }
            : {}),
        },
        include: {
          iteration: true,
          requirement: true,
          phase: true,
          milestone: true,
          assignee: true,
        },
        orderBy: [{ createdAt: 'asc' }],
      }),
      this.prisma.taskCategory.findMany({ where: { projectId } }),
    ]);

    const header = [
      '类型',
      '标题',
      '任务分类',
      '所属迭代',
      '关联需求',
      '阶段/里程碑',
      '职能领域',
      '严重级别',
      '执行人',
      '状态',
      '进度(%)',
      '计划开始',
      '计划截止',
      '预计工时(h)',
      '实际耗时(h)',
      '工时偏差(h)',
      '完成时间',
    ];

    const rows = [header];
    for (const t of tasks) {
      const est = toNum(t.estimatedHours);
      const act = toNum(t.actualHours);
      rows.push([
        t.kind === 'BUG' ? 'Bug缺陷' : '研发任务',
        t.title,
        t.categoryId ? buildCategoryFullPath(allCats, t.categoryId) : '未分类',
        t.iteration?.name ?? '未分配迭代',
        t.requirement ? `[${t.requirement.code}] ${t.requirement.title}` : '',
        t.phase?.name ?? t.milestone?.name ?? '',
        t.domain,
        t.severity ?? '',
        t.assignee?.displayName ?? '未指派',
        t.status,
        String(t.progress),
        fmtDateOnly(t.startDate) ?? '',
        fmtDateOnly(t.endDate) ?? '',
        String(est),
        String(act),
        String(+(act - est).toFixed(1)),
        fmtTimestampDateCN(t.completedAt) ?? '',
      ]);
    }

    const csv =
      '\uFEFF' + rows.map((r) => r.map((cell) => sanitizeCsvCell(cell)).join(',')).join('\n');

    return {
      filename: `${project.name}_任务与工时台账.csv`,
      csv,
    };
  }
}

@UseGuards(JwtAuthGuard)
@Controller('projects')
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  @Get()
  list(@Query('includeArchived') includeArchived?: string) {
    return this.service.listProjects(includeArchived === 'true');
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.service.getProject(id);
  }

  @Post()
  create(@CurrentUser() user: User, @Body() dto: CreateProjectDto) {
    return this.service.createProject(user, dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @CurrentUser() user: User, @Body() dto: UpdateProjectDto) {
    return this.service.updateProject(id, user, dto);
  }

  @Put(':id/members')
  updateMembers(@Param('id') id: string, @CurrentUser() user: User, @Body() dto: UpdateMembersDto) {
    return this.service.updateMembers(id, user, dto);
  }

  @Patch(':id/phases/:phaseId')
  updatePhase(
    @Param('id') id: string,
    @Param('phaseId') phaseId: string,
    @CurrentUser() user: User,
    @Body() dto: UpdatePhaseDto,
  ) {
    return this.service.updatePhase(id, phaseId, user, dto);
  }

  @Post(':id/milestones')
  createMilestone(@Param('id') id: string, @CurrentUser() user: User, @Body() dto: UpsertMilestoneDto) {
    return this.service.createMilestone(id, user, dto);
  }

  @Patch(':id/milestones/:msId')
  updateMilestone(
    @Param('id') id: string,
    @Param('msId') msId: string,
    @CurrentUser() user: User,
    @Body() dto: UpsertMilestoneDto,
  ) {
    return this.service.updateMilestone(id, msId, user, dto);
  }

  @Delete(':id/milestones/:msId')
  deleteMilestone(@Param('id') id: string, @Param('msId') msId: string, @CurrentUser() user: User) {
    return this.service.deleteMilestone(id, msId, user);
  }

  @Get(':id/iterations')
  listIterations(@Param('id') id: string) {
    return this.service.listIterations(id);
  }

  @Post(':id/iterations')
  createIteration(@Param('id') id: string, @CurrentUser() user: User, @Body() dto: UpsertIterationDto) {
    return this.service.createIteration(id, user, dto);
  }

  @Patch(':id/iterations/:iterId')
  updateIteration(
    @Param('id') id: string,
    @Param('iterId') iterId: string,
    @CurrentUser() user: User,
    @Body() dto: UpsertIterationDto,
  ) {
    return this.service.updateIteration(id, iterId, user, dto);
  }

  @Delete(':id/iterations/:iterId')
  deleteIteration(@Param('id') id: string, @Param('iterId') iterId: string, @CurrentUser() user: User) {
    return this.service.deleteIteration(id, iterId, user);
  }

  @Get(':id/categories')
  listCategories(@Param('id') id: string) {
    return this.service.listCategories(id);
  }

  @Post(':id/categories')
  createCategory(@Param('id') id: string, @CurrentUser() user: User, @Body() dto: UpsertCategoryDto) {
    return this.service.createCategory(id, user, dto);
  }

  @Patch(':id/categories/:catId')
  updateCategory(
    @Param('id') id: string,
    @Param('catId') catId: string,
    @CurrentUser() user: User,
    @Body() dto: UpsertCategoryDto,
  ) {
    return this.service.updateCategory(id, catId, user, dto);
  }

  @Delete(':id/categories/:catId')
  deleteCategory(@Param('id') id: string, @Param('catId') catId: string, @CurrentUser() user: User) {
    return this.service.deleteCategory(id, catId, user);
  }

  @Get(':id/hours-summary')
  getHoursSummary(
    @Param('id') id: string,
    @CurrentUser() user: User,
    @Query('iterationId') iterationId?: string,
  ) {
    return this.service.getHoursSummary(id, user, iterationId);
  }

  @Get(':id/export/csv')
  async exportCsv(
    @Param('id') id: string,
    @Query('iterationId') iterationId: string | undefined,
    @Res() res: Response,
  ) {
    const { filename, csv } = await this.service.exportCsv(id, iterationId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    );
    res.send(csv);
  }
}

@Module({
  controllers: [ProjectsController],
  providers: [ProjectsService],
  exports: [ProjectsService],
})
export class ProjectsModule {}
