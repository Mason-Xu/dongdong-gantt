import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { toPng } from 'html-to-image';
import { apiFetch } from '../../api/client';
import { DOMAIN_STYLE } from '../../theme/m3Theme';
import {
  ProjectInfo,
  RequirementInfo,
  TaskDomain,
  TaskInfo,
} from '../../types/models';
import { aggregateCategorySubtree } from '../../utils/categoryTree';
import { localTodayStr } from '../../utils/date';

type ZoomMode = 'day' | 'week' | 'month' | 'quarter' | 'fit';
type GroupByMode = 'category' | 'phase' | 'iteration' | 'requirement';
type CatExpandPreset = 'l1' | 'cats' | 'all';

interface Props {
  project: ProjectInfo;
  tasks: TaskInfo[];
  requirements: RequirementInfo[];
  selectedTaskId?: string | null;
  canDragDomain: (domain: TaskDomain) => boolean;
  onSelectTask: (t: TaskInfo) => void;
  onChanged: () => void;
  onNotify: (msg: string) => void;
}

function parseD(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
function fmtD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(s: string, n: number): string {
  const d = parseD(s);
  d.setDate(d.getDate() + n);
  return fmtD(d);
}
function diffDays(a: string, b: string): number {
  return Math.round((parseD(b).getTime() - parseD(a).getTime()) / 86400000);
}

export const LongSpanGantt: React.FC<Props> = ({
  project,
  tasks,
  requirements,
  selectedTaskId,
  canDragDomain,
  onSelectTask,
  onChanged,
  onNotify,
}) => {
  const categories = project.categories || [];
  const hasCategories = categories.length > 0;

  const [zoom, setZoom] = useState<ZoomMode>('month');
  const [groupBy, setGroupBy] = useState<GroupByMode>(() => (hasCategories ? 'category' : 'phase'));
  // For phase/iteration/requirement folding
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  // For category tree 3-tier folding: default 'cats' -> show all category names, fold leaf tasks!
  const [catPreset, setCatPreset] = useState<CatExpandPreset>('cats');
  const [catCollapsedChildren, setCatCollapsedChildren] = useState<Record<string, boolean>>({});
  const [catExpandedTasks, setCatExpandedTasks] = useState<Record<string, boolean>>({});

  const [viewportWidth, setViewportWidth] = useState<number>(1040);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const ganttRef = useRef<HTMLDivElement | null>(null);
  const didDragRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const lastProjIdRef = useRef<string>(project.id);

  // When switching projects or first adding categories to a project, prioritize category view cleanly
  useEffect(() => {
    if (lastProjIdRef.current !== project.id) {
      lastProjIdRef.current = project.id;
      setGroupBy(hasCategories ? 'category' : 'phase');
      setCatPreset('cats');
      setCatCollapsedChildren({});
      setCatExpandedTasks({});
      setCollapsed({});
    }
  }, [project.id, hasCategories]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.clientWidth > 0) setViewportWidth(el.clientWidth);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  const applyCatPreset = (preset: CatExpandPreset) => {
    setCatPreset(preset);
    if (preset === 'l1') {
      const nextChildFold: Record<string, boolean> = {};
      categories.forEach((c) => {
        nextChildFold[c.id] = true;
      });
      setCatCollapsedChildren(nextChildFold);
      setCatExpandedTasks({});
    } else if (preset === 'cats') {
      setCatCollapsedChildren({});
      setCatExpandedTasks({});
    } else {
      setCatCollapsedChildren({});
      const nextTasksOpen: Record<string, boolean> = { uncat: true };
      categories.forEach((c) => {
        nextTasksOpen[c.id] = true;
      });
      setCatExpandedTasks(nextTasksOpen);
    }
  };

  const todayStr = localTodayStr();
  const scheduledTasks = useMemo(
    () => tasks.filter((t) => Boolean(t.startDate && t.endDate)),
    [tasks],
  );

  // Compute timeline bounds including project dates and all task dates
  const { originStr, pxPerDay, totalW, topCells, botCells, vlines } = useMemo(() => {
    let minStr = project.startDate;
    let maxStr = project.endDate;
    for (const t of scheduledTasks) {
      if (t.startDate && t.startDate < minStr) minStr = t.startDate;
      if (t.endDate && t.endDate > maxStr) maxStr = t.endDate;
    }
    const sD = parseD(minStr);
    const eD = parseD(maxStr);
    const padStart = new Date(sD.getFullYear(), sD.getMonth(), 1);
    const padEnd = new Date(eD.getFullYear(), eD.getMonth() + 1, 0);
    const origin = fmtD(padStart);
    const days = Math.max(14, diffDays(origin, fmtD(padEnd)) + 1);

    const availW = Math.max(540, viewportWidth - 310);
    let px = 4.2;
    if (zoom === 'day') px = 28;
    else if (zoom === 'week') px = 11;
    else if (zoom === 'month') px = 4.3;
    else if (zoom === 'quarter') px = 2.15;
    else px = Math.max(1.2, (availW - 24) / days);

    const width = Math.ceil(days * px);
    const top: Array<{ x: number; w: number; text: string }> = [];
    const bot: Array<{ x: number; w: number; text: string; isCur?: boolean }> = [];
    const lines: Array<{ x: number; major: boolean }> = [];

    if (zoom === 'day' || zoom === 'week') {
      let cur = new Date(padStart);
      while (cur <= padEnd) {
        const ms = new Date(cur.getFullYear(), cur.getMonth(), 1);
        const me = new Date(cur.getFullYear(), cur.getMonth() + 1, 0);
        const x = diffDays(origin, fmtD(ms)) * px;
        const w = (diffDays(fmtD(ms), fmtD(me)) + 1) * px;
        top.push({ x, w, text: `${cur.getFullYear()}年 ${cur.getMonth() + 1}月` });
        lines.push({ x, major: true });
        cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
      }
      if (zoom === 'day') {
        for (let i = 0; i < days; i++) {
          const ds = addDays(origin, i);
          const d = parseD(ds);
          bot.push({ x: i * px, w: px, text: `${d.getDate()}`, isCur: ds === todayStr });
          lines.push({ x: i * px, major: false });
        }
      } else {
        for (let i = 0; i < days; i += 7) {
          const ds = addDays(origin, i);
          const d = parseD(ds);
          const endW = addDays(ds, 6);
          bot.push({
            x: i * px,
            w: 7 * px,
            text: `${d.getMonth() + 1}/${d.getDate()}`,
            isCur: todayStr >= ds && todayStr <= endW,
          });
          lines.push({ x: i * px, major: false });
        }
      }
    } else {
      const groupedTop: Record<string, { x: number; w: number; text: string }> = {};
      let cur = new Date(padStart);
      while (cur <= padEnd) {
        const y = cur.getFullYear();
        const m = cur.getMonth();
        const ms = new Date(y, m, 1);
        const me = new Date(y, m + 1, 0);
        const x = diffDays(origin, fmtD(ms)) * px;
        const w = (diffDays(fmtD(ms), fmtD(me)) + 1) * px;
        const ymKey = `${y}-${String(m + 1).padStart(2, '0')}`;
        bot.push({ x, w, text: `${m + 1}月`, isCur: todayStr.slice(0, 7) === ymKey });
        lines.push({ x, major: m % 3 === 0 });

        const topKey = zoom === 'quarter' ? `${y} Q${Math.floor(m / 3) + 1}` : `${y}年`;
        if (!groupedTop[topKey]) groupedTop[topKey] = { x, w: 0, text: topKey };
        groupedTop[topKey].w += w;
        cur = new Date(y, m + 1, 1);
      }
      Object.values(groupedTop).forEach((c) => top.push(c));
    }

    return { originStr: origin, pxPerDay: px, totalW: width, topCells: top, botCells: bot, vlines: lines };
  }, [project.startDate, project.endDate, scheduledTasks, zoom, todayStr, viewportWidth]);

  type GanttRow =
    | {
        kind: 'group';
        id: string;
        label: string;
        badge?: string;
        depth: number;
        color?: string | null;
        start?: string;
        end?: string;
        isMilestone?: boolean;
        milestoneDate?: string;
        isCategory?: boolean;
        hasSubcats?: boolean;
        isExpanded?: boolean;
        avgProg: number;
        count: number;
        est: number;
        act: number;
      }
    | { kind: 'task'; data: TaskInfo; depth: number };

  // Build hierarchical rows based on selected grouping dimension
  const rows = useMemo(() => {
    const out: GanttRow[] = [];

    const pushGroup = (
      id: string,
      label: string,
      groupTasks: TaskInfo[],
      opts: { badge?: string; start?: string; end?: string; isMilestone?: boolean; milestoneDate?: string } = {},
    ) => {
      const avgProg = groupTasks.length
        ? Math.round(groupTasks.reduce((s, t) => s + t.progress, 0) / groupTasks.length)
        : 0;
      const est = +groupTasks.reduce((s, t) => s + t.estimatedHours, 0).toFixed(1);
      const act = +groupTasks.reduce((s, t) => s + t.actualHours, 0).toFixed(1);
      let s = opts.start;
      let e = opts.end;
      if ((!s || !e) && groupTasks.length > 0) {
        s = groupTasks.reduce((acc, t) => (!acc || (t.startDate && t.startDate < acc) ? t.startDate! : acc), '');
        e = groupTasks.reduce((acc, t) => (!acc || (t.endDate && t.endDate > acc) ? t.endDate! : acc), '');
      }
      const isExpanded = !collapsed[id];
      out.push({
        kind: 'group',
        id,
        label,
        depth: 1,
        avgProg,
        count: groupTasks.length,
        est,
        act,
        isExpanded,
        ...opts,
        start: s,
        end: e,
      });
      if (isExpanded) {
        groupTasks.forEach((t) => out.push({ kind: 'task', data: t, depth: 1 }));
      }
    };

    if (groupBy === 'category') {
      const byParent = new Map<string | null, typeof categories>();
      for (const c of categories) {
        const pid = c.parentId || null;
        const list = byParent.get(pid) ?? [];
        list.push(c);
        byParent.set(pid, list);
      }

      const walkCat = (parentId: string | null) => {
        const siblings = byParent.get(parentId) ?? [];
        for (const c of siblings) {
          const subcats = byParent.get(c.id) ?? [];
          const agg = aggregateCategorySubtree(categories, scheduledTasks, c.id);
          const childrenOpen = !catCollapsedChildren[c.id];
          const tasksOpen = Boolean(catExpandedTasks[c.id]);
          const isExpanded = subcats.length > 0 ? childrenOpen || tasksOpen : tasksOpen;

          out.push({
            kind: 'group',
            id: c.id,
            label: c.name,
            depth: c.depth,
            color: c.color,
            start: agg.minStart,
            end: agg.maxEnd,
            isCategory: true,
            hasSubcats: subcats.length > 0,
            isExpanded,
            avgProg: agg.avgProg,
            count: agg.subtreeTasks.length,
            est: agg.est,
            act: agg.act,
          });

          // Show direct tasks of this category when expanded
          if (tasksOpen) {
            for (const t of agg.directTasks) {
              out.push({ kind: 'task', data: t, depth: c.depth });
            }
          }
          // Show child subcategories unless folded by L1 mode / user toggle
          if (childrenOpen && subcats.length > 0) {
            walkCat(c.id);
          }
        }
      };

      walkCat(null);

      const uncatTasks = scheduledTasks.filter((t) => !t.categoryId);
      if (uncatTasks.length > 0) {
        const avgProg = Math.round(uncatTasks.reduce((s, t) => s + t.progress, 0) / uncatTasks.length);
        const est = +uncatTasks.reduce((s, t) => s + t.estimatedHours, 0).toFixed(1);
        const act = +uncatTasks.reduce((s, t) => s + t.actualHours, 0).toFixed(1);
        const s = uncatTasks.reduce((acc, t) => (!acc || t.startDate! < acc ? t.startDate! : acc), '');
        const e = uncatTasks.reduce((acc, t) => (!acc || t.endDate! > acc ? t.endDate! : acc), '');
        const openUncat = Boolean(catExpandedTasks.uncat);
        out.push({
          kind: 'group',
          id: 'uncat',
          label: '未分类任务',
          depth: 1,
          color: '#5f6368',
          start: s,
          end: e,
          isCategory: true,
          hasSubcats: false,
          isExpanded: openUncat,
          avgProg,
          count: uncatTasks.length,
          est,
          act,
        });
        if (openUncat) {
          uncatTasks.forEach((t) => out.push({ kind: 'task', data: t, depth: 1 }));
        }
      }
    } else if (groupBy === 'phase') {
      if (project.type === 'CONTRACT') {
        project.phases.forEach((ph) => {
          const list = scheduledTasks.filter((t) => t.phaseId === ph.id);
          pushGroup(ph.id, ph.name, list, { badge: String(ph.stepOrder), start: ph.startDate, end: ph.endDate });
        });
        const rest = scheduledTasks.filter((t) => !t.phaseId);
        if (rest.length) pushGroup('unphased', '未归入阶段', rest);
      } else {
        project.milestones.forEach((ms) => {
          const list = scheduledTasks.filter((t) => t.milestoneId === ms.id);
          pushGroup(ms.id, ms.name, list, { isMilestone: true, milestoneDate: ms.targetDate });
        });
        const rest = scheduledTasks.filter((t) => !t.milestoneId);
        if (rest.length) pushGroup('unms', '项目排期任务', rest, { start: project.startDate, end: project.endDate });
      }
    } else if (groupBy === 'iteration') {
      project.iterations.forEach((it) => {
        const list = scheduledTasks.filter((t) => t.iterationId === it.id);
        pushGroup(it.id, it.name, list, { badge: `V${it.seqNo}`, start: it.startDate, end: it.endDate });
      });
      const rest = scheduledTasks.filter((t) => !t.iterationId);
      if (rest.length) pushGroup('uniter', '未分配迭代', rest);
    } else {
      requirements.forEach((rq) => {
        const list = scheduledTasks.filter((t) => t.requirementId === rq.id);
        pushGroup(rq.id, `${rq.code} · ${rq.title}`, list);
      });
      const rest = scheduledTasks.filter((t) => !t.requirementId);
      if (rest.length) pushGroup('unreq', '技术与常规任务（无关联需求）', rest);
    }

    return out;
  }, [groupBy, project, categories, scheduledTasks, requirements, collapsed, catCollapsedChildren, catExpandedTasks]);

  const toggleGroupRow = (r: Extract<GanttRow, { kind: 'group' }>) => {
    if (!r.isCategory) {
      setCollapsed((prev) => ({ ...prev, [r.id]: !prev[r.id] }));
      return;
    }
    if (r.hasSubcats) {
      const childFolded = Boolean(catCollapsedChildren[r.id]);
      const tasksOpen = Boolean(catExpandedTasks[r.id]);
      if (childFolded) {
        // Expand subcategories first
        setCatCollapsedChildren((prev) => ({ ...prev, [r.id]: false }));
      } else if (!tasksOpen) {
        // Already showing subcategories -> toggle direct tasks or collapse subcategories if no direct tasks
        const hasDirect = scheduledTasks.some((t) => t.categoryId === r.id);
        if (hasDirect) {
          setCatExpandedTasks((prev) => ({ ...prev, [r.id]: true }));
        } else {
          setCatCollapsedChildren((prev) => ({ ...prev, [r.id]: true }));
        }
      } else {
        setCatExpandedTasks((prev) => ({ ...prev, [r.id]: false }));
        setCatCollapsedChildren((prev) => ({ ...prev, [r.id]: true }));
      }
    } else {
      setCatExpandedTasks((prev) => ({ ...prev, [r.id]: !prev[r.id] }));
    }
  };

  const rowIndexMap = useMemo(() => {
    const m: Record<string, number> = {};
    rows.forEach((r, idx) => {
      if (r.kind === 'task') m[r.data.id] = idx;
    });
    return m;
  }, [rows]);

  const todayX = (diffDays(originStr, todayStr) + 0.5) * pxPerDay;

  const focusDate = (dateStr?: string | null) => {
    if (!dateStr || !viewportRef.current) return;
    const x = diffDays(originStr, dateStr) * pxPerDay;
    viewportRef.current.scrollTo({
      left: Math.max(0, x - (viewportRef.current.clientWidth - 300) * 0.28),
      behavior: 'smooth',
    });
  };

  const handleExportPng = async () => {
    if (!ganttRef.current) return;
    try {
      const dataUrl = await toPng(ganttRef.current, { pixelRatio: 2, backgroundColor: '#ffffff' });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${project.name}_项目甘特图.png`;
      a.click();
      onNotify('高清甘特图 PNG 已导出');
    } catch {
      onNotify('导出失败，请切换至月/全览视图重试');
    }
  };

  const handleBarMouseDown = (e: React.MouseEvent<HTMLDivElement>, t: TaskInfo) => {
    if (e.button !== 0 || !t.startDate || !t.endDate) return;
    const draggable = canDragDomain(t.domain);
    const startX = e.clientX;
    const barEl = e.currentTarget;
    const origLeft = parseFloat(barEl.style.left || '0');
    let movedDays = 0;
    let dragActivated = false;
    let notifiedDenied = false;

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      dragCleanupRef.current = null;
    };

    const onMove = (ev: MouseEvent) => {
      const deltaPx = ev.clientX - startX;
      if (!dragActivated && Math.abs(deltaPx) < 5) return;
      if (!draggable) {
        if (!notifiedDenied) {
          notifiedDenied = true;
          didDragRef.current = true;
          onNotify(`权限受限：需项目经理或「${DOMAIN_STYLE[t.domain]?.label}负责人」才可拖拽调整排期`);
        }
        return;
      }
      dragActivated = true;
      didDragRef.current = true;
      movedDays = Math.round(deltaPx / pxPerDay);
      barEl.style.left = `${origLeft + movedDays * pxPerDay}px`;
    };

    const onUp = async () => {
      cleanup();
      if (dragActivated && movedDays !== 0) {
        const newStart = addDays(t.startDate!, movedDays);
        const newEnd = addDays(t.endDate!, movedDays);
        try {
          await apiFetch(`/tasks/${t.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ startDate: newStart, endDate: newEnd }),
          });
          onChanged();
          onNotify(`已同步排期至 ${newStart} ~ ${newEnd}`);
        } catch (err: any) {
          barEl.style.left = `${origLeft}px`;
          onNotify(err.message);
          onChanged();
        }
      } else if (dragActivated) {
        barEl.style.left = `${origLeft}px`;
      }
      setTimeout(() => {
        didDragRef.current = false;
      }, 0);
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const allNonCatGroupIds = rows
    .filter((r): r is Extract<GanttRow, { kind: 'group' }> => r.kind === 'group' && !r.isCategory)
    .map((r) => r.id);
  const allNonCatFolded =
    allNonCatGroupIds.length > 0 && allNonCatGroupIds.every((id) => collapsed[id]);

  return (
    <Paper
      ref={ganttRef}
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        height: 'calc(100vh - 280px)',
        minHeight: 440,
        maxHeight: '78vh',
      }}
    >
      {/* Gantt Toolbar */}
      <Box
        sx={{
          px: 1.5,
          py: 1,
          bgcolor: '#f0f4f9',
          borderBottom: '1px solid',
          borderColor: 'divider',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1,
          flexShrink: 0,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={zoom}
            onChange={(_, v) => v && setZoom(v)}
            sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.3, px: 1.1, fontSize: 12 } }}
          >
            <ToggleButton value="day">日</ToggleButton>
            <ToggleButton value="week">周</ToggleButton>
            <ToggleButton value="month">月</ToggleButton>
            <ToggleButton value="quarter">季</ToggleButton>
            <ToggleButton value="fit">全览</ToggleButton>
          </ToggleButtonGroup>

          <ToggleButtonGroup
            size="small"
            exclusive
            value={groupBy}
            onChange={(_, v) => v && setGroupBy(v)}
            sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.3, px: 1.1, fontSize: 12 } }}
          >
            <ToggleButton value="category">🗂 按任务分类</ToggleButton>
            <ToggleButton value="phase">
              {project.type === 'CONTRACT' ? '按合同5阶段' : '按里程碑'}
            </ToggleButton>
            <ToggleButton value="iteration">按迭代版本</ToggleButton>
            <ToggleButton value="requirement">按业务需求</ToggleButton>
          </ToggleButtonGroup>

          {groupBy === 'category' ? (
            <ToggleButtonGroup
              size="small"
              exclusive
              value={catPreset}
              onChange={(_, v) => v && applyCatPreset(v)}
              sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.3, px: 1, fontSize: 11.5 } }}
            >
              <ToggleButton value="l1">仅一级分类</ToggleButton>
              <ToggleButton value="cats">优先看分类</ToggleButton>
              <ToggleButton value="all">展开全部任务</ToggleButton>
            </ToggleButtonGroup>
          ) : (
            <Button
              size="small"
              variant="outlined"
              sx={{ bgcolor: '#fff', fontSize: 12 }}
              onClick={() => {
                if (allNonCatFolded) setCollapsed({});
                else {
                  const next: Record<string, boolean> = {};
                  allNonCatGroupIds.forEach((id) => (next[id] = true));
                  setCollapsed(next);
                }
              }}
            >
              {allNonCatFolded ? '展开全部任务' : '仅看分组总览'}
            </Button>
          )}

          <Button size="small" variant="outlined" sx={{ bgcolor: '#fff', fontSize: 12 }} onClick={() => focusDate(todayStr)}>
            定位今日
          </Button>
          <Button size="small" variant="outlined" sx={{ bgcolor: '#fff', fontSize: 12 }} onClick={handleExportPng}>
            导出 PNG
          </Button>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.4, fontSize: 11.5, color: 'text.secondary', flexWrap: 'wrap' }}>
          <span>━━ 串行(FS)</span>
          <span style={{ color: '#1a73e8', fontWeight: 700 }}>┄┄ 同步并行(SS)</span>
          <span style={{ color: '#ea580c', fontWeight: 700 }}>┄┄ 联调汇合(FF)</span>
        </Box>
      </Box>

      {/* Scrollable Timeline Viewport */}
      <Box ref={viewportRef} sx={{ display: 'flex', overflow: 'auto', flex: 1, minHeight: 0, position: 'relative' }}>
        {/* Left Sticky Hierarchy Tree */}
        <Box
          sx={{
            width: 300,
            flexShrink: 0,
            borderRight: '1px solid',
            borderColor: 'divider',
            bgcolor: '#fff',
            position: 'sticky',
            left: 0,
            zIndex: 6,
            alignSelf: 'flex-start',
            minHeight: '100%',
          }}
        >
          <Box
            sx={{
              height: 52,
              px: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 12,
              fontWeight: 700,
              color: 'text.secondary',
              bgcolor: '#f0f4f9',
              borderBottom: '1px solid',
              borderColor: 'divider',
              position: 'sticky',
              top: 0,
              zIndex: 7,
            }}
          >
            <span>{groupBy === 'category' ? '任务分类 / 明细（点击展开）' : '分组 / 任务（点击自动定位）'}</span>
            <span>估/实</span>
          </Box>

          {rows.map((r) => {
            if (r.kind === 'group') {
              const indentPl = 1.2 + (r.depth - 1) * 2.0;
              const isRootCat = r.isCategory && r.depth === 1;
              return (
                <Box
                  key={`g-${r.id}`}
                  onClick={() => {
                    if (r.isCategory) toggleGroupRow(r);
                    focusDate(r.start || r.milestoneDate);
                  }}
                  sx={{
                    height: 38,
                    pl: indentPl,
                    pr: 1.2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.7,
                    bgcolor: isRootCat ? '#eaf1fb' : r.isCategory ? '#f6f9fe' : '#f3f7fe',
                    borderBottom: '1px solid #e6edf7',
                    fontWeight: isRootCat ? 700 : 600,
                    fontSize: isRootCat ? 13 : 12.5,
                    color: '#041e49',
                    cursor: 'pointer',
                    '&:hover': { bgcolor: isRootCat ? '#dde9fb' : '#edf4fe' },
                  }}
                >
                  <Box
                    component="span"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleGroupRow(r);
                    }}
                    sx={{ width: 16, textAlign: 'center', cursor: 'pointer', color: 'primary.main', flexShrink: 0 }}
                  >
                    {r.isExpanded ? '▾' : '▸'}
                  </Box>
                  {r.isCategory && (
                    <Box
                      component="span"
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        bgcolor: r.color || '#1a73e8',
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <Typography
                    variant="body2"
                    fontWeight={isRootCat ? 700 : 600}
                    noWrap
                    title={`${r.label}（${r.count}项，${r.avgProg}%）`}
                    sx={{ flex: 1, fontSize: isRootCat ? 13 : 12.5 }}
                  >
                    {r.isMilestone ? '◆ ' : r.badge ? `${r.badge}. ` : ''}
                    {r.label}
                  </Typography>
                  <Typography variant="caption" className="tnum" sx={{ color: 'text.secondary', fontSize: 10.5, flexShrink: 0 }}>
                    ({r.count})
                  </Typography>
                  <Typography variant="caption" className="tnum" sx={{ color: 'primary.main', fontWeight: 700, fontSize: 11, flexShrink: 0 }}>
                    {r.est}/{r.act}h
                  </Typography>
                </Box>
              );
            }

            const t = r.data;
            const dom = DOMAIN_STYLE[t.domain] || DOMAIN_STYLE.GENERAL;
            const over = t.actualHours > t.estimatedHours && t.estimatedHours > 0;
            const taskPl = 2.6 + (r.depth - 1) * 1.8;
            return (
              <Box
                key={t.id}
                onClick={() => {
                  onSelectTask(t);
                  focusDate(t.startDate);
                }}
                sx={{
                  height: 38,
                  pr: 1.2,
                  pl: taskPl,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.8,
                  borderBottom: '1px solid #f1f4f8',
                  bgcolor: selectedTaskId === t.id ? '#e8f0fe' : '#fff',
                  cursor: 'pointer',
                  '&:hover': { bgcolor: selectedTaskId === t.id ? '#e8f0fe' : '#f5f9ff' },
                }}
              >
                <Box
                  component="span"
                  sx={{
                    px: 0.6,
                    py: 0.1,
                    borderRadius: 0.8,
                    bgcolor: dom.bg,
                    color: dom.fg,
                    fontSize: 10,
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  {t.kind === 'BUG' ? '🐞' : dom.label[0]}
                </Box>
                <Typography variant="body2" noWrap sx={{ flex: 1, fontSize: 12 }}>
                  {t.title}
                </Typography>
                <Typography
                  variant="caption"
                  className="tnum"
                  sx={{ color: over ? 'error.main' : 'text.secondary', fontSize: 11 }}
                >
                  {t.estimatedHours}/{t.actualHours}h
                </Typography>
              </Box>
            );
          })}
        </Box>

        {/* Right Timeline Canvas */}
        <Box sx={{ position: 'relative', minWidth: totalW, alignSelf: 'flex-start' }}>
          {/* Two-tier Sticky Date Header */}
          <Box
            sx={{
              position: 'sticky',
              top: 0,
              zIndex: 5,
              width: totalW,
              borderBottom: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Box sx={{ height: 24, position: 'relative', bgcolor: '#e9eef6', borderBottom: '1px solid #dde3ea' }}>
              {topCells.map((c, idx) => (
                <Box
                  key={idx}
                  sx={{
                    position: 'absolute',
                    left: c.x,
                    width: c.w,
                    top: 0,
                    bottom: 0,
                    borderRight: '1px solid #d5dde7',
                    px: 1,
                    display: 'flex',
                    alignItems: 'center',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  {c.text}
                </Box>
              ))}
            </Box>
            <Box sx={{ height: 28, position: 'relative', bgcolor: '#f0f4f9' }}>
              {botCells.map((c, idx) => (
                <Box
                  key={idx}
                  className="tnum"
                  sx={{
                    position: 'absolute',
                    left: c.x,
                    width: c.w,
                    top: 0,
                    bottom: 0,
                    borderRight: '1px solid #dfe5ee',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                    bgcolor: c.isCur ? '#fce8e6' : 'transparent',
                    color: c.isCur ? 'error.main' : 'text.secondary',
                    fontWeight: c.isCur ? 700 : 500,
                  }}
                >
                  {c.text}
                </Box>
              ))}
            </Box>
          </Box>

          {/* Grid Body */}
          <Box sx={{ position: 'relative', width: totalW, height: Math.max(200, rows.length * 38) }}>
            {vlines.map((v, i) => (
              <Box
                key={i}
                sx={{
                  position: 'absolute',
                  left: v.x,
                  top: 0,
                  bottom: 0,
                  width: '1px',
                  bgcolor: v.major ? '#dce3ec' : '#eef2f7',
                  pointerEvents: 'none',
                }}
              />
            ))}

            {/* Today Vertical Line */}
            {todayX >= 0 && todayX <= totalW && (
              <Box
                sx={{
                  position: 'absolute',
                  left: todayX,
                  top: 0,
                  bottom: 0,
                  width: '2px',
                  bgcolor: 'error.main',
                  zIndex: 4,
                  pointerEvents: 'none',
                }}
              />
            )}

            {/* SVG Dependency Connectors (FS / SS / FF) */}
            <svg
              width={totalW}
              height={Math.max(200, rows.length * 38)}
              style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none', zIndex: 2 }}
            >
              <defs>
                <marker id="g-arr-fs" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#5f6368" />
                </marker>
                <marker id="g-arr-ss" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#1a73e8" />
                </marker>
                <marker id="g-arr-ff" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#ea580c" />
                </marker>
              </defs>
              {rows.map((r, idx) => {
                if (r.kind !== 'task' || !r.data.predecessors?.length) return null;
                const t = r.data;
                return t.predecessors.map((dep) => {
                  const srcIdx = rowIndexMap[dep.predecessorId];
                  if (srcIdx === undefined) return null;
                  const src = (rows[srcIdx] as { kind: 'task'; data: TaskInfo }).data;
                  if (!src.startDate || !src.endDate || !t.startDate || !t.endDate) return null;

                  const y1 = srcIdx * 38 + 19;
                  const y2 = idx * 38 + 19;

                  if (dep.type === 'SS') {
                    const x1 = diffDays(originStr, src.startDate) * pxPerDay;
                    const x2 = diffDays(originStr, t.startDate) * pxPerDay;
                    const railX = Math.max(4, Math.min(x1, x2) - 10);
                    return (
                      <path
                        key={dep.id}
                        d={`M ${x1} ${y1} L ${railX} ${y1} L ${railX} ${y2} L ${x2 - 4} ${y2}`}
                        fill="none"
                        stroke="#1a73e8"
                        strokeWidth="1.6"
                        strokeDasharray="4 3"
                        markerEnd="url(#g-arr-ss)"
                      />
                    );
                  }

                  if (dep.type === 'FF') {
                    const x1 = (diffDays(originStr, src.endDate) + 1) * pxPerDay;
                    const x2 = (diffDays(originStr, t.endDate) + 1) * pxPerDay;
                    const railX = Math.min(totalW - 4, Math.max(x1, x2) + 12);
                    return (
                      <path
                        key={dep.id}
                        d={`M ${x1} ${y1} L ${railX} ${y1} L ${railX} ${y2} L ${x2 + 4} ${y2}`}
                        fill="none"
                        stroke="#ea580c"
                        strokeWidth="1.6"
                        strokeDasharray="4 2"
                        markerEnd="url(#g-arr-ff)"
                      />
                    );
                  }

                  const x1 = (diffDays(originStr, src.endDate) + 1) * pxPerDay;
                  const x2 = diffDays(originStr, t.startDate) * pxPerDay;
                  const midX = x2 >= x1 + 12 ? (x1 + x2) / 2 : x1 + 10;
                  const d =
                    x2 >= x1 + 10
                      ? `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2 - 4} ${y2}`
                      : `M ${x1} ${y1} L ${x1 + 10} ${y1} L ${x1 + 10} ${(y1 + y2) / 2} L ${x2 - 10} ${(y1 + y2) / 2} L ${x2 - 10} ${y2} L ${x2 - 4} ${y2}`;

                  return (
                    <path
                      key={dep.id}
                      d={d}
                      fill="none"
                      stroke="#5f6368"
                      strokeWidth="1.4"
                      strokeOpacity="0.8"
                      markerEnd="url(#g-arr-fs)"
                    />
                  );
                });
              })}
            </svg>

            {/* Bars */}
            {rows.map((r) => {
              if (r.kind === 'group') {
                if (r.isMilestone && r.milestoneDate) {
                  const mx = (diffDays(originStr, r.milestoneDate) + 0.5) * pxPerDay - 8;
                  return (
                    <Box key={`gr-${r.id}`} sx={{ height: 38, borderBottom: '1px solid #f1f4f8', position: 'relative', bgcolor: '#fafcff' }}>
                      <Box
                        sx={{
                          position: 'absolute',
                          left: mx,
                          top: 11,
                          width: 16,
                          height: 16,
                          bgcolor: '#7b1fa2',
                          transform: 'rotate(45deg)',
                          borderRadius: 0.6,
                          zIndex: 3,
                        }}
                      />
                      <Box sx={{ position: 'absolute', left: mx + 22, top: 10, fontSize: 11.5, fontWeight: 700, color: '#6b21a8', whiteSpace: 'nowrap' }}>
                        {r.label} ({r.milestoneDate})
                      </Box>
                    </Box>
                  );
                }

                const gx = r.start ? diffDays(originStr, r.start) * pxPerDay : 0;
                const gw = r.start && r.end ? Math.max(14, (diffDays(r.start, r.end) + 1) * pxPerDay) : 0;
                const accent = r.color || '#0b57d0';
                const isRootCat = r.isCategory && r.depth === 1;
                const barLabel = `${r.label} · ${r.avgProg}% (${r.count}项 · 估${r.est}/实${r.act}h)`;
                const narrowGroup = gw < 150;

                return (
                  <Box
                    key={`gr-${r.id}`}
                    sx={{
                      height: 38,
                      borderBottom: '1px solid #e6edf7',
                      position: 'relative',
                      bgcolor: isRootCat ? '#f5f9ff' : '#fafcff',
                    }}
                  >
                    {gw > 0 && (
                      <>
                        <Tooltip
                          arrow
                          title={`${r.label} | ${r.start} ~ ${r.end} | 共 ${r.count} 项任务 | 进度 ${r.avgProg}% | 预计 ${r.est}h / 实际 ${r.act}h（点击展开/折叠）`}
                        >
                          <Box
                            onClick={() => toggleGroupRow(r)}
                            sx={{
                              position: 'absolute',
                              left: gx,
                              width: gw,
                              top: isRootCat ? 8 : 10,
                              height: isRootCat ? 22 : 18,
                              bgcolor: isRootCat ? `${accent}26` : '#d3e3fd',
                              border: `${isRootCat ? '2px' : '1.5px'} solid ${accent}`,
                              borderRadius: 1.5,
                              overflow: 'hidden',
                              display: 'flex',
                              alignItems: 'center',
                              cursor: 'pointer',
                              zIndex: 2,
                            }}
                          >
                            <Box
                              sx={{
                                position: 'absolute',
                                left: 0,
                                top: 0,
                                bottom: 0,
                                width: `${r.avgProg}%`,
                                bgcolor: isRootCat ? `${accent}42` : `${accent}30`,
                              }}
                            />
                            {!narrowGroup && (
                              <Typography
                                sx={{
                                  position: 'relative',
                                  px: 1,
                                  fontSize: isRootCat ? 11.5 : 11,
                                  fontWeight: 700,
                                  color: '#041e49',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {barLabel}
                              </Typography>
                            )}
                          </Box>
                        </Tooltip>
                        {narrowGroup && (
                          <Box
                            onClick={() => toggleGroupRow(r)}
                            sx={{
                              position: 'absolute',
                              left: gx + gw + 6,
                              top: 10,
                              fontSize: 11,
                              fontWeight: 700,
                              color: '#041e49',
                              whiteSpace: 'nowrap',
                              cursor: 'pointer',
                              zIndex: 3,
                            }}
                          >
                            {barLabel}
                          </Box>
                        )}
                      </>
                    )}
                  </Box>
                );
              }

              const t = r.data;
              const lx = diffDays(originStr, t.startDate!) * pxPerDay;
              const bw = Math.max(10, (diffDays(t.startDate!, t.endDate!) + 1) * pxPerDay);
              const done = t.status === 'DONE';
              const overdue = !done && Boolean(t.endDate && t.endDate < todayStr);
              const draggable = canDragDomain(t.domain);
              const shortBar = bw < 110;
              const barColor = done ? '#1e8e3e' : overdue ? '#d93025' : t.kind === 'BUG' ? '#e37400' : '#4285f4';

              return (
                <Box key={`tr-${t.id}`} sx={{ height: 38, borderBottom: '1px solid #f1f4f8', position: 'relative' }}>
                  <Tooltip
                    arrow
                    title={`${t.title} | 执行人: ${t.assignee?.displayName || '未指派'} | ${t.startDate} ~ ${t.endDate} (${diffDays(t.startDate!, t.endDate!) + 1}天) | 预计 ${t.estimatedHours}h / 实际 ${t.actualHours}h (${t.progress}%)`}
                  >
                    <Box
                      onMouseDown={(e) => handleBarMouseDown(e, t)}
                      onClick={() => {
                        if (didDragRef.current) return;
                        onSelectTask(t);
                      }}
                      sx={{
                        position: 'absolute',
                        left: lx,
                        width: bw,
                        top: 7,
                        height: 24,
                        borderRadius: 1.5,
                        bgcolor: barColor,
                        color: '#fff',
                        px: 0.9,
                        display: 'flex',
                        alignItems: 'center',
                        fontSize: 11,
                        fontWeight: 500,
                        boxShadow: '0 1px 3px rgba(0,0,0,0.16)',
                        cursor: draggable ? 'grab' : 'pointer',
                        userSelect: 'none',
                        overflow: 'hidden',
                        zIndex: 3,
                      }}
                    >
                      <Box sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${t.progress}%`, bgcolor: 'rgba(0,0,0,0.18)' }} />
                      {!shortBar && (
                        <span style={{ position: 'relative', zIndex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {t.assignee?.displayName || '待指派'} · {t.estimatedHours}/{t.actualHours}h ({t.progress}%)
                        </span>
                      )}
                    </Box>
                  </Tooltip>
                  {shortBar && (
                    <Box
                      onClick={() => onSelectTask(t)}
                      sx={{
                        position: 'absolute',
                        left: lx + bw + 6,
                        top: 10,
                        fontSize: 11,
                        color: 'text.secondary',
                        whiteSpace: 'nowrap',
                        cursor: 'pointer',
                        zIndex: 3,
                      }}
                    >
                      {t.assignee?.displayName || '待指派'} · {t.estimatedHours}/{t.actualHours}h
                    </Box>
                  )}
                </Box>
              );
            })}
          </Box>
        </Box>
      </Box>
    </Paper>
  );
};
