import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Query,
  UseGuards,
} from '@nestjs/common';
import { User } from '@prisma/client';
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  endOfDayCN,
  fmtDateOnly,
  fmtTimestampDateCN,
  startOfDayCN,
  todayDateStrCN,
  toDateOnly,
  toNum,
} from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';

const DOMAIN_ZH: Record<string, string> = {
  PRODUCT: '产品',
  UI: 'UI设计',
  FRONTEND: '前端',
  BACKEND: '后端',
  INTEGRATION: '联调',
  GENERAL: '通用',
};

const STATUS_ZH: Record<string, string> = {
  TODO: '待开始',
  IN_PROGRESS: '进行中',
  PENDING_VERIFY: '待回归验证',
  DONE: '已完成',
  BLOCKED: '已阻塞',
};

function getDefaultWeekRange(now = new Date()) {
  const local = new Date(now.getTime() + 8 * 3600000); // Asia/Shanghai
  const day = local.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(local);
  mon.setUTCDate(local.getUTCDate() + diffToMon);
  const sun = new Date(mon);
  sun.setUTCDate(mon.getUTCDate() + 6);
  return {
    startDate: mon.toISOString().slice(0, 10),
    endDate: sun.toISOString().slice(0, 10),
  };
}

function addDaysStr(dateStr: string, days: number): string {
  const d = toDateOnly(dateStr)!;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async generateWeeklyReport(
    user: User,
    opts: { startDate?: string; endDate?: string; scope?: string; projectId?: string },
  ) {
    const def = getDefaultWeekRange();
    const startDateObj = toDateOnly(opts.startDate || def.startDate)!;
    const endDateObj = toDateOnly(opts.endDate || def.endDate)!;
    if (endDateObj < startDateObj) {
      throw new BadRequestException('周报结束日期不能早于开始日期');
    }

    const startStr = fmtDateOnly(startDateObj)!;
    const endStr = fmtDateOnly(endDateObj)!;
    const scope = opts.scope === 'project' && opts.projectId ? 'project' : 'me';

    // Exact Asia/Shanghai (+08:00) window boundaries
    const startTs = startOfDayCN(startStr);
    const endTs = endOfDayCN(endStr);

    const todayObj = toDateOnly(todayDateStrCN())!;
    // Compare overdue against the earlier of today or endDate (prevents false overdue mid-week)
    const overdueRefObj = todayObj < endDateObj ? todayObj : endDateObj;

    const nextWeekStart = addDaysStr(endStr, 1);
    const nextWeekEnd = addDaysStr(endStr, 7);
    const nextStartObj = toDateOnly(nextWeekStart)!;
    const nextEndObj = toDateOnly(nextWeekEnd)!;

    const projectFilter =
      opts.projectId && opts.projectId !== 'ALL' ? opts.projectId : undefined;

    if (scope === 'project' && projectFilter) {
      const exists = await this.prisma.project.findUnique({
        where: { id: projectFilter },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('项目不存在');
    }

    // In personal scope, count ONLY tasks owned by me (assigned to me or personal inbox)
    // so teammates' tasks where I merely adjusted schedules do not inflate my personal stats/hours
    const baseWhere: any = { deletedAt: null };
    if (scope === 'project' && projectFilter) {
      baseWhere.projectId = projectFilter;
    } else {
      baseWhere.OR = [
        { assigneeId: user.id, projectId: { not: null } },
        { assigneeId: user.id, projectId: null, visibility: 'TEAM' },
        { projectId: null, visibility: 'PRIVATE', creatorId: user.id },
      ];
      if (projectFilter) {
        baseWhere.projectId = projectFilter;
      }
    }

    const [tasks, commentsCount, bugsReportedCount, projectInfo] = await Promise.all([
      this.prisma.task.findMany({
        where: baseWhere,
        include: {
          project: { select: { id: true, name: true } },
          requirement: { select: { id: true, code: true, title: true } },
          iteration: { select: { id: true, name: true } },
          assignee: { select: { id: true, displayName: true } },
          auditLogs: {
            where: {
              createdAt: { gte: startTs, lte: endTs },
              ...(scope === 'me' ? { actorId: user.id } : {}),
            },
            orderBy: { createdAt: 'desc' },
            take: 5,
          },
        },
        orderBy: [{ projectId: 'asc' }, { endDate: 'asc' }],
      }),
      this.prisma.taskComment.count({
        where: {
          createdAt: { gte: startTs, lte: endTs },
          ...(scope === 'me' ? { authorId: user.id } : {}),
          task: {
            deletedAt: null,
            ...(projectFilter ? { projectId: projectFilter } : {}),
          },
        },
      }),
      this.prisma.task.count({
        where: {
          deletedAt: null,
          kind: 'BUG',
          createdAt: { gte: startTs, lte: endTs },
          ...(scope === 'me' ? { creatorId: user.id } : {}),
          ...(projectFilter ? { projectId: projectFilter } : {}),
        },
      }),
      scope === 'project' && projectFilter
        ? this.prisma.project.findUnique({
            where: { id: projectFilter },
            select: { id: true, name: true },
          })
        : Promise.resolve(null),
    ]);

    const formatItem = (t: any) => ({
      id: t.id,
      projectId: t.projectId,
      projectName: t.project?.name || (t.visibility === 'TEAM' ? '日常事务（无项目）' : '个人收集箱'),
      kind: t.kind,
      severity: t.severity,
      domain: t.domain,
      domainLabel: DOMAIN_ZH[t.domain] || t.domain,
      requirementCode: t.requirement?.code || null,
      requirementTitle: t.requirement?.title || null,
      iterationName: t.iteration?.name || null,
      title: t.title,
      status: t.status,
      statusLabel: STATUS_ZH[t.status] || t.status,
      progress: t.progress,
      assigneeName: t.assignee?.displayName || '未指派',
      startDate: fmtDateOnly(t.startDate),
      endDate: fmtDateOnly(t.endDate),
      completedAt: fmtTimestampDateCN(t.completedAt),
      estimatedHours: toNum(t.estimatedHours),
      actualHours: toNum(t.actualHours),
      weekLogs: (t.auditLogs ?? []).map((l: any) => l.summary),
    });

    const completed: ReturnType<typeof formatItem>[] = [];
    const inProgress: ReturnType<typeof formatItem>[] = [];
    const blockedOrOverdue: ReturnType<typeof formatItem>[] = [];
    const nextWeekPlan: ReturnType<typeof formatItem>[] = [];

    const projectSet = new Set<string>();
    let bugsFixedCount = 0;

    for (const t of tasks) {
      const item = formatItem(t);
      const isCompletedInRange =
        t.status === 'DONE' && t.completedAt && t.completedAt >= startTs && t.completedAt <= endTs;
      const hasWeekActivity =
        (t.auditLogs && t.auditLogs.length > 0) ||
        (t.updatedAt >= startTs && t.updatedAt <= endTs) ||
        (t.startDate && t.endDate && t.startDate <= endDateObj && t.endDate >= startDateObj);

      if (isCompletedInRange) {
        completed.push(item);
        if (t.kind === 'BUG') bugsFixedCount++;
        if (t.project?.name) projectSet.add(t.project.name);
      } else if (t.status !== 'DONE') {
        if (
          (t.status === 'IN_PROGRESS' || t.status === 'PENDING_VERIFY') &&
          hasWeekActivity
        ) {
          inProgress.push(item);
          if (t.kind === 'BUG' && t.status === 'PENDING_VERIFY') bugsFixedCount++;
          if (t.project?.name) projectSet.add(t.project.name);
        }

        const isOverdue = Boolean(t.endDate && t.endDate < overdueRefObj);
        if (t.status === 'BLOCKED' || isOverdue) {
          blockedOrOverdue.push(item);
        }

        const overlapsNextWeek =
          (t.startDate && t.startDate <= nextEndObj && (!t.endDate || t.endDate >= nextStartObj)) ||
          (t.endDate && t.endDate >= nextStartObj && t.endDate <= nextEndObj) ||
          isOverdue ||
          t.status === 'IN_PROGRESS';

        if (overlapsNextWeek) {
          nextWeekPlan.push(item);
        }
      }
    }

    const activeWorkSet = [...completed, ...inProgress];
    const totalEstimatedHours = +activeWorkSet
      .reduce((s, x) => s + x.estimatedHours, 0)
      .toFixed(1);
    const totalActualHours = +activeWorkSet
      .reduce((s, x) => s + x.actualHours, 0)
      .toFixed(1);

    const stats = {
      completedCount: completed.length,
      inProgressCount: inProgress.length,
      blockedCount: blockedOrOverdue.length,
      bugsFixedCount,
      bugsReportedCount,
      commentsCount,
      totalEstimatedHours,
      totalActualHours,
      projectCount: projectSet.size,
    };

    const markdown = this.buildMarkdown({
      title:
        scope === 'project'
          ? `项目工作周报（${startStr} ~ ${endStr}）— ${projectInfo?.name || '项目'}`
          : `个人工作周报（${startStr} ~ ${endStr}）— ${user.displayName}`,
      nextWeekStart,
      nextWeekEnd,
      stats,
      completed,
      inProgress,
      blockedOrOverdue,
      nextWeekPlan,
      includeAssignee: scope === 'project',
    });

    return {
      range: { startDate: startStr, endDate: endStr, nextWeekStart, nextWeekEnd },
      scope,
      author: { id: user.id, displayName: user.displayName },
      project: projectInfo,
      stats,
      completed,
      inProgress,
      blockedOrOverdue,
      nextWeekPlan,
      markdown,
    };
  }

  private buildMarkdown(data: {
    title: string;
    nextWeekStart: string;
    nextWeekEnd: string;
    stats: any;
    completed: any[];
    inProgress: any[];
    blockedOrOverdue: any[];
    nextWeekPlan: any[];
    includeAssignee: boolean;
  }): string {
    const lines: string[] = [];
    lines.push(`# ${data.title}`);
    lines.push('');
    lines.push('## 一、本周工作概览');
    lines.push(
      `- 涉及项目：${data.stats.projectCount} 个 ｜ 本周已完成：${data.stats.completedCount} 项 ｜ 推进中：${data.stats.inProgressCount} 项 ｜ 修复/验证 Bug：${data.stats.bugsFixedCount} 项`,
    );
    lines.push(
      `- 本周涉及任务工时：预计 ${data.stats.totalEstimatedHours}h / 实际已投入 ${data.stats.totalActualHours}h ｜ 协作评论：${data.stats.commentsCount} 条`,
    );
    lines.push('');

    const groupByProj = (items: any[]) => {
      const m = new Map<string, any[]>();
      for (const it of items) {
        const key = it.projectName;
        if (!m.has(key)) m.set(key, []);
        m.get(key)!.push(it);
      }
      return m;
    };

    lines.push('## 二、本周已完成工作');
    if (data.completed.length === 0) {
      lines.push('- （本周期暂无标记完成的任务，可查看下方推进中工作）');
    } else {
      for (const [proj, list] of groupByProj(data.completed)) {
        lines.push(`### 【${proj}】`);
        for (const t of list) {
          const prefix = t.kind === 'BUG' ? `[Bug·${t.severity || 'P2'}]` : `[${t.domainLabel}]`;
          const req = t.requirementCode ? `[${t.requirementCode}] ` : '';
          const who = data.includeAssignee ? `（${t.assigneeName}）` : '';
          lines.push(
            `- ${prefix} ${req}${t.title}${who} — 估 ${t.estimatedHours}h / 实 ${t.actualHours}h`,
          );
        }
      }
    }
    lines.push('');

    lines.push('## 三、本周推进中工作');
    if (data.inProgress.length === 0) {
      lines.push('- 暂无进行中任务');
    } else {
      for (const [proj, list] of groupByProj(data.inProgress)) {
        lines.push(`### 【${proj}】`);
        for (const t of list) {
          const prefix = t.kind === 'BUG' ? `[Bug·${t.severity || 'P2'}]` : `[${t.domainLabel}]`;
          const req = t.requirementCode ? `[${t.requirementCode}] ` : '';
          const who = data.includeAssignee ? `（${t.assigneeName}）` : '';
          lines.push(
            `- ${prefix} ${req}${t.title}${who} — 状态：${t.statusLabel}（进度 ${t.progress}%，实耗 ${t.actualHours}h / 估 ${t.estimatedHours}h）`,
          );
          if (t.weekLogs?.length) {
            lines.push(`  - 本周动态：${t.weekLogs[0]}`);
          }
        }
      }
    }
    lines.push('');

    if (data.blockedOrOverdue.length > 0) {
      lines.push('## 四、风险 / 阻塞与逾期预警');
      for (const t of data.blockedOrOverdue) {
        lines.push(
          `- [${t.projectName}] ${t.title}（${t.statusLabel}，截止日 ${t.endDate || '未设'}，进度 ${t.progress}%）`,
        );
      }
      lines.push('');
    }

    lines.push(`## ${data.blockedOrOverdue.length > 0 ? '五' : '四'}、下周工作计划（${data.nextWeekStart} ~ ${data.nextWeekEnd}）`);
    if (data.nextWeekPlan.length === 0) {
      lines.push('- 暂未排期下周任务');
    } else {
      for (const [proj, list] of groupByProj(data.nextWeekPlan.slice(0, 15))) {
        lines.push(`### 【${proj}】`);
        for (const t of list) {
          const req = t.requirementCode ? `[${t.requirementCode}] ` : '';
          const who = data.includeAssignee ? `（${t.assigneeName}）` : '';
          lines.push(
            `- [${t.domainLabel}] ${req}${t.title}${who}（计划截止：${t.endDate || '待定'}，预计 ${t.estimatedHours}h）`,
          );
        }
      }
    }

    return lines.join('\n');
  }
}

@UseGuards(JwtAuthGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('weekly')
  getWeekly(
    @CurrentUser() user: User,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('scope') scope?: string,
    @Query('projectId') projectId?: string,
  ) {
    return this.reports.generateWeeklyReport(user, { startDate, endDate, scope, projectId });
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
