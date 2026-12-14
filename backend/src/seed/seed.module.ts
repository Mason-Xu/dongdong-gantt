import { Injectable, Logger, Module, OnApplicationBootstrap } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { toDateOnly } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    // Fail-closed: ONLY seed demo data when explicitly enabled via SEED_DEMO=true
    if (process.env.SEED_DEMO !== 'true') return;
    if (process.env.NODE_ENV === 'production') {
      this.logger.warn(
        '[SECURITY WARNING] SEED_DEMO=true 已在生产环境开启！公网部署前请务必改为 SEED_DEMO=false 并修改/停用默认演示账号！',
      );
    }
    try {
      const userCount = await this.prisma.user.count();
      if (userCount > 0) return;

      this.logger.log('Empty database detected — seeding initial admin & demo project data...');
      const pw = await bcrypt.hash('Admin@123456', 10);

      const admin = await this.prisma.user.create({
        data: {
          email: 'admin@dongdong.local',
          username: 'admin',
          displayName: '陈明',
          passwordHash: pw,
          status: 'APPROVED',
          isSystemAdmin: true,
          canCreateProject: true,
        },
      });
      const lin = await this.prisma.user.create({
        data: {
          email: 'linxiao@dongdong.local',
          username: 'linxiao',
          displayName: '林晓',
          passwordHash: pw,
          status: 'APPROVED',
          canCreateProject: false,
        },
      });
      const su = await this.prisma.user.create({
        data: {
          email: 'suqing@dongdong.local',
          username: 'suqing',
          displayName: '苏晴',
          passwordHash: pw,
          status: 'APPROVED',
        },
      });
      const zhou = await this.prisma.user.create({
        data: {
          email: 'zhouhao@dongdong.local',
          username: 'zhouhao',
          displayName: '周浩',
          passwordHash: pw,
          status: 'APPROVED',
        },
      });
      const zhao = await this.prisma.user.create({
        data: {
          email: 'zhaoyang@dongdong.local',
          username: 'zhaoyang',
          displayName: '赵阳',
          passwordHash: pw,
          status: 'APPROVED',
        },
      });
      await this.prisma.user.create({
        data: {
          email: 'pending@dongdong.local',
          username: 'liran',
          displayName: '李然 (待审)',
          passwordHash: pw,
          status: 'PENDING',
        },
      });

      await this.prisma.inviteCode.create({
        data: {
          code: 'DD-2026-INIT',
          maxUses: 20,
          createdById: admin.id,
        },
      });

      // 11-month Contract Project
      const p1 = await this.prisma.project.create({
        data: {
          name: '智慧园区管理平台 V2.0',
          description: '园区访客通行、物联网闸机联动与多楼栋能耗分摊平台（11个月跨度合同项目）',
          type: 'CONTRACT',
          status: 'ACTIVE',
          startDate: toDateOnly('2026-02-01')!,
          endDate: toDateOnly('2026-12-28')!,
          createdById: admin.id,
          members: {
            create: [
              { userId: admin.id, roles: ['PM', 'FRONTEND', 'MEMBER'] },
              { userId: lin.id, roles: ['PRODUCT'] },
              { userId: su.id, roles: ['UI'] },
              { userId: zhou.id, roles: ['BACKEND', 'MEMBER'] },
              { userId: zhao.id, roles: ['MEMBER'] },
            ],
          },
        },
      });

      const ph1 = await this.prisma.projectPhase.create({
        data: { projectId: p1.id, stepOrder: 1, name: '项目前期准备', startDate: toDateOnly('2026-02-01')!, endDate: toDateOnly('2026-03-10')!, status: 'COMPLETED' },
      });
      const ph2 = await this.prisma.projectPhase.create({
        data: { projectId: p1.id, stepOrder: 2, name: '项目评审', startDate: toDateOnly('2026-03-11')!, endDate: toDateOnly('2026-04-15')!, status: 'COMPLETED' },
      });
      const ph3 = await this.prisma.projectPhase.create({
        data: { projectId: p1.id, stepOrder: 3, name: '项目开发中', startDate: toDateOnly('2026-04-16')!, endDate: toDateOnly('2026-10-15')!, status: 'IN_PROGRESS' },
      });
      const ph4 = await this.prisma.projectPhase.create({
        data: { projectId: p1.id, stepOrder: 4, name: '项目中期验收', startDate: toDateOnly('2026-10-16')!, endDate: toDateOnly('2026-11-20')!, status: 'IN_PROGRESS' },
      });
      const ph5 = await this.prisma.projectPhase.create({
        data: { projectId: p1.id, stepOrder: 5, name: '项目终验', startDate: toDateOnly('2026-11-21')!, endDate: toDateOnly('2026-12-28')!, status: 'NOT_STARTED' },
      });

      // Multiple Iterations
      const it1 = await this.prisma.projectIteration.create({
        data: {
          projectId: p1.id, seqNo: 1, name: '第 1 次迭代 (V1.0 核心通行版)',
          goal: '完成前期调研、M3视觉评审及访客闸机核心闭环',
          startDate: toDateOnly('2026-02-01')!, endDate: toDateOnly('2026-07-31')!,
          status: 'COMPLETED', completedAt: new Date('2026-07-31T10:00:00Z'), createdById: admin.id,
        },
      });
      const it2 = await this.prisma.projectIteration.create({
        data: {
          projectId: p1.id, seqNo: 2, name: '第 2 次迭代 (V1.5 能耗与工作台)',
          goal: '完成长周期甘特排期工作台、能耗报表及双端联调验收',
          startDate: toDateOnly('2026-08-01')!, endDate: toDateOnly('2026-12-10')!,
          status: 'ACTIVE', createdById: admin.id,
        },
      });
      const it3 = await this.prisma.projectIteration.create({
        data: {
          projectId: p1.id, seqNo: 3, name: '第 3 次迭代 (V2.0 终验交付版)',
          goal: '客户机房私有化 Docker 部署、压测调优与终验归档',
          startDate: toDateOnly('2026-11-15')!, endDate: toDateOnly('2026-12-28')!,
          status: 'PLANNING', createdById: admin.id,
        },
      });

      const r1 = await this.prisma.requirement.create({
        data: {
          projectId: p1.id, iterationId: it1.id, code: 'REQ-01',
          title: '访客预约通行与物联网闸机硬件联动',
          description: '支持访客小程序预约、物业审批及二维码/人脸下发园区闸机。',
          priority: 'HIGH', status: 'DONE', phaseId: ph3.id,
          targetDate: toDateOnly('2026-07-30')!, completedAt: new Date('2026-07-29T10:00:00Z'),
          creatorId: lin.id,
        },
      });
      const r2 = await this.prisma.requirement.create({
        data: {
          projectId: p1.id, iterationId: it2.id, code: 'REQ-02',
          title: '多角色工作台、长周期甘特图与工时透视',
          description: '轻量任务清单工作台 + 跨年度甘特缩放 + 项目/个人/分工人员工时偏差对比。',
          priority: 'HIGH', status: 'IN_DEV', phaseId: ph3.id,
          targetDate: toDateOnly('2026-12-10')!, creatorId: admin.id,
        },
      });
      const r3 = await this.prisma.requirement.create({
        data: {
          projectId: p1.id, iterationId: it3.id, code: 'REQ-03',
          title: '客户机房 Docker 持久化部署与数据迁移工具链',
          description: '一键容器编排、Prisma DDL 事务升级与 pg_dump 备份恢复。',
          priority: 'MEDIUM', status: 'APPROVED', phaseId: ph5.id,
          targetDate: toDateOnly('2026-12-26')!, creatorId: lin.id,
        },
      });

      // Parent / Child Task Categories (2-level WBS tree for clean Gantt viewing)
      const catVisitor = await this.prisma.taskCategory.create({
        data: { projectId: p1.id, name: '访客通行与前期设计', color: '#1a73e8', sortOrder: 1, createdById: admin.id },
      });
      const catVisitorPrd = await this.prisma.taskCategory.create({
        data: { projectId: p1.id, parentId: catVisitor.id, name: '产品调研与 UI 设计', color: '#7b1fa2', sortOrder: 1, createdById: lin.id },
      });
      const catWorkbench = await this.prisma.taskCategory.create({
        data: { projectId: p1.id, name: '核心业务研发（前后端并行）', color: '#0b57d0', sortOrder: 2, createdById: admin.id },
      });
      const catWorkbenchBe = await this.prisma.taskCategory.create({
        data: { projectId: p1.id, parentId: catWorkbench.id, name: '后端接口与权限引擎', color: '#007b83', sortOrder: 1, createdById: zhou.id },
      });
      const catWorkbenchFe = await this.prisma.taskCategory.create({
        data: { projectId: p1.id, parentId: catWorkbench.id, name: '前端工作台与长周期甘特', color: '#1967d2', sortOrder: 2, createdById: admin.id },
      });
      const catDelivery = await this.prisma.taskCategory.create({
        data: { projectId: p1.id, name: '全链路联调与交付验收', color: '#ea580c', sortOrder: 3, createdById: admin.id },
      });

      const t1 = await this.prisma.task.create({
        data: {
          projectId: p1.id, iterationId: it1.id, requirementId: r1.id, phaseId: ph1.id, categoryId: catVisitorPrd.id,
          title: '园区业务调研与合同需求清单整理', domain: 'PRODUCT', priority: 'HIGH',
          status: 'DONE', progress: 100, startDate: toDateOnly('2026-02-02'), endDate: toDateOnly('2026-03-08'),
          estimatedHours: 48, actualHours: 45, assigneeId: lin.id, creatorId: admin.id,
          completedAt: new Date('2026-03-08T09:00:00Z'),
        },
      });
      const t2 = await this.prisma.task.create({
        data: {
          projectId: p1.id, iterationId: it1.id, requirementId: r1.id, phaseId: ph2.id, categoryId: catVisitorPrd.id,
          title: 'Google M3 视觉规范与高保真原型评审', domain: 'UI', priority: 'HIGH',
          status: 'DONE', progress: 100, startDate: toDateOnly('2026-03-12'), endDate: toDateOnly('2026-04-14'),
          estimatedHours: 40, actualHours: 44, assigneeId: su.id, creatorId: admin.id,
          completedAt: new Date('2026-04-14T09:00:00Z'),
        },
      });
      const tApi = await this.prisma.task.create({
        data: {
          projectId: p1.id, iterationId: it2.id, requirementId: r2.id, phaseId: ph3.id, categoryId: catWorkbenchBe.id,
          title: '后端接口契约设计与前后端接口评审', domain: 'BACKEND', priority: 'HIGH',
          status: 'DONE', progress: 100, startDate: toDateOnly('2026-08-03'), endDate: toDateOnly('2026-08-20'),
          estimatedHours: 24, actualHours: 24, assigneeId: zhou.id, creatorId: zhou.id,
          completedAt: new Date('2026-08-20T09:00:00Z'),
        },
      });
      const tBe = await this.prisma.task.create({
        data: {
          projectId: p1.id, iterationId: it2.id, requirementId: r2.id, phaseId: ph3.id, categoryId: catWorkbenchBe.id,
          title: '后端 RBAC 权限引擎 & PostgreSQL 聚合接口（并行）', domain: 'BACKEND', priority: 'HIGH',
          status: 'IN_PROGRESS', progress: 80, startDate: toDateOnly('2026-08-21'), endDate: toDateOnly('2026-11-28'),
          estimatedHours: 88, actualHours: 96, assigneeId: zhou.id, creatorId: zhou.id,
        },
      });
      const tFe = await this.prisma.task.create({
        data: {
          projectId: p1.id, iterationId: it2.id, requirementId: r2.id, phaseId: ph3.id, categoryId: catWorkbenchFe.id,
          title: '前端任务清单 + 长跨度甘特开发（与后端同步并行）', domain: 'FRONTEND', priority: 'HIGH',
          status: 'IN_PROGRESS', progress: 75, startDate: toDateOnly('2026-08-21'), endDate: toDateOnly('2026-12-18'),
          estimatedHours: 104, actualHours: 78, assigneeId: admin.id, creatorId: admin.id,
          subtasks: {
            create: [
              { title: 'Google M3 三栏与移动端 Bottom Sheet', isDone: true, sortOrder: 0 },
              { title: '月/季/全览长周期甘特图与拖拽连线', isDone: true, sortOrder: 1 },
              { title: '评论框 Ctrl+V 粘贴截图与灯箱预览', isDone: false, sortOrder: 2 },
            ],
          },
        },
      });
      const tInt = await this.prisma.task.create({
        data: {
          projectId: p1.id, iterationId: it2.id, requirementId: r2.id, phaseId: ph4.id, categoryId: catDelivery.id,
          title: '前后端全链路联调与集成验收（双端共管）', domain: 'INTEGRATION', priority: 'HIGH',
          status: 'IN_PROGRESS', progress: 45, startDate: toDateOnly('2026-10-20'), endDate: toDateOnly('2026-12-20'),
          estimatedHours: 56, actualHours: 26, assigneeId: admin.id, creatorId: admin.id,
        },
      });
      const tDeploy = await this.prisma.task.create({
        data: {
          projectId: p1.id, iterationId: it3.id, requirementId: r3.id, phaseId: ph5.id, categoryId: catDelivery.id,
          title: 'Docker Compose 持久化交付与终验归档', domain: 'GENERAL', priority: 'MEDIUM',
          status: 'TODO', progress: 0, startDate: toDateOnly('2026-12-15'), endDate: toDateOnly('2026-12-28'),
          estimatedHours: 24, actualHours: 0, assigneeId: zhao.id, creatorId: admin.id,
        },
      });

      // Dependencies: PRD -> UI -> API Review -> (BE || FE via SS) -> Integration via FF -> Deploy via FS
      await this.prisma.taskDependency.createMany({
        data: [
          { predecessorId: t1.id, successorId: t2.id, type: 'FS', lagDays: 0 },
          { predecessorId: t2.id, successorId: tApi.id, type: 'FS', lagDays: 0 },
          { predecessorId: tApi.id, successorId: tBe.id, type: 'FS', lagDays: 0 },
          { predecessorId: tApi.id, successorId: tFe.id, type: 'FS', lagDays: 0 },
          { predecessorId: tBe.id, successorId: tFe.id, type: 'SS', lagDays: 0 },
          { predecessorId: tBe.id, successorId: tInt.id, type: 'FF', lagDays: 0 },
          { predecessorId: tFe.id, successorId: tInt.id, type: 'FF', lagDays: 0 },
          { predecessorId: tInt.id, successorId: tDeploy.id, type: 'FS', lagDays: 0 },
        ],
      });

      // Integration Bugs (Pending Verify + Closed History)
      await this.prisma.task.create({
        data: {
          projectId: p1.id, iterationId: it2.id, requirementId: r2.id, relatedTaskId: tBe.id, phaseId: ph4.id,
          kind: 'BUG', severity: 'P1', domain: 'BACKEND', priority: 'HIGH',
          title: '移动端跨年甘特图在季度视图下工时汇总未过滤软删除记录',
          description: '复现步骤：删除一条子任务后刷新顶部工时一览条，总工时仍包含已软删除任务。',
          status: 'PENDING_VERIFY', progress: 90,
          startDate: toDateOnly('2026-12-10'), endDate: toDateOnly('2026-12-14'),
          estimatedHours: 4, actualHours: 3.5, assigneeId: zhou.id, creatorId: lin.id,
        },
      });
      await this.prisma.task.create({
        data: {
          projectId: p1.id, iterationId: it1.id, requirementId: r1.id, phaseId: ph3.id,
          kind: 'BUG', severity: 'P2', domain: 'FRONTEND', priority: 'MEDIUM',
          title: '访客二维码在 iOS Safari 暗色模式下对比度不足（历史已关闭 Bug）',
          status: 'DONE', progress: 100, reopenCount: 1,
          startDate: toDateOnly('2026-07-10'), endDate: toDateOnly('2026-07-12'),
          estimatedHours: 3, actualHours: 3, assigneeId: admin.id, creatorId: su.id,
          completedAt: new Date('2026-07-12T11:00:00Z'),
        },
      });

      // Personal Inbox Task
      await this.prisma.task.create({
        data: {
          projectId: null, kind: 'TASK', domain: 'GENERAL', priority: 'MEDIUM',
          title: '整理下周一项目终验汇报 PPT 提纲（私人收集箱）',
          status: 'TODO', progress: 0, startDate: toDateOnly('2026-12-13'), endDate: toDateOnly('2026-12-15'),
          estimatedHours: 2, actualHours: 0, assigneeId: admin.id, creatorId: admin.id,
        },
      });

      // Non-Contract Project
      const p2 = await this.prisma.project.create({
        data: {
          name: '内部研发效率工具链重构',
          description: '非合同内部自研项目，按项目里程碑与迭代推进',
          type: 'NON_CONTRACT',
          status: 'ACTIVE',
          startDate: toDateOnly('2026-09-01')!,
          endDate: toDateOnly('2027-02-28')!,
          createdById: admin.id,
          members: {
            create: [
              { userId: admin.id, roles: ['PM', 'FRONTEND'] },
              { userId: zhou.id, roles: ['BACKEND'] },
            ],
          },
          milestones: {
            create: [
              { name: '架构方案定稿里程碑', targetDate: toDateOnly('2026-10-01')!, status: 'COMPLETED', sortOrder: 1 },
              { name: '内部灰度发布节点', targetDate: toDateOnly('2026-12-25')!, status: 'IN_PROGRESS', sortOrder: 2 },
              { name: '全员切换上线节点', targetDate: toDateOnly('2027-02-20')!, status: 'NOT_STARTED', sortOrder: 3 },
            ],
          },
          iterations: {
            create: [
              { seqNo: 1, name: '第 1 次迭代 (核心迁移)', startDate: toDateOnly('2026-09-01')!, endDate: toDateOnly('2026-12-30')!, status: 'ACTIVE', createdById: admin.id },
            ],
          },
        },
      });

      await this.prisma.task.create({
        data: {
          projectId: p2.id, title: '旧库历史任务清洗与无损导入工具', domain: 'BACKEND', priority: 'HIGH',
          status: 'IN_PROGRESS', progress: 60, startDate: toDateOnly('2026-10-05'), endDate: toDateOnly('2026-12-22'),
          estimatedHours: 40, actualHours: 26, assigneeId: zhou.id, creatorId: admin.id,
        },
      });

      // Historical Archived Project (Demonstrates permanent historical read-only retention!)
      const pOld = await this.prisma.project.create({
        data: {
          name: '2025 园区一期智能门禁系统（历史结项归档）',
          description: '2025 年度已终验结项历史项目，所有需求、甘特排期与工时台账永久留存可查',
          type: 'CONTRACT',
          status: 'ARCHIVED',
          startDate: toDateOnly('2025-03-01')!,
          endDate: toDateOnly('2025-11-30')!,
          archivedAt: new Date('2025-12-01T10:00:00Z'),
          createdById: admin.id,
          members: { create: [{ userId: admin.id, roles: ['PM'] }, { userId: zhou.id, roles: ['BACKEND'] }] },
          phases: {
            create: [
              { stepOrder: 1, name: '项目前期准备', startDate: toDateOnly('2025-03-01')!, endDate: toDateOnly('2025-04-01')!, status: 'COMPLETED' },
              { stepOrder: 2, name: '项目评审', startDate: toDateOnly('2025-04-02')!, endDate: toDateOnly('2025-04-25')!, status: 'COMPLETED' },
              { stepOrder: 3, name: '项目开发中', startDate: toDateOnly('2025-04-26')!, endDate: toDateOnly('2025-09-30')!, status: 'COMPLETED' },
              { stepOrder: 4, name: '项目中期验收', startDate: toDateOnly('2025-10-01')!, endDate: toDateOnly('2025-10-25')!, status: 'COMPLETED' },
              { stepOrder: 5, name: '项目终验', startDate: toDateOnly('2025-10-26')!, endDate: toDateOnly('2025-11-30')!, status: 'COMPLETED' },
            ],
          },
        },
      });
      await this.prisma.task.create({
        data: {
          projectId: pOld.id, title: '一期门禁主控服务研发与终验交付', domain: 'BACKEND', priority: 'HIGH',
          status: 'DONE', progress: 100, startDate: toDateOnly('2025-05-01'), endDate: toDateOnly('2025-09-20'),
          estimatedHours: 120, actualHours: 116, assigneeId: zhou.id, creatorId: admin.id,
          completedAt: new Date('2025-09-20T10:00:00Z'),
        },
      });

      this.logger.log('Demo seed completed! Default admin login: admin / Admin@123456');
    } catch (err) {
      this.logger.warn(`Seed skipped or encountered error: ${(err as Error).message}`);
    }
  }
}

@Module({
  providers: [SeedService],
})
export class SeedModule {}
