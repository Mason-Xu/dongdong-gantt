import { JwtService } from '@nestjs/jwt';
import { AuthService } from '../auth/auth.module';
import { PermissionService } from '../common/permissions/permission.service';
import { RateLimitService } from '../common/security/rate-limit.service';
import { ProjectsService } from './projects.module';

describe('AuthService & ProjectsService Hours Summary', () => {
  it('bootstraps the very first registered user as APPROVED System Admin + PM creator, and sets subsequent non-invited users to PENDING', async () => {
    const users: any[] = [];
    const mockPrisma: any = {
      user: {
        findFirst: jest.fn(async ({ where }) =>
          users.find((u) => where.OR?.some((c: any) => (c.email && u.email === c.email) || (c.username && u.username === c.username))) || null,
        ),
        count: jest.fn(async () => users.length),
        create: jest.fn(async ({ data }) => {
          const u = { id: `u-${users.length + 1}`, tokenVersion: 0, ...data, createdAt: new Date(), updatedAt: new Date() };
          users.push(u);
          return u;
        }),
      },
      $executeRaw: jest.fn(async () => 1),
      $transaction: jest.fn(async (fn: any) => fn(mockPrisma)),
    };

    const jwt = new JwtService({ secret: 'test-secret' });
    const rateLimit = new RateLimitService();
    const auth = new AuthService(mockPrisma, jwt, rateLimit);

    const first = await auth.register({
      email: 'admin@team.com',
      username: 'admin',
      displayName: '陈明',
      password: 'Password123',
    });
    expect(first.pendingApproval).toBe(false);
    expect(first.user.status).toBe('APPROVED');
    expect(first.user.isSystemAdmin).toBe(true);
    expect(first.user.canCreateProject).toBe(true);

    const second = await auth.register({
      email: 'dev@team.com',
      username: 'dev1',
      displayName: '李然',
      password: 'Password123',
    });
    expect(second.pendingApproval).toBe(true);
    expect(second.user.status).toBe('PENDING');
    expect(second.user.isSystemAdmin).toBe(false);
    rateLimit.onModuleDestroy();
  });

  it('aggregates Project Total hours, My hours, Per-Member hours, and Per-Domain hours accurately', async () => {
    const mockPrisma: any = {
      project: {
        findUnique: jest.fn(async () => ({
          id: 'p1',
          members: [
            { userId: 'u-me', roles: ['FRONTEND', 'MEMBER'], user: { id: 'u-me', displayName: '陈明' } },
            { userId: 'u-be', roles: ['BACKEND'], user: { id: 'u-be', displayName: '周浩' } },
          ],
        })),
      },
      task: {
        findMany: jest.fn(async () => [
          {
            domain: 'FRONTEND',
            status: 'IN_PROGRESS',
            endDate: new Date('2099-01-01T00:00:00Z'),
            estimatedHours: 80,
            actualHours: 50,
            assigneeId: 'u-me',
            assignee: { id: 'u-me', displayName: '陈明' },
          },
          {
            domain: 'INTEGRATION',
            status: 'IN_PROGRESS',
            endDate: new Date('2099-01-01T00:00:00Z'),
            estimatedHours: 20,
            actualHours: 10,
            assigneeId: 'u-me',
            assignee: { id: 'u-me', displayName: '陈明' },
          },
          {
            domain: 'BACKEND',
            status: 'IN_PROGRESS',
            endDate: new Date('2020-01-01T00:00:00Z'), // overdue
            estimatedHours: 100,
            actualHours: 112,
            assigneeId: 'u-be',
            assignee: { id: 'u-be', displayName: '周浩' },
          },
        ]),
      },
    };

    const svc = new ProjectsService(mockPrisma, new PermissionService());
    const res = await svc.getHoursSummary('p1', { id: 'u-me', displayName: '陈明' } as any);

    expect(res.total).toEqual({
      estimatedHours: 200,
      actualHours: 172,
      varianceHours: -28,
      taskCount: 3,
      overdueCount: 1,
    });
    expect(res.mine).toEqual({
      userId: 'u-me',
      displayName: '陈明',
      estimatedHours: 100,
      actualHours: 60,
      varianceHours: -40,
      taskCount: 2,
      sharePercent: 50,
    });
    const beMember = res.byMember.find((m) => m.userId === 'u-be')!;
    expect(beMember.varianceHours).toBe(12);
    expect(beMember.domains).toEqual(['BACKEND']);
  });
});
