import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import { apiFetch } from '../../api/client';
import { computeProjectPermissions } from '../../hooks/useProjectPermissions';
import { DOMAIN_STYLE } from '../../theme/m3Theme';
import {
  ProjectInfo,
  RequirementInfo,
  TaskDomain,
  TaskInfo,
  TaskPriority,
  TaskStatus,
  UserInfo,
} from '../../types/models';
import { formatIndentedCategoryLabel } from '../../utils/categoryTree';
import { localTodayStr } from '../../utils/date';

export type NewTaskMode = 'TEAM' | 'PROJECT' | 'PRIVATE';

interface Props {
  open: boolean;
  initialMode: NewTaskMode;
  activeProject: ProjectInfo | null;
  activeProjectReqs: RequirementInfo[];
  projects: ProjectInfo[];
  users: UserInfo[];
  currentUser: UserInfo | null;
  presetReq?: RequirementInfo;
  presetCategoryId?: string;
  presetIterationId?: string;
  presetAssigneeId?: string;
  onClose: () => void;
  onCreated: (task: TaskInfo) => void;
  onNotify: (msg: string) => void;
}

export const NewTaskDialog: React.FC<Props> = ({
  open,
  initialMode,
  activeProject,
  activeProjectReqs,
  projects,
  users,
  currentUser,
  presetReq,
  presetCategoryId,
  presetIterationId,
  presetAssigneeId,
  onClose,
  onCreated,
  onNotify,
}) => {
  const creatableProjects = useMemo(
    () =>
      projects.filter((p) => {
        if (p.status === 'ARCHIVED') return false;
        return computeProjectPermissions(p, currentUser).creatableDomains.length > 0;
      }),
    [projects, currentUser],
  );

  const [mode, setMode] = useState<NewTaskMode>('TEAM');
  const [selectedProjId, setSelectedProjId] = useState<string>('');
  const [projectReqs, setProjectReqs] = useState<RequirementInfo[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [domain, setDomain] = useState<TaskDomain>('GENERAL');
  const [status, setStatus] = useState<TaskStatus>('IN_PROGRESS');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [assigneeId, setAssigneeId] = useState('');
  const [startDate, setStartDate] = useState(localTodayStr());
  const [endDate, setEndDate] = useState(localTodayStr());
  const [estimatedHours, setEstimatedHours] = useState<number>(1.5);

  // Project-only optional scheduling fields
  const [iterationId, setIterationId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [reqId, setReqId] = useState('');
  const [phaseId, setPhaseId] = useState('');
  const [milestoneId, setMilestoneId] = useState('');

  const [submitting, setSubmitting] = useState(false);

  const targetProject = useMemo(
    () => projects.find((p) => p.id === selectedProjId) || null,
    [projects, selectedProjId],
  );

  const targetPerms = useMemo(
    () => computeProjectPermissions(targetProject, currentUser),
    [targetProject, currentUser],
  );

  // Initialize form whenever dialog opens
  useEffect(() => {
    if (!open) return;

    const canCreateInActive =
      activeProject &&
      activeProject.status !== 'ARCHIVED' &&
      computeProjectPermissions(activeProject, currentUser).creatableDomains.length > 0;

    const resolvedMode: NewTaskMode =
      initialMode === 'PROJECT' && creatableProjects.length === 0 ? 'TEAM' : initialMode;

    const defaultProjId = canCreateInActive
      ? activeProject!.id
      : creatableProjects[0]?.id || '';

    setMode(resolvedMode);
    setSelectedProjId(defaultProjId);
    setTitle('');
    setDescription('');
    setPriority('MEDIUM');
    setStatus(resolvedMode === 'PROJECT' ? 'TODO' : 'IN_PROGRESS');
    setAssigneeId(
      resolvedMode === 'PRIVATE'
        ? currentUser?.id || ''
        : presetAssigneeId || currentUser?.id || '',
    );

    const today = localTodayStr();
    setStartDate(today);
    setEndDate(resolvedMode === 'PROJECT' ? localTodayStr(7) : today);
    setEstimatedHours(resolvedMode === 'PROJECT' ? 8 : 1.5);

    const initProj = projects.find((p) => p.id === defaultProjId) || null;
    if (initProj) {
      const pPerms = computeProjectPermissions(initProj, currentUser);
      setDomain(resolvedMode === 'PROJECT' ? pPerms.creatableDomains[0] || 'GENERAL' : 'GENERAL');
      setPhaseId(presetReq?.phaseId || initProj.phases[2]?.id || initProj.phases[0]?.id || '');
      setMilestoneId(presetReq?.milestoneId || initProj.milestones[0]?.id || '');
      setIterationId(
        presetReq?.iterationId ||
          (presetIterationId && presetIterationId !== 'ALL' && presetIterationId !== 'UNASSIGNED'
            ? presetIterationId
            : initProj.iterations[0]?.id || ''),
      );
      setCategoryId(
        presetCategoryId && presetCategoryId !== 'ALL' && presetCategoryId !== 'UNASSIGNED'
          ? presetCategoryId
          : '',
      );
      setReqId(presetReq?.id || '');
    } else {
      setDomain('GENERAL');
      setPhaseId('');
      setMilestoneId('');
      setIterationId('');
      setCategoryId('');
      setReqId('');
    }

    setShowAdvanced(Boolean(presetReq || presetCategoryId));
  }, [
    open,
    initialMode,
    activeProject,
    creatableProjects,
    currentUser,
    presetReq,
    presetCategoryId,
    presetIterationId,
    presetAssigneeId,
    projects,
  ]);

  // Sync requirements & project defaults when user switches target project inside dialog
  useEffect(() => {
    if (!open || mode !== 'PROJECT' || !selectedProjId) {
      setProjectReqs([]);
      return;
    }
    if (activeProject && activeProject.id === selectedProjId) {
      setProjectReqs(activeProjectReqs);
      return;
    }
    let cancelled = false;
    apiFetch<RequirementInfo[]>(`/projects/${selectedProjId}/requirements`)
      .then((list) => {
        if (!cancelled) setProjectReqs(list);
      })
      .catch(() => {
        if (!cancelled) setProjectReqs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, mode, selectedProjId, activeProject, activeProjectReqs]);

  const handleModeSwitch = (nextMode: NewTaskMode) => {
    if (nextMode === 'PROJECT' && creatableProjects.length === 0) {
      onNotify('当前角色在现有项目中暂无新建研发任务权限，可先创建「团队日常事务」或联系项目经理授权');
      return;
    }
    setMode(nextMode);
    if (nextMode === 'PROJECT') {
      const pid = selectedProjId || creatableProjects[0]?.id || '';
      setSelectedProjId(pid);
      const p = projects.find((x) => x.id === pid);
      if (p) {
        const pPerms = computeProjectPermissions(p, currentUser);
        setDomain(pPerms.creatableDomains[0] || 'GENERAL');
        setPhaseId(p.phases[2]?.id || p.phases[0]?.id || '');
        setMilestoneId(p.milestones[0]?.id || '');
        setIterationId(p.iterations[0]?.id || '');
      }
      if (endDate === startDate) setEndDate(localTodayStr(7));
      if (estimatedHours <= 2) setEstimatedHours(8);
    } else {
      setDomain('GENERAL');
      setEndDate(startDate || localTodayStr());
      if (estimatedHours === 8) setEstimatedHours(1.5);
      if (nextMode === 'PRIVATE') {
        setAssigneeId(currentUser?.id || '');
      }
    }
  };

  const handleProjectChange = (pid: string) => {
    setSelectedProjId(pid);
    const p = projects.find((x) => x.id === pid);
    if (p) {
      const pPerms = computeProjectPermissions(p, currentUser);
      setDomain(pPerms.creatableDomains[0] || 'GENERAL');
      setPhaseId(p.phases[2]?.id || p.phases[0]?.id || '');
      setMilestoneId(p.milestones[0]?.id || '');
      setIterationId(p.iterations[0]?.id || '');
      setCategoryId('');
      setReqId('');
    }
  };

  const handleSubmit = async () => {
    if (submitting || !title.trim()) return;
    if (mode === 'PROJECT' && !selectedProjId) {
      onNotify('请先选择目标项目');
      return;
    }
    setSubmitting(true);
    try {
      const isProj = mode === 'PROJECT';
      const created = await apiFetch<TaskInfo>('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          projectId: isProj ? selectedProjId : null,
          visibility: mode === 'PRIVATE' ? 'PRIVATE' : 'TEAM',
          iterationId: isProj ? iterationId || null : null,
          categoryId: isProj ? categoryId || null : null,
          requirementId: isProj ? reqId || null : null,
          phaseId: isProj && targetProject?.type === 'CONTRACT' ? phaseId || null : null,
          milestoneId: isProj && targetProject?.type === 'NON_CONTRACT' ? milestoneId || null : null,
          kind: 'TASK',
          title: title.trim(),
          description: description.trim() || undefined,
          domain: isProj ? domain : domain || 'GENERAL',
          priority,
          status,
          assigneeId: mode === 'PRIVATE' ? currentUser?.id : assigneeId || null,
          startDate: startDate || null,
          endDate: endDate || null,
          estimatedHours,
        }),
      });
      onClose();
      onCreated(created);
      if (mode === 'TEAM') {
        onNotify('已创建团队日常事务（不进入项目甘特图，已在「团队今日动态」对领导可见）');
      } else if (mode === 'PROJECT') {
        onNotify(`已创建项目任务并同步至「${targetProject?.name || '项目'}」甘特图`);
      } else {
        onNotify('已存入您的个人私密收集箱');
      }
    } catch (e: any) {
      onNotify(e.message || '创建任务失败');
    } finally {
      setSubmitting(false);
    }
  };

  const modeCards: Array<{
    key: NewTaskMode;
    title: string;
    desc: string;
    badges: string[];
    activeBorder: string;
    activeBg: string;
    disabled?: boolean;
  }> = [
    {
      key: 'TEAM',
      title: '🏢 团队日常事务',
      desc: '不绑定任何项目，同步今天在干什么',
      badges: ['不进甘特图', '领导可见'],
      activeBorder: '#00695c',
      activeBg: '#f0fdfa',
    },
    {
      key: 'PROJECT',
      title: '📁 绑定到项目',
      desc:
        creatableProjects.length > 0
          ? '归属具体项目，纳入排期与工时台账'
          : '当前角色暂无项目建任务权限',
      badges: ['同步甘特图', '全员透明'],
      activeBorder: '#1a73e8',
      activeBg: '#eff6ff',
      disabled: creatableProjects.length === 0,
    },
    {
      key: 'PRIVATE',
      title: '🔒 个人私密待办',
      desc: '存入个人收集箱，自己记备忘草稿',
      badges: ['仅自己可见', '不进甘特图'],
      activeBorder: '#475569',
      activeBg: '#f8fafc',
    },
  ];

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontWeight: 700, pb: 1 }}>新建任务 / 日常事务</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.6, pt: '8px !important' }}>
        {/* 3-in-1 Ownership Mode Cards */}
        <Box>
          <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'block', mb: 0.8 }}>
            1. 选择归属与可见范围（决定是否进入项目甘特图）
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1 }}>
            {modeCards.map((c) => {
              const active = mode === c.key;
              return (
                <Box
                  key={c.key}
                  onClick={() => !c.disabled && handleModeSwitch(c.key)}
                  sx={{
                    p: 1.1,
                    borderRadius: 2.2,
                    border: '2px solid',
                    borderColor: active ? c.activeBorder : 'divider',
                    bgcolor: active ? c.activeBg : '#fff',
                    opacity: c.disabled ? 0.5 : 1,
                    cursor: c.disabled ? 'not-allowed' : 'pointer',
                    transition: 'all 0.14s',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0.45,
                  }}
                >
                  <Typography variant="body2" fontWeight={700} fontSize={13}>
                    {c.title}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" lineHeight={1.35} fontSize={11.5}>
                    {c.desc}
                  </Typography>
                  <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mt: 0.2 }}>
                    {c.badges.map((b) => (
                      <Chip
                        key={b}
                        size="small"
                        label={b}
                        sx={{
                          height: 18,
                          fontSize: 10,
                          bgcolor: active ? 'rgba(0,0,0,0.07)' : '#f1f5f9',
                        }}
                      />
                    ))}
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Box>

        {/* Title */}
        <TextField
          label="任务标题"
          placeholder={
            mode === 'TEAM'
              ? '例如：协助排查客户导出报表乱码 / 整理周会汇报材料...'
              : '请输入任务名称...'
          }
          size="small"
          required
          autoFocus
          fullWidth
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSubmit();
            }
          }}
        />

        {/* Contextual Banner or Project Core Fields */}
        {mode === 'TEAM' && (
          <Alert severity="info" sx={{ py: 0.2, fontSize: 12, bgcolor: '#e0f7f4', color: '#004d40', '& .MuiAlert-icon': { color: '#00695c' } }}>
            不绑定任何项目，<b>不会进入项目甘特图</b>；会在「团队今日动态」中对上级领导和团队透明展示。
          </Alert>
        )}
        {mode === 'PRIVATE' && (
          <Alert severity="info" sx={{ py: 0.2, fontSize: 12, bgcolor: '#f1f3f4', color: '#475569' }}>
            仅您本人可见，领导与其他成员均不可见，也不进入项目甘特图。
          </Alert>
        )}

        {mode === 'PROJECT' && (
          <Box sx={{ p: 1.4, borderRadius: 2.2, bgcolor: '#f4f8ff', border: '1px solid #d3e3fd', display: 'flex', flexDirection: 'column', gap: 1.3 }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.2 }}>
              <TextField
                select
                label="所属项目"
                size="small"
                required
                value={selectedProjId}
                onChange={(e) => handleProjectChange(e.target.value)}
                sx={{ bgcolor: '#fff' }}
              >
                {creatableProjects.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.name}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                select
                label="所属领域"
                size="small"
                value={domain}
                onChange={(e) => setDomain(e.target.value as TaskDomain)}
                sx={{ bgcolor: '#fff' }}
              >
                {targetPerms.creatableDomains.map((d) => (
                  <MenuItem key={d} value={d}>
                    {DOMAIN_STYLE[d].label}
                  </MenuItem>
                ))}
              </TextField>
            </Box>

            <Box>
              <Button
                size="small"
                variant="text"
                sx={{ p: 0, fontSize: 12, minWidth: 0 }}
                onClick={() => setShowAdvanced((v) => !v)}
              >
                {showAdvanced ? '▲ 收起更多排期属性' : '▼ 展开更多排期属性（迭代 / 分类 / 关联需求 / 阶段）'}
              </Button>
              <Collapse in={showAdvanced}>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.2, mt: 1.1 }}>
                  <TextField
                    select
                    label="所属迭代"
                    size="small"
                    value={iterationId}
                    onChange={(e) => setIterationId(e.target.value)}
                    sx={{ bgcolor: '#fff' }}
                  >
                    <MenuItem value="">未分配迭代</MenuItem>
                    {(targetProject?.iterations || []).map((it) => (
                      <MenuItem key={it.id} value={it.id}>
                        {it.name}
                      </MenuItem>
                    ))}
                  </TextField>

                  <TextField
                    select
                    label="任务父子分类（选填）"
                    size="small"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    sx={{ bgcolor: '#fff' }}
                  >
                    <MenuItem value="">未分类</MenuItem>
                    {(targetProject?.categories || []).map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {formatIndentedCategoryLabel(c)}
                      </MenuItem>
                    ))}
                  </TextField>

                  <TextField
                    select
                    label="关联业务需求（选填）"
                    size="small"
                    value={reqId}
                    onChange={(e) => setReqId(e.target.value)}
                    sx={{ bgcolor: '#fff' }}
                  >
                    <MenuItem value="">无关联需求</MenuItem>
                    {projectReqs.map((r) => (
                      <MenuItem key={r.id} value={r.id}>
                        [{r.code}] {r.title}
                      </MenuItem>
                    ))}
                  </TextField>

                  {targetProject?.type === 'CONTRACT' ? (
                    <TextField
                      select
                      label="所属项目阶段"
                      size="small"
                      value={phaseId}
                      onChange={(e) => setPhaseId(e.target.value)}
                      sx={{ bgcolor: '#fff' }}
                    >
                      {targetProject.phases.map((ph) => (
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
                      value={milestoneId}
                      onChange={(e) => setMilestoneId(e.target.value)}
                      sx={{ bgcolor: '#fff' }}
                    >
                      <MenuItem value="">无</MenuItem>
                      {(targetProject?.milestones || []).map((ms) => (
                        <MenuItem key={ms.id} value={ms.id}>
                          {ms.name}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                </Box>
              </Collapse>
            </Box>
          </Box>
        )}

        {/* Assignee, Status, Domain (for TEAM) & Priority */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: mode === 'TEAM' ? '1fr 1fr 1fr 1fr' : '1fr 1fr 1fr' },
            gap: 1.2,
          }}
        >
          <TextField
            select
            label="执行人"
            size="small"
            disabled={mode === 'PRIVATE'}
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
          >
            {mode !== 'PRIVATE' && <MenuItem value="">暂不指派</MenuItem>}
            {users.map((u) => (
              <MenuItem key={u.id} value={u.id}>
                {u.displayName} (@{u.username})
              </MenuItem>
            ))}
          </TextField>

          {mode === 'TEAM' && (
            <TextField
              select
              label="职能标签"
              size="small"
              value={domain}
              onChange={(e) => setDomain(e.target.value as TaskDomain)}
            >
              {(['GENERAL', 'PRODUCT', 'UI', 'FRONTEND', 'BACKEND', 'INTEGRATION'] as TaskDomain[]).map((d) => (
                <MenuItem key={d} value={d}>
                  {DOMAIN_STYLE[d].label}
                </MenuItem>
              ))}
            </TextField>
          )}

          <TextField
            select
            label="初始状态"
            size="small"
            value={status}
            onChange={(e) => setStatus(e.target.value as TaskStatus)}
          >
            <MenuItem value="IN_PROGRESS">进行中（正在做）</MenuItem>
            <MenuItem value="TODO">待开始（计划做）</MenuItem>
            <MenuItem value="DONE">已完成</MenuItem>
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
        </Box>

        {/* Dates & Estimated Hours */}
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 1.2 }}>
          <TextField
            label="计划开始"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <TextField
            label="计划截止"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
          <TextField
            label="预计工时 (h)"
            type="number"
            size="small"
            inputProps={{ min: 0, step: 0.5 }}
            value={estimatedHours}
            onChange={(e) => setEstimatedHours(Math.max(0, Number(e.target.value) || 0))}
          />
        </Box>

        {/* Description */}
        <TextField
          label="简要说明（选填）"
          placeholder="补充背景、协作人或产出说明..."
          size="small"
          multiline
          minRows={2}
          maxRows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>取消</Button>
        <Button
          variant="contained"
          disabled={submitting || !title.trim()}
          onClick={handleSubmit}
          sx={
            mode === 'TEAM'
              ? { bgcolor: '#00695c', '&:hover': { bgcolor: '#004d40' } }
              : undefined
          }
        >
          {submitting
            ? '创建中...'
            : mode === 'TEAM'
              ? '创建团队日常事务'
              : mode === 'PROJECT'
                ? '创建项目任务'
                : '存入个人收集箱'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
