import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  IconButton,
  MenuItem,
  Slider,
  Tab,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { apiFetch, uploadAttachment } from '../../api/client';
import { computeProjectPermissions } from '../../hooks/useProjectPermissions';
import { AuthorizedFileLink, AuthorizedImage } from '../common/AuthorizedAttachment';
import {
  BUG_STATUS_LABELS,
  DOMAIN_STYLE,
  SEVERITY_STYLE,
  STATUS_LABELS,
} from '../../theme/m3Theme';
import {
  AttachmentInfo,
  BugSeverity,
  DependencyType,
  ProjectInfo,
  RequirementInfo,
  TaskAuditLogInfo,
  TaskCommentInfo,
  TaskDomain,
  TaskInfo,
  TaskPriority,
  TaskStatus,
  UserInfo,
} from '../../types/models';
import { formatIndentedCategoryLabel } from '../../utils/categoryTree';
import { fmtLocalDateTime } from '../../utils/date';

interface Props {
  task: TaskInfo | null;
  project: ProjectInfo | null;
  projects?: ProjectInfo[];
  currentUser?: UserInfo | null;
  allProjectTasks: TaskInfo[];
  requirements: RequirementInfo[];
  users: UserInfo[];
  creatableDomains: TaskDomain[];
  canFullEdit: boolean;
  canTriageBug: boolean;
  canExecEdit: boolean;
  canVerifyBug: boolean;
  canDelete: boolean;
  onClose: () => void;
  onUpdated: (updatedTask?: TaskInfo) => void;
  onNotify: (msg: string) => void;
}

const DEP_TYPE_LABELS: Record<DependencyType, string> = {
  FS: '串行 (FS 完成后开始)',
  SS: '同步并行 (SS 同步开始)',
  FF: '联调汇合 (FF 同步收尾)',
  SF: 'SF',
};

export const TaskDetailDrawer: React.FC<Props> = ({
  task,
  project,
  projects = [],
  currentUser = null,
  allProjectTasks,
  requirements,
  users,
  creatableDomains,
  canFullEdit,
  canTriageBug,
  canExecEdit,
  canVerifyBug,
  canDelete,
  onClose,
  onUpdated,
  onNotify,
}) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const [tab, setTab] = useState<'comments' | 'logs'>('comments');
  const [comments, setComments] = useState<TaskCommentInfo[]>([]);
  const [logs, setLogs] = useState<TaskAuditLogInfo[]>([]);

  const [progressDraft, setProgressDraft] = useState<number>(0);
  const [startDraft, setStartDraft] = useState<string>('');
  const [endDraft, setEndDraft] = useState<string>('');

  const [newSubtask, setNewSubtask] = useState('');
  const [depPredId, setDepPredId] = useState('');
  const [depType, setDepType] = useState<DependencyType>('FS');

  const [commentText, setCommentText] = useState('');
  const [pendingFiles, setPendingFiles] = useState<AttachmentInfo[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [bindProjId, setBindProjId] = useState('');

  const loadExtras = async (taskId: string) => {
    const [c, l] = await Promise.all([
      apiFetch<TaskCommentInfo[]>(`/tasks/${taskId}/comments`),
      apiFetch<TaskAuditLogInfo[]>(`/tasks/${taskId}/audit-logs`),
    ]);
    setComments(c);
    setLogs(l);
  };

  // Reset unsent drafts ONLY when switching to a different task (never on field save / updatedAt change!)
  useEffect(() => {
    setPendingFiles([]);
    setCommentText('');
    setNewSubtask('');
    setDepPredId('');
    setSaveState('idle');
    setBindProjId('');
    setConfirmDeleteOpen(false);
  }, [task?.id]);

  // Sync controlled drafts & reload comments/logs when task updates
  useEffect(() => {
    if (!task) return;
    setProgressDraft(task.progress);
    setStartDraft(task.startDate || '');
    setEndDraft(task.endDate || '');
    let cancelled = false;
    Promise.all([
      apiFetch<TaskCommentInfo[]>(`/tasks/${task.id}/comments`),
      apiFetch<TaskAuditLogInfo[]>(`/tasks/${task.id}/audit-logs`),
    ])
      .then(([c, l]) => {
        if (!cancelled) {
          setComments(c);
          setLogs(l);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [task?.id, task?.updatedAt]);

  if (!task) return null;

  const canEditInfo = canFullEdit || canTriageBug;
  const isClosedBugLockedForExec =
    task.kind === 'BUG' && task.status === 'DONE' && !canVerifyBug;
  const isPendingVerifyLockedForExec =
    task.kind === 'BUG' && task.status === 'PENDING_VERIFY' && !canVerifyBug;

  const patchTask = async (patch: Record<string, unknown>, successToast?: string) => {
    setSaveState('saving');
    try {
      const updated = await apiFetch<TaskInfo>(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      onUpdated(updated);
      await loadExtras(task.id);
      setSaveState('saved');
      if (successToast) onNotify(successToast);
    } catch (e: any) {
      setSaveState('idle');
      setProgressDraft(task.progress);
      setStartDraft(task.startDate || '');
      setEndDraft(task.endDate || '');
      onNotify(e.message);
    }
  };

  const handleDeleteTask = async () => {
    setConfirmDeleteOpen(false);
    try {
      await apiFetch(`/tasks/${task.id}`, { method: 'DELETE' });
      onNotify('记录已软删除归档');
      onClose();
      onUpdated();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const bindableProjects = !task.projectId
    ? projects.filter((p) => {
        if (p.status === 'ARCHIVED') return false;
        return computeProjectPermissions(p, currentUser).creatableDomains.length > 0;
      })
    : [];

  const handleBindToProject = async () => {
    if (!bindProjId) {
      onNotify('请先选择要转入的目标项目');
      return;
    }
    const targetProj = projects.find((p) => p.id === bindProjId);
    if (!targetProj) return;
    const targetPerms = computeProjectPermissions(targetProj, currentUser);
    const nextDomain = targetPerms.creatableDomains.includes(task.domain)
      ? task.domain
      : targetPerms.creatableDomains[0];
    if (!nextDomain) {
      onNotify('无权将任务转入目标项目');
      return;
    }
    await patchTask(
      { projectId: bindProjId, domain: nextDomain },
      `已转入项目「${targetProj.name}」并同步甘特图`,
    );
    setBindProjId('');
  };

  const handleAddSubtask = async () => {
    if (!newSubtask.trim()) return;
    try {
      await apiFetch(`/tasks/${task.id}/subtasks`, {
        method: 'POST',
        body: JSON.stringify({ title: newSubtask.trim() }),
      });
      setNewSubtask('');
      onUpdated();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const handleToggleSubtask = async (subId: string, isDone: boolean) => {
    try {
      await apiFetch(`/subtasks/${subId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isDone }),
      });
      onUpdated();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const handleDeleteSubtask = async (subId: string) => {
    try {
      await apiFetch(`/subtasks/${subId}`, { method: 'DELETE' });
      onUpdated();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const handleAddDep = async () => {
    if (!depPredId) return;
    if (task.predecessors.some((d) => d.predecessorId === depPredId)) {
      onNotify('该前置任务依赖已存在');
      return;
    }
    const next = [
      ...task.predecessors.map((d) => ({ predecessorId: d.predecessorId, type: d.type, lagDays: d.lagDays })),
      { predecessorId: depPredId, type: depType, lagDays: 0 },
    ];
    try {
      await apiFetch(`/tasks/${task.id}/dependencies`, {
        method: 'PUT',
        body: JSON.stringify({ predecessors: next }),
      });
      setDepPredId('');
      onUpdated();
      await loadExtras(task.id);
      onNotify('已添加上下游依赖连线');
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const handleRemoveDep = async (predId: string) => {
    const next = task.predecessors
      .filter((d) => d.predecessorId !== predId)
      .map((d) => ({ predecessorId: d.predecessorId, type: d.type, lagDays: d.lagDays }));
    try {
      await apiFetch(`/tasks/${task.id}/dependencies`, {
        method: 'PUT',
        body: JSON.stringify({ predecessors: next }),
      });
      onUpdated();
      await loadExtras(task.id);
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const handleUploadFiles = async (files: File[]) => {
    if (!files.length) return;
    setUploading(true);
    try {
      const res: AttachmentInfo[] = [];
      for (const f of files) {
        res.push(await uploadAttachment(f));
      }
      setPendingFiles((prev) => [...prev, ...res]);
      onNotify(`已粘贴/附加 ${res.length} 个文件`);
    } catch (e: any) {
      onNotify(e.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSendComment = async () => {
    if (sendingComment) return;
    if (!commentText.trim() && pendingFiles.length === 0) return;
    setSendingComment(true);
    try {
      await apiFetch(`/tasks/${task.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          content: commentText.trim(),
          attachmentIds: pendingFiles.map((f) => f.id),
        }),
      });
      setCommentText('');
      setPendingFiles([]);
      await loadExtras(task.id);
    } catch (e: any) {
      onNotify(e.message);
    } finally {
      setSendingComment(false);
    }
  };

  const dom = DOMAIN_STYLE[task.domain] || DOMAIN_STYLE.GENERAL;
  const variance = +(task.actualHours - task.estimatedHours).toFixed(1);
  const statusMap = task.kind === 'BUG' ? BUG_STATUS_LABELS : STATUS_LABELS;
  const baseStatusKeys =
    task.kind === 'BUG' && !canVerifyBug
      ? ['TODO', 'IN_PROGRESS', 'PENDING_VERIFY', 'BLOCKED']
      : Object.keys(statusMap);
  const availableStatusKeys = baseStatusKeys.includes(task.status)
    ? baseStatusKeys
    : [...baseStatusKeys, task.status];

  const allowedDomainOptions: TaskDomain[] = Array.from(
    new Set([task.domain, ...creatableDomains]),
  );

  const existingPredSet = new Set(task.predecessors.map((d) => d.predecessorId));
  const sameProjectDepCandidates = allProjectTasks.filter(
    (x) =>
      x.id !== task.id &&
      x.kind === 'TASK' &&
      x.projectId === task.projectId &&
      !existingPredSet.has(x.id),
  );

  const content = (
    <Box sx={{ width: isMobile ? '100%' : 420, display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header */}
      <Box
        sx={{
          px: 2,
          py: 1.4,
          borderBottom: '1px solid',
          borderColor: 'divider',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7, flexWrap: 'wrap' }}>
          {!task.projectId ? (
            task.visibility === 'TEAM' ? (
              <Chip
                size="small"
                label="🏢 团队日常 · 不进甘特图"
                sx={{ bgcolor: '#e0f7f4', color: '#00695c', border: '1px solid #80cbc4', height: 22, fontSize: 11 }}
              />
            ) : (
              <Chip
                size="small"
                label="🔒 个人私密待办"
                sx={{ bgcolor: '#f1f3f4', color: '#5f6368', height: 22, fontSize: 11 }}
              />
            )
          ) : null}
          {task.kind === 'BUG' && (
            <Chip
              size="small"
              label={`🐞 ${SEVERITY_STYLE[task.severity || 'P2']?.label}`}
              sx={{
                bgcolor: SEVERITY_STYLE[task.severity || 'P2']?.bg,
                color: SEVERITY_STYLE[task.severity || 'P2']?.fg,
              }}
            />
          )}
          <Chip size="small" label={dom.label} sx={{ bgcolor: dom.bg, color: dom.fg }} />
          {task.reopenCount > 0 && (
            <Chip size="small" color="error" variant="outlined" label={`重开 ${task.reopenCount} 次`} />
          )}
          {saveState === 'saving' && (
            <Typography variant="caption" color="primary.main" fontWeight={600}>
              保存中...
            </Typography>
          )}
          {saveState === 'saved' && (
            <Typography variant="caption" color="success.main" fontWeight={600}>
              已自动保存 ✓
            </Typography>
          )}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          {canDelete && (
            <Button
              size="small"
              color="error"
              sx={{ fontSize: 11.5, minWidth: 0 }}
              onClick={() => setConfirmDeleteOpen(true)}
            >
              删除
            </Button>
          )}
          <IconButton size="small" onClick={onClose}>
            ✕
          </IconButton>
        </Box>
      </Box>

      {/* Body */}
      <Box sx={{ p: 2, overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 1.8 }}>
        <Alert
          severity={canFullEdit ? 'success' : canTriageBug || canExecEdit ? 'warning' : 'info'}
          sx={{ py: 0.2, fontSize: 12 }}
        >
          {project?.status === 'ARCHIVED'
            ? '历史归档只读保护中（项目经理可解封后编辑）'
            : !task.projectId && task.visibility === 'TEAM' && !canFullEdit
              ? '团队日常透明只读模式（仅创建人、执行人或管理员可编辑，所有成员可发表评论/批注）'
              : canFullEdit
                ? '完整编辑权限（可调整排期、估时、指派、依赖与进度）'
                : canTriageBug
                  ? 'Bug 提报/回归验证权限（可编辑缺陷描述、指派、严重级别及验证关闭/打回）'
                  : canExecEdit
                    ? '执行人权限（可更新状态、进度、实际耗时与子任务勾选）'
                    : `只读查看模式（需项目经理或${dom.label}负责人权限）`}
        </Alert>

        {/* Quick Bug Verification / Reopen Action Strip */}
        {task.kind === 'BUG' && project?.status !== 'ARCHIVED' && (
          <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap' }}>
            {(task.status === 'TODO' || task.status === 'IN_PROGRESS') && canExecEdit && (
              <Button
                size="small"
                variant="outlined"
                color="warning"
                onClick={() => patchTask({ status: 'PENDING_VERIFY' })}
              >
                已修好 · 提请回归验证
              </Button>
            )}
            {task.status === 'PENDING_VERIFY' && canVerifyBug && (
              <>
                <Button
                  size="small"
                  variant="contained"
                  color="success"
                  onClick={() => patchTask({ status: 'DONE' })}
                >
                  ✓ 验证通过关闭
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  onClick={() => patchTask({ status: 'IN_PROGRESS' })}
                >
                  ↺ 打回重开
                </Button>
              </>
            )}
            {task.status === 'DONE' && canVerifyBug && (
              <Button
                size="small"
                variant="outlined"
                color="error"
                onClick={() => patchTask({ status: 'IN_PROGRESS' })}
              >
                ↺ 重新打开该 Bug
              </Button>
            )}
          </Box>
        )}

        {!task.projectId && canFullEdit && (
          <Box
            sx={{
              p: 1.3,
              borderRadius: 2.2,
              bgcolor: '#f8fafd',
              border: '1px dashed',
              borderColor: 'divider',
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}
          >
            <Typography variant="caption" fontWeight={700} color="text.secondary">
              归属与可见性调整（无项目任务不进入任何项目甘特图）
            </Typography>
            <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap' }}>
              {task.visibility === 'TEAM' ? (
                (task.creatorId === currentUser?.id || currentUser?.isSystemAdmin) && (
                  <Button
                    size="small"
                    variant="outlined"
                    sx={{ fontSize: 11.5, bgcolor: '#fff' }}
                    onClick={() => patchTask({ visibility: 'PRIVATE' }, '已转为个人私密待办')}
                  >
                    🔒 转为个人私密待办
                  </Button>
                )
              ) : (
                <Button
                  size="small"
                  variant="outlined"
                  sx={{ fontSize: 11.5, bgcolor: '#fff', borderColor: '#80cbc4', color: '#00695c' }}
                  onClick={() => patchTask({ visibility: 'TEAM' }, '已公开为团队日常事务，领导现在可见')}
                >
                  🏢 公开为团队日常事务（领导可见）
                </Button>
              )}
            </Box>
            {bindableProjects.length > 0 && (
              <Box sx={{ display: 'flex', gap: 0.8, alignItems: 'center' }}>
                <TextField
                  select
                  size="small"
                  label="转入项目（纳入甘特图）"
                  value={bindProjId}
                  onChange={(e) => setBindProjId(e.target.value)}
                  sx={{ flex: 1, bgcolor: '#fff', '& .MuiSelect-select': { py: 0.6, fontSize: 12 } }}
                >
                  <MenuItem value="">暂不转入项目</MenuItem>
                  {bindableProjects.map((p) => (
                    <MenuItem key={p.id} value={p.id}>
                      {p.name}
                    </MenuItem>
                  ))}
                </TextField>
                <Button
                  size="small"
                  variant="contained"
                  disabled={!bindProjId}
                  onClick={handleBindToProject}
                  sx={{ flexShrink: 0, fontSize: 12 }}
                >
                  转入
                </Button>
              </Box>
            )}
          </Box>
        )}

        <TextField
          label="标题"
          size="small"
          fullWidth
          disabled={!canEditInfo}
          defaultValue={task.title}
          key={`title-${task.id}-${task.title}`}
          onBlur={(e) => {
            if (e.target.value.trim() && e.target.value.trim() !== task.title) {
              patchTask({ title: e.target.value.trim() });
            }
          }}
        />

        {project && (
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.2 }}>
            <TextField
              select
              label="任务父子分类"
              size="small"
              disabled={!canEditInfo}
              value={task.categoryId || ''}
              onChange={(e) => patchTask({ categoryId: e.target.value || null })}
              sx={{ gridColumn: '1 / -1' }}
            >
              <MenuItem value="">未分类</MenuItem>
              {(project.categories || []).map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {formatIndentedCategoryLabel(c)}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              label="所属迭代"
              size="small"
              disabled={!canEditInfo}
              value={task.iterationId || ''}
              onChange={(e) => patchTask({ iterationId: e.target.value || null })}
            >
              <MenuItem value="">未分配迭代</MenuItem>
              {project.iterations.map((it) => (
                <MenuItem key={it.id} value={it.id}>
                  {it.name}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              label="关联业务需求"
              size="small"
              disabled={!canEditInfo}
              value={task.requirementId || ''}
              onChange={(e) => patchTask({ requirementId: e.target.value || null })}
            >
              <MenuItem value="">无关联需求</MenuItem>
              {requirements.map((r) => (
                <MenuItem key={r.id} value={r.id}>
                  [{r.code}] {r.title}
                </MenuItem>
              ))}
            </TextField>
          </Box>
        )}

        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.2 }}>
          <TextField
            select
            label="当前状态"
            size="small"
            disabled={!canExecEdit || isClosedBugLockedForExec || isPendingVerifyLockedForExec}
            value={task.status}
            onChange={(e) => patchTask({ status: e.target.value as TaskStatus })}
          >
            {availableStatusKeys.map((k) => (
              <MenuItem key={k} value={k}>
                {statusMap[k]}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            select
            label="执行人"
            size="small"
            disabled={!canEditInfo || (!task.projectId && task.visibility !== 'TEAM')}
            value={task.assigneeId || ''}
            onChange={(e) => patchTask({ assigneeId: e.target.value || null })}
          >
            <MenuItem value="">未指派</MenuItem>
            {users.map((u) => (
              <MenuItem key={u.id} value={u.id}>
                {u.displayName}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            select
            label="优先级"
            size="small"
            disabled={!canEditInfo}
            value={task.priority}
            onChange={(e) => patchTask({ priority: e.target.value as TaskPriority })}
          >
            <MenuItem value="HIGH">高优先级</MenuItem>
            <MenuItem value="MEDIUM">中优先级</MenuItem>
            <MenuItem value="LOW">低优先级</MenuItem>
            <MenuItem value="NONE">无</MenuItem>
          </TextField>

          {task.kind === 'BUG' ? (
            <TextField
              select
              label="严重级别"
              size="small"
              disabled={!canEditInfo}
              value={task.severity || 'P2'}
              onChange={(e) => patchTask({ severity: e.target.value as BugSeverity })}
            >
              <MenuItem value="P0">P0 致命</MenuItem>
              <MenuItem value="P1">P1 严重</MenuItem>
              <MenuItem value="P2">P2 一般</MenuItem>
              <MenuItem value="P3">P3 建议</MenuItem>
            </TextField>
          ) : (
            <Box />
          )}

          <TextField
            label="计划开始"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            disabled={!canFullEdit}
            value={startDraft}
            onChange={(e) => setStartDraft(e.target.value)}
            onBlur={() => {
              if (startDraft !== (task.startDate || '')) {
                patchTask({ startDate: startDraft || null });
              }
            }}
          />
          <TextField
            label="计划截止"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            disabled={!canFullEdit}
            value={endDraft}
            onChange={(e) => setEndDraft(e.target.value)}
            onBlur={() => {
              if (endDraft !== (task.endDate || '')) {
                patchTask({ endDate: endDraft || null });
              }
            }}
          />
        </Box>

        {project && (
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.2 }}>
            <TextField
              select
              label="职能领域"
              size="small"
              disabled={!canFullEdit}
              value={task.domain}
              onChange={(e) => patchTask({ domain: e.target.value as TaskDomain })}
            >
              {allowedDomainOptions.map((k) => (
                <MenuItem key={k} value={k}>
                  {DOMAIN_STYLE[k]?.label || k}
                </MenuItem>
              ))}
            </TextField>

            {project.type === 'CONTRACT' ? (
              <TextField
                select
                label="所属阶段"
                size="small"
                disabled={!canFullEdit}
                value={task.phaseId || ''}
                onChange={(e) => patchTask({ phaseId: e.target.value || null })}
              >
                <MenuItem value="">未分配阶段</MenuItem>
                {project.phases.map((ph) => (
                  <MenuItem key={ph.id} value={ph.id}>
                    {ph.stepOrder}. {ph.name}
                  </MenuItem>
                ))}
              </TextField>
            ) : (
              <TextField
                select
                label="关联项目节点"
                size="small"
                disabled={!canFullEdit}
                value={task.milestoneId || ''}
                onChange={(e) => patchTask({ milestoneId: e.target.value || null })}
              >
                <MenuItem value="">无</MenuItem>
                {project.milestones.map((ms) => (
                  <MenuItem key={ms.id} value={ms.id}>
                    {ms.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Box>
        )}

        {/* Hours & Progress Card */}
        <Box
          className="tnum"
          sx={{
            p: 1.5,
            borderRadius: 2.5,
            bgcolor: '#f0f4f9',
            border: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
            <Typography variant="caption" fontWeight={700}>
              任务估时与进度
            </Typography>
            <Typography
              variant="caption"
              fontWeight={700}
              sx={{ color: variance > 0 ? 'error.main' : 'success.main' }}
            >
              工时偏差：{variance >= 0 ? '+' : ''}
              {variance}h
            </Typography>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.2, mb: 1 }}>
            <TextField
              label="预计工时 (h)"
              type="number"
              size="small"
              disabled={!canFullEdit}
              defaultValue={task.estimatedHours}
              key={`est-${task.id}-${task.estimatedHours}`}
              sx={{ bgcolor: '#fff' }}
              onBlur={(e) => {
                const nextVal = Math.max(0, Number(e.target.value) || 0);
                if (nextVal !== task.estimatedHours) {
                  patchTask({ estimatedHours: nextVal });
                }
              }}
            />
            <TextField
              label="实际耗时 (h)"
              type="number"
              size="small"
              disabled={!canExecEdit}
              defaultValue={task.actualHours}
              key={`act-${task.id}-${task.actualHours}`}
              sx={{ bgcolor: '#fff' }}
              onBlur={(e) => {
                const nextVal = Math.max(0, Number(e.target.value) || 0);
                if (nextVal !== task.actualHours) {
                  patchTask({ actualHours: nextVal });
                }
              }}
            />
          </Box>
          <Box sx={{ px: 0.5 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography variant="caption" color="text.secondary">
                完成进度
              </Typography>
              <Typography variant="caption" fontWeight={700}>
                {progressDraft}%
              </Typography>
            </Box>
            <Slider
              size="small"
              step={5}
              min={0}
              max={100}
              disabled={!canExecEdit}
              value={progressDraft}
              onChange={(_, v) => setProgressDraft(v as number)}
              onChangeCommitted={(_, v) => {
                if ((v as number) !== task.progress) {
                  patchTask({ progress: v as number });
                }
              }}
            />
          </Box>
        </Box>

        {/* Description & Initial Bug Attachments */}
        <TextField
          label="说明 / 复现步骤"
          size="small"
          multiline
          minRows={2}
          disabled={!canEditInfo}
          defaultValue={task.description || ''}
          key={`desc-${task.id}-${task.description || ''}`}
          onBlur={(e) => {
            if (e.target.value !== (task.description || '')) {
              patchTask({ description: e.target.value });
            }
          }}
        />
        {task.attachments && task.attachments.length > 0 && (
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {task.attachments.map((att) =>
              att.isImage ? (
                <AuthorizedImage
                  key={att.id}
                  path={att.url}
                  alt={att.originalName}
                  onOpen={setLightboxUrl}
                  sx={{ width: 92, height: 64, objectFit: 'cover', borderRadius: 1.5, border: '1px solid #d3dbe5', cursor: 'zoom-in' }}
                />
              ) : (
                <AuthorizedFileLink key={att.id} path={att.url} variant="caption">
                  📎 {att.originalName}
                </AuthorizedFileLink>
              ),
            )}
          </Box>
        )}

        {/* Subtasks */}
        <Box>
          <Typography variant="caption" fontWeight={700} color="text.secondary">
            子任务步骤 ({task.subtasks.filter((s) => s.isDone).length}/{task.subtasks.length})
          </Typography>
          {task.subtasks.map((st) => (
            <Box key={st.id} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, py: 0.3 }}>
              <Checkbox
                size="small"
                checked={st.isDone}
                disabled={!canExecEdit}
                onChange={(e) => handleToggleSubtask(st.id, e.target.checked)}
                sx={{ p: 0.3 }}
              />
              <Typography
                variant="body2"
                sx={{
                  flex: 1,
                  fontSize: 13,
                  textDecoration: st.isDone ? 'line-through' : 'none',
                  color: st.isDone ? 'text.secondary' : 'text.primary',
                }}
              >
                {st.title}
              </Typography>
              {canFullEdit && (
                <IconButton size="small" sx={{ fontSize: 11 }} onClick={() => handleDeleteSubtask(st.id)}>
                  ✕
                </IconButton>
              )}
            </Box>
          ))}
          {canEditInfo && (
            <Box sx={{ display: 'flex', gap: 0.8, mt: 0.5 }}>
              <TextField
                size="small"
                placeholder="新增子任务..."
                fullWidth
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddSubtask()}
                sx={{ '& .MuiInputBase-input': { py: 0.5, fontSize: 12.5 } }}
              />
              <Button size="small" variant="outlined" onClick={handleAddSubtask}>
                添加
              </Button>
            </Box>
          )}
        </Box>

        {/* Typed Gantt Dependencies (FS / SS / FF) */}
        {project && task.kind === 'TASK' && (
          <Box>
            <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'block', mb: 0.6 }}>
              上下游依赖与并行联调关系
            </Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6, mb: 0.8 }}>
              {task.predecessors.map((d) => (
                <Chip
                  key={d.id}
                  size="small"
                  label={`[${d.type}] ${d.predecessor?.title || d.predecessorId}`}
                  onDelete={canFullEdit ? () => handleRemoveDep(d.predecessorId) : undefined}
                  sx={{ justifyContent: 'space-between' }}
                />
              ))}
              {task.predecessors.length === 0 && (
                <Typography variant="caption" color="text.secondary">
                  无前置依赖
                </Typography>
              )}
            </Box>
            {canFullEdit && (
              <Box sx={{ display: 'flex', gap: 0.6 }}>
                <TextField
                  select
                  size="small"
                  label="前置任务"
                  sx={{ flex: 1 }}
                  value={depPredId}
                  onChange={(e) => setDepPredId(e.target.value)}
                >
                  {sameProjectDepCandidates.map((x) => (
                    <MenuItem key={x.id} value={x.id}>
                      {x.title}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  select
                  size="small"
                  label="关系"
                  sx={{ width: 130 }}
                  value={depType}
                  onChange={(e) => setDepType(e.target.value as DependencyType)}
                >
                  {(['FS', 'SS', 'FF'] as DependencyType[]).map((tp) => (
                    <MenuItem key={tp} value={tp}>
                      {DEP_TYPE_LABELS[tp]}
                    </MenuItem>
                  ))}
                </TextField>
                <Button size="small" variant="outlined" onClick={handleAddDep}>
                  连线
                </Button>
              </Box>
            )}
          </Box>
        )}

        {/* Comments (with Ctrl+V paste image & file!) & Audit Logs Tabs */}
        <Box>
          <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ minHeight: 34, mb: 1 }}>
            <Tab value="comments" label={`评论与附件 (${comments.length})`} sx={{ minHeight: 34, py: 0.5, fontSize: 12.5 }} />
            <Tab value="logs" label={`变更操作日志 (${logs.length})`} sx={{ minHeight: 34, py: 0.5, fontSize: 12.5 }} />
          </Tabs>

          {tab === 'comments' ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {comments.map((c) => (
                <Box key={c.id} sx={{ p: 1.1, borderRadius: 2, bgcolor: '#f0f4f9' }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="caption" fontWeight={700}>
                      {c.author.displayName}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" className="tnum">
                      {fmtLocalDateTime(c.createdAt)}
                    </Typography>
                  </Box>
                  {c.content && (
                    <Typography variant="body2" sx={{ fontSize: 12.5, mt: 0.3, whiteSpace: 'pre-wrap' }}>
                      {c.content}
                    </Typography>
                  )}
                  {c.attachments?.length > 0 && (
                    <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap', mt: 0.8 }}>
                      {c.attachments.map((f) =>
                        f.isImage ? (
                          <AuthorizedImage
                            key={f.id}
                            path={f.url}
                            alt={f.originalName}
                            onOpen={setLightboxUrl}
                            sx={{
                              maxWidth: 136,
                              maxHeight: 88,
                              borderRadius: 1.5,
                              border: '1px solid #d3dbe5',
                              cursor: 'zoom-in',
                              objectFit: 'cover',
                            }}
                          />
                        ) : (
                          <AuthorizedFileLink
                            key={f.id}
                            path={f.url}
                            sx={{
                              px: 1,
                              py: 0.4,
                              borderRadius: 1.5,
                              bgcolor: '#fff',
                              border: '1px solid #d3dbe5',
                              fontSize: 11.5,
                              textDecoration: 'none',
                            }}
                          >
                            📎 {f.originalName} ({Math.max(1, Math.round(f.sizeBytes / 1024))} KB)
                          </AuthorizedFileLink>
                        ),
                      )}
                    </Box>
                  )}
                </Box>
              ))}

              {/* Paste & Drag-Drop Rich Comment Composer */}
              {project?.status !== 'ARCHIVED' && (
                <Box
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer?.files?.length) {
                      handleUploadFiles(Array.from(e.dataTransfer.files));
                    }
                  }}
                  sx={{
                    border: '1px solid',
                    borderColor: 'divider',
                    borderRadius: 2,
                    p: 1,
                    bgcolor: '#fff',
                  }}
                >
                  {pendingFiles.length > 0 && (
                    <Box sx={{ display: 'flex', gap: 0.6, flexWrap: 'wrap', mb: 0.8 }}>
                      {pendingFiles.map((f, idx) => (
                        <Chip
                          key={f.id}
                          size="small"
                          label={`${f.isImage ? '🖼' : '📎'} ${f.originalName}`}
                          onDelete={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                        />
                      ))}
                    </Box>
                  )}
                  <TextField
                    size="small"
                    fullWidth
                    multiline
                    maxRows={4}
                    placeholder="发表评论，或直接按 Ctrl+V 粘贴截图 / 拖入文件..."
                    variant="standard"
                    InputProps={{ disableUnderline: true, sx: { fontSize: 12.5 } }}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    onPaste={(e) => {
                      const items = e.clipboardData?.items;
                      if (!items) return;
                      const files: File[] = [];
                      for (const it of Array.from(items)) {
                        if (it.kind === 'file') {
                          const f = it.getAsFile();
                          if (f) files.push(f);
                        }
                      }
                      if (files.length) {
                        e.preventDefault();
                        handleUploadFiles(files);
                      }
                    }}
                  />
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 0.6 }}>
                    <Button component="label" size="small" sx={{ fontSize: 11.5 }} disabled={uploading}>
                      📎 {uploading ? '上传中...' : '粘贴/上传图片或文件'}
                      <input
                        type="file"
                        hidden
                        multiple
                        onChange={(e) => {
                          if (e.target.files) handleUploadFiles(Array.from(e.target.files));
                          e.target.value = '';
                        }}
                      />
                    </Button>
                    <Button size="small" variant="contained" disabled={sendingComment || uploading} onClick={handleSendComment}>
                      {sendingComment ? '发送中...' : '发送'}
                    </Button>
                  </Box>
                </Box>
              )}
            </Box>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.8 }}>
              {logs.map((l) => (
                <Box key={l.id} sx={{ p: 1, borderRadius: 1.5, bgcolor: '#f0f4f9', fontSize: 12 }}>
                  <div>{l.summary}</div>
                  <Typography variant="caption" color="text.secondary" className="tnum">
                    {fmtLocalDateTime(l.createdAt, true)}
                  </Typography>
                </Box>
              ))}
            </Box>
          )}
        </Box>
      </Box>

      {/* Delete Confirmation Dialog */}
      <Dialog open={confirmDeleteOpen} onClose={() => setConfirmDeleteOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, fontSize: 16 }}>确认移至软删除归档？</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            确定将「{task.title}」移至软删除归档吗？历史操作日志仍会保留以供追溯。
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDeleteOpen(false)}>取消</Button>
          <Button variant="contained" color="error" onClick={handleDeleteTask}>
            确认删除
          </Button>
        </DialogActions>
      </Dialog>

      {/* Image Lightbox Modal */}
      <Dialog open={Boolean(lightboxUrl)} onClose={() => setLightboxUrl(null)} maxWidth="lg">
        {lightboxUrl && (
          <Box
            component="img"
            src={lightboxUrl}
            onClick={() => setLightboxUrl(null)}
            sx={{ maxWidth: '90vw', maxHeight: '85vh', objectFit: 'contain', cursor: 'zoom-out' }}
          />
        )}
      </Dialog>
    </Box>
  );

  return (
    <Drawer
      anchor={isMobile ? 'bottom' : 'right'}
      open={Boolean(task)}
      onClose={onClose}
      PaperProps={{
        sx: isMobile
          ? { height: '86vh', borderTopLeftRadius: 20, borderTopRightRadius: 20 }
          : { width: 420 },
      }}
    >
      {content}
    </Drawer>
  );
};
