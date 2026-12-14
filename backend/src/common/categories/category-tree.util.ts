import { BadRequestException } from '@nestjs/common';

export const MAX_CATEGORY_DEPTH = 3;

export interface CategoryNodeLike {
  id: string;
  parentId: string | null;
  name: string;
  color?: string | null;
  sortOrder: number;
  createdAt?: Date | string;
}

export function getAncestorDepth(nodes: CategoryNodeLike[], nodeId: string): number {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  let depth = 0;
  let cur: string | null | undefined = nodeId;
  const visited = new Set<string>();

  while (cur) {
    if (visited.has(cur)) break;
    visited.add(cur);
    const node = byId.get(cur);
    if (!node) break;
    depth += 1;
    cur = node.parentId;
  }
  return depth;
}

export function getSubtreeHeight(nodes: CategoryNodeLike[], rootId: string): number {
  const childrenByParent = new Map<string, string[]>();
  for (const n of nodes) {
    if (n.parentId) {
      const list = childrenByParent.get(n.parentId) ?? [];
      list.push(n.id);
      childrenByParent.set(n.parentId, list);
    }
  }

  const visited = new Set<string>();
  const dfs = (id: string): number => {
    if (visited.has(id)) return 0;
    visited.add(id);
    const kids = childrenByParent.get(id) ?? [];
    if (kids.length === 0) return 1;
    let maxChild = 0;
    for (const k of kids) {
      maxChild = Math.max(maxChild, dfs(k));
    }
    return 1 + maxChild;
  };
  return dfs(rootId);
}

export function collectDescendantIds(nodes: CategoryNodeLike[], rootId: string): string[] {
  const childrenByParent = new Map<string, string[]>();
  for (const n of nodes) {
    if (n.parentId) {
      const list = childrenByParent.get(n.parentId) ?? [];
      list.push(n.id);
      childrenByParent.set(n.parentId, list);
    }
  }

  const result: string[] = [];
  const visited = new Set<string>();
  const stack = [rootId];

  while (stack.length > 0) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    result.push(id);
    const kids = childrenByParent.get(id) ?? [];
    for (const k of kids) stack.push(k);
  }
  return result;
}

export function buildCategoryFullPath(nodes: CategoryNodeLike[], catId: string): string {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const parts: string[] = [];
  let cur: string | null | undefined = catId;
  const visited = new Set<string>();

  while (cur) {
    if (visited.has(cur)) break;
    visited.add(cur);
    const node = byId.get(cur);
    if (!node) break;
    parts.unshift(node.name);
    cur = node.parentId;
  }
  return parts.join(' / ');
}

export function assertValidCategoryParent(
  nodes: CategoryNodeLike[],
  movingNodeId: string | null,
  targetParentId: string | null,
): void {
  if (!targetParentId) return;

  const byId = new Map(nodes.map((n) => [n.id, n]));
  if (!byId.has(targetParentId)) {
    throw new BadRequestException('指定的父分类不存在或不属于当前项目');
  }

  if (movingNodeId) {
    if (movingNodeId === targetParentId) {
      throw new BadRequestException('不能将分类设为自身的子分类');
    }
    const descendants = new Set(collectDescendantIds(nodes, movingNodeId));
    if (descendants.has(targetParentId)) {
      throw new BadRequestException('检测到父子循环引用：不能将分类移动到其自身子分类下');
    }
  }

  const parentDepth = getAncestorDepth(nodes, targetParentId);
  const movingHeight = movingNodeId ? getSubtreeHeight(nodes, movingNodeId) : 1;
  if (parentDepth + movingHeight > MAX_CATEGORY_DEPTH) {
    throw new BadRequestException(`任务分类最多支持 ${MAX_CATEGORY_DEPTH} 级（一级父分类 → 二级子分类 → 三级细分类）`);
  }
}

export function orderCategoriesPreOrder<T extends CategoryNodeLike>(
  nodes: T[],
): Array<T & { depth: number; fullPath: string }> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const childrenMap = new Map<string | null, T[]>();

  for (const n of nodes) {
    const pid = n.parentId && byId.has(n.parentId) ? n.parentId : null;
    const list = childrenMap.get(pid) ?? [];
    list.push(n);
    childrenMap.set(pid, list);
  }

  const sortSiblings = (arr: T[]) =>
    arr.sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return ta - tb;
    });

  const out: Array<T & { depth: number; fullPath: string }> = [];
  const visited = new Set<string>();

  const walk = (parentId: string | null, depth: number, pathPrefix: string[]) => {
    const kids = sortSiblings([...(childrenMap.get(parentId) ?? [])]);
    for (const k of kids) {
      if (visited.has(k.id)) continue;
      visited.add(k.id);
      const nextPath = [...pathPrefix, k.name];
      out.push({
        ...k,
        depth,
        fullPath: nextPath.join(' / '),
      });
      walk(k.id, depth + 1, nextPath);
    }
  };

  walk(null, 1, []);
  return out;
}
