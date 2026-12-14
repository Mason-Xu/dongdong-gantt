import { TaskCategoryInfo, TaskInfo } from '../types/models';

export const CATEGORY_COLOR_SWATCHES = [
  '#1a73e8',
  '#0b57d0',
  '#007b83',
  '#137333',
  '#7b1fa2',
  '#ea580c',
  '#c5221f',
  '#5f6368',
];

export function getCategoryDescendantIds(
  categories: TaskCategoryInfo[],
  rootId: string,
): Set<string> {
  const kidsMap = new Map<string, string[]>();
  for (const c of categories) {
    if (c.parentId) {
      const list = kidsMap.get(c.parentId) ?? [];
      list.push(c.id);
      kidsMap.set(c.parentId, list);
    }
  }
  const res = new Set<string>();
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop()!;
    if (res.has(id)) continue;
    res.add(id);
    for (const k of kidsMap.get(id) ?? []) stack.push(k);
  }
  return res;
}

export function getCategorySubtreeHeight(
  categories: TaskCategoryInfo[],
  rootId: string,
): number {
  const kidsMap = new Map<string, string[]>();
  for (const c of categories) {
    if (c.parentId) {
      const list = kidsMap.get(c.parentId) ?? [];
      list.push(c.id);
      kidsMap.set(c.parentId, list);
    }
  }
  const visited = new Set<string>();
  const dfs = (id: string): number => {
    if (visited.has(id)) return 0;
    visited.add(id);
    const kids = kidsMap.get(id) ?? [];
    if (!kids.length) return 1;
    return 1 + Math.max(...kids.map(dfs));
  };
  return dfs(rootId);
}

export function getAvailableParentOptions(
  categories: TaskCategoryInfo[],
  editingId?: string | null,
): TaskCategoryInfo[] {
  const excluded = editingId ? getCategoryDescendantIds(categories, editingId) : new Set<string>();
  const movingHeight = editingId ? getCategorySubtreeHeight(categories, editingId) : 1;
  return categories.filter((c) => !excluded.has(c.id) && c.depth + movingHeight <= 3);
}

export function formatIndentedCategoryLabel(cat: TaskCategoryInfo): string {
  if (cat.depth <= 1) return cat.name;
  if (cat.depth === 2) return `├─ ${cat.name}`;
  return `　　└─ ${cat.name}`;
}

export function getCategoryFullPath(
  categories: TaskCategoryInfo[],
  catId?: string | null,
): string {
  if (!catId) return '';
  const found = categories.find((c) => c.id === catId);
  return found?.fullPath || found?.name || '';
}

export function aggregateCategorySubtree(
  categories: TaskCategoryInfo[],
  tasks: TaskInfo[],
  catId: string,
) {
  const subIds = getCategoryDescendantIds(categories, catId);
  const directTasks = tasks.filter((t) => t.categoryId === catId);
  const subtreeTasks = tasks.filter((t) => t.categoryId && subIds.has(t.categoryId));

  const est = +subtreeTasks.reduce((s, t) => s + t.estimatedHours, 0).toFixed(1);
  const act = +subtreeTasks.reduce((s, t) => s + t.actualHours, 0).toFixed(1);
  const avgProg = subtreeTasks.length
    ? Math.round(subtreeTasks.reduce((s, t) => s + t.progress, 0) / subtreeTasks.length)
    : 0;

  let minStart: string | undefined;
  let maxEnd: string | undefined;
  for (const t of subtreeTasks) {
    if (t.startDate && (!minStart || t.startDate < minStart)) minStart = t.startDate;
    if (t.endDate && (!maxEnd || t.endDate > maxEnd)) maxEnd = t.endDate;
  }

  return {
    directTasks,
    subtreeTasks,
    est,
    act,
    avgProg,
    minStart,
    maxEnd,
  };
}
