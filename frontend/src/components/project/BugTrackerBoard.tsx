import React, { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { apiFetch, uploadAttachment } from '../../api/client';
import { BUG_STATUS_LABELS, DOMAIN_STYLE, SEVERITY_STYLE } from '../../theme/m3Theme';
import {
  AttachmentInfo,
  BugSeverity,
  ProjectInfo,
  RequirementInfo,
  TaskDomain,
  TaskInfo,
  UserInfo,
} from '../../types/models';
import { formatIndentedCategoryLabel } from '../../utils/categoryTree';
import { localTodayStr } from '../../utils/date';

interface Props {
  project: ProjectInfo;
  bugs: TaskInfo[];
  allDevTasks: TaskInfo[];
  requirements: RequirementInfo[];
  users: UserInfo[];
  selectedIterationId: string;
  canSubmitBug: boolean;
  canVerifyOrCloseBug: (bug: TaskInfo) => boolean;
  canUpdateBugExec: (bug: TaskInfo) => boolean;
  onSelectBug: (bug: TaskInfo) => void;
  onChanged: () => void;
  onNotify: (msg: string) => void;
}

export const BugTrackerBoard: React.FC<Props> = ({
  project,
  bugs,
  allDevTasks,
  requirements,
  users,
  selectedIterationId,
  canSubmitBug,
  canVerifyOrCloseBug,
  canUpdateBugExec,
  onSelectBug,
  onChanged,
  onNotify,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'PENDING_VERIFY' | 'DONE'>('ALL');
  const [dialogOpen, setDialogOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<BugSeverity>('P1');
  const [domain, setDomain] = useState<TaskDomain>('BACKEND');
  const [assigneeId, setAssigneeId] = useState('');
  const [requirementId, setRequirementId] = useState('');
  const [relatedTaskId, setRelatedTaskId] = useState('');
  const [phaseId, setPhaseId] = useState('');
  const [milestoneId, setMilestoneId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [endDate, setEndDate] = useState(localTodayStr(3));
  const [files, setFiles] = useState<AttachmentInfo[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const openBugDialog = () => {
    setTitle('');
    setDescription('');
    setSeverity('P1');
    setDomain('BACKEND');
    setAssigneeId('');
    setRequirementId('');
    setRelatedTaskId('');
    setPhaseId(
      project.type === 'CONTRACT'
        ? project.phases.find((p) => p.status === 'IN_PROGRESS')?.id || project.phases[2]?.id || project.phases[0]?.id || ''
        : '',
    );
    setMilestoneId(
      project.type === 'NON_CONTRACT'
        ? project.milestones.find((m) => m.status === 'IN_PROGRESS')?.id || project.milestones[0]?.id || ''
        : '',
    );
    setCategoryId('');
    setEndDate(localTodayStr(3));
    setFiles([]);
    setDialogOpen(true);
  };

  const handleUpload = async (fileList: FileList | File[]) => {
    try {
      const uploaded: AttachmentInfo[] = [];
      for (const f of Array.from(fileList)) {
        const att = await uploadAttachment(f);
        uploaded.push(att);
      }
      setFiles((prev) => [...prev, ...uploaded]);
      onNotify(`已上传 ${uploaded.length} 个截图/附件`);
    } catch (e: any) {
      onNotify(e.message || '上传附件失败');
    }
  };

  const handleCreateBug = async () => {
    if (submitting || !title.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          projectId: project.id,
          iterationId:
            selectedIterationId !== 'ALL' && selectedIterationId !== 'UNASSIGNED'
              ? selectedIterationId
              : project.iterations.find((i) => i.status === 'ACTIVE')?.id || null,
          phaseId: project.type === 'CONTRACT' ? phaseId || null : null,
          milestoneId: project.type === 'NON_CONTRACT' ? milestoneId || null : null,
          categoryId: categoryId || null,
          kind: 'BUG',
          severity,
          domain,
          title: title.trim(),
          description,
          assigneeId: assigneeId || null,
          requirementId: requirementId || null,
          relatedTaskId: relatedTaskId || null,
          startDate: localTodayStr(),
          endDate: endDate || null,
          priority: severity === 'P0' || severity === 'P1' ? 'HIGH' : 'MEDIUM',
          estimatedHours: 2,
          attachmentIds: files.map((f) => f.id),
        }),
      });
      setDialogOpen(false);
      onChanged();
      onNotify('Bug 已提交并自动同步至修复人的待办清单');
    } catch (e: any) {
      onNotify(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const transitionBug = async (bug: TaskInfo, nextStatus: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiFetch(`/tasks/${bug.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      onChanged();
      onNotify(`Bug 状态已流转为：${BUG_STATUS_LABELS[nextStatus] || nextStatus}`);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const filtered = bugs.filter((b) => {
    if (statusFilter === 'OPEN') return b.status === 'TODO' || b.status === 'IN_PROGRESS' || b.status === 'BLOCKED';
    if (statusFilter === 'PENDING_VERIFY') return b.status === 'PENDING_VERIFY';
    if (statusFilter === 'DONE') return b.status === 'DONE';
    return true;
  });

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography variant="subtitle1" fontWeight={700}>
            联调测试 Bug 缺陷池 ({filtered.length}/{bugs.length})
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={statusFilter}
            onChange={(_, v) => v && setStatusFilter(v)}
            sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.3, px: 1.2, fontSize: 12 } }}
          >
            <ToggleButton value="ALL">全部（含历史已关闭）</ToggleButton>
            <ToggleButton value="OPEN">待修复 / 修复中</ToggleButton>
            <ToggleButton value="PENDING_VERIFY">待回归验证</ToggleButton>
            <ToggleButton value="DONE">历史已关闭</ToggleButton>
          </ToggleButtonGroup>
        </Box>

        <Button
          variant="contained"
          color="error"
          size="small"
          disabled={!canSubmitBug}
          onClick={openBugDialog}
        >
          + 提交联调/测试 Bug（全员可提 · 支持贴图）
        </Button>
      </Box>

      <Paper sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
        {filtered.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ p: 4, textAlign: 'center' }}>
            当前筛选条件下暂无 Bug 缺陷记录
          </Typography>
        ) : (
          filtered.map((b) => {
            const sev = SEVERITY_STYLE[b.severity || 'P2'] || SEVERITY_STYLE.P2;
            const dom = DOMAIN_STYLE[b.domain] || DOMAIN_STYLE.GENERAL;
            const canVerify = canVerifyOrCloseBug(b);
            const canExec = canUpdateBugExec(b);

            return (
              <Box
                key={b.id}
                onClick={() => onSelectBug(b)}
                sx={{
                  px: 2,
                  py: 1.3,
                  borderBottom: '1px solid #f0f3f8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 1.2,
                  cursor: 'pointer',
                  '&:hover': { bgcolor: '#fff8f7' },
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 220, flex: 1 }}>
                  <Chip
                    size="small"
                    label={sev.label}
                    sx={{ bgcolor: sev.bg, color: sev.fg, height: 22, fontSize: 11 }}
                  />
                  <Box
                    component="span"
                    sx={{ px: 0.8, py: 0.2, borderRadius: 1, bgcolor: dom.bg, color: dom.fg, fontSize: 11, fontWeight: 700 }}
                  >
                    {dom.label}
                  </Box>
                  {b.requirement && (
                    <Chip size="small" label={b.requirement.code} sx={{ height: 20, fontSize: 10.5 }} />
                  )}
                  {b.category && (
                    <Chip size="small" label={`🗂 ${b.category.name}`} variant="outlined" sx={{ height: 20, fontSize: 10.5 }} />
                  )}
                  <Typography
                    variant="body2"
                    fontWeight={600}
                    sx={{
                      textDecoration: b.status === 'DONE' ? 'line-through' : 'none',
                      color: b.status === 'DONE' ? 'text.secondary' : 'text.primary',
                    }}
                  >
                    {b.title}
                  </Typography>
                  {b.reopenCount > 0 && (
                    <Chip
                      size="small"
                      color="error"
                      variant="outlined"
                      label={`重开 ${b.reopenCount} 次`}
                      sx={{ height: 20, fontSize: 10.5 }}
                    />
                  )}
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }} className="tnum">
                  <Typography variant="caption" color="text.secondary">
                    提报:{b.creator?.displayName} → 修复:{b.assignee?.displayName || '待认领'} · 实耗 {b.actualHours}h
                  </Typography>
                  <Chip
                    size="small"
                    label={BUG_STATUS_LABELS[b.status] || b.status}
                    color={
                      b.status === 'DONE'
                        ? 'success'
                        : b.status === 'PENDING_VERIFY'
                          ? 'warning'
                          : 'default'
                    }
                  />

                  {(b.status === 'TODO' || b.status === 'IN_PROGRESS') && canExec && (
                    <Button
                      size="small"
                      variant="outlined"
                      color="warning"
                      onClick={(e) => transitionBug(b, 'PENDING_VERIFY', e)}
                    >
                      已修好·提请验证
                    </Button>
                  )}

                  {b.status === 'PENDING_VERIFY' && canVerify && (
                    <>
                      <Button
                        size="small"
                        variant="contained"
                        color="success"
                        onClick={(e) => transitionBug(b, 'DONE', e)}
                      >
                        ✓ 验证通过关闭
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        color="error"
                        onClick={(e) => transitionBug(b, 'IN_PROGRESS', e)}
                      >
                        ↺ 打回重开
                      </Button>
                    </>
                  )}
                </Box>
              </Box>
            );
          })
        )}
      </Paper>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>提交联调 / 测试 Bug 缺陷</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.8, pt: '12px !important' }}>
          <TextField
            label="Bug 现象简述"
            placeholder="例如：提交订单接口在优惠券为空时报错 500"
            size="small"
            required
            fullWidth
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <TextField
            label="复现步骤与期望结果（支持直接 Ctrl+V 粘贴报错截图！）"
            size="small"
            multiline
            minRows={3}
            fullWidth
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              const pasted: File[] = [];
              for (const it of Array.from(items)) {
                if (it.kind === 'file') {
                  const f = it.getAsFile();
                  if (f) pasted.push(f);
                }
              }
              if (pasted.length) {
                e.preventDefault();
                handleUpload(pasted);
              }
            }}
          />
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
            <TextField
              select
              label="严重程度"
              size="small"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as BugSeverity)}
            >
              <MenuItem value="P0">P0 致命（阻塞主流程/崩溃）</MenuItem>
              <MenuItem value="P1">P1 严重（核心功能异常）</MenuItem>
              <MenuItem value="P2">P2 一般（局部体验/边界缺陷）</MenuItem>
              <MenuItem value="P3">P3 建议（UI细节/优化建议）</MenuItem>
            </TextField>
            <TextField
              select
              label="归属领域"
              size="small"
              value={domain}
              onChange={(e) => setDomain(e.target.value as TaskDomain)}
            >
              {Object.entries(DOMAIN_STYLE).map(([k, v]) => (
                <MenuItem key={k} value={k}>
                  {v.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="指派修复人（选填）"
              size="small"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
            >
              <MenuItem value="">暂不指派（由领域负责人认领）</MenuItem>
              {users.map((u) => (
                <MenuItem key={u.id} value={u.id}>
                  {u.displayName} (@{u.username})
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="期望修复截止日"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
            <TextField
              select
              label="关联业务需求（选填）"
              size="small"
              value={requirementId}
              onChange={(e) => setRequirementId(e.target.value)}
            >
              <MenuItem value="">不关联</MenuItem>
              {requirements.map((r) => (
                <MenuItem key={r.id} value={r.id}>
                  [{r.code}] {r.title}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="关联研发任务（选填）"
              size="small"
              value={relatedTaskId}
              onChange={(e) => setRelatedTaskId(e.target.value)}
            >
              <MenuItem value="">不关联</MenuItem>
              {allDevTasks.map((t) => (
                <MenuItem key={t.id} value={t.id}>
                  {t.title}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="归属任务分类（选填）"
              size="small"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <MenuItem value="">未分类</MenuItem>
              {(project.categories || []).map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {formatIndentedCategoryLabel(c)}
                </MenuItem>
              ))}
            </TextField>
            {project.type === 'CONTRACT' ? (
              <TextField
                select
                label="所属阶段"
                size="small"
                value={phaseId}
                onChange={(e) => setPhaseId(e.target.value)}
              >
                <MenuItem value="">不指定</MenuItem>
                {project.phases.map((ph) => (
                  <MenuItem key={ph.id} value={ph.id}>
                    {ph.stepOrder}. {ph.name}
                  </MenuItem>
                ))}
              </TextField>
            ) : (
              <TextField
                select
                label="关联里程碑"
                size="small"
                value={milestoneId}
                onChange={(e) => setMilestoneId(e.target.value)}
              >
                <MenuItem value="">不指定</MenuItem>
                {project.milestones.map((ms) => (
                  <MenuItem key={ms.id} value={ms.id}>
                    {ms.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Box>

          <Box>
            <Button component="label" size="small" variant="outlined">
              📎 选择报错截图或日志文件
              <input
                type="file"
                hidden
                multiple
                onChange={(e) => {
                  if (e.target.files) handleUpload(e.target.files);
                  e.target.value = '';
                }}
              />
            </Button>
            <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap', mt: 1 }}>
              {files.map((f, idx) => (
                <Chip
                  key={f.id}
                  size="small"
                  label={f.originalName}
                  onDelete={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                />
              ))}
            </Box>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>取消</Button>
          <Button variant="contained" color="error" disabled={submitting} onClick={handleCreateBug}>
            {submitting ? '提交中...' : '确认提交 Bug'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
