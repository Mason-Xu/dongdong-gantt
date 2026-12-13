import { ReportsService } from './reports.module';

describe('ReportsService (Weekly Work Summary Generator)', () => {
  it('groups completed, in-progress with week logs, overdue risks, and next-week plan into structured stats and Markdown', async () => {
    const mockPrisma: any = {
      taskAuditLog: {
        findMany: jest.fn(async () => [{ taskId: 't-prog' }]),
      },
      taskComment: {
        count: jest.fn(async () => 4),
      },
      project: {
        findUnique: jest.fn(async () => null),
      },
      task: {
        count: jest.fn(async () => 0),
        findMany: jest.fn(async () => [
          {
            id: 't-done',
            projectId: 'p1',
            kind: 'TASK',
            domain: 'FRONTEND',
            title: '完成移动端甘特顶部折叠优化',
            status: 'DONE',
            progress: 100,
            startDate: new Date('2026-12-08T00:00:00Z'),
            endDate: new Date('2026-12-10T00:00:00Z'),
            completedAt: new Date('2026-12-10T09:00:00Z'),
            updatedAt: new Date('2026-12-10T09:00:00Z'),
            createdAt: new Date('2026-12-07T09:00:00Z'),
            estimatedHours: 8,
            actualHours: 6,
            creatorId: 'u1',
            project: { id: 'p1', name: '智慧园区管理平台 V2.0' },
            requirement: { id: 'r2', code: 'REQ-02', title: '长周期甘特' },
            assignee: { id: 'u1', displayName: '陈明' },
            auditLogs: [],
          },
          {
            id: 't-prog',
            projectId: 'p1',
            kind: 'TASK',
            domain: 'INTEGRATION',
            title: '前后端全链路联调验收',
            status: 'IN_PROGRESS',
            progress: 65,
            startDate: new Date('2026-12-01T00:00:00Z'),
            endDate: new Date('2026-12-18T00:00:00Z'),
            completedAt: null,
            updatedAt: new Date('2026-12-12T10:00:00Z'),
            createdAt: new Date('2026-12-01T09:00:00Z'),
            estimatedHours: 24,
            actualHours: 14,
            creatorId: 'u1',
            project: { id: 'p1', name: '智慧园区管理平台 V2.0' },
            requirement: { id: 'r2', code: 'REQ-02', title: '长周期甘特' },
            assignee: { id: 'u1', displayName: '陈明' },
            auditLogs: [{ summary: '陈明 更新 进度: 40% → 65%' }],
          },
          {
            id: 't-bug',
            projectId: 'p1',
            kind: 'BUG',
            severity: 'P1',
            domain: 'FRONTEND',
            title: '修复 Safari 贴图尺寸偏移',
            status: 'PENDING_VERIFY',
            progress: 90,
            startDate: new Date('2026-12-11T00:00:00Z'),
            endDate: new Date('2026-12-12T00:00:00Z'),
            completedAt: null,
            updatedAt: new Date('2026-12-12T11:00:00Z'),
            createdAt: new Date('2026-12-11T09:00:00Z'),
            estimatedHours: 2,
            actualHours: 1.5,
            creatorId: 'u2',
            project: { id: 'p1', name: '智慧园区管理平台 V2.0' },
            requirement: null,
            assignee: { id: 'u1', displayName: '陈明' },
            auditLogs: [{ summary: '陈明 更新 状态: IN_PROGRESS → PENDING_VERIFY' }],
          },
        ]),
      },
    };

    const svc = new ReportsService(mockPrisma);
    const res = await svc.generateWeeklyReport(
      { id: 'u1', displayName: '陈明' } as any,
      { startDate: '2026-12-07', endDate: '2026-12-13', scope: 'me' },
    );

    expect(res.stats.completedCount).toBe(1);
    expect(res.stats.inProgressCount).toBe(2);
    expect(res.stats.bugsFixedCount).toBe(1);
    expect(res.stats.commentsCount).toBe(4);
    expect(res.stats.totalEstimatedHours).toBe(34);
    expect(res.stats.totalActualHours).toBe(21.5);
    expect(res.nextWeekPlan.length).toBeGreaterThanOrEqual(1);
    expect(res.markdown).toContain('个人工作周报（2026-12-07 ~ 2026-12-13）— 陈明');
    expect(res.markdown).toContain('完成移动端甘特顶部折叠优化');
    expect(res.markdown).toContain('陈明 更新 进度: 40% → 65%');
  });
});
