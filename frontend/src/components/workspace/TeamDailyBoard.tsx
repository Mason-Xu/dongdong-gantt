import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Checkbox,
  Chip,
  LinearProgress,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { apiFetch } from '../../api/client';
import { BUG_STATUS_LABELS, DOMAIN_STYLE, SEVERITY_STYLE, STATUS_LABELS } from '../../theme/m3Theme';
import { TaskInfo, UserInfo } from '../../types/models';
import { localTodayStr } from '../../utils/date';

interface Props {
  tasks: TaskInfo[];
  users: UserInfo[];
  selectedTaskId?: string | null;
  selectedAssigneeId: string;
  canCheckTask: (t: TaskInfo) => boolean;
  canDirectCloseBug: (t: TaskInfo) => boolean;
  onSelectTask: (t: TaskInfo) => void;
  onQuickCreateDaily: (assigneeId?: string) => void;
  onChanged: () => void;
  onNotify: (msg: string) => void;
}

const AVATAR_COLORS = ['#0b57d0', '#0284c7', '#15803d', '#be185d', '#7e22ce', '#b45309', '#0f766e'];

function avatarColor(id: string): string {
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum = (sum * 31 + id.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(sum) % AVATAR_COLORS.length];
}

export const TeamDailyBoard: React.FC<Props> = ({
  tasks,
  users,
  selectedTaskId,
  selectedAssigneeId,
  canCheckTask,
  canDirectCloseBug,
  onSelectTask,
  onQuickCreateDaily,
  onChanged,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'by_member' | 'flat'>('by_member');
  const [showIdleMembers, setShowIdleMembers] = useState(false);

  const todayStr = localTodayStr();

  const stats = useMemo(() => {
    let projCount = 0;
    let dailyCount = 0;
    let alertCount = 0;
    let est = 0;
    let act = 0;
    for (const t of tasks) {
      if (t.projectId) projCount++;
      else dailyCount++;
      const overdue = t.status !== 'DONE' && Boolean(t.endDate && t.endDate < todayStr);
      if (t.status === 'BLOCKED' || overdue) alertCount++;
      est += t.estimatedHours || 0;
      act += t.actualHours || 0;
    }
    return {
      total: tasks.length,
      projCount,
      dailyCount,
      alertCount,
      est: +est.toFixed(1),
      act: +act.toFixed(1),
    };
  }, [tasks, todayStr]);

  const handleQuickCheck = async (t: TaskInfo, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canCheckTask(t)) {
      onNotify('权限不足：仅任务执行人、创建人或项目负责人可勾选');
      return;
    }
    if (t.kind === 'BUG' && t.status === 'PENDING_VERIFY' && !canDirectCloseBug(t)) {
      onNotify('该 Bug 处于「待回归验证」，请等待提报人或负责人验证关闭');
      return;
    }
    if (t.kind === 'BUG' && t.status === 'DONE' && !canDirectCloseBug(t)) {
      onNotify('该 Bug 已验证关闭，仅提报人或负责人可打回重开');
      return;
    }
    let nextStatus = t.status === 'DONE' ? 'IN_PROGRESS' : 'DONE';
    let msg: string | null = null;
    if (t.kind === 'BUG' && nextStatus === 'DONE' && !canDirectCloseBug(t)) {
      nextStatus = 'PENDING_VERIFY';
      msg = '已提交至「待回归验证」';
    }
    try {
      await apiFetch(`/tasks/${t.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (msg) onNotify(msg);
      onChanged();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const renderTaskRow = (t: TaskInfo, showAssignee: boolean) => {
    const done = t.status === 'DONE';
    const overdue = !done && Boolean(t.endDate && t.endDate < todayStr);
    const dom = DOMAIN_STYLE[t.domain] || DOMAIN_STYLE.GENERAL;
    const isTeamDaily = !t.projectId;
    const statusLabel = t.kind === 'BUG' ? BUG_STATUS_LABELS[t.status] : STATUS_LABELS[t.status];

    return (
      <Box
        key={t.id}
        onClick={() => onSelectTask(t)}
        sx={{
          px: 1.8,
          py: 1.1,
          borderBottom: '1px solid #f0f3f8',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 1,
          cursor: 'pointer',
          bgcolor: selectedTaskId === t.id ? '#e8f0fe' : 'transparent',
          transition: 'background 0.12s',
          '&:hover': { bgcolor: selectedTaskId === t.id ? '#e8f0fe' : '#f5f9ff' },
          '&:last-of-type': { borderBottom: 'none' },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.9, minWidth: 0, flex: 1 }}>
          <Checkbox
            size="small"
            checked={done}
            disabled={!canCheckTask(t)}
            onClick={(e) => handleQuickCheck(t, e)}
            sx={{ p: 0.25, mt: 0.1 }}
          />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography
              variant="body2"
              sx={{
                fontWeight: 600,
                fontSize: 13.5,
                textDecoration: done ? 'line-through' : 'none',
                color: done ? 'text.secondary' : 'text.primary',
                wordBreak: 'break-word',
              }}
            >
              {t.title}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, flexWrap: 'wrap', mt: 0.5 }}>
              {isTeamDaily ? (
                <Chip
                  size="small"
                  label="🏢 日常事务 · 不进甘特图"
                  sx={{
                    height: 19,
                    fontSize: 10.5,
                    bgcolor: '#e0f7f4',
                    color: '#00695c',
                    border: '1px solid #80cbc4',
                  }}
                />
              ) : (
                <Chip
                  size="small"
                  label={`📁 ${t.project?.name || '项目任务'}`}
                  sx={{
                    height: 19,
                    fontSize: 10.5,
                    bgcolor: '#eef6ff',
                    color: '#0b57d0',
                    border: '1px solid #c2dcff',
                  }}
                />
              )}

              {t.kind === 'BUG' && (
                <Chip
                  size="small"
                  label={`🐞 ${SEVERITY_STYLE[t.severity || 'P2']?.label || 'Bug'}`}
                  sx={{
                    height: 19,
                    fontSize: 10.5,
                    bgcolor: SEVERITY_STYLE[t.severity || 'P2']?.bg,
                    color: SEVERITY_STYLE[t.severity || 'P2']?.fg,
                  }}
                />
              )}

              <Box
                component="span"
                sx={{
                  px: 0.7,
                  py: 0.1,
                  borderRadius: 1,
                  bgcolor: dom.bg,
                  color: dom.fg,
                  fontSize: 10.5,
                  fontWeight: 700,
                }}
              >
                {dom.label}
              </Box>

              <Chip
                size="small"
                label={statusLabel}
                sx={{
                  height: 19,
                  fontSize: 10.5,
                  bgcolor:
                    t.status === 'DONE'
                      ? '#e6f4ea'
                      : t.status === 'BLOCKED'
                        ? '#f9dedc'
                        : t.status === 'IN_PROGRESS'
                          ? '#dbeafe'
                          : '#f1f5f9',
                  color:
                    t.status === 'DONE'
                      ? '#137333'
                      : t.status === 'BLOCKED'
                        ? '#b3261e'
                        : t.status === 'IN_PROGRESS'
                          ? '#1d4ed8'
                          : '#475569',
                }}
              />

              {overdue && (
                <Chip
                  size="small"
                  label={`逾期 (${t.endDate})`}
                  sx={{ height: 19, fontSize: 10.5, bgcolor: 'error.light', color: 'error.main' }}
                />
              )}

              {showAssignee && (
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11.5 }}>
                  👤 {t.assignee?.displayName || '未指派'}
                </Typography>
              )}
            </Box>
          </Box>
        </Box>

        <Box className="tnum" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.5, flexShrink: 0 }}>
          <Typography variant="caption" fontWeight={600} color="text.secondary" sx={{ fontSize: 11.5 }}>
            {t.actualHours}h / {t.estimatedHours}h
          </Typography>
          <Box sx={{ width: 66, display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <LinearProgress
              variant="determinate"
              value={t.progress}
              sx={{
                flex: 1,
                height: 5,
                borderRadius: 99,
                bgcolor: '#e2e8f0',
                '& .MuiLinearProgress-bar': {
                  bgcolor: done ? '#137333' : isTeamDaily ? '#00897b' : 'primary.main',
                },
              }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: 10.5 }}>
              {t.progress}%
            </Typography>
          </Box>
        </Box>
      </Box>
    );
  };

  // Group tasks by assignee for member board
  const memberGroups = useMemo(() => {
    const map = new Map<string, TaskInfo[]>();
    const unassigned: TaskInfo[] = [];

    for (const t of tasks) {
      if (t.assigneeId) {
        if (!map.has(t.assigneeId)) map.set(t.assigneeId, []);
        map.get(t.assigneeId)!.push(t);
      } else {
        unassigned.push(t);
      }
    }

    const candidateUsers =
      selectedAssigneeId !== 'ALL'
        ? users.filter((u) => u.id === selectedAssigneeId)
        : users.filter((u) => showIdleMembers || (map.get(u.id)?.length ?? 0) > 0);

    // Sort users with active tasks first, then by task count descending
    const sortedUsers = [...candidateUsers].sort((a, b) => {
      const ca = map.get(a.id)?.length ?? 0;
      const cb = map.get(b.id)?.length ?? 0;
      if (cb !== ca) return cb - ca;
      return a.displayName.localeCompare(b.displayName, 'zh-CN');
    });

    const idleCount = users.filter((u) => (map.get(u.id)?.length ?? 0) === 0).length;

    return { sortedUsers, map, unassigned, idleCount };
  }, [tasks, users, selectedAssigneeId, showIdleMembers]);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.8 }}>
      {/* Top KPI Summary & View Switcher */}
      <Box
        className="tnum"
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' },
          gap: 1.2,
        }}
      >
        <Paper sx={{ p: 1.4, border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="caption" color="text.secondary">
            今日团队事项总计
          </Typography>
          <Typography variant="h5" fontWeight={700} sx={{ mt: 0.2 }}>
            {stats.total}{' '}
            <Typography component="span" variant="caption" color="text.secondary">
              项（不含个人私密）
            </Typography>
          </Typography>
        </Paper>

        <Paper sx={{ p: 1.4, border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="caption" color="text.secondary">
            绑定项目任务
          </Typography>
          <Typography variant="h5" fontWeight={700} color="primary.main" sx={{ mt: 0.2 }}>
            {stats.projCount}{' '}
            <Typography component="span" variant="caption" color="text.secondary">
              项 · 同步甘特图
            </Typography>
          </Typography>
        </Paper>

        <Paper sx={{ p: 1.4, border: '1px solid #80cbc4', bgcolor: '#f0fdfa' }}>
          <Typography variant="caption" sx={{ color: '#00695c', fontWeight: 700 }}>
            无项目日常事务
          </Typography>
          <Typography variant="h5" fontWeight={700} sx={{ color: '#00695c', mt: 0.2 }}>
            {stats.dailyCount}{' '}
            <Typography component="span" variant="caption" sx={{ color: '#00695c' }}>
              项 · 不进甘特图
            </Typography>
          </Typography>
        </Paper>

        <Paper sx={{ p: 1.4, border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="caption" color="text.secondary">
            今日实耗 / 预计工时
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 0.2 }}>
            <Typography variant="h5" fontWeight={700}>
              {stats.act}
              <Typography component="span" variant="body2" color="text.secondary">
                /{stats.est}h
              </Typography>
            </Typography>
            {stats.alertCount > 0 && (
              <Chip
                size="small"
                label={`${stats.alertCount} 风险`}
                sx={{ height: 20, fontSize: 11, bgcolor: 'error.light', color: 'error.main' }}
              />
            )}
          </Box>
        </Paper>
      </Box>

      {/* Sub-toolbar */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={viewMode}
            onChange={(_, v) => v && setViewMode(v)}
            sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.35, px: 1.4, fontSize: 12.5 } }}
          >
            <ToggleButton value="by_member">按成员看板</ToggleButton>
            <ToggleButton value="flat">平铺明细</ToggleButton>
          </ToggleButtonGroup>

          {viewMode === 'by_member' && selectedAssigneeId === 'ALL' && memberGroups.idleCount > 0 && (
            <Button
              size="small"
              variant="text"
              sx={{ fontSize: 12 }}
              onClick={() => setShowIdleMembers((v) => !v)}
            >
              {showIdleMembers
                ? `隐藏今日无安排成员 (${memberGroups.idleCount})`
                : `显示今日无安排成员 (+${memberGroups.idleCount})`}
            </Button>
          )}
        </Box>

        <Typography variant="caption" color="text.secondary">
          💡 蓝色 = 项目任务（进甘特图）｜ 青色 = 团队日常事务（不进甘特图，仅作今日协同透明）
        </Typography>
      </Box>

      {/* Main Board Body */}
      {viewMode === 'by_member' ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' },
            gap: 1.6,
          }}
        >
          {memberGroups.sortedUsers.map((member) => {
            const mTasks = memberGroups.map.get(member.id) ?? [];
            const projH = +mTasks
              .filter((t) => Boolean(t.projectId))
              .reduce((s, t) => s + (t.estimatedHours || 0), 0)
              .toFixed(1);
            const dailyH = +mTasks
              .filter((t) => !t.projectId)
              .reduce((s, t) => s + (t.estimatedHours || 0), 0)
              .toFixed(1);
            const sumH = projH + dailyH;
            const denom = Math.max(sumH, 8);
            const projPct = (projH / denom) * 100;
            const dailyPct = (dailyH / denom) * 100;

            return (
              <Paper
                key={member.id}
                sx={{
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 3,
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <Box
                  sx={{
                    px: 1.8,
                    py: 1.2,
                    bgcolor: '#f0f4f9',
                    borderBottom: '1px solid',
                    borderColor: 'divider',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                    flexWrap: 'wrap',
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Avatar
                      sx={{
                        width: 30,
                        height: 30,
                        fontSize: 13,
                        fontWeight: 700,
                        bgcolor: avatarColor(member.id),
                      }}
                    >
                      {member.displayName[0]}
                    </Avatar>
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700} lineHeight={1.2}>
                        {member.displayName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
                        @{member.username} · {mTasks.length} 项
                      </Typography>
                    </Box>
                  </Box>

                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                    <Tooltip title="蓝条 = 项目预计工时，青条 = 日常事务预计工时">
                      <Chip
                        size="small"
                        className="tnum"
                        label={`项目 ${projH}h · 日常 ${dailyH}h`}
                        sx={{ height: 22, fontSize: 11, bgcolor: '#fff', border: '1px solid #d3dbe5' }}
                      />
                    </Tooltip>
                    <Button
                      size="small"
                      variant="outlined"
                      sx={{
                        minWidth: 0,
                        px: 1,
                        py: 0.2,
                        fontSize: 11.5,
                        bgcolor: '#fff',
                        borderColor: '#80cbc4',
                        color: '#00695c',
                      }}
                      onClick={() => onQuickCreateDaily(member.id)}
                    >
                      + 日常
                    </Button>
                  </Box>
                </Box>

                {/* Split Project vs Daily Hours Bar */}
                <Box sx={{ display: 'flex', height: 4, bgcolor: '#e2e8f0' }}>
                  <Box sx={{ width: `${projPct}%`, bgcolor: 'primary.main', transition: 'width 0.2s' }} />
                  <Box sx={{ width: `${dailyPct}%`, bgcolor: '#00897b', transition: 'width 0.2s' }} />
                </Box>

                {mTasks.length === 0 ? (
                  <Typography variant="caption" color="text.secondary" sx={{ p: 2.5, textAlign: 'center' }}>
                    今日暂无匹配的项目任务或日常事务
                  </Typography>
                ) : (
                  <Box>{mTasks.map((t) => renderTaskRow(t, false))}</Box>
                )}
              </Paper>
            );
          })}

          {memberGroups.unassigned.length > 0 && selectedAssigneeId === 'ALL' && (
            <Paper
              sx={{
                border: '1px dashed',
                borderColor: 'divider',
                borderRadius: 3,
                overflow: 'hidden',
              }}
            >
              <Box sx={{ px: 1.8, py: 1.2, bgcolor: '#f8fafd', borderBottom: '1px solid', borderColor: 'divider' }}>
                <Typography variant="subtitle2" fontWeight={700} color="text.secondary">
                  待指派事项 ({memberGroups.unassigned.length})
                </Typography>
              </Box>
              <Box>{memberGroups.unassigned.map((t) => renderTaskRow(t, false))}</Box>
            </Paper>
          )}

          {memberGroups.sortedUsers.length === 0 && memberGroups.unassigned.length === 0 && (
            <Paper sx={{ p: 4, textAlign: 'center', border: '1px solid', borderColor: 'divider', gridColumn: '1 / -1' }}>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.2 }}>
                今日暂无匹配的团队任务或日常事务
              </Typography>
              <Button
                size="small"
                variant="contained"
                sx={{ bgcolor: '#00695c', '&:hover': { bgcolor: '#004d40' } }}
                onClick={() => onQuickCreateDaily()}
              >
                + 记一条团队日常事务
              </Button>
            </Paper>
          )}
        </Box>
      ) : (
        <Paper sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
          <Box sx={{ px: 2, py: 1, bgcolor: '#f0f4f9', borderBottom: '1px solid', borderColor: 'divider' }}>
            <Typography variant="subtitle2" fontWeight={700}>
              今日团队事项平铺明细 ({tasks.length})
            </Typography>
          </Box>
          {tasks.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ p: 4, textAlign: 'center' }}>
              暂无匹配记录
            </Typography>
          ) : (
            tasks.map((t) => renderTaskRow(t, true))
          )}
        </Paper>
      )}
    </Box>
  );
};
