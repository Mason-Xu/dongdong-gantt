import React, { useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  MenuItem,
  Paper,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { apiFetch } from '../../api/client';
import { BUG_STATUS_LABELS, DOMAIN_STYLE, SEVERITY_STYLE, STATUS_LABELS } from '../../theme/m3Theme';
import {
  PhaseStatus,
  ProjectInfo,
  ProjectMilestoneInfo,
  ProjectPhaseInfo,
  TaskInfo,
} from '../../types/models';
import { aggregateCategorySubtree } from '../../utils/categoryTree';
import { localTodayStr } from '../../utils/date';

interface Props {
  project: ProjectInfo | null; // null when viewing cross-project smart views
  tasks: TaskInfo[];
  selectedTaskId?: string | null;
  isHistoryView?: boolean;
  canEditPhases: boolean;
  canCheckTask: (t: TaskInfo) => boolean;
  canDirectCloseBug: (t: TaskInfo) => boolean;
  onSelectTask: (t: TaskInfo) => void;
  onFilterRequirement?: (reqId: string) => void;
  onFilterCategory?: (catId: string) => void;
  onChanged: () => void;
  onNotify: (msg: string) => void;
}

const PHASE_STATUS_LABELS: Record<PhaseStatus, string> = {
  NOT_STARTED: '未开始',
  IN_PROGRESS: '进行中',
  COMPLETED: '已完成',
};

export const TaskListBoard: React.FC<Props> = ({
  project,
  tasks,
  selectedTaskId,
  isHistoryView = false,
  canEditPhases,
  canCheckTask,
  canDirectCloseBug,
  onSelectTask,
  onFilterRequirement,
  onFilterCategory,
  onChanged,
  onNotify,
}) => {
  const [showCompletedHistory, setShowCompletedHistory] = useState(true);
  const [listGroupMode, setListGroupMode] = useState<'default' | 'category'>('default');
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});

  // Phase edit modal
  const [editingPhase, setEditingPhase] = useState<ProjectPhaseInfo | null>(null);
  const [phStart, setPhStart] = useState('');
  const [phEnd, setPhEnd] = useState('');
  const [phStatus, setPhStatus] = useState<PhaseStatus>('IN_PROGRESS');

  // Milestone modal
  const [msDialogOpen, setMsDialogOpen] = useState(false);
  const [editingMs, setEditingMs] = useState<ProjectMilestoneInfo | null>(null);
  const [msName, setMsName] = useState('');
  const [msDate, setMsDate] = useState('');
  const [msStatus, setMsStatus] = useState<PhaseStatus>('NOT_STARTED');

  const todayStr = localTodayStr();

  const handleQuickCheck = async (t: TaskInfo, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canCheckTask(t)) {
      onNotify('权限不足：仅对应领域负责人、项目经理或该任务执行人可勾选');
      return;
    }

    if (t.kind === 'BUG' && t.status === 'PENDING_VERIFY' && !canDirectCloseBug(t)) {
      onNotify('该 Bug 已处于「待回归验证」，请等待提报人、产品/项目经理或领域负责人验证后关闭');
      return;
    }
    if (t.kind === 'BUG' && t.status === 'DONE' && !canDirectCloseBug(t)) {
      onNotify('该 Bug 已验证关闭，仅提报人、产品/项目经理或领域负责人可打回重开');
      return;
    }

    let nextStatus = t.status === 'DONE' ? 'IN_PROGRESS' : 'DONE';
    let successMsg: string | null = null;
    if (t.kind === 'BUG' && nextStatus === 'DONE' && !canDirectCloseBug(t)) {
      nextStatus = 'PENDING_VERIFY';
      successMsg = '已提交至「待回归验证」，待提报人或负责人验证通过后关闭';
    }
    try {
      await apiFetch(`/tasks/${t.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (successMsg) onNotify(successMsg);
      onChanged();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const renderTaskRow = (t: TaskInfo) => {
    const done = t.status === 'DONE';
    const overdue = !done && Boolean(t.endDate && t.endDate < todayStr);
    const dom = DOMAIN_STYLE[t.domain] || DOMAIN_STYLE.GENERAL;
    const overHours = t.actualHours > t.estimatedHours && t.estimatedHours > 0;
    const statusLabel =
      t.kind === 'BUG' ? BUG_STATUS_LABELS[t.status] : STATUS_LABELS[t.status];

    return (
      <Box
        key={t.id}
        onClick={() => onSelectTask(t)}
        sx={{
          px: 2,
          py: 1.1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.2,
          borderBottom: '1px solid #f0f3f8',
          bgcolor: selectedTaskId === t.id ? '#e8f0fe' : 'transparent',
          cursor: 'pointer',
          transition: 'background 0.12s',
          '&:hover': { bgcolor: selectedTaskId === t.id ? '#e8f0fe' : '#f5f9ff' },
          flexWrap: { xs: 'wrap', md: 'nowrap' },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0, flex: 1 }}>
          <Checkbox
            size="small"
            checked={done}
            disabled={!canCheckTask(t)}
            onClick={(e) => handleQuickCheck(t, e)}
            sx={{
              p: 0.4,
              color:
                t.priority === 'HIGH'
                  ? 'error.main'
                  : t.priority === 'MEDIUM'
                    ? 'warning.main'
                    : 'primary.main',
            }}
          />

          {t.kind === 'BUG' && (
            <Chip
              size="small"
              label={`🐞 ${SEVERITY_STYLE[t.severity || 'P2']?.label || 'BUG'}`}
              sx={{
                height: 20,
                fontSize: 11,
                bgcolor: SEVERITY_STYLE[t.severity || 'P2']?.bg,
                color: SEVERITY_STYLE[t.severity || 'P2']?.fg,
                flexShrink: 0,
              }}
            />
          )}

          {t.requirement && (
            <Chip
              size="small"
              label={`📋 ${t.requirement.code}`}
              onClick={(e) => {
                if (onFilterRequirement) {
                  e.stopPropagation();
                  onFilterRequirement(t.requirement!.id);
                }
              }}
              sx={{
                height: 20,
                fontSize: 10.5,
                bgcolor: '#e8def8',
                color: '#1d192b',
                flexShrink: 0,
              }}
            />
          )}

          {t.category && (
            <Chip
              size="small"
              label={`🗂 ${t.category.name}`}
              onClick={(e) => {
                if (onFilterCategory) {
                  e.stopPropagation();
                  onFilterCategory(t.category!.id);
                }
              }}
              sx={{
                height: 20,
                fontSize: 10.5,
                bgcolor: t.category.color ? `${t.category.color}18` : '#eef3fd',
                color: t.category.color || '#0b57d0',
                border: `1px solid ${t.category.color ? `${t.category.color}55` : '#c8daf8'}`,
                flexShrink: 0,
              }}
            />
          )}

          {!project && t.project && (
            <Chip
              size="small"
              label={`📁 ${t.project.name}`}
              variant="outlined"
              sx={{ height: 20, fontSize: 10.5, flexShrink: 0, bgcolor: '#eef6ff', borderColor: '#c2dcff', color: '#0b57d0' }}
            />
          )}

          {!project && !t.project && t.visibility === 'TEAM' && (
            <Chip
              size="small"
              label="🏢 日常事务 · 无项目"
              sx={{
                height: 20,
                fontSize: 10.5,
                flexShrink: 0,
                bgcolor: '#e0f7f4',
                color: '#00695c',
                border: '1px solid #80cbc4',
              }}
            />
          )}

          {!project && !t.project && t.visibility !== 'TEAM' && (
            <Chip
              size="small"
              label="🔒 个人私密"
              sx={{
                height: 20,
                fontSize: 10.5,
                flexShrink: 0,
                bgcolor: '#f1f3f4',
                color: '#5f6368',
              }}
            />
          )}

          <Typography
            variant="body2"
            noWrap
            sx={{
              fontWeight: 500,
              textDecoration: done ? 'line-through' : 'none',
              color: done ? 'text.secondary' : 'text.primary',
            }}
          >
            {t.title}
          </Typography>

          {overdue && (
            <Chip
              size="small"
              label="已逾期"
              sx={{
                height: 20,
                fontSize: 10.5,
                bgcolor: 'error.light',
                color: 'error.main',
                flexShrink: 0,
              }}
            />
          )}
          {t.status === 'PENDING_VERIFY' && (
            <Chip
              size="small"
              label="待回归验证"
              color="warning"
              sx={{ height: 20, fontSize: 10.5, flexShrink: 0 }}
            />
          )}
        </Box>

        <Box
          className="tnum"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: { xs: 1, md: 1.8 },
            pl: { xs: 4, md: 0 },
            flexShrink: 0,
            flexWrap: 'wrap',
          }}
        >
          <Box
            component="span"
            sx={{
              px: 0.9,
              py: 0.2,
              borderRadius: 1.2,
              bgcolor: dom.bg,
              color: dom.fg,
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            {dom.label}
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, minWidth: 72 }}>
            <Avatar sx={{ width: 20, height: 20, fontSize: 10.5 }}>
              {t.assignee?.displayName?.[0] || '?'}
            </Avatar>
            <Typography variant="caption" color="text.secondary">
              {t.assignee?.displayName || '未指派'}
            </Typography>
          </Box>

          <Typography
            variant="caption"
            sx={{
              minWidth: 96,
              color: overdue ? 'error.main' : 'text.secondary',
              fontWeight: overdue ? 700 : 400,
            }}
          >
            {t.startDate ? `${t.startDate.slice(5)} ~ ${t.endDate?.slice(5) || ''}` : '未排期'}
          </Typography>

          <Typography variant="caption" color="text.secondary" sx={{ minWidth: 94 }}>
            估 {t.estimatedHours}h / 实{' '}
            <b style={{ color: overHours ? '#b3261e' : 'inherit' }}>{t.actualHours}h</b>
          </Typography>

          <Box sx={{ width: 76, display: 'flex', alignItems: 'center', gap: 0.6 }}>
            <LinearProgress
              variant="determinate"
              value={t.progress}
              color={done ? 'success' : overdue ? 'error' : 'primary'}
              sx={{ flex: 1, height: 5, borderRadius: 99 }}
            />
            <Typography variant="caption" color="text.secondary" title={statusLabel}>
              {t.progress}%
            </Typography>
          </Box>
        </Box>
      </Box>
    );
  };

  const activeTasks = tasks.filter((t) => t.status !== 'DONE');
  const completedTasks = tasks.filter((t) => t.status === 'DONE');

  const savePhase = async () => {
    if (!project || !editingPhase) return;
    try {
      await apiFetch(`/projects/${project.id}/phases/${editingPhase.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ startDate: phStart, endDate: phEnd, status: phStatus }),
      });
      setEditingPhase(null);
      onChanged();
      onNotify('项目阶段时间节点已更新');
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const saveMilestone = async () => {
    if (!project || !msName.trim() || !msDate) return;
    try {
      if (editingMs) {
        await apiFetch(`/projects/${project.id}/milestones/${editingMs.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: msName.trim(), targetDate: msDate, status: msStatus }),
        });
      } else {
        await apiFetch(`/projects/${project.id}/milestones`, {
          method: 'POST',
          body: JSON.stringify({ name: msName.trim(), targetDate: msDate, status: msStatus }),
        });
      }
      setMsDialogOpen(false);
      onChanged();
      onNotify('项目时间节点已保存');
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const deleteMilestone = async () => {
    if (!project || !editingMs) return;
    if (!window.confirm(`确定删除里程碑节点「${editingMs.name}」吗？`)) return;
    try {
      await apiFetch(`/projects/${project.id}/milestones/${editingMs.id}`, { method: 'DELETE' });
      setMsDialogOpen(false);
      onChanged();
      onNotify('里程碑节点已删除');
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const categories = project?.categories || [];
  const showCategoryTreeMode = Boolean(project && categories.length > 0 && listGroupMode === 'category');

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {/* Group Mode Switch when Project has Categories */}
      {project && categories.length > 0 && (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={listGroupMode}
            onChange={(_, v) => v && setListGroupMode(v)}
            sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.3, px: 1.2, fontSize: 12 } }}
          >
            <ToggleButton value="default">
              {project.type === 'CONTRACT' ? '按合同 5 阶段分组' : '按里程碑与清单'}
            </ToggleButton>
            <ToggleButton value="category">🗂 按父子分类树分组 ({categories.length})</ToggleButton>
          </ToggleButtonGroup>
        </Box>
      )}

      {/* Category Tree Grouped View */}
      {showCategoryTreeMode && project && (
        <>
          {categories.map((cat) => {
            const agg = aggregateCategorySubtree(categories, tasks, cat.id);
            const folded = Boolean(collapsedCats[cat.id]);
            const accent = cat.color || '#1a73e8';
            return (
              <Paper
                key={cat.id}
                sx={{
                  ml: `${(cat.depth - 1) * 18}px`,
                  border: '1px solid',
                  borderColor: cat.depth === 1 ? '#c8daf8' : 'divider',
                  overflow: 'hidden',
                }}
              >
                <Box
                  onClick={() => setCollapsedCats((p) => ({ ...p, [cat.id]: !p[cat.id] }))}
                  sx={{
                    px: 2,
                    py: 1,
                    bgcolor: cat.depth === 1 ? '#eaf1fb' : '#f6f9fe',
                    borderBottom: !folded && agg.directTasks.length > 0 ? '1px solid' : 'none',
                    borderColor: 'divider',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 1,
                    cursor: 'pointer',
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.9 }}>
                    <Typography variant="caption" color="primary.main" fontWeight={700}>
                      {folded ? '▸' : '▾'}
                    </Typography>
                    <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: accent }} />
                    <Typography variant="subtitle2" fontWeight={700}>
                      {cat.depth > 1 ? '└─ ' : ''}
                      {cat.name}
                    </Typography>
                    <Chip size="small" label={`${cat.depth}级`} sx={{ height: 18, fontSize: 10, bgcolor: '#fff' }} />
                  </Box>
                  <Typography variant="caption" color="text.secondary" className="tnum">
                    含子分类共 {agg.subtreeTasks.length} 项 · 进度 {agg.avgProg}% · 估 {agg.est}h / 实 {agg.act}h
                  </Typography>
                </Box>
                {!folded && agg.directTasks.length > 0 && agg.directTasks.map(renderTaskRow)}
              </Paper>
            );
          })}
          {tasks.some((t) => !t.categoryId) && (
            <Paper sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
              <Box sx={{ px: 2, py: 1, bgcolor: '#f0f4f9', borderBottom: '1px solid', borderColor: 'divider' }}>
                <Typography variant="subtitle2" fontWeight={700}>
                  未分类任务 ({tasks.filter((t) => !t.categoryId).length})
                </Typography>
              </Box>
              {tasks.filter((t) => !t.categoryId).map(renderTaskRow)}
            </Paper>
          )}
        </>
      )}

      {/* Smart View (no single project) */}
      {!project && !isHistoryView && (
        <Paper sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
          <Box sx={{ px: 2, py: 1.2, bgcolor: '#f0f4f9', borderBottom: '1px solid', borderColor: 'divider' }}>
            <Typography variant="subtitle2" fontWeight={700}>
              待处理清单 ({activeTasks.length})
            </Typography>
          </Box>
          {activeTasks.length ? (
            activeTasks.map(renderTaskRow)
          ) : (
            <Typography variant="body2" color="text.secondary" sx={{ p: 3, textAlign: 'center' }}>
              当前没有待处理的任务
            </Typography>
          )}
        </Paper>
      )}

      {/* History Smart View empty state */}
      {!project && isHistoryView && completedTasks.length === 0 && (
        <Paper sx={{ p: 4, textAlign: 'center', border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="body2" color="text.secondary">
            当前筛选条件下暂无已完成的历史任务记录
          </Typography>
        </Paper>
      )}

      {/* Contract Project: 5 Standard Phases */}
      {project && !showCategoryTreeMode && project.type === 'CONTRACT' && (
        <>
          {project.phases.map((ph) => {
            const phTasks = tasks.filter((t) => t.phaseId === ph.id);
            const phEst = phTasks.reduce((s, t) => s + t.estimatedHours, 0);
            const phAct = phTasks.reduce((s, t) => s + t.actualHours, 0);
            return (
              <Paper key={ph.id} sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Box
                  sx={{
                    px: 2,
                    py: 1.2,
                    bgcolor: '#f0f4f9',
                    borderBottom: '1px solid',
                    borderColor: 'divider',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 1,
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                    <Avatar sx={{ width: 22, height: 22, fontSize: 11.5, bgcolor: 'primary.main', fontWeight: 700 }}>
                      {ph.stepOrder}
                    </Avatar>
                    <Typography fontWeight={700} variant="subtitle2">
                      {ph.name}
                    </Typography>
                    <Chip
                      size="small"
                      className="tnum"
                      label={`${ph.startDate} ~ ${ph.endDate}`}
                      sx={{ bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}
                    />
                    <Chip
                      size="small"
                      label={PHASE_STATUS_LABELS[ph.status]}
                      color={ph.status === 'COMPLETED' ? 'success' : 'primary'}
                      variant="outlined"
                    />
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }} className="tnum">
                    <Typography variant="caption" color="text.secondary">
                      {phTasks.length} 项 · 估 {+phEst.toFixed(1)}h / 实 {+phAct.toFixed(1)}h
                    </Typography>
                    <Button
                      size="small"
                      variant="outlined"
                      sx={{ bgcolor: '#fff', py: 0.2, fontSize: 12 }}
                      disabled={!canEditPhases}
                      onClick={() => {
                        setEditingPhase(ph);
                        setPhStart(ph.startDate);
                        setPhEnd(ph.endDate);
                        setPhStatus(ph.status);
                      }}
                    >
                      编辑阶段时间
                    </Button>
                  </Box>
                </Box>
                {phTasks.length ? (
                  phTasks.map(renderTaskRow)
                ) : (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', p: 1.5, pl: 2 }}>
                    本阶段暂无符合筛选条件的任务
                  </Typography>
                )}
              </Paper>
            );
          })}
          {tasks.some((t) => !t.phaseId) && (
            <Paper sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
              <Box sx={{ px: 2, py: 1, bgcolor: '#f0f4f9', borderBottom: '1px solid', borderColor: 'divider' }}>
                <Typography variant="subtitle2" fontWeight={700}>
                  未指定阶段的任务
                </Typography>
              </Box>
              {tasks.filter((t) => !t.phaseId).map(renderTaskRow)}
            </Paper>
          )}
        </>
      )}

      {/* Non-Contract Project: Milestones + Task Time Nodes */}
      {project && !showCategoryTreeMode && project.type === 'NON_CONTRACT' && (
        <>
          <Paper sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
            <Box
              sx={{
                px: 2,
                py: 1.2,
                bgcolor: '#f0f4f9',
                borderBottom: '1px solid',
                borderColor: 'divider',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Typography variant="subtitle2" fontWeight={700}>
                ◆ 项目时间节点（里程碑）
              </Typography>
              <Button
                size="small"
                variant="outlined"
                sx={{ bgcolor: '#fff' }}
                disabled={!canEditPhases}
                onClick={() => {
                  setEditingMs(null);
                  setMsName('');
                  setMsDate(project.endDate);
                  setMsStatus('NOT_STARTED');
                  setMsDialogOpen(true);
                }}
              >
                + 新增项目时间节点
              </Button>
            </Box>
            <Box sx={{ p: 1.5, display: 'flex', gap: 1.2, flexWrap: 'wrap' }}>
              {project.milestones.length === 0 && (
                <Typography variant="caption" color="text.secondary">
                  暂未设置项目时间节点
                </Typography>
              )}
              {project.milestones.map((ms) => (
                <Box
                  key={ms.id}
                  onClick={() => {
                    if (!canEditPhases) return;
                    setEditingMs(ms);
                    setMsName(ms.name);
                    setMsDate(ms.targetDate);
                    setMsStatus(ms.status);
                    setMsDialogOpen(true);
                  }}
                  sx={{
                    px: 1.6,
                    py: 1,
                    borderRadius: 2,
                    border: '1px solid',
                    borderColor: 'divider',
                    bgcolor: '#f8fafd',
                    minWidth: 200,
                    cursor: canEditPhases ? 'pointer' : 'default',
                  }}
                >
                  <Typography variant="body2" fontWeight={700} sx={{ color: '#6b21a8' }}>
                    ◆ {ms.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" className="tnum">
                    节点日期：{ms.targetDate} · {PHASE_STATUS_LABELS[ms.status]}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Paper>

          <Paper sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
            <Box sx={{ px: 2, py: 1.2, bgcolor: '#f0f4f9', borderBottom: '1px solid', borderColor: 'divider' }}>
              <Typography variant="subtitle2" fontWeight={700}>
                任务时间节点清单 ({activeTasks.length})
              </Typography>
            </Box>
            {activeTasks.length ? (
              activeTasks.map(renderTaskRow)
            ) : (
              <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
                暂无进行中任务
              </Typography>
            )}
          </Paper>
        </>
      )}

      {/* Collapsible Historical Completed Tasks Archive */}
      {(!project || (!showCategoryTreeMode && project.type === 'NON_CONTRACT')) && completedTasks.length > 0 && (
        <Paper sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
          <Box
            onClick={() => setShowCompletedHistory((s) => !s)}
            sx={{
              px: 2,
              py: 1,
              bgcolor: '#f8fafd',
              cursor: 'pointer',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <Typography variant="caption" fontWeight={700} color="text.secondary">
              {showCompletedHistory ? '▼' : '▸'} 已完成历史任务归档 ({completedTasks.length}) — 历史数据永久保留可查
            </Typography>
          </Box>
          {showCompletedHistory && completedTasks.map(renderTaskRow)}
        </Paper>
      )}

      {/* Phase Edit Dialog */}
      <Dialog open={Boolean(editingPhase)} onClose={() => setEditingPhase(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>编辑阶段时间 · {editingPhase?.name}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
          <TextField
            label="开始日期"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            value={phStart}
            onChange={(e) => setPhStart(e.target.value)}
          />
          <TextField
            label="结束日期"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            value={phEnd}
            onChange={(e) => setPhEnd(e.target.value)}
          />
          <TextField
            select
            label="阶段状态"
            size="small"
            value={phStatus}
            onChange={(e) => setPhStatus(e.target.value as PhaseStatus)}
          >
            <MenuItem value="NOT_STARTED">未开始</MenuItem>
            <MenuItem value="IN_PROGRESS">进行中</MenuItem>
            <MenuItem value="COMPLETED">已完成</MenuItem>
          </TextField>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditingPhase(null)}>取消</Button>
          <Button variant="contained" onClick={savePhase}>
            保存时间节点
          </Button>
        </DialogActions>
      </Dialog>

      {/* Milestone Dialog */}
      <Dialog open={msDialogOpen} onClose={() => setMsDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>{editingMs ? '编辑项目时间节点' : '新增项目时间节点'}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
          <TextField label="节点名称" size="small" value={msName} onChange={(e) => setMsName(e.target.value)} />
          <TextField
            label="目标日期"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            value={msDate}
            onChange={(e) => setMsDate(e.target.value)}
          />
          <TextField
            select
            label="状态"
            size="small"
            value={msStatus}
            onChange={(e) => setMsStatus(e.target.value as PhaseStatus)}
          >
            <MenuItem value="NOT_STARTED">未开始</MenuItem>
            <MenuItem value="IN_PROGRESS">进行中</MenuItem>
            <MenuItem value="COMPLETED">已完成</MenuItem>
          </TextField>
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'space-between', px: 3 }}>
          {editingMs ? (
            <Button color="error" onClick={deleteMilestone}>
              删除节点
            </Button>
          ) : (
            <Box />
          )}
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button onClick={() => setMsDialogOpen(false)}>取消</Button>
            <Button variant="contained" onClick={saveMilestone}>
              保存
            </Button>
          </Box>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
