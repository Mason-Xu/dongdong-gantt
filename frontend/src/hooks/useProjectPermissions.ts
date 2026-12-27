import { useMemo } from 'react';
import {
  ProjectInfo,
  ProjectRole,
  TaskCategoryInfo,
  TaskDomain,
  TaskInfo,
  UserInfo,
} from '../types/models';

export interface ProjectPermissionsResult {
  roles: ProjectRole[];
  isArchived: boolean;
  isPM: boolean;
  canManageProject: boolean;
  canEditPhases: boolean;
  canManageIterations: boolean;
  canManageRequirements: boolean;
  canManageCategories: boolean;
  canDeleteCategory: (cat: TaskCategoryInfo) => boolean;
  canSubmitBug: boolean;
  canManageDomain: (domain: TaskDomain) => boolean;
  creatableDomains: TaskDomain[];
  canUpdateExecution: (task: TaskInfo) => boolean;
  canVerifyOrCloseBug: (bug: TaskInfo) => boolean;
  canTriageBug: (bug: TaskInfo) => boolean;
  canDeleteTask: (task: TaskInfo) => boolean;
}

export function computeProjectPermissions(
  project: ProjectInfo | null | undefined,
  user: UserInfo | null,
): ProjectPermissionsResult {
  const isAdmin = Boolean(user?.isSystemAdmin);
  const member = project?.members.find((m) => m.userId === user?.id);
  const roles: ProjectRole[] = member?.roles ?? [];
  const isArchived = project?.status === 'ARCHIVED';
  const isPM = isAdmin || roles.includes('PM');

  const canManageProject = Boolean(user && project && isPM);
  const canEditPhases = Boolean(user && project && !isArchived && isPM);
  const canManageIterations = Boolean(user && project && !isArchived && (isPM || roles.includes('PRODUCT')));
  const canManageRequirements = Boolean(user && project && !isArchived && (isPM || roles.includes('PRODUCT')));
  const canManageCategories = Boolean(
    user &&
      project &&
      !isArchived &&
      (isPM ||
        roles.includes('PRODUCT') ||
        roles.includes('UI') ||
        roles.includes('FRONTEND') ||
        roles.includes('BACKEND')),
  );
  const canDeleteCategory = (cat: TaskCategoryInfo): boolean => {
    if (!user || !project || isArchived) return false;
    if (isPM || roles.includes('PRODUCT')) return true;
    return cat.createdById === user.id && canManageCategories;
  };
  const canSubmitBug = Boolean(user && project && !isArchived);

  const canManageDomain = (domain: TaskDomain): boolean => {
    if (!user || !project || isArchived) return false;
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

  const canVerifyOrCloseBug = (bug: TaskInfo): boolean => {
    if (!user || !project || isArchived) return false;
    if (isPM || roles.includes('PRODUCT')) return true;
    if (canManageDomain(bug.domain)) return true;
    return bug.creatorId === user.id;
  };

  const canTriageBug = (bug: TaskInfo): boolean => {
    if (!user || !project || isArchived || bug.kind !== 'BUG') return false;
    return canManageDomain(bug.domain) || roles.includes('PRODUCT') || bug.creatorId === user.id;
  };

  const canUpdateExecution = (task: TaskInfo): boolean => {
    if (!user) return false;
    if (!task.projectId) {
      if (task.visibility === 'TEAM') {
        return Boolean(user.isSystemAdmin) || task.creatorId === user.id || task.assigneeId === user.id;
      }
      return task.creatorId === user.id;
    }
    if (!project || isArchived) return false;
    if (canManageDomain(task.domain)) return true;
    if (task.kind === 'BUG' && (task.creatorId === user.id || roles.includes('PRODUCT'))) return true;
    if (task.kind === 'BUG' && task.status === 'DONE') return false;
    return task.assigneeId === user.id;
  };

  const canDeleteTask = (task: TaskInfo): boolean => {
    if (!user) return false;
    if (!task.projectId) {
      if (task.visibility === 'TEAM') {
        return Boolean(user.isSystemAdmin) || task.creatorId === user.id || task.assigneeId === user.id;
      }
      return task.creatorId === user.id;
    }
    if (!project || isArchived) return false;
    if (canManageDomain(task.domain)) return true;
    return task.kind === 'BUG' && task.creatorId === user.id;
  };

  return {
    roles,
    isArchived,
    isPM,
    canManageProject,
    canEditPhases,
    canManageIterations,
    canManageRequirements,
    canManageCategories,
    canDeleteCategory,
    canSubmitBug,
    canManageDomain,
    creatableDomains,
    canUpdateExecution,
    canVerifyOrCloseBug,
    canTriageBug,
    canDeleteTask,
  };
}

export function useProjectPermissions(
  project: ProjectInfo | null | undefined,
  user: UserInfo | null,
): ProjectPermissionsResult {
  return useMemo(() => computeProjectPermissions(project, user), [project, user]);
}
