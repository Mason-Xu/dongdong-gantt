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
  UseGuards,
} from '@nestjs/common';
import {
  BugSeverity,
  DependencyType,
  TaskDomain,
  TaskKind,
  TaskPriority,
  TaskStatus,
  TaskVisibility,
  User,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { collectDescendantIds } from '../common/categories/category-tree.util';
import { hasDependencyCycle } from '../common/dag/dag.util';
import { PermissionService } from '../common/permissions/permission.service';
import {
  endOfDayCN,
  fmtDateOnly,
  serializeAttachment,
  startOfDayCN,
  todayDateStrCN,
  toDateOnly,
  toNum,
} from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsModule, ProjectsService } from '../projects/projects.module';

export class CreateTaskDto {
  @IsOptional()
  @IsString()
  projectId?: string | null;

  @IsOptional()
  @IsEnum(TaskVisibility)
  visibility?: TaskVisibility;

  @IsOptional()
  @IsString()
  iterationId?: string | null;

  @IsOptional()
  @IsEnum(TaskKind)
  kind?: TaskKind;

  @IsOptional()
  @IsEnum(BugSeverity)
  severity?: BugSeverity | null;

  @IsOptional()
  @IsString()
  requirementId?: string | null;

  @IsOptional()
  @IsString()
  relatedTaskId?: string | null;

  @IsOptional()
  @IsString()
  phaseId?: string | null;

  @IsOptional()
  @IsString()
  milestoneId?: string | null;

  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @IsOptional()
  @IsEnum(TaskDomain)
  domain?: TaskDomain;

  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @IsOptional()
  @IsString()
  startDate?: string | null;

  @IsOptional()
  @IsString()
  endDate?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100000)
  estimatedHours?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100000)
  actualHours?: number;

  @IsOptional()
  @IsString()
  assigneeId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  attachmentIds?: string[];
}

export class UpdateTaskDto {
  @IsOptional()
  @IsString()
  projectId?: string | null;

  @IsOptional()
  @IsEnum(TaskVisibility)
  visibility?: TaskVisibility;

  @IsOptional()
  @IsString()
  iterationId?: string | null;

  @IsOptional()
  @IsEnum(BugSeverity)
  severity?: BugSeverity | null;

  @IsOptional()
  @IsString()
  requirementId?: string | null;

  @IsOptional()
  @IsString()
  relatedTaskId?: string | null;

  @IsOptional()
  @IsString()
  phaseId?: string | null;

  @IsOptional()
  @IsString()
  milestoneId?: string | null;

  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @IsOptional()
  @IsEnum(TaskDomain)
  domain?: TaskDomain;

  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  progress?: number;

  @IsOptional()
  @IsString()
  startDate?: string | null;

  @IsOptional()
  @IsString()
  endDate?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100000)
  estimatedHours?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100000)
  actualHours?: number;

  @IsOptional()
  @IsString()
  assigneeId?: string | null;
}

export class CreateSubtaskDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;
}

export class UpdateSubtaskDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsBoolean()
  isDone?: boolean;
}

export class DepInputItemDto {
  @IsString()
  predecessorId: string;

  @IsOptional()
  @IsEnum(DependencyType)
  type?: DependencyType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-365)
  @Max(365)
  lagDays?: number;
}

export class SetDependenciesDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => DepInputItemDto)
  predecessors: DepInputItemDto[];
}

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    private readonly perms: PermissionService,
  ) {}

  private taskInclude() {
    return {
      assignee: { select: { id: true, displayName: true, username: true, avatarUrl: true } },
      creator: { select: { id: true, displayName: true, username: true } },
      requirement: { select: { id: true, code: true, title: true } },
      iteration: { select: { id: true, seqNo: true, name: true } },
      category: { select: { id: true, name: true, parentId: true, color: true } },
      project: { select: { id: true, name: true, type: true, status: true } },
      subtasks: { orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }] },
      predecessors: {
        include: {
          predecessor: {
            select: { id: true, title: true, domain: true, startDate: true, endDate: true },
          },
        },
      },
      attachments: { where: { commentId: null } },
    };
  }

  private isPrivateInbox(t: { projectId?: string | null; visibility?: TaskVisibility | null }) {
    return !t.projectId && t.visibility !== 'TEAM';
  }

  private canManageTeamDaily(
    t: { creatorId: string; assigneeId?: string | null },
    user: User,
  ) {
    return Boolean(user.isSystemAdmin) || t.creatorId === user.id || t.assigneeId === user.id;
  }

  private serializeTask(t: any) {
    return {
      id: t.id,
      projectId: t.projectId,
      visibility: t.visibility ?? (t.projectId ? 'TEAM' : 'PRIVATE'),
      iterationId: t.iterationId,
      kind: t.kind,
      severity: t.severity,
      reopenCount: t.reopenCount,
      requirementId: t.requirementId,
      relatedTaskId: t.relatedTaskId,
      phaseId: t.phaseId,
      milestoneId: t.milestoneId,
      categoryId: t.categoryId ?? null,
      title: t.title,
      description: t.description,
      domain: t.domain,
      priority: t.priority,
      status: t.status,
      progress: t.progress,
      startDate: fmtDateOnly(t.startDate),
      endDate: fmtDateOnly(t.endDate),
      estimatedHours: toNum(t.estimatedHours),
      actualHours: toNum(t.actualHours),
      assigneeId: t.assigneeId,
      creatorId: t.creatorId,
      completedAt: t.completedAt ? t.completedAt.toISOString() : null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      assignee: t.assignee ?? null,
      creator: t.creator,
      requirement: t.requirement ?? null,
      iteration: t.iteration ?? null,
      category: t.category ?? null,
      project: t.project ?? null,
      subtasks: t.subtasks ?? [],
      predecessors: (t.predecessors ?? []).map((d: any) => ({
        id: d.id,
        predecessorId: d.predecessorId,
        successorId: d.successorId,
        type: d.type,
        lagDays: d.lagDays,
        predecessor: d.predecessor
          ? {
              ...d.predecessor,
              startDate: fmtDateOnly(d.predecessor.startDate),
              endDate: fmtDateOnly(d.predecessor.endDate),
            }
          : undefined,
      })),
      attachments: (t.attachments ?? []).map(serializeAttachment),
    };
  }

  async listTasks(
    user: User,
    query: {
      scope?: string;
      source?: string;
      projectId?: string;
      iterationId?: string;
      categoryId?: string;
      requirementId?: string;
      kind?: string;
      domain?: string;
      assigneeId?: string;
      status?: string;
      q?: string;
      completedFrom?: string;
      completedTo?: string;
    },
  ) {
    const scope = query.scope || 'project';
    const where: any = { deletedAt: null };
    const todayStr = todayDateStrCN();
    const today = toDateOnly(todayStr)!;
    const todayStartTs = startOfDayCN(todayStr);
    const todayEndTs = endOfDayCN(todayStr);
    const next7 = new Date(today.getTime() + 7 * 86400000);

    const projectTodayCond = {
      projectId: { not: null },
      project: { status: { not: 'ARCHIVED' } },
      OR: [
        { startDate: { lte: today }, endDate: { gte: today } },
        { endDate: { lt: today }, status: { not: 'DONE' } },
        { status: 'DONE', completedAt: { gte: todayStartTs, lte: todayEndTs } },
      ],
    };

    const teamDailyTodayCond = {
      projectId: null,
      visibility: 'TEAM' as TaskVisibility,
      OR: [
        { startDate: { lte: today }, endDate: { gte: today } },
        { startDate: null, endDate: null, status: { not: 'DONE' } },
        { startDate: null, endDate: { gte: today } },
        { startDate: { lte: today }, endDate: null, status: { not: 'DONE' } },
        { endDate: { lt: today }, status: { not: 'DONE' } },
        { status: 'DONE', completedAt: { gte: todayStartTs, lte: todayEndTs } },
      ],
    };

    if (scope === 'inbox') {
      where.projectId = null;
      where.visibility = 'PRIVATE';
      where.creatorId = user.id;
    } else if (scope === 'team_today') {
      if (query.source === 'PROJECT') {
        where.AND = [...(where.AND ?? []), projectTodayCond];
      } else if (query.source === 'TEAM') {
        where.AND = [...(where.AND ?? []), teamDailyTodayCond];
      } else {
        where.OR = [projectTodayCond, teamDailyTodayCond];
      }
    } else if (scope === 'today') {
      if (query.source === 'PROJECT') {
        where.AND = [...(where.AND ?? []), projectTodayCond];
      } else if (query.source === 'TEAM') {
        where.AND = [...(where.AND ?? []), teamDailyTodayCond];
      } else {
        where.OR = [
          {
            projectId: null,
            visibility: 'PRIVATE',
            creatorId: user.id,
            status: { not: 'DONE' },
          },
          teamDailyTodayCond,
          projectTodayCond,
        ];
      }
    } else if (scope === 'next7days') {
      where.AND = [
        ...(where.AND ?? []),
        { OR: [{ projectId: { not: null } }, { projectId: null, visibility: 'TEAM' }] },
        { startDate: { lte: next7 } },
        { OR: [{ endDate: { gte: today } }, { status: { not: 'DONE' } }] },
      ];
    } else if (scope === 'my') {
      where.OR = [
        { assigneeId: user.id, projectId: { not: null } },
        { assigneeId: user.id, projectId: null, visibility: 'TEAM' },
        { creatorId: user.id, projectId: null, visibility: 'PRIVATE' },
      ];
    } else if (scope === 'history') {
      where.status = 'DONE';
      where.OR = [
        { projectId: { not: null } },
        { projectId: null, visibility: 'TEAM' },
        { projectId: null, visibility: 'PRIVATE', creatorId: user.id },
      ];
    } else if (query.projectId) {
      where.projectId = query.projectId;
    } else {
      where.projectId = { not: null };
    }

    if (query.iterationId && query.iterationId !== 'ALL') {
      where.iterationId = query.iterationId === 'UNASSIGNED' ? null : query.iterationId;
    }
    if (query.categoryId && query.categoryId !== 'ALL') {
      if (query.categoryId === 'UNASSIGNED') {
        where.categoryId = null;
      } else if (query.projectId) {
        const allCats = await this.prisma.taskCategory.findMany({
          where: { projectId: query.projectId },
          select: { id: true, parentId: true, name: true, sortOrder: true },
        });
        const matchedIds = collectDescendantIds(allCats, query.categoryId);
        where.categoryId = { in: matchedIds };
      } else {
        where.categoryId = query.categoryId;
      }
    }
    if (query.requirementId && query.requirementId !== 'ALL') {
      where.requirementId = query.requirementId === 'UNASSIGNED' ? null : query.requirementId;
    }
    if (query.kind && query.kind !== 'ALL') {
      where.kind = query.kind;
    }
    if (query.domain && query.domain !== 'ALL') {
      where.domain = query.domain;
    }
    if (query.assigneeId && query.assigneeId !== 'ALL') {
      where.assigneeId = query.assigneeId;
    }
    // Preserve history scope's immutable status='DONE' constraint
    if (scope !== 'history' && query.status && query.status !== 'ALL') {
      if (query.status === 'ACTIVE_ONLY') {
        where.status = { not: 'DONE' };
      } else {
        where.status = query.status;
      }
    }
    if (query.completedFrom || query.completedTo) {
      where.completedAt = {
        ...(query.completedFrom ? { gte: startOfDayCN(query.completedFrom) } : {}),
        ...(query.completedTo ? { lte: endOfDayCN(query.completedTo) } : {}),
      };
    }
    if (query.q?.trim()) {
      const kw = query.q.trim();
      where.AND = [
        ...(where.AND ?? []),
        {
          OR: [
            { title: { contains: kw, mode: 'insensitive' } },
            { description: { contains: kw, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const list = await this.prisma.task.findMany({
      where,
      include: this.taskInclude(),
      orderBy: [{ startDate: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
    });

    return list.map((t) => this.serializeTask(t));
  }

  async getTask(id: string, user: User) {
    const t = await this.prisma.task.findFirst({
      where: { id, deletedAt: null },
      include: this.taskInclude(),
    });
    if (!t) throw new NotFoundException('任务不存在');
    if (this.isPrivateInbox(t) && t.creatorId !== user.id) {
      throw new ForbiddenException('个人收集箱任务仅创建者本人可见');
    }
    return this.serializeTask(t);
  }

  async listAuditLogs(taskId: string, user: User) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, deletedAt: null },
      select: { id: true, projectId: true, visibility: true, creatorId: true },
    });
    if (!task) throw new NotFoundException('任务不存在');
    if (this.isPrivateInbox(task) && task.creatorId !== user.id) {
      throw new ForbiddenException('个人收集箱任务的变更记录仅创建者本人可见');
    }

    const logs = await this.prisma.taskAuditLog.findMany({
      where: { taskId },
      include: { actor: { select: { id: true, displayName: true, username: true } } },
      orderBy: { createdAt: 'desc' },
      take: 80,
    });
    return logs.map((l) => ({
      id: l.id,
      taskId: l.taskId,
      action: l.action,
      summary: l.summary,
      changes: l.changes,
      createdAt: l.createdAt.toISOString(),
      actor: l.actor,
    }));
  }

  async createTask(user: User, dto: CreateTaskDto) {
    const title = dto.title.trim();
    if (!title) throw new BadRequestException('任务标题不能为空');

    const kind: TaskKind = dto.kind ?? 'TASK';
    const domain: TaskDomain = dto.domain ?? 'GENERAL';
    const projectId = dto.projectId || null;
    const visibility: TaskVisibility = projectId ? 'TEAM' : (dto.visibility ?? 'PRIVATE');
    let iterationId = projectId ? dto.iterationId || null : null;

    const startDate = toDateOnly(dto.startDate);
    const endDate = toDateOnly(dto.endDate);
    if (startDate && endDate && endDate < startDate) {
      throw new BadRequestException('任务截止日期不能早于开始日期');
    }

    if (projectId) {
      const ctx = await this.projects.getPermContext(projectId, user);
      if (kind === 'BUG') {
        if (!this.perms.canSubmitBug(ctx)) {
          throw new ForbiddenException('当前项目已归档，无法提交新 Bug');
        }
      } else {
        if (!this.perms.canManageDomainTask(ctx, domain)) {
          throw new ForbiddenException(`无权在此项目新建「${domain}」领域任务`);
        }
      }

      const { requirementIterationId } = await this.projects.assertProjectRefsBelong(projectId, {
        iterationId,
        phaseId: dto.phaseId || null,
        milestoneId: dto.milestoneId || null,
        categoryId: dto.categoryId || null,
        requirementId: dto.requirementId || null,
        relatedTaskId: dto.relatedTaskId || null,
      });
      if (!iterationId && requirementIterationId) {
        iterationId = requirementIterationId;
      }
    }

    const status: TaskStatus = dto.status ?? 'TODO';
    const progress = status === 'DONE' ? 100 : 0;

    const created = await this.prisma.$transaction(async (tx) => {
      const task = await tx.task.create({
        data: {
          projectId,
          visibility,
          iterationId,
          kind,
          severity: kind === 'BUG' ? (dto.severity ?? 'P2') : null,
          requirementId: projectId ? dto.requirementId || null : null,
          relatedTaskId: projectId ? dto.relatedTaskId || null : null,
          phaseId: projectId ? dto.phaseId || null : null,
          milestoneId: projectId ? dto.milestoneId || null : null,
          categoryId: projectId ? dto.categoryId || null : null,
          title,
          description: dto.description ?? null,
          domain,
          priority: dto.priority ?? 'MEDIUM',
          status,
          progress,
          startDate,
          endDate,
          estimatedHours: dto.estimatedHours ?? 0,
          actualHours: dto.actualHours ?? 0,
          assigneeId: projectId
            ? (dto.assigneeId ?? null)
            : visibility === 'TEAM'
              ? (dto.assigneeId || user.id)
              : user.id,
          creatorId: user.id,
          completedAt: status === 'DONE' ? new Date() : null,
        },
      });

      await this.projects.bindUnattachedFiles(tx, dto.attachmentIds, user.id, {
        taskId: task.id,
      });

      const createdLabel =
        kind === 'BUG'
          ? ` Bug [${dto.severity ?? 'P2'}]`
          : !projectId && visibility === 'TEAM'
            ? '团队日常事务'
            : !projectId
              ? '个人待办'
              : '任务';

      await tx.taskAuditLog.create({
        data: {
          taskId: task.id,
          actorId: user.id,
          action: 'CREATED',
          changes: { kind, domain, visibility, estimatedHours: dto.estimatedHours ?? 0 },
          summary: `${user.displayName} 创建了${createdLabel}「${task.title}」`,
        },
      });

      return tx.task.findUnique({
        where: { id: task.id },
        include: this.taskInclude(),
      });
    });

    return this.serializeTask(created);
  }

  async updateTask(taskId: string, user: User, dto: UpdateTaskDto) {
    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('任务不存在');

    const patchKeys = Object.entries(dto)
      .filter(([, v]) => v !== undefined)
      .map(([k]) => k);

    // Block cross-project hijacking or stripping a project task back into a private inbox
    if (existing.projectId && dto.projectId !== undefined && dto.projectId !== existing.projectId) {
      throw new BadRequestException('不支持将项目内任务跨项目迁移或移回个人收集箱');
    }
    if (existing.projectId && dto.visibility === 'PRIVATE') {
      throw new BadRequestException('项目内任务不支持设为个人私密待办');
    }

    const targetProjectId = existing.projectId ?? (dto.projectId ? dto.projectId : null);
    const existingVisibility: TaskVisibility =
      existing.visibility ?? (existing.projectId ? 'TEAM' : 'PRIVATE');
    const nextVisibility: TaskVisibility = targetProjectId
      ? 'TEAM'
      : (dto.visibility ?? existingVisibility);
    const nextDomain = dto.domain ?? existing.domain;

    if (!existing.projectId) {
      if (this.isPrivateInbox(existing)) {
        if (existing.creatorId !== user.id) {
          throw new ForbiddenException('无权编辑他人的个人收集箱待办');
        }
      } else {
        if (!this.canManageTeamDaily(existing, user)) {
          throw new ForbiddenException('仅创建人、执行人或管理员可编辑该团队日常事务');
        }
        if (nextVisibility === 'PRIVATE' && existing.creatorId !== user.id && !user.isSystemAdmin) {
          throw new ForbiddenException('仅创建人或管理员可将团队日常事务转为个人私密');
        }
      }
      if (targetProjectId) {
        const ctx = await this.projects.getPermContext(targetProjectId, user);
        if (!this.perms.canManageDomainTask(ctx, nextDomain)) {
          throw new ForbiddenException(`无权将待办转入目标项目的「${nextDomain}」领域`);
        }
      }
    } else {
      const ctx = await this.projects.getPermContext(existing.projectId, user);
      this.perms.assertTaskUpdateAllowed(
        ctx,
        {
          kind: existing.kind,
          domain: existing.domain,
          assigneeId: existing.assigneeId,
          creatorId: existing.creatorId,
          status: existing.status,
        },
        patchKeys,
        dto.status,
        user.id,
        dto.domain,
      );
    }

    const nextStart = dto.startDate !== undefined ? toDateOnly(dto.startDate) : existing.startDate;
    const nextEnd = dto.endDate !== undefined ? toDateOnly(dto.endDate) : existing.endDate;
    if (nextStart && nextEnd && nextEnd < nextStart) {
      throw new BadRequestException('任务截止日期不能早于开始日期');
    }

    if (targetProjectId) {
      await this.projects.assertProjectRefsBelong(targetProjectId, {
        iterationId: dto.iterationId !== undefined ? dto.iterationId || null : undefined,
        phaseId: dto.phaseId !== undefined ? dto.phaseId || null : undefined,
        milestoneId: dto.milestoneId !== undefined ? dto.milestoneId || null : undefined,
        categoryId: dto.categoryId !== undefined ? dto.categoryId || null : undefined,
        requirementId: dto.requirementId !== undefined ? dto.requirementId || null : undefined,
        relatedTaskId: dto.relatedTaskId !== undefined ? dto.relatedTaskId || null : undefined,
        selfTaskId: taskId,
      });
    }

    let nextProgress = dto.progress ?? existing.progress;
    let completedAt = existing.completedAt;
    let reopenIncrement = 0;

    if (dto.status) {
      if (dto.status === 'DONE' && existing.status !== 'DONE') {
        nextProgress = 100;
        completedAt = new Date();
      } else if (dto.status !== 'DONE' && existing.status === 'DONE') {
        completedAt = null;
        if (dto.progress === undefined) {
          nextProgress = dto.status === 'TODO' ? 0 : 50;
        }
        if (existing.kind === 'BUG') reopenIncrement = 1;
      } else if (
        existing.kind === 'BUG' &&
        existing.status === 'PENDING_VERIFY' &&
        (dto.status === 'IN_PROGRESS' || dto.status === 'TODO')
      ) {
        reopenIncrement = 1;
      }
    }

    const diff: Record<string, { from: any; to: any }> = {};
    const summaryParts: string[] = [];

    const track = (label: string, key: string, oldVal: any, newVal: any) => {
      if (newVal !== undefined && String(oldVal ?? '') !== String(newVal ?? '')) {
        diff[key] = { from: oldVal, to: newVal };
        summaryParts.push(`${label}: ${oldVal ?? '空'} → ${newVal ?? '空'}`);
      }
    };

    track('标题', 'title', existing.title, dto.title);
    track('状态', 'status', existing.status, dto.status);
    if (dto.progress !== undefined || nextProgress !== existing.progress) {
      track('进度', 'progress', `${existing.progress}%`, `${nextProgress}%`);
    }
    if (dto.startDate !== undefined) {
      track('开始日期', 'startDate', fmtDateOnly(existing.startDate), dto.startDate);
    }
    if (dto.endDate !== undefined) {
      track('截止日期', 'endDate', fmtDateOnly(existing.endDate), dto.endDate);
    }
    if (dto.estimatedHours !== undefined) {
      track('预计工时', 'estimatedHours', `${toNum(existing.estimatedHours)}h`, `${dto.estimatedHours}h`);
    }
    if (dto.actualHours !== undefined) {
      track('实际耗时', 'actualHours', `${toNum(existing.actualHours)}h`, `${dto.actualHours}h`);
    }
    if (dto.domain !== undefined) track('领域', 'domain', existing.domain, dto.domain);
    if (nextVisibility !== existingVisibility) {
      track(
        '可见范围',
        'visibility',
        existingVisibility === 'TEAM' ? '团队可见' : '个人私密',
        nextVisibility === 'TEAM' ? '团队可见' : '个人私密',
      );
    }
    if (targetProjectId !== existing.projectId) {
      track('归属项目', 'projectId', existing.projectId ?? '无项目', targetProjectId ?? '无项目');
    }
    if (dto.severity !== undefined) track('严重程度', 'severity', existing.severity, dto.severity);
    if (dto.assigneeId !== undefined) track('执行人ID', 'assigneeId', existing.assigneeId, dto.assigneeId);
    if (dto.iterationId !== undefined) track('所属迭代', 'iterationId', existing.iterationId, dto.iterationId);
    if (dto.categoryId !== undefined) track('任务分类', 'categoryId', existing.categoryId, dto.categoryId);
    if (dto.requirementId !== undefined) track('关联需求', 'requirementId', existing.requirementId, dto.requirementId);
    if (reopenIncrement > 0) {
      summaryParts.unshift(`打回重开 (第 ${existing.reopenCount + 1} 次)`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.task.update({
        where: { id: taskId },
        data: {
          ...(dto.projectId !== undefined ? { projectId: targetProjectId } : {}),
          ...(nextVisibility !== existingVisibility || dto.visibility !== undefined || dto.projectId !== undefined
            ? { visibility: nextVisibility }
            : {}),
          ...(targetProjectId === null
            ? {
                iterationId: null,
                requirementId: null,
                relatedTaskId: null,
                phaseId: null,
                milestoneId: null,
                categoryId: null,
              }
            : {
                ...(dto.iterationId !== undefined ? { iterationId: dto.iterationId || null } : {}),
                ...(dto.requirementId !== undefined ? { requirementId: dto.requirementId || null } : {}),
                ...(dto.relatedTaskId !== undefined ? { relatedTaskId: dto.relatedTaskId || null } : {}),
                ...(dto.phaseId !== undefined ? { phaseId: dto.phaseId || null } : {}),
                ...(dto.milestoneId !== undefined ? { milestoneId: dto.milestoneId || null } : {}),
                ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId || null } : {}),
              }),
          ...(dto.severity !== undefined ? { severity: dto.severity } : {}),
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.domain !== undefined ? { domain: dto.domain } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          progress: nextProgress,
          completedAt,
          ...(reopenIncrement > 0 ? { reopenCount: { increment: reopenIncrement } } : {}),
          ...(dto.startDate !== undefined ? { startDate: nextStart } : {}),
          ...(dto.endDate !== undefined ? { endDate: nextEnd } : {}),
          ...(dto.estimatedHours !== undefined ? { estimatedHours: dto.estimatedHours } : {}),
          ...(dto.actualHours !== undefined ? { actualHours: dto.actualHours } : {}),
          ...(!targetProjectId && nextVisibility === 'PRIVATE'
            ? { assigneeId: existing.creatorId }
            : dto.assigneeId !== undefined
              ? { assigneeId: dto.assigneeId || null }
              : {}),
        },
      });

      if (summaryParts.length > 0) {
        await tx.taskAuditLog.create({
          data: {
            taskId,
            actorId: user.id,
            action: reopenIncrement > 0 ? 'REOPENED' : 'UPDATED',
            changes: diff,
            summary: `${user.displayName} 更新 ${summaryParts.join('；')}`,
          },
        });
      }

      return tx.task.findUnique({
        where: { id: taskId },
        include: this.taskInclude(),
      });
    });

    return this.serializeTask(updated);
  }

  async softDeleteTask(taskId: string, user: User) {
    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('任务不存在');

    if (!existing.projectId) {
      if (this.isPrivateInbox(existing)) {
        if (existing.creatorId !== user.id) throw new ForbiddenException('无权移除他人收集箱待办');
      } else if (!this.canManageTeamDaily(existing, user)) {
        throw new ForbiddenException('仅创建人、执行人或管理员可移除该团队日常事务');
      }
    } else {
      const ctx = await this.projects.getPermContext(existing.projectId, user);
      const allow =
        this.perms.canManageDomainTask(ctx, existing.domain) ||
        (existing.kind === 'BUG' && existing.creatorId === user.id && !this.perms.isArchived(ctx));
      if (!allow) {
        throw new ForbiddenException('仅项目经理或对应领域负责人可移除该任务');
      }
    }

    await this.prisma.$transaction([
      this.prisma.task.update({
        where: { id: taskId },
        data: { deletedAt: new Date() },
      }),
      this.prisma.taskAuditLog.create({
        data: {
          taskId,
          actorId: user.id,
          action: 'ARCHIVED_DELETE',
          changes: {},
          summary: `${user.displayName} 将记录移至软删除回收归档`,
        },
      }),
    ]);
    return { deleted: true };
  }

  async addSubtask(taskId: string, user: User, dto: CreateSubtaskDto) {
    const task = await this.prisma.task.findFirst({ where: { id: taskId, deletedAt: null } });
    if (!task) throw new NotFoundException('任务不存在');

    if (!task.projectId) {
      if (this.isPrivateInbox(task)) {
        if (task.creatorId !== user.id) {
          throw new ForbiddenException('无权操作他人的个人收集箱子任务');
        }
      } else if (!this.canManageTeamDaily(task, user)) {
        throw new ForbiddenException('仅创建人、执行人或管理员可操作该日常事务子任务');
      }
    } else {
      const ctx = await this.projects.getPermContext(task.projectId, user);
      this.perms.assertNotArchived(ctx);
      const allow =
        this.perms.canManageDomainTask(ctx, task.domain) ||
        (task.kind === 'BUG' && this.perms.canVerifyOrReopenBug(ctx, task, user.id));
      if (!allow) {
        throw new ForbiddenException('仅项目经理或对应领域负责人可新增子任务拆解项');
      }
    }

    const title = dto.title.trim();
    if (!title) throw new BadRequestException('子任务标题不能为空');

    const count = await this.prisma.subtask.count({ where: { taskId } });
    return this.prisma.subtask.create({
      data: { taskId, title, sortOrder: count },
    });
  }

  async updateSubtask(subId: string, user: User, dto: UpdateSubtaskDto) {
    const sub = await this.prisma.subtask.findUnique({
      where: { id: subId },
      include: { task: true },
    });
    if (!sub || sub.task.deletedAt) throw new NotFoundException('子任务不存在');

    const isRenaming = dto.title !== undefined && dto.title.trim() !== sub.title;

    if (!sub.task.projectId) {
      if (this.isPrivateInbox(sub.task)) {
        if (sub.task.creatorId !== user.id) {
          throw new ForbiddenException('无权操作他人的个人收集箱子任务');
        }
      } else if (!this.canManageTeamDaily(sub.task, user)) {
        throw new ForbiddenException('仅创建人、执行人或管理员可操作该日常事务子任务');
      }
    } else {
      const ctx = await this.projects.getPermContext(sub.task.projectId, user);
      if (isRenaming) {
        this.perms.assertNotArchived(ctx);
        const allowRename =
          this.perms.canManageDomainTask(ctx, sub.task.domain) ||
          (sub.task.kind === 'BUG' && this.perms.canVerifyOrReopenBug(ctx, sub.task, user.id));
        if (!allowRename) {
          throw new ForbiddenException('仅项目经理或对应领域负责人可修改子任务标题，执行人仅可勾选完成状态');
        }
      } else {
        this.perms.assertTaskUpdateAllowed(
          ctx,
          {
            kind: sub.task.kind,
            domain: sub.task.domain,
            assigneeId: sub.task.assigneeId,
            creatorId: sub.task.creatorId,
            status: sub.task.status,
          },
          ['isDone'],
          undefined,
          user.id,
        );
      }
    }

    return this.prisma.subtask.update({
      where: { id: subId },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.isDone !== undefined ? { isDone: dto.isDone } : {}),
      },
    });
  }

  async deleteSubtask(subId: string, user: User) {
    const sub = await this.prisma.subtask.findUnique({
      where: { id: subId },
      include: { task: true },
    });
    if (!sub || sub.task.deletedAt) throw new NotFoundException('子任务不存在');

    if (!sub.task.projectId) {
      if (this.isPrivateInbox(sub.task)) {
        if (sub.task.creatorId !== user.id) {
          throw new ForbiddenException('无权删除他人的个人收集箱子任务');
        }
      } else if (!this.canManageTeamDaily(sub.task, user)) {
        throw new ForbiddenException('仅创建人、执行人或管理员可删除该日常事务子任务');
      }
    } else {
      const ctx = await this.projects.getPermContext(sub.task.projectId, user);
      if (!this.perms.canManageDomainTask(ctx, sub.task.domain)) {
        throw new ForbiddenException('仅负责人或项目经理可删除子任务');
      }
    }

    await this.prisma.subtask.delete({ where: { id: subId } });
    return { deleted: true };
  }

  async setDependencies(taskId: string, user: User, dto: SetDependenciesDto) {
    const task = await this.prisma.task.findFirst({ where: { id: taskId, deletedAt: null } });
    if (!task || !task.projectId) {
      throw new BadRequestException('仅项目内任务可配置甘特依赖关系');
    }
    const ctx = await this.projects.getPermContext(task.projectId, user);
    if (!this.perms.canManageDomainTask(ctx, task.domain)) {
      throw new ForbiddenException('仅项目经理或本领域负责人可设置任务上下游依赖');
    }

    // Deduplicate predecessors by predecessorId
    const dedupMap = new Map<string, DepInputItemDto>();
    for (const item of dto.predecessors) {
      dedupMap.set(item.predecessorId, item);
    }
    const uniquePreds = Array.from(dedupMap.values());
    const predIds = uniquePreds.map((p) => p.predecessorId);

    // Strictly verify all predecessors belong to the SAME project & are active (prevents inbox leak & cross-project cycle bypass)
    if (predIds.length > 0) {
      const validPreds = await this.prisma.task.findMany({
        where: {
          id: { in: predIds },
          projectId: task.projectId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (validPreds.length !== predIds.length) {
        throw new BadRequestException('部分前置任务不存在、已删除或不属于当前项目');
      }
    }

    const existingEdges = await this.prisma.taskDependency.findMany({
      where: {
        successor: { projectId: task.projectId, deletedAt: null },
        predecessor: { projectId: task.projectId, deletedAt: null },
      },
      select: { predecessorId: true, successorId: true },
    });

    if (hasDependencyCycle(existingEdges, taskId, uniquePreds)) {
      throw new BadRequestException('检测到循环依赖（闭环连线），请检查上下游任务关系');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.taskDependency.deleteMany({ where: { successorId: taskId } });
      for (const item of uniquePreds) {
        await tx.taskDependency.create({
          data: {
            predecessorId: item.predecessorId,
            successorId: taskId,
            type: item.type ?? 'FS',
            lagDays: item.lagDays ?? 0,
          },
        });
      }
      await tx.taskAuditLog.create({
        data: {
          taskId,
          actorId: user.id,
          action: 'DEPS_UPDATED',
          changes: { count: uniquePreds.length },
          summary: `${user.displayName} 更新了上下游依赖连线（共 ${uniquePreds.length} 条）`,
        },
      });
    });

    return this.getTask(taskId, user);
  }
}

@UseGuards(JwtAuthGuard)
@Controller()
export class TasksController {
  constructor(private readonly service: TasksService) {}

  @Get('tasks')
  list(
    @CurrentUser() user: User,
    @Query('scope') scope?: string,
    @Query('source') source?: string,
    @Query('projectId') projectId?: string,
    @Query('iterationId') iterationId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('requirementId') requirementId?: string,
    @Query('kind') kind?: string,
    @Query('domain') domain?: string,
    @Query('assigneeId') assigneeId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('completedFrom') completedFrom?: string,
    @Query('completedTo') completedTo?: string,
  ) {
    return this.service.listTasks(user, {
      scope,
      source,
      projectId,
      iterationId,
      categoryId,
      requirementId,
      kind,
      domain,
      assigneeId,
      status,
      q,
      completedFrom,
      completedTo,
    });
  }

  @Get('tasks/:id')
  get(@Param('id') id: string, @CurrentUser() user: User) {
    return this.service.getTask(id, user);
  }

  @Get('tasks/:id/audit-logs')
  listLogs(@Param('id') id: string, @CurrentUser() user: User) {
    return this.service.listAuditLogs(id, user);
  }

  @Post('tasks')
  create(@CurrentUser() user: User, @Body() dto: CreateTaskDto) {
    return this.service.createTask(user, dto);
  }

  @Patch('tasks/:id')
  update(@Param('id') id: string, @CurrentUser() user: User, @Body() dto: UpdateTaskDto) {
    return this.service.updateTask(id, user, dto);
  }

  @Delete('tasks/:id')
  remove(@Param('id') id: string, @CurrentUser() user: User) {
    return this.service.softDeleteTask(id, user);
  }

  @Post('tasks/:id/subtasks')
  addSubtask(@Param('id') id: string, @CurrentUser() user: User, @Body() dto: CreateSubtaskDto) {
    return this.service.addSubtask(id, user, dto);
  }

  @Patch('subtasks/:subId')
  updateSubtask(
    @Param('subId') subId: string,
    @CurrentUser() user: User,
    @Body() dto: UpdateSubtaskDto,
  ) {
    return this.service.updateSubtask(subId, user, dto);
  }

  @Delete('subtasks/:subId')
  deleteSubtask(@Param('subId') subId: string, @CurrentUser() user: User) {
    return this.service.deleteSubtask(subId, user);
  }

  @Put('tasks/:id/dependencies')
  setDeps(@Param('id') id: string, @CurrentUser() user: User, @Body() dto: SetDependenciesDto) {
    return this.service.setDependencies(id, user, dto);
  }
}

@Module({
  imports: [ProjectsModule],
  controllers: [TasksController],
  providers: [TasksService],
})
export class TasksModule {}
