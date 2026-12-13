import { useMemo } from 'react';
import {
  ProjectInfo,
  ProjectRole,
  TaskDomain,
  TaskInfo,
  UserInfo,
} from '../types/models';

export function useProjectPermissions(project: ProjectInfo | null | undefined, user: UserInfo | null) {
  return useMemo(() => {
    const isAdmin = Boolean(user?.isSystemAdmin);
    const member = project?.members.find((m) => m.userId === user?.id);
    const roles: ProjectRole[] = member?.roles ?? [];
    const isArchived = project?.status === 'ARCHIVED';
    const isPM = isAdmin || roles.includes('PM');

    const canManageProject = isPM;
    const canEditPhases = !isArchived && isPM;
    const canManageIterations = !isArchived && (isPM || roles.includes('PRODUCT'));
    const canManageRequirements = !isArchived && (isPM || roles.includes('PRODUCT'));
    const canSubmitBug = !isArchived && Boolean(user);

    const canManageDomain = (domain: TaskDomain): boolean => {
      if (isArchived || !user) return false;
      if (isPM) return true;
      if (domain === 'PRODUCT') return roles.includes('PRODUCT');
      if (domain === 'UI') return roles.includes('UI');
      if (domain === 'FRONTEND') return roles.includes('FRONTEND');
      if (domain === 'BACKEND') return roles.includes('BACKEND');
      if (domain === 'INTEGRATION') return roles.includes('FRONTEND') || roles.includes('BACKEND');
      return false;
    };

    const creatableDomains: TaskDomain[] = (
      ['PRODUCT', 'UI', 'FRONTEND', 'BACKEND', 'INTEGRATION', 'GENERAL'] as TaskDomain[]
    ).filter((d) => canManageDomain(d));

    const canUpdateExecution = (task: TaskInfo): boolean => {
      if (!user) return false;
      if (!task.projectId) return task.creatorId === user.id;
      if (isArchived) return false;
      if (canManageDomain(task.domain)) return true;
      if (task.kind === 'BUG' && (task.creatorId === user.id || roles.includes('PRODUCT'))) return true;
      return task.assigneeId === user.id;
    };

    const canVerifyOrCloseBug = (bug: TaskInfo): boolean => {
      if (!user || isArchived) return false;
      if (isPM || roles.includes('PRODUCT')) return true;
      if (canManageDomain(bug.domain)) return true;
      return bug.creatorId === user.id;
    };

    return {
      roles,
      isArchived,
      isPM,
      canManageProject,
      canEditPhases,
      canManageIterations,
      canManageRequirements,
      canSubmitBug,
      canManageDomain,
      creatableDomains,
      canUpdateExecution,
      canVerifyOrCloseBug,
    };
  }, [project, user]);
}
