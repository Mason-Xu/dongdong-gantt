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
  ProjectRole,
  ProjectStatus,
  ProjectType,
  TaskDomain,
  User,
} from '@prisma/client';
import {
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Response } from 'express';
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionService, ProjectPermContext } from '../common/permissions/permission.service';
import { fmtDateOnly, toDateOnly, toNum } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';

const STANDARD_CONTRACT_PHASES = [
  '项目前期准备',
  '项目评审',
  '项目开发中',
  '项目中期验收',
  '项目终验',
];

export class CreateProjectDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsOptional()
  @IsString()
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
  name?: string;

  @IsOptional()
  @IsString()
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
  @IsEnum(ProjectRole, { each: true })
  roles: ProjectRole[];
}

export class UpdateMembersDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MemberRoleItemDto)
  members: MemberRoleItemDto[];
}

export class UpdatePhaseDto {
  @IsOptional()
  @IsString()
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
  remark?: string;
}

export class UpsertMilestoneDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  targetDate?: string;

  @IsOptional()
  @IsEnum(PhaseStatus)
  status?: PhaseStatus;

  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsString()
  remark?: string;
}

export class UpsertIterationDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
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
    const start = toDateOnly(dto.startDate);
    const end = toDateOnly(dto.endDate);
    if (!start || !end || end < start) {
      throw new BadRequestException('项目结束日期不能早于开始日期');
    }

    const totalMs = Math.max(86400000 * 5, end.getTime() - start.getTime());
    const weights = [0.12, 0.10, 0.52, 0.13, 0.13];

    const created = await this.prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          name: dto.name.trim(),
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
        let cursor = start.getTime();
        for (let i = 0; i < STANDARD_CONTRACT_PHASES.length; i++) {
          const pStart = new Date(cursor);
          const span = Math.round(totalMs * weights[i]);
          const pEnd =
            i === STANDARD_CONTRACT_PHASES.length - 1
              ? end
              : new Date(Math.min(end.getTime(), cursor + Math.max(86400000, span - 86400000)));
          cursor = Math.min(end.getTime(), pEnd.getTime() + 86400000);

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
    const nextStatus = dto.status;
    const archivedAt =
      nextStatus === 'ARCHIVED' ? new Date() : nextStatus ? null : undefined;

    const updated = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        ...(archivedAt !== undefined ? { archivedAt } : {}),
        ...(dto.startDate ? { startDate: toDateOnly(dto.startDate)! } : {}),
        ...(dto.endDate ? { endDate: toDateOnly(dto.endDate)! } : {}),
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

    const hasAtLeastOnePm = dto.members.some((m) => m.roles.includes('PM'));
    if (!hasAtLeastOnePm) {
      throw new BadRequestException('项目必须至少保留一名「项目经理」角色成员');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.projectMember.deleteMany({ where: { projectId } });
      for (const item of dto.members) {
        const uniqueRoles = Array.from(new Set(item.roles));
        await tx.projectMember.create({
          data: {
            projectId,
            userId: item.userId,
            roles: uniqueRoles,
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

    const updated = await this.prisma.projectPhase.update({
      where: { id: phaseId },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.startDate ? { startDate: toDateOnly(dto.startDate)! } : {}),
        ...(dto.endDate ? { endDate: toDateOnly(dto.endDate)! } : {}),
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
    if (!dto.name || !dto.targetDate) {
      throw new BadRequestException('请填写里程碑名称与目标日期');
    }
    const created = await this.prisma.projectMilestone.create({
      data: {
        projectId,
        name: dto.name.trim(),
        targetDate: toDateOnly(dto.targetDate)!,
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
    const updated = await this.prisma.projectMilestone.update({
      where: { id: msId },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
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
    await this.prisma.projectMilestone.delete({ where: { id: msId } });
    return { deleted: true };
  }

  async listIterations(projectId: string) {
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
    const last = await this.prisma.projectIteration.findFirst({
      where: { projectId },
      orderBy: { seqNo: 'desc' },
    });
    const seqNo = (last?.seqNo ?? 0) + 1;
    const created = await this.prisma.projectIteration.create({
      data: {
        projectId,
        seqNo,
        name: dto.name?.trim() || `第 ${seqNo} 次迭代`,
        goal: dto.goal?.trim() || null,
        startDate: toDateOnly(dto.startDate)!,
        endDate: toDateOnly(dto.endDate)!,
        status: dto.status ?? 'PLANNING',
        createdById: user.id,
      },
    });
    return {
      ...created,
      startDate: fmtDateOnly(created.startDate),
      endDate: fmtDateOnly(created.endDate),
    };
  }

  async updateIteration(projectId: string, iterId: string, user: User, dto: UpsertIterationDto) {
    const ctx = await this.getPermContext(projectId, user);
    if (!this.perms.canManageIterations(ctx)) {
      throw new ForbiddenException('仅项目经理或产品经理可修改项目迭代');
    }
    const completedAt =
      dto.status === 'COMPLETED' ? new Date() : dto.status ? null : undefined;
    const updated = await this.prisma.projectIteration.update({
      where: { id: iterId },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.goal !== undefined ? { goal: dto.goal } : {}),
        ...(dto.startDate ? { startDate: toDateOnly(dto.startDate)! } : {}),
        ...(dto.endDate ? { endDate: toDateOnly(dto.endDate)! } : {}),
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

    const todayStr = new Date().toISOString().slice(0, 10);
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

    const tasks = await this.prisma.task.findMany({
      where: {
        projectId,
        deletedAt: null,
        ...(iterationId && iterationId !== 'ALL' ? { iterationId } : {}),
      },
      include: {
        iteration: true,
        requirement: true,
        phase: true,
        milestone: true,
        assignee: true,
      },
      orderBy: [{ createdAt: 'asc' }],
    });

    const header = [
      '类型',
      '标题',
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
        t.completedAt ? t.completedAt.toISOString().slice(0, 10) : '',
      ]);
    }

    const csv =
      '\uFEFF' +
      rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');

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
