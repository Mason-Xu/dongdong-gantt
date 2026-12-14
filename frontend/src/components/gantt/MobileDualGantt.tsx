import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, Chip, Paper, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { DOMAIN_STYLE } from '../../theme/m3Theme';
import { ProjectInfo, TaskCategoryInfo, TaskInfo } from '../../types/models';
import { aggregateCategorySubtree } from '../../utils/categoryTree';
import { localTodayStr } from '../../utils/date';

interface Props {
  project: ProjectInfo;
  tasks: TaskInfo[];
  onSelectTask: (t: TaskInfo) => void;
}

function parseD(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
function fmtD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function diffDays(a: string, b: string): number {
  return Math.round((parseD(b).getTime() - parseD(a).getTime()) / 86400000);
}

export const MobileDualGantt: React.FC<Props> = ({ project, tasks, onSelectTask }) => {
  const categories = project.categories || [];
  const hasCategories = categories.length > 0;

  const [mode, setMode] = useState<'roadmap' | 'axis'>('roadmap');
  const [groupMode, setGroupMode] = useState<'category' | 'phase'>(() =>
    hasCategories ? 'category' : 'phase',
  );
  const [zoom, setZoom] = useState<'week' | 'month' | 'quarter' | 'fit'>('month');
  const [wideAxis, setWideAxis] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [openCatTasks, setOpenCatTasks] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setGroupMode(hasCategories ? 'category' : 'phase');
    setOpenGroups({});
    setOpenCatTasks({});
  }, [project.id, hasCategories]);

  const todayStr = localTodayStr();
  const scheduled = useMemo(() => tasks.filter((t) => Boolean(t.startDate && t.endDate)), [tasks]);

  // Compute safe timeline min/max covering project bounds AND all scheduled tasks
  const { boundStart, boundEnd, totalSpanDays } = useMemo(() => {
    let minStr = project.startDate;
    let maxStr = project.endDate;
    for (const t of scheduled) {
      if (t.startDate && t.startDate < minStr) minStr = t.startDate;
      if (t.endDate && t.endDate > maxStr) maxStr = t.endDate;
    }
    return {
      boundStart: minStr,
      boundEnd: maxStr,
      totalSpanDays: Math.max(1, diffDays(minStr, maxStr) + 1),
    };
  }, [project.startDate, project.endDate, scheduled]);

  const todayPct = Math.max(0, Math.min(100, (diffDays(boundStart, todayStr) / totalSpanDays) * 100));

  const groups = useMemo(() => {
    const out: Array<{ id: string; title: string; start: string; end: string; items: TaskInfo[] }> = [];
    if (project.type === 'CONTRACT') {
      project.phases.forEach((ph) => {
        out.push({
          id: ph.id,
          title: `${ph.stepOrder}. ${ph.name}`,
          start: ph.startDate,
          end: ph.endDate,
          items: scheduled.filter((t) => t.phaseId === ph.id),
        });
      });
      const unphased = scheduled.filter((t) => !t.phaseId);
      if (unphased.length > 0) {
        out.push({
          id: 'unphased',
          title: '未归入阶段 / 联调 Bug',
          start: boundStart,
          end: boundEnd,
          items: unphased,
        });
      }
    } else {
      project.iterations.forEach((it) => {
        out.push({
          id: it.id,
          title: it.name,
          start: it.startDate,
          end: it.endDate,
          items: scheduled.filter((t) => t.iterationId === it.id),
        });
      });
      const uniter = scheduled.filter((t) => !t.iterationId);
      if (uniter.length > 0) {
        out.push({
          id: 'uniter',
          title: '未分配迭代任务',
          start: boundStart,
          end: boundEnd,
          items: uniter,
        });
      }
    }
    return out;
  }, [project, scheduled, boundStart, boundEnd]);

  const renderTaskMiniCard = (t: TaskInfo) => {
    const tl = Math.max(0, Math.min(96, (diffDays(boundStart, t.startDate!) / totalSpanDays) * 100));
    const tw = Math.max(4, Math.min(100 - tl, ((diffDays(t.startDate!, t.endDate!) + 1) / totalSpanDays) * 100));
    const dom = DOMAIN_STYLE[t.domain] || DOMAIN_STYLE.GENERAL;
    const overdue = t.status !== 'DONE' && t.endDate! < todayStr;
    return (
      <Box
        key={t.id}
        onClick={() => onSelectTask(t)}
        sx={{ p: 1, bgcolor: '#fff', border: '1px solid #e4ebf3', borderRadius: 2 }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
          <Typography variant="caption" fontWeight={700} noWrap>
            {t.kind === 'BUG' ? '🐞 ' : ''}
            {t.title}
          </Typography>
          <Chip size="small" label={dom.label} sx={{ height: 18, fontSize: 10, bgcolor: dom.bg, color: dom.fg }} />
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', my: 0.4 }} className="tnum">
          <Typography variant="caption" color="text.secondary">
            {t.assignee?.displayName || '未指派'} · {t.startDate!.slice(5)}~{t.endDate!.slice(5)}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            估{t.estimatedHours}h / 实{t.actualHours}h
          </Typography>
        </Box>
        <Box sx={{ height: 6, bgcolor: '#e9eef6', borderRadius: 99, position: 'relative', overflow: 'hidden' }}>
          <Box
            sx={{
              position: 'absolute',
              left: `${tl}%`,
              width: `${tw}%`,
              top: 0,
              bottom: 0,
              bgcolor: t.status === 'DONE' ? 'success.main' : overdue ? 'error.main' : 'primary.main',
              borderRadius: 99,
            }}
          />
          {todayStr >= boundStart && todayStr <= boundEnd && (
            <Box sx={{ position: 'absolute', left: `${todayPct}%`, top: 0, bottom: 0, width: '2px', bgcolor: 'error.main' }} />
          )}
        </Box>
      </Box>
    );
  };

  const renderCategoryCard = (cat: TaskCategoryInfo) => {
    const subcats = categories.filter((c) => c.parentId === cat.id);
    const agg = aggregateCategorySubtree(categories, scheduled, cat.id);
    // Prioritize showing categories cleanly: root categories default to showing subcategories (open), leaf tasks closed!
    const isSubOpen = openGroups[cat.id] ?? cat.depth === 1;
    const isTasksOpen = Boolean(openCatTasks[cat.id]);
    const accent = cat.color || '#1a73e8';
    const start = agg.minStart || boundStart;
    const end = agg.maxEnd || boundEnd;
    const leftPct = Math.max(0, Math.min(96, (diffDays(boundStart, start) / totalSpanDays) * 100));
    const widthPct = agg.subtreeTasks.length
      ? Math.max(4, Math.min(100 - leftPct, ((diffDays(start, end) + 1) / totalSpanDays) * 100))
      : 0;

    return (
      <Paper
        key={cat.id}
        sx={{
          border: '1px solid',
          borderColor: cat.depth === 1 ? '#c8daf8' : 'divider',
          overflow: 'hidden',
          bgcolor: cat.depth === 1 ? '#fff' : '#fafcff',
        }}
      >
        <Box
          onClick={() => {
            if (subcats.length > 0) {
              setOpenGroups((prev) => ({ ...prev, [cat.id]: !isSubOpen }));
            } else {
              setOpenCatTasks((prev) => ({ ...prev, [cat.id]: !isTasksOpen }));
            }
          }}
          sx={{ p: 1.3, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 0.7 }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, minWidth: 0 }}>
              <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: accent, flexShrink: 0 }} />
              <Typography variant="body2" fontWeight={700} noWrap>
                {cat.depth > 1 ? '└─ ' : ''}
                {cat.name}
              </Typography>
            </Box>
            <Typography variant="caption" sx={{ color: accent, fontWeight: 700, flexShrink: 0 }} className="tnum">
              {agg.avgProg}% {(subcats.length > 0 ? isSubOpen : isTasksOpen) ? '▲' : '▼'}
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }} className="tnum">
            <Typography variant="caption" color="text.secondary">
              {agg.minStart ? `${agg.minStart.slice(2)} ~ ${agg.maxEnd?.slice(2)}` : '暂无排期任务'}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              共{agg.subtreeTasks.length}项 · 估{agg.est}h / 实{agg.act}h
            </Typography>
          </Box>
          <Box sx={{ height: 8, bgcolor: '#e9eef6', borderRadius: 99, position: 'relative', overflow: 'hidden' }}>
            {widthPct > 0 && (
              <Box
                sx={{
                  position: 'absolute',
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                  top: 0,
                  bottom: 0,
                  bgcolor: `${accent}55`,
                  borderRadius: 99,
                }}
              >
                <Box sx={{ width: `${agg.avgProg}%`, height: '100%', bgcolor: accent, borderRadius: 99 }} />
              </Box>
            )}
            {todayStr >= boundStart && todayStr <= boundEnd && (
              <Box sx={{ position: 'absolute', left: `${todayPct}%`, top: 0, bottom: 0, width: '2px', bgcolor: 'error.main' }} />
            )}
          </Box>
        </Box>

        {/* Subcategories & Direct Tasks */}
        {((subcats.length > 0 && isSubOpen) || isTasksOpen) && (
          <Box sx={{ p: 1.1, pt: 0.4, bgcolor: '#f8fafd', borderTop: '1px solid #eef2f6', display: 'flex', flexDirection: 'column', gap: 0.9 }}>
            {subcats.length > 0 && isSubOpen && subcats.map(renderCategoryCard)}
            {agg.directTasks.length > 0 && (
              subcats.length > 0 && !isTasksOpen ? (
                <Button
                  size="small"
                  variant="text"
                  sx={{ alignSelf: 'flex-start', fontSize: 11.5, py: 0.2 }}
                  onClick={() => setOpenCatTasks((prev) => ({ ...prev, [cat.id]: true }))}
                >
                  展开本分类直属任务 ({agg.directTasks.length}) ▼
                </Button>
              ) : (
                agg.directTasks.map(renderTaskMiniCard)
              )
            )}
          </Box>
        )}
      </Paper>
    );
  };

  const rootCategories = categories.filter((c) => !c.parentId);
  const uncatScheduled = scheduled.filter((t) => !t.categoryId);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.2 }}>
      <ToggleButtonGroup
        fullWidth
        size="small"
        exclusive
        value={mode}
        onChange={(_, v) => v && setMode(v)}
        sx={{ bgcolor: '#fff' }}
      >
        <ToggleButton value="roadmap">竖向路线图 (长周期推荐)</ToggleButton>
        <ToggleButton value="axis">横向宽屏甘特轴</ToggleButton>
      </ToggleButtonGroup>

      {mode === 'roadmap' ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.2 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 0.8 }}>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={groupMode}
              onChange={(_, v) => v && setGroupMode(v)}
              sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.25, px: 1.1, fontSize: 11.5 } }}
            >
              <ToggleButton value="category">🗂 按分类优先</ToggleButton>
              <ToggleButton value="phase">{project.type === 'CONTRACT' ? '按合同5阶段' : '按迭代'}</ToggleButton>
            </ToggleButtonGroup>
            <Typography variant="caption" color="text.secondary" className="tnum">
              {boundStart.slice(2)} ~ {boundEnd.slice(2)} · <b style={{ color: '#d93025' }}>红线=今日</b>
            </Typography>
          </Box>

          {/* Show Non-Contract Milestones clearly on mobile too */}
          {project.type === 'NON_CONTRACT' && project.milestones.length > 0 && (
            <Paper sx={{ p: 1.2, border: '1px solid', borderColor: 'divider' }}>
              <Typography variant="caption" fontWeight={700} sx={{ color: '#6b21a8', display: 'block', mb: 0.6 }}>
                ◆ 项目关键里程碑节点 ({project.milestones.length})
              </Typography>
              <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap' }}>
                {project.milestones.map((ms) => (
                  <Chip
                    key={ms.id}
                    size="small"
                    className="tnum"
                    label={`◆ ${ms.name} · ${ms.targetDate.slice(5)}`}
                    color={ms.status === 'COMPLETED' ? 'success' : 'secondary'}
                    variant="outlined"
                    sx={{ fontSize: 11 }}
                  />
                ))}
              </Box>
            </Paper>
          )}

          {groupMode === 'category' ? (
            <>
              {rootCategories.map(renderCategoryCard)}
              {uncatScheduled.length > 0 && (
                <Paper sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                  <Box
                    onClick={() => setOpenCatTasks((prev) => ({ ...prev, uncat: !prev.uncat }))}
                    sx={{ p: 1.3, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                  >
                    <Typography variant="body2" fontWeight={700} color="text.secondary">
                      未分类任务 ({uncatScheduled.length})
                    </Typography>
                    <Typography variant="caption" color="primary.main">
                      {openCatTasks.uncat ? '▲' : '▼'}
                    </Typography>
                  </Box>
                  {openCatTasks.uncat && (
                    <Box sx={{ p: 1.1, bgcolor: '#fafcff', borderTop: '1px solid #eef2f6', display: 'flex', flexDirection: 'column', gap: 0.9 }}>
                      {uncatScheduled.map(renderTaskMiniCard)}
                    </Box>
                  )}
                </Paper>
              )}
              {rootCategories.length === 0 && uncatScheduled.length === 0 && (
                <Paper sx={{ p: 3, textAlign: 'center', border: '1px solid', borderColor: 'divider' }}>
                  <Typography variant="caption" color="text.secondary">
                    当前暂无已排期任务
                  </Typography>
                </Paper>
              )}
            </>
          ) : (
            groups.map((g, idx) => {
              const isOpen = openGroups[g.id] ?? idx === 0;
              const leftPct = Math.max(0, Math.min(96, (diffDays(boundStart, g.start) / totalSpanDays) * 100));
              const widthPct = Math.max(4, Math.min(100 - leftPct, ((diffDays(g.start, g.end) + 1) / totalSpanDays) * 100));
              const avg = g.items.length
                ? Math.round(g.items.reduce((s, t) => s + t.progress, 0) / g.items.length)
                : 0;
              const gEst = +g.items.reduce((s, t) => s + t.estimatedHours, 0).toFixed(1);
              const gAct = +g.items.reduce((s, t) => s + t.actualHours, 0).toFixed(1);

              return (
                <Paper key={g.id} sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                  <Box
                    onClick={() => setOpenGroups((prev) => ({ ...prev, [g.id]: !isOpen }))}
                    sx={{ p: 1.4, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 0.8 }}
                  >
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Typography variant="body2" fontWeight={700}>
                        {g.title}
                      </Typography>
                      <Typography variant="caption" color="primary.main" fontWeight={700} className="tnum">
                        {avg}% {isOpen ? '▲' : '▼'}
                      </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }} className="tnum">
                      <Typography variant="caption" color="text.secondary">
                        {g.start.slice(2)} ~ {g.end.slice(2)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {g.items.length}项 · 估{gEst}h / 实{gAct}h
                      </Typography>
                    </Box>
                    <Box sx={{ height: 8, bgcolor: '#e9eef6', borderRadius: 99, position: 'relative', overflow: 'hidden' }}>
                      <Box
                        sx={{
                          position: 'absolute',
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          top: 0,
                          bottom: 0,
                          bgcolor: '#a8c7fa',
                          borderRadius: 99,
                        }}
                      >
                        <Box sx={{ width: `${avg}%`, height: '100%', bgcolor: 'primary.main', borderRadius: 99 }} />
                      </Box>
                      {todayStr >= boundStart && todayStr <= boundEnd && (
                        <Box sx={{ position: 'absolute', left: `${todayPct}%`, top: 0, bottom: 0, width: '2px', bgcolor: 'error.main' }} />
                      )}
                    </Box>
                  </Box>

                  {isOpen && g.items.length > 0 && (
                    <Box sx={{ p: 1.2, bgcolor: '#fafcff', borderTop: '1px solid #eef2f6', display: 'flex', flexDirection: 'column', gap: 1 }}>
                      {g.items.map(renderTaskMiniCard)}
                    </Box>
                  )}
                </Paper>
              );
            })
          )}
        </Box>
      ) : (
        /* Horizontal Compact Axis Mode */
        (() => {
          const sD = parseD(boundStart);
          const eD = parseD(boundEnd);
          const padS = new Date(sD.getFullYear(), sD.getMonth(), 1);
          const padE = new Date(eD.getFullYear(), eD.getMonth() + 1, 0);
          const origin = fmtD(padS);
          const days = Math.max(14, diffDays(origin, fmtD(padE)) + 1);
          const avail = wideAxis ? 340 : 220;
          const px =
            zoom === 'week' ? 8 : zoom === 'month' ? 2.6 : zoom === 'quarter' ? 1.5 : Math.max(0.95, avail / days);
          const totalW = Math.ceil(days * px);
          const todayX = (diffDays(origin, todayStr) + 0.5) * px;

          const months: Array<{ x: number; w: number; text: string }> = [];
          let cur = new Date(padS);
          while (cur <= padE) {
            const ms = new Date(cur.getFullYear(), cur.getMonth(), 1);
            const me = new Date(cur.getFullYear(), cur.getMonth() + 1, 0);
            months.push({
              x: diffDays(origin, fmtD(ms)) * px,
              w: (diffDays(fmtD(ms), fmtD(me)) + 1) * px,
              text: `${cur.getFullYear() % 100}/${cur.getMonth() + 1}月`,
            });
            cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
          }

          return (
            <Paper sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
              <Box sx={{ p: 1, bgcolor: '#f0f4f9', display: 'flex', justifyContent: 'space-between', gap: 0.5 }}>
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={zoom}
                  onChange={(_, v) => v && setZoom(v)}
                  sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.2, px: 1, fontSize: 11 } }}
                >
                  <ToggleButton value="week">周</ToggleButton>
                  <ToggleButton value="month">月</ToggleButton>
                  <ToggleButton value="quarter">季</ToggleButton>
                  <ToggleButton value="fit">全览</ToggleButton>
                </ToggleButtonGroup>
                <Button size="small" variant="outlined" sx={{ bgcolor: '#fff', fontSize: 11, py: 0.2 }} onClick={() => setWideAxis((w) => !w)}>
                  {wideAxis ? '显示名称列' : '宽屏轴'}
                </Button>
              </Box>

              <Box sx={{ display: 'flex', overflowX: 'auto' }}>
                {!wideAxis && (
                  <Box sx={{ width: 116, flexShrink: 0, borderRight: '1px solid', borderColor: 'divider', position: 'sticky', left: 0, bgcolor: '#fff', zIndex: 3 }}>
                    <Box sx={{ height: 28, px: 1, display: 'flex', alignItems: 'center', fontSize: 11, fontWeight: 700, bgcolor: '#f0f4f9', borderBottom: '1px solid', borderColor: 'divider' }}>
                      任务
                    </Box>
                    {scheduled.map((t) => (
                      <Box key={t.id} onClick={() => onSelectTask(t)} sx={{ height: 34, px: 0.8, display: 'flex', alignItems: 'center', fontSize: 11, borderBottom: '1px solid #f1f4f8' }}>
                        <Typography variant="caption" noWrap>
                          {t.kind === 'BUG' ? '🐞 ' : ''}
                          {t.title}
                        </Typography>
                      </Box>
                    ))}
                  </Box>
                )}

                <Box sx={{ minWidth: totalW, position: 'relative' }}>
                  <Box sx={{ height: 28, position: 'relative', bgcolor: '#f0f4f9', borderBottom: '1px solid', borderColor: 'divider' }}>
                    {months.map((m, i) => (
                      <Box key={i} sx={{ position: 'absolute', left: m.x, width: m.w, top: 0, bottom: 0, borderRight: '1px solid #d7dfe9', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10 }}>
                        {m.text}
                      </Box>
                    ))}
                  </Box>
                  <Box sx={{ position: 'relative' }}>
                    {todayX >= 0 && todayX <= totalW && (
                      <Box sx={{ position: 'absolute', left: todayX, top: 0, bottom: 0, width: '2px', bgcolor: 'error.main', zIndex: 2, pointerEvents: 'none' }} />
                    )}
                    {scheduled.map((t) => {
                      const lx = diffDays(origin, t.startDate!) * px;
                      const bw = Math.max(8, (diffDays(t.startDate!, t.endDate!) + 1) * px);
                      const short = bw < 68;
                      const overdue = t.status !== 'DONE' && t.endDate! < todayStr;
                      return (
                        <Box key={t.id} sx={{ height: 34, borderBottom: '1px solid #f1f4f8', position: 'relative' }}>
                          <Box
                            onClick={() => onSelectTask(t)}
                            sx={{
                              position: 'absolute',
                              left: lx,
                              width: bw,
                              top: 6,
                              height: 22,
                              borderRadius: 1.2,
                              bgcolor: t.status === 'DONE' ? 'success.main' : overdue ? 'error.main' : t.kind === 'BUG' ? '#e37400' : 'primary.main',
                              color: '#fff',
                              px: 0.6,
                              fontSize: 10,
                              display: 'flex',
                              alignItems: 'center',
                              overflow: 'hidden',
                            }}
                          >
                            {!short && `${t.assignee?.displayName || ''}·${t.estimatedHours}h`}
                          </Box>
                          {short && (
                            <Box onClick={() => onSelectTask(t)} sx={{ position: 'absolute', left: lx + bw + 4, top: 8, fontSize: 10.5, whiteSpace: 'nowrap' }}>
                              {t.title} ({t.estimatedHours}h)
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
        })()
      )}
    </Box>
  );
};
