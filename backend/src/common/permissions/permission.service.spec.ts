import { ForbiddenException } from '@nestjs/common';
import { PermissionService, ProjectPermContext } from './permission.service';

describe('PermissionService (6-Role Union RBAC & Bug Verification Guard)', () => {
  let service: PermissionService;

  beforeEach(() => {
    service = new PermissionService();
  });

  const ctx = (
    roles: ProjectPermContext['roles'],
    opts: Partial<ProjectPermContext> = {},
  ): ProjectPermContext => ({
    isSystemAdmin: false,
    roles,
    projectStatus: 'ACTIVE',
    ...opts,
  });

  it('grants PM full access across phases, iterations, requirements, and all domains', () => {
    const pm = ctx(['PM']);
    expect(service.canManageProject(pm)).toBe(true);
    expect(service.canEditPhasesOrMilestones(pm)).toBe(true);
    expect(service.canManageIterations(pm)).toBe(true);
    expect(service.canManageRequirements(pm)).toBe(true);
    for (const dom of ['PRODUCT', 'UI', 'FRONTEND', 'BACKEND', 'INTEGRATION', 'GENERAL'] as const) {
      expect(service.canManageDomainTask(pm, dom)).toBe(true);
    }
  });

  it('grants PRODUCT manager access to iterations, requirements, and PRODUCT tasks only', () => {
    const prod = ctx(['PRODUCT']);
    expect(service.canEditPhasesOrMilestones(prod)).toBe(false);
    expect(service.canManageIterations(prod)).toBe(true);
    expect(service.canManageRequirements(prod)).toBe(true);
    expect(service.canManageDomainTask(prod, 'PRODUCT')).toBe(true);
    expect(service.canManageDomainTask(prod, 'FRONTEND')).toBe(false);
  });

  it('computes union of multiple roles for a single user in one project (e.g. FRONTEND + UI)', () => {
    const multi = ctx(['FRONTEND', 'UI', 'MEMBER']);
    expect(service.canManageDomainTask(multi, 'FRONTEND')).toBe(true);
    expect(service.canManageDomainTask(multi, 'UI')).toBe(true);
    expect(service.canManageDomainTask(multi, 'INTEGRATION')).toBe(true);
    expect(service.canManageDomainTask(multi, 'BACKEND')).toBe(false);
    expect(service.canEditPhasesOrMilestones(multi)).toBe(false);
  });

  it('allows both FRONTEND lead and BACKEND lead to co-manage INTEGRATION tasks', () => {
    expect(service.canManageDomainTask(ctx(['FRONTEND']), 'INTEGRATION')).toBe(true);
    expect(service.canManageDomainTask(ctx(['BACKEND']), 'INTEGRATION')).toBe(true);
    expect(service.canManageDomainTask(ctx(['UI']), 'INTEGRATION')).toBe(false);
    expect(service.canManageDomainTask(ctx(['MEMBER']), 'INTEGRATION')).toBe(false);
  });

  it('enforces field-level write protection for MEMBER updating assigned TASK', () => {
    const member = ctx(['MEMBER']);
    const myTask = {
      kind: 'TASK' as const,
      domain: 'FRONTEND' as const,
      assigneeId: 'user-1',
      creatorId: 'pm-1',
    };

    // Allowed execution fields: status, progress, actualHours
    expect(() =>
      service.assertTaskUpdateAllowed(member, myTask, ['status', 'progress', 'actualHours'], 'IN_PROGRESS', 'user-1'),
    ).not.toThrow();

    // Forbidden schedule / estimation fields
    expect(() =>
      service.assertTaskUpdateAllowed(member, myTask, ['estimatedHours'], undefined, 'user-1'),
    ).toThrow(ForbiddenException);

    expect(() =>
      service.assertTaskUpdateAllowed(member, myTask, ['startDate', 'endDate'], undefined, 'user-1'),
    ).toThrow(ForbiddenException);

    // Unassigned member cannot even update progress
    expect(() =>
      service.assertTaskUpdateAllowed(member, myTask, ['progress'], undefined, 'user-other'),
    ).toThrow(ForbiddenException);
  });

  it('allows all roles to submit BUGs, prevents pure developer from directly closing BUG to DONE, and allows reporter/PM/lead to verify close', () => {
    const member = ctx(['MEMBER']);
    expect(service.canSubmitBug(member)).toBe(true);

    const bug = {
      kind: 'BUG' as const,
      domain: 'BACKEND' as const,
      assigneeId: 'dev-1',
      creatorId: 'reporter-ui',
    };

    // Developer can move BUG to PENDING_VERIFY and log actualHours
    expect(() =>
      service.assertTaskUpdateAllowed(member, bug, ['status', 'actualHours'], 'PENDING_VERIFY', 'dev-1'),
    ).not.toThrow();

    // Developer CANNOT directly close BUG to DONE
    expect(() =>
      service.assertTaskUpdateAllowed(member, bug, ['status'], 'DONE', 'dev-1'),
    ).toThrow(ForbiddenException);

    // Reporter CAN verify and close BUG to DONE or reopen to IN_PROGRESS
    expect(() =>
      service.assertTaskUpdateAllowed(ctx(['UI']), bug, ['status'], 'DONE', 'reporter-ui'),
    ).not.toThrow();

    // Backend lead CAN verify and close BUG in BACKEND domain
    expect(() =>
      service.assertTaskUpdateAllowed(ctx(['BACKEND']), bug, ['status'], 'DONE', 'lead-be'),
    ).not.toThrow();
  });

  it('locks all write permissions when project is ARCHIVED (historical read-only protection)', () => {
    const archivedPm = ctx(['PM'], { projectStatus: 'ARCHIVED' });
    expect(service.canEditPhasesOrMilestones(archivedPm)).toBe(false);
    expect(service.canManageRequirements(archivedPm)).toBe(false);
    expect(service.canManageDomainTask(archivedPm, 'FRONTEND')).toBe(false);
    expect(service.canSubmitBug(archivedPm)).toBe(false);
    // PM can still unarchive the project itself
    expect(service.canManageProject(archivedPm)).toBe(true);
  });
});
