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
  User,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { hasDependencyCycle } from '../common/dag/dag.util';
import { PermissionService } from '../common/permissions/permission.service';
import { fmtDateOnly, serializeAttachment, toDateOnly, toNum } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsModule, ProjectsService } from '../projects/projects.module';

export class CreateTaskDto {
  @IsOptional()
  @IsString()
  projectId?: string | null;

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

  @IsString()
  @MinLength(1)
  title: string;

  @IsOptional()
  @IsString()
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
  @IsNumber()
  @Min(0)
  estimatedHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  actualHours?: number;

  @IsOptional()
  @IsString()
  assigneeId?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  attachmentIds?: string[];
}

export class UpdateTaskDto {
  @IsOptional()
  @IsString()
  projectId?: string | null;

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
  title?: string;

  @IsOptional()
  @IsString()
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
  @IsNumber()
  @Min(0)
  estimatedHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  actualHours?: number;

  @IsOptional()
  @IsString()
  assigneeId?: string | null;
}

export class CreateSubtaskDto {
  @IsString()
  @MinLength(1)
  title: string;
}

export class UpdateSubtaskDto {
  @IsOptional()
  @IsString()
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
  @IsInt()
  lagDays?: number;
}

export class SetDependenciesDto {
  @IsArray()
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

  private serializeTask(t: any) {
    return {
      id: t.id,
      projectId: t.projectId,
      iterationId: t.iterationId,
      kind: t.kind,
      severity: t.severity,
      reopenCount: t.reopenCount,
      requirementId: t.requirementId,
      relatedTaskId: t.relatedTaskId,
      phaseId: t.phaseId,
      milestoneId: t.milestoneId,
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
      projectId?: string;
      iterationId?: string;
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
    const today = toDateOnly(new Date().toISOString().slice(0, 10))!;
    const next7 = new Date(today.getTime() + 7 * 86400000);

    if (scope === 'inbox') {
      where.projectId = null;
      where.creatorId = user.id;
    } else if (scope === 'today') {
      where.OR = [
        { projectId: null, creatorId: user.id },
        {
          projectId: { not: null },
          OR: [
            { startDate: { lte: today }, endDate: { gte: today } },
            { endDate: { lt: today }, status: { not: 'DONE' } },
          ],
        },
      ];
    } else if (scope === 'next7days') {
      where.projectId = { not: null };
      where.startDate = { lte: next7 };
      where.OR = [{ endDate: { gte: today } }, { status: { not: 'DONE' } }];
    } else if (scope === 'my') {
      where.OR = [
        { assigneeId: user.id, projectId: { not: null } },
        { creatorId: user.id, projectId: null },
      ];
    } else if (scope === 'history') {
      where.status = 'DONE';
      where.OR = [{ projectId: { not: null } }, { projectId: null, creatorId: user.id }];
    } else if (query.projectId) {
      where.projectId = query.projectId;
    } else {
      where.projectId = { not: null };
    }

    if (query.iterationId && query.iterationId !== 'ALL') {
      where.iterationId = query.iterationId === 'UNASSIGNED' ? null : query.iterationId;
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
    if (query.status && query.status !== 'ALL') {
      if (query.status === 'ACTIVE_ONLY') {
        where.status = { not: 'DONE' };
      } else {
        where.status = query.status;
      }
    }
    if (query.completedFrom || query.completedTo) {
      where.completedAt = {
        ...(query.completedFrom ? { gte: toDateOnly(query.completedFrom)! } : {}),
        ...(query.completedTo
          ? { lte: new Date(toDateOnly(query.completedTo)!.getTime() + 86399999) }
          : {}),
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
    if (!t.projectId && t.creatorId !== user.id) {
      throw new ForbiddenException('个人收集箱任务仅创建者本人可见');
    }
    return this.serializeTask(t);
  }

  async listAuditLogs(taskId: string) {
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
    const kind: TaskKind = dto.kind ?? 'TASK';
    const domain: TaskDomain = dto.domain ?? 'GENERAL';
    const projectId = dto.projectId || null;
    let iterationId = dto.iterationId || null;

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

      if (dto.requirementId) {
        const req = await this.prisma.requirement.findFirst({
          where: { id: dto.requirementId, projectId, deletedAt: null },
        });
        if (!req) throw new BadRequestException('关联的需求不存在或不属于当前项目');
        if (!iterationId && req.iterationId) {
          iterationId = req.iterationId;
        }
      }
    }

    const status: TaskStatus = dto.status ?? 'TODO';
    const progress = status === 'DONE' ? 100 : 0;

    const created = await this.prisma.$transaction(async (tx) => {
      const task = await tx.task.create({
        data: {
          projectId,
          iterationId,
          kind,
          severity: kind === 'BUG' ? (dto.severity ?? 'P2') : null,
          requirementId: projectId ? dto.requirementId || null : null,
          relatedTaskId: projectId ? dto.relatedTaskId || null : null,
          phaseId: projectId ? dto.phaseId || null : null,
          milestoneId: projectId ? dto.milestoneId || null : null,
          title: dto.title.trim(),
          description: dto.description ?? null,
          domain,
          priority: dto.priority ?? 'MEDIUM',
          status,
          progress,
          startDate: toDateOnly(dto.startDate),
          endDate: toDateOnly(dto.endDate),
          estimatedHours: dto.estimatedHours ?? 0,
          actualHours: dto.actualHours ?? 0,
          assigneeId: projectId ? (dto.assigneeId ?? null) : user.id,
          creatorId: user.id,
          completedAt: status === 'DONE' ? new Date() : null,
        },
      });

      if (dto.attachmentIds?.length) {
        await tx.attachment.updateMany({
          where: { id: { in: dto.attachmentIds } },
          data: { taskId: task.id },
        });
      }

      await tx.taskAuditLog.create({
        data: {
          taskId: task.id,
          actorId: user.id,
          action: 'CREATED',
          changes: { kind, domain, estimatedHours: dto.estimatedHours ?? 0 },
          summary: `${user.displayName} 创建了${kind === 'BUG' ? ` Bug [${dto.severity ?? 'P2'}]` : '任务'}「${task.title}」`,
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

    const targetProjectId = dto.projectId !== undefined ? dto.projectId : existing.projectId;
    const nextDomain = dto.domain ?? existing.domain;

    if (!existing.projectId) {
      if (existing.creatorId !== user.id) {
        throw new ForbiddenException('无权编辑他人的个人收集箱待办');
      }
      if (targetProjectId) {
        // Promoting personal inbox item into a project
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
        },
        patchKeys,
        dto.status,
        user.id,
        dto.domain,
      );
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
    if (dto.severity !== undefined) track('严重程度', 'severity', existing.severity, dto.severity);
    if (dto.assigneeId !== undefined) track('执行人ID', 'assigneeId', existing.assigneeId, dto.assigneeId);
    if (dto.iterationId !== undefined) track('所属迭代', 'iterationId', existing.iterationId, dto.iterationId);
    if (dto.requirementId !== undefined) track('关联需求', 'requirementId', existing.requirementId, dto.requirementId);
    if (reopenIncrement > 0) {
      summaryParts.unshift(`打回重开 (第 ${existing.reopenCount + 1} 次)`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.task.update({
        where: { id: taskId },
        data: {
          ...(dto.projectId !== undefined ? { projectId: dto.projectId || null } : {}),
          ...(dto.iterationId !== undefined ? { iterationId: dto.iterationId || null } : {}),
          ...(dto.severity !== undefined ? { severity: dto.severity } : {}),
          ...(dto.requirementId !== undefined ? { requirementId: dto.requirementId || null } : {}),
          ...(dto.relatedTaskId !== undefined ? { relatedTaskId: dto.relatedTaskId || null } : {}),
          ...(dto.phaseId !== undefined ? { phaseId: dto.phaseId || null } : {}),
          ...(dto.milestoneId !== undefined ? { milestoneId: dto.milestoneId || null } : {}),
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.domain !== undefined ? { domain: dto.domain } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          progress: nextProgress,
          completedAt,
          ...(reopenIncrement > 0 ? { reopenCount: { increment: reopenIncrement } } : {}),
          ...(dto.startDate !== undefined ? { startDate: toDateOnly(dto.startDate) } : {}),
          ...(dto.endDate !== undefined ? { endDate: toDateOnly(dto.endDate) } : {}),
          ...(dto.estimatedHours !== undefined ? { estimatedHours: dto.estimatedHours } : {}),
          ...(dto.actualHours !== undefined ? { actualHours: dto.actualHours } : {}),
          ...(dto.assigneeId !== undefined ? { assigneeId: dto.assigneeId || null } : {}),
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
      if (existing.creatorId !== user.id) throw new ForbiddenException('无权移除他人收集箱待办');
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
    if (task.projectId) {
      const ctx = await this.projects.getPermContext(task.projectId, user);
      this.perms.assertTaskUpdateAllowed(
        ctx,
        { kind: task.kind, domain: task.domain, assigneeId: task.assigneeId, creatorId: task.creatorId },
        ['status'],
        undefined,
        user.id,
      );
    }
    const count = await this.prisma.subtask.count({ where: { taskId } });
    return this.prisma.subtask.create({
      data: { taskId, title: dto.title.trim(), sortOrder: count },
    });
  }

  async updateSubtask(subId: string, user: User, dto: UpdateSubtaskDto) {
    const sub = await this.prisma.subtask.findUnique({
      where: { id: subId },
      include: { task: true },
    });
    if (!sub) throw new NotFoundException('子任务不存在');
    if (sub.task.projectId) {
      const ctx = await this.projects.getPermContext(sub.task.projectId, user);
      this.perms.assertTaskUpdateAllowed(
        ctx,
        {
          kind: sub.task.kind,
          domain: sub.task.domain,
          assigneeId: sub.task.assigneeId,
          creatorId: sub.task.creatorId,
        },
        ['status'],
        undefined,
        user.id,
      );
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
    if (!sub) throw new NotFoundException('子任务不存在');
    if (sub.task.projectId) {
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

    const existingEdges = await this.prisma.taskDependency.findMany({
      where: {
        successor: { projectId: task.projectId, deletedAt: null },
        predecessor: { projectId: task.projectId, deletedAt: null },
      },
      select: { predecessorId: true, successorId: true },
    });

    if (hasDependencyCycle(existingEdges, taskId, dto.predecessors)) {
      throw new BadRequestException('检测到循环依赖（闭环连线），请检查上下游任务关系');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.taskDependency.deleteMany({ where: { successorId: taskId } });
      for (const item of dto.predecessors) {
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
          changes: { count: dto.predecessors.length },
          summary: `${user.displayName} 更新了上下游依赖连线（共 ${dto.predecessors.length} 条）`,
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
    @Query('projectId') projectId?: string,
    @Query('iterationId') iterationId?: string,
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
      projectId,
      iterationId,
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
  listLogs(@Param('id') id: string) {
    return this.service.listAuditLogs(id);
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
