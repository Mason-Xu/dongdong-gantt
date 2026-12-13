import React, { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Link,
  MenuItem,
  Paper,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { apiFetch, uploadAttachment } from '../../api/client';
import { DOMAIN_STYLE, REQ_STATUS_LABELS, STATUS_LABELS } from '../../theme/m3Theme';
import {
  AttachmentInfo,
  ProjectInfo,
  RequirementInfo,
  RequirementStatus,
  TaskInfo,
  TaskPriority,
} from '../../types/models';

interface Props {
  project: ProjectInfo;
  requirements: RequirementInfo[];
  tasks: TaskInfo[];
  selectedIterationId: string;
  canManageRequirements: boolean;
  canCreateTask: boolean;
  statusScope: 'ALL' | 'ACTIVE' | 'HISTORY';
  searchQuery: string;
  onStatusScopeChange: (v: 'ALL' | 'ACTIVE' | 'HISTORY') => void;
  onSearchChange: (q: string) => void;
  onSelectTask: (task: TaskInfo) => void;
  onDecomposeTask: (req: RequirementInfo) => void;
  onFocusInGantt: (reqId: string) => void;
  onChanged: () => void;
}

export const RequirementsBoard: React.FC<Props> = ({
  project,
  requirements,
  tasks,
  selectedIterationId,
  canManageRequirements,
  canCreateTask,
  statusScope,
  searchQuery,
  onStatusScopeChange,
  onSearchChange,
  onSelectTask,
  onDecomposeTask,
  onFocusInGantt,
  onChanged,
}) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<RequirementInfo | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [iterationId, setIterationId] = useState<string>('');
  const [priority, setPriority] = useState<TaskPriority>('HIGH');
  const [status, setStatus] = useState<RequirementStatus>('APPROVED');
  const [targetDate, setTargetDate] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<AttachmentInfo[]>([]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setExternalUrl('');
    setIterationId(selectedIterationId !== 'ALL' && selectedIterationId !== 'UNASSIGNED' ? selectedIterationId : (project.iterations[0]?.id || ''));
    setPriority('HIGH');
    setStatus('APPROVED');
    setTargetDate(project.endDate);
    setUploadedFiles([]);
    setDialogOpen(true);
  };

  const openEdit = (r: RequirementInfo) => {
    setEditing(r);
    setTitle(r.title);
    setDescription(r.description || '');
    setExternalUrl(r.externalUrl || '');
    setIterationId(r.iterationId || '');
    setPriority(r.priority);
    setStatus(r.status);
    setTargetDate(r.targetDate || '');
    setUploadedFiles(r.attachments || []);
    setDialogOpen(true);
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    const list: AttachmentInfo[] = [];
    for (const f of Array.from(files)) {
      const att = await uploadAttachment(f);
      list.push(att);
    }
    setUploadedFiles((prev) => [...prev, ...list]);
  };

  const handleSave = async () => {
    if (!title.trim()) return;
    const body = {
      title,
      description,
      externalUrl: externalUrl || null,
      iterationId: iterationId || null,
      priority,
      status,
      targetDate: targetDate || null,
      attachmentIds: uploadedFiles.map((f) => f.id),
    };
    if (editing) {
      await apiFetch(`/requirements/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
    } else {
      await apiFetch(`/projects/${project.id}/requirements`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    }
    setDialogOpen(false);
    onChanged();
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1.5,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, flexWrap: 'wrap' }}>
          <Typography variant="subtitle1" fontWeight={700}>
            项目需求池 ({requirements.length})
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={statusScope}
            onChange={(_, v) => v && onStatusScopeChange(v)}
            sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.3, px: 1.2, fontSize: 12 } }}
          >
            <ToggleButton value="ALL">全部（含历史）</ToggleButton>
            <ToggleButton value="ACTIVE">进行中需求</ToggleButton>
            <ToggleButton value="HISTORY">已上线历史需求</ToggleButton>
          </ToggleButtonGroup>
          <TextField
            size="small"
            placeholder="检索需求编号 / 标题 / 历史内容..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            sx={{ width: 230, bgcolor: '#fff', '& .MuiInputBase-input': { py: 0.6, fontSize: 12.5 } }}
          />
        </Box>

        <Button
          variant="contained"
          size="small"
          disabled={!canManageRequirements}
          onClick={openCreate}
        >
          + 提出新需求（PM / 产品经理）
        </Button>
      </Box>

      {requirements.length === 0 && (
        <Paper sx={{ p: 4, textAlign: 'center', border: '1px solid', borderColor: 'divider' }}>
          <Typography color="text.secondary" variant="body2">
            当前筛选条件下暂无需求记录
          </Typography>
        </Paper>
      )}

      {requirements.map((req) => {
        const linked = tasks.filter((t) => t.requirementId === req.id);
        const iter = project.iterations.find((i) => i.id === req.iterationId);
        const over = req.actualHours > req.estimatedHours && req.estimatedHours > 0;

        return (
          <Paper
            key={req.id}
            sx={{
              border: '1px solid',
              borderColor: 'divider',
              overflow: 'hidden',
            }}
          >
            <Box
              sx={{
                p: 1.6,
                bgcolor: '#f8fafd',
                borderBottom: '1px solid',
                borderColor: 'divider',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: 1.5,
              }}
            >
              <Box sx={{ flex: 1, minWidth: 240 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap', mb: 0.5 }}>
                  <Chip size="small" label={`📋 ${req.code}`} sx={{ bgcolor: '#e8def8', color: '#1d192b' }} />
                  <Typography fontWeight={700} variant="subtitle2" sx={{ fontSize: 15 }}>
                    {req.title}
                  </Typography>
                  <Chip
                    size="small"
                    label={REQ_STATUS_LABELS[req.status] || req.status}
                    color={req.status === 'DONE' ? 'success' : 'primary'}
                    variant="outlined"
                  />
                  {iter ? (
                    <Chip size="small" label={iter.name} variant="outlined" />
                  ) : (
                    <Chip size="small" label="待规划 Backlog" variant="outlined" />
                  )}
                </Box>
                {req.description && (
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                    {req.description}
                  </Typography>
                )}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                  <Typography variant="caption" color="text.secondary">
                    提出人：{req.creator?.displayName} · 期望交付：{req.targetDate || '未设'}
                  </Typography>
                  {req.externalUrl && (
                    <Link href={req.externalUrl} target="_blank" rel="noreferrer" variant="caption">
                      🔗 查看原型/PRD外链
                    </Link>
                  )}
                  {req.attachments?.map((att) => (
                    <Link key={att.id} href={att.url} target="_blank" rel="noreferrer" variant="caption">
                      📎 {att.originalName}
                    </Link>
                  ))}
                </Box>
              </Box>

              <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.8 }} className="tnum">
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
                  <Chip
                    size="small"
                    label={`关联 ${req.taskCount} 项 (${req.doneTaskCount} 完成) · 进度 ${req.avgProgress}% · 估 ${req.estimatedHours}h / 实 ${req.actualHours}h`}
                    color={over ? 'error' : 'success'}
                    variant="outlined"
                  />
                  {canManageRequirements && (
                    <Button size="small" variant="text" onClick={() => openEdit(req)}>
                      编辑需求
                    </Button>
                  )}
                  <Button size="small" variant="outlined" onClick={() => onFocusInGantt(req.id)}>
                    甘特图看此需求
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    disabled={!canCreateTask}
                    onClick={() => onDecomposeTask(req)}
                  >
                    + 拆解关联任务
                  </Button>
                </Box>
                <LinearProgress
                  variant="determinate"
                  value={req.avgProgress}
                  sx={{ width: 220, height: 6, borderRadius: 99 }}
                />
              </Box>
            </Box>

            {/* Linked Tasks Table */}
            <Box sx={{ divideY: '1px solid #eef2f6' }}>
              {linked.length === 0 ? (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', p: 1.5 }}>
                  暂未拆解关联的执行任务，各领域负责人可点击右上角「+ 拆解关联任务」认领排期。
                </Typography>
              ) : (
                linked.map((t) => {
                  const dom = DOMAIN_STYLE[t.domain] || DOMAIN_STYLE.GENERAL;
                  return (
                    <Box
                      key={t.id}
                      onClick={() => onSelectTask(t)}
                      sx={{
                        px: 2,
                        py: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1,
                        borderBottom: '1px solid #f1f4f8',
                        cursor: 'pointer',
                        '&:hover': { bgcolor: '#f5f9ff' },
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                        {t.kind === 'BUG' && (
                          <Chip
                            size="small"
                            label={`🐞 ${t.severity || 'BUG'}`}
                            color="error"
                            sx={{ height: 20, fontSize: 11 }}
                          />
                        )}
                        <Box
                          component="span"
                          sx={{
                            px: 0.8,
                            py: 0.2,
                            borderRadius: 1,
                            bgcolor: dom.bg,
                            color: dom.fg,
                            fontSize: 11,
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          {dom.label}
                        </Box>
                        <Typography
                          variant="body2"
                          sx={{
                            fontWeight: 500,
                            textDecoration: t.status === 'DONE' ? 'line-through' : 'none',
                            color: t.status === 'DONE' ? 'text.secondary' : 'text.primary',
                          }}
                          noWrap
                        >
                          {t.title}
                        </Typography>
                      </Box>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexShrink: 0 }} className="tnum">
                        <Typography variant="caption" color="text.secondary">
                          {t.assignee?.displayName || '未指派'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {t.startDate?.slice(5) || '--'} ~ {t.endDate?.slice(5) || '--'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          估{t.estimatedHours}h / 实{t.actualHours}h
                        </Typography>
                        <Chip
                          size="small"
                          label={`${STATUS_LABELS[t.status] || t.status} ${t.progress}%`}
                          sx={{ height: 20, fontSize: 11 }}
                        />
                      </Box>
                    </Box>
                  );
                })
              )}
            </Box>
          </Paper>
        );
      })}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>{editing ? `编辑需求 · ${editing.code}` : '提出新业务需求'}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.8, pt: '12px !important' }}>
          <TextField label="需求标题" size="small" required fullWidth value={title} onChange={(e) => setTitle(e.target.value)} />
          <TextField
            label="需求详细描述与验收标准（支持直接 Ctrl+V 粘贴截图作为 PRD 附件）"
            size="small"
            fullWidth
            multiline
            minRows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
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
                const dt = new DataTransfer();
                files.forEach((f) => dt.items.add(f));
                handleUpload(dt.files);
              }
            }}
          />
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
            <TextField
              select
              label="归属迭代"
              size="small"
              value={iterationId}
              onChange={(e) => setIterationId(e.target.value)}
            >
              <MenuItem value="">待规划需求池 (Backlog)</MenuItem>
              {project.iterations.map((it) => (
                <MenuItem key={it.id} value={it.id}>
                  {it.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="需求状态"
              size="small"
              value={status}
              onChange={(e) => setStatus(e.target.value as RequirementStatus)}
            >
              {Object.entries(REQ_STATUS_LABELS).map(([k, lbl]) => (
                <MenuItem key={k} value={k}>
                  {lbl}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="优先级"
              size="small"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
            >
              <MenuItem value="HIGH">高优先级</MenuItem>
              <MenuItem value="MEDIUM">中优先级</MenuItem>
              <MenuItem value="LOW">低优先级</MenuItem>
            </TextField>
            <TextField
              label="期望交付日期"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </Box>
          <TextField
            label="原型 / Figma / 在线文档链接（选填）"
            size="small"
            fullWidth
            value={externalUrl}
            onChange={(e) => setExternalUrl(e.target.value)}
          />
          <Box>
            <Button component="label" size="small" variant="outlined">
              📎 上传 PRD 文档或截图
              <input type="file" hidden multiple onChange={(e) => handleUpload(e.target.files)} />
            </Button>
            <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap', mt: 1 }}>
              {uploadedFiles.map((f, idx) => (
                <Chip
                  key={f.id}
                  size="small"
                  label={f.originalName}
                  onDelete={() => setUploadedFiles((prev) => prev.filter((_, i) => i !== idx))}
                />
              ))}
            </Box>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleSave}>
            保存需求
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
