import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PermissionService } from '../common/permissions/permission.service';
import { TasksService } from './tasks.module';

describe('Team Daily Tasks (Non-Project Public) & Private Inbox Isolation', () => {
  const perms = new PermissionService();

  function buildHarness() {
    const tasksStore = new Map<string, any>();
    const auditLogs: any[] = [];
    let lastListWhere: any = null;

    const mockProjectsSvc: any = {
      getPermContext: jest.fn(async (_pid: string, user: any) => ({
        isSystemAdmin: Boolean(user.isSystemAdmin),
        roles: user.roles ?? [],
        projectStatus: 'ACTIVE',
      })),
      assertProjectRefsBelong: jest.fn(async () => ({ requirementIterationId: null })),
      bindUnattachedFiles: jest.fn(async () => undefined),
    };

    const mockPrisma: any = {
      task: {
        create: jest.fn(async ({ data }) => {
          const rec = {
            id: `t-${tasksStore.size + 1}`,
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
          lastListWhere = where;
          return [];
        }),
        update: jest.fn(async ({ where, data }) => {
          const cur = tasksStore.get(where.id);
          const next = { ...cur, ...data, updatedAt: new Date() };
          tasksStore.set(where.id, next);
          return next;
        }),
      },
      taskAuditLog: {
        create: jest.fn(async ({ data }) => {
          auditLogs.push(data);
          return data;
        }),
        findMany: jest.fn(async () => []),
      },
      $transaction: jest.fn(async (fn: any) => (typeof fn === 'function' ? fn(mockPrisma) : Promise.all(fn))),
    };

    const service = new TasksService(mockPrisma, mockProjectsSvc, perms);
    return { service, tasksStore, auditLogs, getLastListWhere: () => lastListWhere };
  }

  it('creates TEAM daily tasks without projectId, assignable to teammates, readable by leader/teammates', async () => {
    const { service } = buildHarness();
    const leader = { id: 'u-leader', displayName: '林总', isSystemAdmin: true } as any;
    const member = { id: 'u-fe', displayName: '陈晓', isSystemAdmin: false } as any;
    const peer = { id: 'u-be', displayName: '王凯', isSystemAdmin: false } as any;

    // Leader creates a non-project TEAM daily task assigned to陈晓
    const daily = await service.createTask(leader, {
      projectId: null,
      visibility: 'TEAM',
      title: '协助售后排查导出报表乱码',
      assigneeId: member.id,
      estimatedHours: 2,
    });

    expect(daily.projectId).toBeNull();
    expect(daily.visibility).toBe('TEAM');
    expect(daily.assigneeId).toBe(member.id);

    // Peer and assignee can read the TEAM daily task and its audit logs
    const peerView = await service.getTask(daily.id, peer);
    expect(peerView.title).toBe('协助售后排查导出报表乱码');
    await expect(service.listAuditLogs(daily.id, peer)).resolves.toEqual([]);

    // Assignee can update progress/hours; unrelated peer cannot edit
    const updated = await service.updateTask(daily.id, member, { status: 'IN_PROGRESS', progress: 50, actualHours: 1 });
    expect(updated.progress).toBe(50);

    await expect(service.updateTask(daily.id, peer, { title: 'Tamper' })).rejects.toThrow(ForbiddenException);
  });

  it('keeps PRIVATE inbox tasks strictly invisible to other users and admins', async () => {
    const { service } = buildHarness();
    const member = { id: 'u-fe', displayName: '陈晓', isSystemAdmin: false } as any;
    const admin = { id: 'u-admin', displayName: '管理员', isSystemAdmin: true } as any;

    const priv = await service.createTask(member, {
      projectId: null,
      title: '个人述职草稿',
      assigneeId: admin.id, // ignored for PRIVATE inbox
    });

    expect(priv.visibility).toBe('PRIVATE');
    expect(priv.assigneeId).toBe(member.id);

    await expect(service.getTask(priv.id, admin)).rejects.toThrow(ForbiddenException);
    await expect(service.listAuditLogs(priv.id, admin)).rejects.toThrow(ForbiddenException);
    await expect(service.updateTask(priv.id, admin, { title: 'Hacked' })).rejects.toThrow(ForbiddenException);
  });

  it('supports converting PRIVATE <-> TEAM and binding TEAM task into a project (blocking project -> PRIVATE)', async () => {
    const { service } = buildHarness();
    const member = { id: 'u-fe', displayName: '陈晓', isSystemAdmin: false, roles: ['FRONTEND'] } as any;

    const priv = await service.createTask(member, {
      projectId: null,
      visibility: 'PRIVATE',
      title: '调研新图表库',
      domain: 'FRONTEND',
    });

    // Convert PRIVATE -> TEAM
    const pub = await service.updateTask(priv.id, member, { visibility: 'TEAM' });
    expect(pub.visibility).toBe('TEAM');
    expect(pub.projectId).toBeNull();

    // Bind TEAM -> project p1 (member has FRONTEND role on p1)
    const bound = await service.updateTask(priv.id, member, { projectId: 'p1' });
    expect(bound.projectId).toBe('p1');
    expect(bound.visibility).toBe('TEAM');

    // Cannot revert a project task back to PRIVATE or strip projectId
    await expect(service.updateTask(priv.id, member, { visibility: 'PRIVATE' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.updateTask(priv.id, member, { projectId: null })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('builds strictly isolated queries for project scope vs team_today scope', async () => {
    const { service, getLastListWhere } = buildHarness();
    const leader = { id: 'u-leader', displayName: '林总', isSystemAdmin: true } as any;

    // Project scope strictly filters by projectId -> TEAM daily tasks never enter project Gantt!
    await service.listTasks(leader, { scope: 'project', projectId: 'proj-1' });
    expect(getLastListWhere().projectId).toBe('proj-1');

    // team_today scope includes project tasks + TEAM daily tasks, never PRIVATE tasks
    await service.listTasks(leader, { scope: 'team_today' });
    const teamTodayWhere = getLastListWhere();
    expect(Array.isArray(teamTodayWhere.OR)).toBe(true);
    expect(teamTodayWhere.OR).toHaveLength(2);
    expect(teamTodayWhere.OR[0].projectId).toEqual({ not: null });
    expect(teamTodayWhere.OR[0].project).toEqual({ status: { not: 'ARCHIVED' } });
    expect(teamTodayWhere.OR[1].projectId).toBeNull();
    expect(teamTodayWhere.OR[1].visibility).toBe('TEAM');

    // inbox scope strictly filters PRIVATE + creatorId
    await service.listTasks(leader, { scope: 'inbox' });
    const inboxWhere = getLastListWhere();
    expect(inboxWhere.projectId).toBeNull();
    expect(inboxWhere.visibility).toBe('PRIVATE');
    expect(inboxWhere.creatorId).toBe(leader.id);
  });
});
