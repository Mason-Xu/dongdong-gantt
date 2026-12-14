import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PermissionService } from '../permissions/permission.service';
import { ProjectsService } from '../../projects/projects.module';
import {
  assertValidCategoryParent,
  buildCategoryFullPath,
  collectDescendantIds,
  orderCategoriesPreOrder,
} from './category-tree.util';

describe('Task Category Tree (Max 3 Levels, Cycle Guard, RBAC & Safe Delete)', () => {
  const sampleNodes = [
    { id: 'c1', parentId: null, name: '业务中心', sortOrder: 1 },
    { id: 'c1-fe', parentId: 'c1', name: '前端开发', sortOrder: 1 },
    { id: 'c1-be', parentId: 'c1', name: '后端接口', sortOrder: 2 },
    { id: 'c1-fe-p1', parentId: 'c1-fe', name: '订单页面', sortOrder: 1 },
    { id: 'c2', parentId: null, name: '基础平台', sortOrder: 2 },
  ];

  it('orders categories in pre-order with accurate depth and fullPath', () => {
    const ordered = orderCategoriesPreOrder(sampleNodes);
    expect(ordered.map((x) => `${x.depth}:${x.fullPath}`)).toEqual([
      '1:业务中心',
      '2:业务中心 / 前端开发',
      '3:业务中心 / 前端开发 / 订单页面',
      '2:业务中心 / 后端接口',
      '1:基础平台',
    ]);
  });

  it('collects all descendant category IDs for cascading parent filtering', () => {
    expect(new Set(collectDescendantIds(sampleNodes, 'c1'))).toEqual(
      new Set(['c1', 'c1-fe', 'c1-be', 'c1-fe-p1']),
    );
    expect(buildCategoryFullPath(sampleNodes, 'c1-fe-p1')).toBe('业务中心 / 前端开发 / 订单页面');
  });

  it('enforces max depth 3 on create and reparenting, and blocks parent-child cycles', () => {
    // Creating under depth-3 node would exceed max depth 3
    expect(() => assertValidCategoryParent(sampleNodes, null, 'c1-fe-p1')).toThrow(BadRequestException);
    // Creating under depth-2 node -> depth 3 is allowed
    expect(() => assertValidCategoryParent(sampleNodes, null, 'c1-be')).not.toThrow();

    // Moving a 2-level subtree (c1-fe -> c1-fe-p1) under depth-2 node (c1-be) would produce depth 4 -> rejected
    expect(() => assertValidCategoryParent(sampleNodes, 'c1-fe', 'c1-be')).toThrow(BadRequestException);
    // Moving 2-level subtree under depth-1 node (c2) produces depth 3 -> allowed
    expect(() => assertValidCategoryParent(sampleNodes, 'c1-fe', 'c2')).not.toThrow();

    // Self-parenting & cycle under descendant -> rejected
    expect(() => assertValidCategoryParent(sampleNodes, 'c1', 'c1')).toThrow(BadRequestException);
    expect(() => assertValidCategoryParent(sampleNodes, 'c1', 'c1-fe-p1')).toThrow(BadRequestException);
  });

  it('grants PM/PRODUCT/UI/FRONTEND/BACKEND create/edit category rights and blocks MEMBER & ARCHIVED projects', () => {
    const perms = new PermissionService();
    for (const role of ['PM', 'PRODUCT', 'UI', 'FRONTEND', 'BACKEND'] as const) {
      expect(perms.canManageCategories({ isSystemAdmin: false, roles: [role], projectStatus: 'ACTIVE' })).toBe(true);
    }
    expect(perms.canManageCategories({ isSystemAdmin: false, roles: ['MEMBER'], projectStatus: 'ACTIVE' })).toBe(false);
    expect(perms.canManageCategories({ isSystemAdmin: true, roles: ['PM'], projectStatus: 'ARCHIVED' })).toBe(false);
  });

  it('promotes direct child categories to parent on safe delete and blocks cross-project IDOR', async () => {
    const perms = new PermissionService();
    const updateMany = jest.fn(async () => ({ count: 1 }));
    const deleteFn = jest.fn(async () => ({}));

    const mockPrisma: any = {
      project: {
        findUnique: jest.fn(async () => ({
          id: 'p1',
          status: 'ACTIVE',
          members: [{ userId: 'u-fe', roles: ['FRONTEND'] }],
        })),
      },
      taskCategory: {
        findFirst: jest.fn(async ({ where }) =>
          where.id === 'c1-fe' && where.projectId === 'p1'
            ? { id: 'c1-fe', projectId: 'p1', parentId: 'c1', createdById: 'u-fe' }
            : null,
        ),
        updateMany,
        delete: deleteFn,
      },
      $transaction: jest.fn(async (fn: any) => fn(mockPrisma)),
    };

    const svc = new ProjectsService(mockPrisma, perms);
    const feUser = { id: 'u-fe', isSystemAdmin: false } as any;

    await svc.deleteCategory('p1', 'c1-fe', feUser);
    expect(updateMany).toHaveBeenCalledWith({
      where: { projectId: 'p1', parentId: 'c1-fe' },
      data: { parentId: 'c1' },
    });
    expect(deleteFn).toHaveBeenCalledWith({ where: { id: 'c1-fe' } });

    // Cross-project IDOR delete -> 404
    await expect(svc.deleteCategory('p1', 'cat-in-other-project', feUser)).rejects.toThrow(NotFoundException);

    // Non-creator FRONTEND trying to delete another user's category -> 403
    mockPrisma.taskCategory.findFirst.mockResolvedValueOnce({
      id: 'c-other',
      projectId: 'p1',
      parentId: null,
      createdById: 'u-be',
    });
    await expect(svc.deleteCategory('p1', 'c-other', feUser)).rejects.toThrow(ForbiddenException);
  });
});
