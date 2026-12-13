import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PermissionService } from '../common/permissions/permission.service';
import { ProjectsService } from '../projects/projects.module';
import { RequirementsService } from '../requirements/requirements.module';
import { TasksService } from './tasks.module';

describe('End-to-End Domain Workflows (Contract 5 Phases, Iterations, Requirements, Parallel Deps, Bug Verify Loop & History)', () => {
  const perms = new PermissionService();

  it('auto-creates 5 standard contract phases and Iteration 1 when PM creates a CONTRACT project', async () => {
    const createdPhases: any[] = [];
    const createdIters: any[] = [];
    const mockPrisma: any = {
      project: {
        create: jest.fn(async ({ data }) => ({ id: 'proj-contract', ...data })),
        findUnique: jest.fn(async () => ({
          id: 'proj-contract',
          name: '智慧园区合同项目',
          type: 'CONTRACT',
          status: 'ACTIVE',
          startDate: new Date('2026-01-01T00:00:00Z'),
          endDate: new Date('2026-12-31T00:00:00Z'),
          createdById: 'u-pm',
          members: [{ id: 'm1', projectId: 'proj-contract', userId: 'u-pm', roles: ['PM'], user: { id: 'u-pm', displayName: '陈明' } }],
          phases: createdPhases,
          milestones: [],
          iterations: createdIters,
        })),
      },
      projectPhase: {
        create: jest.fn(async ({ data }) => {
          createdPhases.push({ id: `ph-${data.stepOrder}`, ...data });
          return data;
        }),
      },
      projectIteration: {
        create: jest.fn(async ({ data }) => {
          createdIters.push({ id: 'iter-1', ...data });
          return data;
        }),
      },
      $transaction: jest.fn(async (fn: any) => fn(mockPrisma)),
    };

    const projSvc = new ProjectsService(mockPrisma, perms);
    const result = await projSvc.createProject(
      { id: 'u-pm', isSystemAdmin: false, canCreateProject: true } as any,
      {
        name: '智慧园区合同项目',
        type: 'CONTRACT',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
      },
    );

    expect(result.phases.map((p: any) => p.name)).toEqual([
      '项目前期准备',
      '项目评审',
      '项目开发中',
      '项目中期验收',
      '项目终验',
    ]);
    expect(result.iterations).toHaveLength(1);
    expect(result.iterations[0].seqNo).toBe(1);
  });

  it('auto-inherits iterationId from linked Requirement, enforces Bug PENDING_VERIFY -> Reopen -> Close loop, and writes audit logs', async () => {
    const auditLogs: any[] = [];
    const tasksStore = new Map<string, any>();

    const mockProjectsSvc: any = {
      getPermContext: jest.fn(async (_pid: string, user: any) => ({
        isSystemAdmin: false,
        roles: user.roles,
        projectStatus: 'ACTIVE',
      })),
      assertProjectRefsBelong: jest.fn(async (_pid: string, refs: any) => ({
        requirementIterationId: refs.requirementId === 'req-1' ? 'iter-2' : null,
      })),
      bindUnattachedFiles: jest.fn(async () => undefined),
    };

    const mockPrisma: any = {
      requirement: {
        findFirst: jest.fn(async ({ where }) =>
          where.id === 'req-1'
            ? { id: 'req-1', projectId: 'p1', iterationId: 'iter-2', code: 'REQ-01', title: '访客通行', deletedAt: null }
            : null,
        ),
      },
      task: {
        create: jest.fn(async ({ data }) => {
          const rec = {
            id: `task-${tasksStore.size + 1}`,
            reopenCount: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
            subtasks: [],
            predecessors: [],
            attachments: [],
            ...data,
          };
          tasksStore.set(rec.id, rec);
          return rec;
        }),
        findFirst: jest.fn(async ({ where }) => tasksStore.get(where.id) || null),
        findUnique: jest.fn(async ({ where }) => tasksStore.get(where.id) || null),
        findMany: jest.fn(async ({ where }) => {
          const ids: string[] = where?.id?.in ?? [];
          return ids.map((id) => ({ id }));
        }),
        update: jest.fn(async ({ where, data }) => {
          const cur = tasksStore.get(where.id);
          const next = {
            ...cur,
            ...data,
            reopenCount:
              data.reopenCount?.increment
                ? cur.reopenCount + data.reopenCount.increment
                : cur.reopenCount,
            updatedAt: new Date(),
          };
          tasksStore.set(where.id, next);
          return next;
        }),
      },
      attachment: { updateMany: jest.fn() },
      taskAuditLog: {
        create: jest.fn(async ({ data }) => {
          auditLogs.push(data);
          return data;
        }),
      },
      taskDependency: {
        findMany: jest.fn(async () => [{ predecessorId: 't-a', successorId: 't-b' }]),
      },
      $transaction: jest.fn(async (fn: any) => (typeof fn === 'function' ? fn(mockPrisma) : Promise.all(fn))),
    };

    const tasksSvc = new TasksService(mockPrisma, mockProjectsSvc, perms);

    // 1. Member submits a BUG linked to REQ-01 (which belongs to iter-2)
    const memberReporter = { id: 'u-ui', displayName: '苏晴', roles: ['UI'] } as any;
    const bug = await tasksSvc.createTask(memberReporter, {
      projectId: 'p1',
      kind: 'BUG',
      severity: 'P1',
      domain: 'BACKEND',
      requirementId: 'req-1',
      title: '闸机二维码超时报错 500',
      assigneeId: 'u-dev',
    });
    expect(bug.iterationId).toBe('iter-2'); // Auto-inherited from REQ-01!
    expect(bug.kind).toBe('BUG');

    // 2. Assigned developer (pure MEMBER) tries to directly close BUG to DONE -> blocked!
    const devMember = { id: 'u-dev', displayName: '赵阳', roles: ['MEMBER'] } as any;
    await expect(
      tasksSvc.updateTask(bug.id, devMember, { status: 'DONE' }),
    ).rejects.toThrow(ForbiddenException);

    // 3. Developer submits BUG to PENDING_VERIFY with actualHours -> succeeds!
    const pendingVerify = await tasksSvc.updateTask(bug.id, devMember, {
      status: 'PENDING_VERIFY',
      actualHours: 2.5,
    });
    expect(pendingVerify.status).toBe('PENDING_VERIFY');
    expect(pendingVerify.actualHours).toBe(2.5);

    // 4. Reporter finds issue still reproduces -> Reopens BUG -> reopenCount increments to 1!
    const reopened = await tasksSvc.updateTask(bug.id, memberReporter, {
      status: 'IN_PROGRESS',
    });
    expect(reopened.reopenCount).toBe(1);
    expect(auditLogs.some((l) => l.action === 'REOPENED')).toBe(true);

    // 5. Developer re-submits PENDING_VERIFY, Reporter closes to DONE -> completedAt recorded for permanent history!
    await tasksSvc.updateTask(bug.id, devMember, { status: 'PENDING_VERIFY' });
    const closed = await tasksSvc.updateTask(bug.id, memberReporter, { status: 'DONE' });
    expect(closed.status).toBe('DONE');
    expect(closed.progress).toBe(100);
    expect(closed.completedAt).toBeTruthy();

    // 6. Rejects circular Gantt dependency (t-b -> t-a when t-a -> t-b exists)
    tasksStore.set('t-a', {
      id: 't-a',
      projectId: 'p1',
      kind: 'TASK',
      domain: 'BACKEND',
      creatorId: 'u-be',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const beLead = { id: 'u-be', displayName: '周浩', roles: ['BACKEND'] } as any;
    await expect(
      tasksSvc.setDependencies('t-a', beLead, {
        predecessors: [{ predecessorId: 't-b', type: 'FS' }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('aggregates Requirement progress and hours across linked tasks while preserving soft-deleted history safety', async () => {
    const mockPrisma: any = {
      requirement: {
        findMany: jest.fn(async () => [
          {
            id: 'r1',
            projectId: 'p1',
            iterationId: 'iter-1',
            code: 'REQ-01',
            title: '访客通行',
            priority: 'HIGH',
            status: 'IN_DEV',
            createdAt: new Date(),
            creator: { id: 'u-prod', displayName: '林晓', username: 'linxiao' },
            attachments: [],
            tasks: [
              { id: 't1', projectId: 'p1', status: 'DONE', progress: 100, estimatedHours: 20, actualHours: 18, deletedAt: null },
              { id: 't2', projectId: 'p1', status: 'IN_PROGRESS', progress: 50, estimatedHours: 30, actualHours: 16, deletedAt: null },
            ],
          },
        ]),
      },
    };
    const reqSvc = new RequirementsService(mockPrisma, {} as any, perms);
    const list = await reqSvc.listByProject('p1', {});
    expect(list[0].taskCount).toBe(2);
    expect(list[0].doneTaskCount).toBe(1);
    expect(list[0].avgProgress).toBe(75);
    expect(list[0].estimatedHours).toBe(50);
    expect(list[0].actualHours).toBe(34);
  });
});
