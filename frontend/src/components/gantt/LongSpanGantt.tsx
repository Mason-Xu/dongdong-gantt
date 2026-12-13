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
import { localTodayStr } from '../../utils/date';

type ZoomMode = 'day' | 'week' | 'month' | 'quarter' | 'fit';
type GroupByMode = 'phase' | 'iteration' | 'requirement';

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
  const [zoom, setZoom] = useState<ZoomMode>('month');
  const [groupBy, setGroupBy] = useState<GroupByMode>('phase');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [viewportWidth, setViewportWidth] = useState<number>(1040);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const ganttRef = useRef<HTMLDivElement | null>(null);
  const didDragRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);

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

    const availW = Math.max(540, viewportWidth - 290);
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

  // Build hierarchical rows based on selected grouping dimension (Phase / Iteration / Requirement)
  const rows = useMemo(() => {
    const out: Array<
      | {
          kind: 'group';
          id: string;
          label: string;
          badge?: string;
          start?: string;
          end?: string;
          isMilestone?: boolean;
          milestoneDate?: string;
          avgProg: number;
          count: number;
        }
      | { kind: 'task'; data: TaskInfo }
    > = [];

    const pushGroup = (
      id: string,
      label: string,
      groupTasks: TaskInfo[],
      opts: { badge?: string; start?: string; end?: string; isMilestone?: boolean; milestoneDate?: string } = {},
    ) => {
      const avgProg = groupTasks.length
        ? Math.round(groupTasks.reduce((s, t) => s + t.progress, 0) / groupTasks.length)
        : 0;
      let s = opts.start;
      let e = opts.end;
      if ((!s || !e) && groupTasks.length > 0) {
        s = groupTasks.reduce((acc, t) => (!acc || (t.startDate && t.startDate < acc) ? t.startDate! : acc), '');
        e = groupTasks.reduce((acc, t) => (!acc || (t.endDate && t.endDate > acc) ? t.endDate! : acc), '');
      }
      out.push({ kind: 'group', id, label, avgProg, count: groupTasks.length, ...opts, start: s, end: e });
      if (!collapsed[id]) {
        groupTasks.forEach((t) => out.push({ kind: 'task', data: t }));
      }
    };

    if (groupBy === 'phase') {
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
  }, [groupBy, project, scheduledTasks, requirements, collapsed]);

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
      left: Math.max(0, x - (viewportRef.current.clientWidth - 280) * 0.28),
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

  const allGroupIds = rows.filter((r) => r.kind === 'group').map((r) => (r as any).id as string);
  const allFolded = allGroupIds.length > 0 && allGroupIds.every((id) => collapsed[id]);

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
            <ToggleButton value="fit">全览(一屏看全貌)</ToggleButton>
          </ToggleButtonGroup>

          <ToggleButtonGroup
            size="small"
            exclusive
            value={groupBy}
            onChange={(_, v) => v && setGroupBy(v)}
            sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.3, px: 1.1, fontSize: 12 } }}
          >
            <ToggleButton value="phase">
              {project.type === 'CONTRACT' ? '按合同5阶段' : '按里程碑'}
            </ToggleButton>
            <ToggleButton value="iteration">按迭代版本</ToggleButton>
            <ToggleButton value="requirement">按业务需求</ToggleButton>
          </ToggleButtonGroup>

          <Button size="small" variant="outlined" sx={{ bgcolor: '#fff', fontSize: 12 }} onClick={() => focusDate(todayStr)}>
            定位今日
          </Button>
          <Button
            size="small"
            variant="outlined"
            sx={{ bgcolor: '#fff', fontSize: 12 }}
            onClick={() => {
              if (allFolded) setCollapsed({});
              else {
                const next: Record<string, boolean> = {};
                allGroupIds.forEach((id) => (next[id] = true));
                setCollapsed(next);
              }
            }}
          >
            {allFolded ? '展开全部任务' : '仅看分组总览'}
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
            width: 280,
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
            <span>分组 / 任务（点击自动定位）</span>
            <span>估/实</span>
          </Box>

          {rows.map((r) => {
            if (r.kind === 'group') {
              const folded = Boolean(collapsed[r.id]);
              return (
                <Box
                  key={`g-${r.id}`}
                  onClick={() => focusDate(r.start || r.milestoneDate)}
                  sx={{
                    height: 38,
                    px: 1.2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.7,
                    bgcolor: '#f3f7fe',
                    borderBottom: '1px solid #eef2f6',
                    fontWeight: 700,
                    fontSize: 12.5,
                    color: '#041e49',
                    cursor: 'pointer',
                  }}
                >
                  <Box
                    component="span"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCollapsed((prev) => ({ ...prev, [r.id]: !prev[r.id] }));
                    }}
                    sx={{ width: 18, textAlign: 'center', cursor: 'pointer' }}
                  >
                    {folded ? '▸' : '▾'}
                  </Box>
                  <Typography variant="body2" fontWeight={700} noWrap sx={{ flex: 1, fontSize: 12.5 }}>
                    {r.isMilestone ? '◆ ' : r.badge ? `${r.badge}. ` : ''}
                    {r.label}
                  </Typography>
                  <Typography variant="caption" className="tnum" sx={{ color: 'primary.main', fontWeight: 700 }}>
                    {r.avgProg}%
                  </Typography>
                </Box>
              );
            }

            const t = r.data;
            const dom = DOMAIN_STYLE[t.domain] || DOMAIN_STYLE.GENERAL;
            const over = t.actualHours > t.estimatedHours && t.estimatedHours > 0;
            return (
              <Box
                key={t.id}
                onClick={() => {
                  onSelectTask(t);
                  focusDate(t.startDate);
                }}
                sx={{
                  height: 38,
                  px: 1.2,
                  pl: 2.6,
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
                <Typography variant="body2" noWrap sx={{ flex: 1, fontSize: 12.5 }}>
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
                    // Finish-to-Finish: connect predecessor END -> successor END via right-hand rail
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
                const gw = r.start && r.end ? Math.max(12, (diffDays(r.start, r.end) + 1) * pxPerDay) : 0;
                return (
                  <Box key={`gr-${r.id}`} sx={{ height: 38, borderBottom: '1px solid #f1f4f8', position: 'relative', bgcolor: '#fafcff' }}>
                    {gw > 0 && (
                      <Box
                        sx={{
                          position: 'absolute',
                          left: gx,
                          width: gw,
                          top: 10,
                          height: 18,
                          bgcolor: '#c2e7ff',
                          border: '1.5px solid #0b57d0',
                          borderRadius: 1.5,
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          zIndex: 2,
                        }}
                      >
                        <Box sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${r.avgProg}%`, bgcolor: 'rgba(26,115,232,0.22)' }} />
                        <Typography sx={{ position: 'relative', px: 1, fontSize: 11, fontWeight: 700, color: '#041e49', whiteSpace: 'nowrap' }}>
                          {gw > 100 ? `${r.label} · ${r.avgProg}% (${r.count}项)` : `${r.avgProg}%`}
                        </Typography>
                      </Box>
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
