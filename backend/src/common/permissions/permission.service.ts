import { ForbiddenException, Injectable } from '@nestjs/common';

export type RoleCode = 'PM' | 'PRODUCT' | 'UI' | 'BACKEND' | 'FRONTEND' | 'MEMBER';
export type DomainCode = 'PRODUCT' | 'UI' | 'FRONTEND' | 'BACKEND' | 'INTEGRATION' | 'GENERAL';

export interface ProjectPermContext {
  isSystemAdmin: boolean;
  roles: RoleCode[];
  projectStatus?: 'PLANNING' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';
}

const EXECUTION_ONLY_FIELDS = new Set(['status', 'progress', 'actualHours', 'description']);

@Injectable()
export class PermissionService {
  isArchived(ctx: ProjectPermContext): boolean {
    return ctx.projectStatus === 'ARCHIVED';
  }

  assertNotArchived(ctx: ProjectPermContext): void {
    if (this.isArchived(ctx)) {
      throw new ForbiddenException('项目已结项归档，处于历史数据只读保护状态（项目经理可解封后编辑）');
    }
  }

  canManageProject(ctx: ProjectPermContext): boolean {
    return ctx.isSystemAdmin || ctx.roles.includes('PM');
  }

  canEditPhasesOrMilestones(ctx: ProjectPermContext): boolean {
    if (this.isArchived(ctx)) return false;
    return ctx.isSystemAdmin || ctx.roles.includes('PM');
  }

  canManageIterations(ctx: ProjectPermContext): boolean {
    if (this.isArchived(ctx)) return false;
    return ctx.isSystemAdmin || ctx.roles.includes('PM') || ctx.roles.includes('PRODUCT');
  }

  canManageRequirements(ctx: ProjectPermContext): boolean {
    if (this.isArchived(ctx)) return false;
    return ctx.isSystemAdmin || ctx.roles.includes('PM') || ctx.roles.includes('PRODUCT');
  }

  canManageDomainTask(ctx: ProjectPermContext, domain: DomainCode): boolean {
    if (this.isArchived(ctx)) return false;
    if (ctx.isSystemAdmin || ctx.roles.includes('PM')) return true;
    switch (domain) {
      case 'PRODUCT':
        return ctx.roles.includes('PRODUCT');
      case 'UI':
        return ctx.roles.includes('UI');
      case 'FRONTEND':
        return ctx.roles.includes('FRONTEND');
      case 'BACKEND':
        return ctx.roles.includes('BACKEND');
      case 'INTEGRATION':
        return ctx.roles.includes('FRONTEND') || ctx.roles.includes('BACKEND');
      case 'GENERAL':
        return false;
      default:
        return false;
    }
  }

  canSubmitBug(ctx: ProjectPermContext): boolean {
    if (this.isArchived(ctx)) return false;
    return true;
  }

  canVerifyOrReopenBug(
    ctx: ProjectPermContext,
    bug: { domain: DomainCode; creatorId: string },
    currentUserId: string,
  ): boolean {
    if (this.isArchived(ctx)) return false;
    if (ctx.isSystemAdmin || ctx.roles.includes('PM') || ctx.roles.includes('PRODUCT')) return true;
    if (this.canManageDomainTask(ctx, bug.domain)) return true;
    if (bug.creatorId === currentUserId) return true;
    return false;
  }

  assertTaskUpdateAllowed(
    ctx: ProjectPermContext,
    task: {
      kind: 'TASK' | 'BUG';
      domain: DomainCode;
      assigneeId?: string | null;
      creatorId: string;
    },
    patchKeys: string[],
    nextStatus: string | undefined,
    currentUserId: string,
    nextDomain?: DomainCode,
  ): void {
    this.assertNotArchived(ctx);

    const hasDomainAuth =
      this.canManageDomainTask(ctx, task.domain) &&
      (!nextDomain || this.canManageDomainTask(ctx, nextDomain));

    if (task.kind === 'TASK') {
      if (hasDomainAuth) return;

      if (task.assigneeId && task.assigneeId === currentUserId) {
        const illegal = patchKeys.filter((k) => !EXECUTION_ONLY_FIELDS.has(k));
        if (illegal.length > 0) {
          throw new ForbiddenException(
            `当前角色仅具有任务执行人权限，不可修改排期或估时字段 (${illegal.join(', ')})`,
          );
        }
        return;
      }

      throw new ForbiddenException('无权编辑此任务：需项目经理、对应领域负责人或任务执行人权限');
    }

    // BUG workflow permissions
    const canVerify = this.canVerifyOrReopenBug(ctx, task, currentUserId);

    if (nextStatus === 'DONE' && !canVerify) {
      throw new ForbiddenException(
        '普通修复人请将 Bug 状态设为「待回归验证」，由提报人、产品/项目经理或领域负责人验证后关闭',
      );
    }

    if (hasDomainAuth || ctx.roles.includes('PRODUCT')) {
      return;
    }

    // Bug reporter can edit bug info or verify/reopen
    if (task.creatorId === currentUserId) {
      return;
    }

    // Assigned developer can update status (up to PENDING_VERIFY), progress, actualHours
    if (task.assigneeId && task.assigneeId === currentUserId) {
      const illegal = patchKeys.filter((k) => !EXECUTION_ONLY_FIELDS.has(k));
      if (illegal.length > 0) {
        throw new ForbiddenException(
          `当前仅具有 Bug 修复执行权限，不可修改字段 (${illegal.join(', ')})`,
        );
      }
      return;
    }

    throw new ForbiddenException('无权操作此 Bug');
  }
}
