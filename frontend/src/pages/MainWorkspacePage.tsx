import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Avatar,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Fab,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Snackbar,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { apiFetch, getStoredToken } from '../api/client';
import { AdminUsersDialog } from '../components/admin/AdminUsersDialog';
import { LongSpanGantt } from '../components/gantt/LongSpanGantt';
import { MobileDualGantt } from '../components/gantt/MobileDualGantt';
import { BugTrackerBoard } from '../components/project/BugTrackerBoard';
import { HoursSummaryStrip } from '../components/project/HoursSummaryStrip';
import { IterationSelector } from '../components/project/IterationSelector';
import { ProjectMembersDialog } from '../components/project/ProjectMembersDialog';
import { ProjectStatsPanel } from '../components/project/ProjectStatsPanel';
import { RequirementsBoard } from '../components/project/RequirementsBoard';
import { TaskListBoard } from '../components/project/TaskListBoard';
import { WeeklyReportPanel } from '../components/report/WeeklyReportPanel';
import { TaskDetailDrawer } from '../components/task/TaskDetailDrawer';
import { useAuth } from '../context/AuthContext';
import { useProjectPermissions } from '../hooks/useProjectPermissions';
import { DOMAIN_STYLE, ROLE_LABELS } from '../theme/m3Theme';
import {
  HoursSummary,
  ProjectInfo,
  ProjectType,
  RequirementInfo,
  TaskDomain,
  TaskInfo,
  TaskPriority,
  UserInfo,
} from '../types/models';

type NavKey = 'inbox' | 'today' | 'next7days' | 'my' | 'history' | 'weekly' | `proj:${string}`;
type ProjectViewTab = 'reqs' | 'list' | 'gantt' | 'bugs' | 'stats';

export const MainWorkspacePage: React.FC = () => {
  const { user, logout, refreshMe } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [directory, setDirectory] = useState<UserInfo[]>([]);
  const [nav, setNav] = useState<NavKey>('today');
  const [mobileTab, setMobileTab] = useState<'today' | 'projects' | 'gantt' | 'profile'>('projects');
  const [projView, setProjView] = useState<ProjectViewTab>('gantt');
  const [showArchivedNav, setShowArchivedNav] = useState(false);
  const [headerExpanded, setHeaderExpanded] = useState<boolean>(() => !isMobile);

  useEffect(() => {
    setHeaderExpanded(!isMobile);
  }, [isMobile]);

  const [selectedIterationId, setSelectedIterationId] = useState<string>('ALL');
  const [domainFilter, setDomainFilter] = useState<TaskDomain | 'ALL'>('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('ALL');
  const [reqFilter, setReqFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE_ONLY' | 'DONE'>('ALL');
  const [keyword, setKeyword] = useState('');
  const [reqStatusScope, setReqStatusScope] = useState<'ALL' | 'ACTIVE' | 'HISTORY'>('ALL');
  const [reqKeyword, setReqKeyword] = useState('');

  const [tasks, setTasks] = useState<TaskInfo[]>([]);
  const [requirements, setRequirements] = useState<RequirementInfo[]>([]);
  const [hoursSummary, setHoursSummary] = useState<HoursSummary | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  // Dialogs
  const [adminOpen, setAdminOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // New Project form
  const [npName, setNpName] = useState('');
  const [npDesc, setNpDesc] = useState('');
  const [npType, setNpType] = useState<ProjectType>('CONTRACT');
  const [npStart, setNpStart] = useState(new Date().toISOString().slice(0, 10));
  const [npEnd, setNpEnd] = useState(
    new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
  );

  // New Task form
  const [ntTitle, setNtTitle] = useState('');
  const [ntDomain, setNtDomain] = useState<TaskDomain>('FRONTEND');
  const [ntPhaseId, setNtPhaseId] = useState('');
  const [ntMilestoneId, setNtMilestoneId] = useState('');
  const [ntIterationId, setNtIterationId] = useState('');
  const [ntReqId, setNtReqId] = useState('');
  const [ntAssigneeId, setNtAssigneeId] = useState('');
  const [ntPriority, setNtPriority] = useState<TaskPriority>('MEDIUM');
  const [ntStart, setNtStart] = useState(new Date().toISOString().slice(0, 10));
  const [ntEnd, setNtEnd] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  );
  const [ntEst, setNtEst] = useState(16);

  // Profile form
  const [profName, setProfName] = useState(user?.displayName || '');
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');

  const activeProjectId = nav.startsWith('proj:') ? nav.slice(5) : null;
  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || null,
    [projects, activeProjectId],
  );

  const perms = useProjectPermissions(activeProject, user);

  const loadProjectsAndUsers = useCallback(async () => {
    const [pList, uList] = await Promise.all([
      apiFetch<ProjectInfo[]>('/projects?includeArchived=true'),
      apiFetch<UserInfo[]>('/users'),
    ]);
    setProjects(pList);
    setDirectory(uList);
    setNav((cur) => {
      if (cur === 'today' && pList.length > 0) {
        const firstActive = pList.find((p) => p.status !== 'ARCHIVED') || pList[0];
        return `proj:${firstActive.id}`;
      }
      return cur;
    });
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    if (activeProjectId) {
      const qs = new URLSearchParams({
        scope: 'project',
        projectId: activeProjectId,
        iterationId: selectedIterationId,
        domain: domainFilter,
        assigneeId: assigneeFilter,
        requirementId: reqFilter,
        status: statusFilter,
        ...(keyword.trim() ? { q: keyword.trim() } : {}),
      });
      const reqQs = new URLSearchParams({
        iterationId: selectedIterationId,
        statusScope: reqStatusScope,
        ...(reqKeyword.trim() ? { q: reqKeyword.trim() } : {}),
      });
      const [tList, rList, hSum, freshProj, iters] = await Promise.all([
        apiFetch<TaskInfo[]>(`/tasks?${qs.toString()}`),
        apiFetch<RequirementInfo[]>(`/projects/${activeProjectId}/requirements?${reqQs.toString()}`),
        apiFetch<HoursSummary>(
          `/projects/${activeProjectId}/hours-summary?iterationId=${selectedIterationId}`,
        ),
        apiFetch<ProjectInfo>(`/projects/${activeProjectId}`),
        apiFetch<any[]>(`/projects/${activeProjectId}/iterations`),
      ]);
      setTasks(tList);
      setRequirements(rList);
      setHoursSummary(hSum);
      setProjects((prev) =>
        prev.map((p) => (p.id === activeProjectId ? { ...freshProj, iterations: iters } : p)),
      );
    } else if (nav === 'weekly') {
      setTasks([]);
      setRequirements([]);
      setHoursSummary(null);
    } else {
      const qs = new URLSearchParams({
        scope: nav,
        domain: domainFilter,
        status: nav === 'history' ? 'DONE' : statusFilter,
        ...(keyword.trim() ? { q: keyword.trim() } : {}),
      });
      const tList = await apiFetch<TaskInfo[]>(`/tasks?${qs.toString()}`);
      setTasks(tList);
      setRequirements([]);
      setHoursSummary(null);
    }
  }, [
    user,
    nav,
    activeProjectId,
    selectedIterationId,
    domainFilter,
    assigneeFilter,
    reqFilter,
    statusFilter,
    keyword,
    reqStatusScope,
    reqKeyword,
  ]);

  useEffect(() => {
    loadProjectsAndUsers().catch((e) => setToastMsg(e.message));
  }, [loadProjectsAndUsers]);

  useEffect(() => {
    loadWorkspaceData().catch((e) => setToastMsg(e.message));
  }, [loadWorkspaceData]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) || null,
    [tasks, selectedTaskId],
  );

  const selectProject = (projId: string) => {
    setNav(`proj:${projId}`);
    setSelectedIterationId('ALL');
    setDomainFilter('ALL');
    setAssigneeFilter('ALL');
    setReqFilter('ALL');
  };

  const openNewTaskDialog = (presetReq?: RequirementInfo) => {
    if (activeProject) {
      if (perms.creatableDomains.length === 0) {
        setToastMsg('当前角色仅可提交联调 Bug 或个人收集箱待办；新建研发任务需项目经理或领域负责人权限');
        return;
      }
      setNtDomain(perms.creatableDomains[0]);
      setNtPhaseId(presetReq?.phaseId || activeProject.phases[2]?.id || activeProject.phases[0]?.id || '');
      setNtMilestoneId(presetReq?.milestoneId || activeProject.milestones[0]?.id || '');
      setNtIterationId(
        presetReq?.iterationId ||
          (selectedIterationId !== 'ALL' ? selectedIterationId : activeProject.iterations[0]?.id || ''),
      );
      setNtReqId(presetReq?.id || '');
      setNtAssigneeId(user?.id || '');
    } else {
      setNtDomain('GENERAL');
      setNtReqId('');
    }
    setNtTitle('');
    setNewTaskOpen(true);
  };

  const handleCreateProject = async () => {
    if (!npName.trim()) return;
    try {
      const created = await apiFetch<ProjectInfo>('/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: npName,
          description: npDesc,
          type: npType,
          startDate: npStart,
          endDate: npEnd,
        }),
      });
      setNewProjOpen(false);
      setNpName('');
      setNpDesc('');
      await loadProjectsAndUsers();
      selectProject(created.id);
      setToastMsg(`项目「${created.name}」已创建`);
    } catch (e: any) {
      setToastMsg(e.message);
    }
  };

  const handleCreateTask = async () => {
    if (!ntTitle.trim()) return;
    try {
      const created = await apiFetch<TaskInfo>('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          projectId: activeProject ? activeProject.id : null,
          iterationId: activeProject ? ntIterationId || null : null,
          requirementId: activeProject ? ntReqId || null : null,
          phaseId: activeProject?.type === 'CONTRACT' ? ntPhaseId || null : null,
          milestoneId: activeProject?.type === 'NON_CONTRACT' ? ntMilestoneId || null : null,
          kind: 'TASK',
          title: ntTitle.trim(),
          domain: activeProject ? ntDomain : 'GENERAL',
          priority: ntPriority,
          assigneeId: activeProject ? ntAssigneeId || null : user?.id,
          startDate: ntStart || null,
          endDate: ntEnd || null,
          estimatedHours: ntEst,
        }),
      });
      setNewTaskOpen(false);
      await loadWorkspaceData();
      setSelectedTaskId(created.id);
      setToastMsg(activeProject ? '任务已创建并同步甘特图' : '已存入您的个人收集箱');
    } catch (e: any) {
      setToastMsg(e.message);
    }
  };

  const handleExportCsv = () => {
    if (!activeProject) return;
    const token = getStoredToken();
    const url = `/api/projects/${activeProject.id}/export/csv?iterationId=${selectedIterationId}${token ? `&token=${encodeURIComponent(token)}` : ''}`;
    window.open(url, '_blank');
  };

  const activeProjects = projects.filter((p) => p.status !== 'ARCHIVED');
  const archivedProjects = projects.filter((p) => p.status === 'ARCHIVED');
  const devAndBugTasks = tasks;
  const onlyBugs = tasks.filter((t) => t.kind === 'BUG');

  // Mobile Tab Routing Helper
  const handleMobileTabChange = (nextTab: 'today' | 'projects' | 'gantt' | 'profile') => {
    setMobileTab(nextTab);
    if (nextTab === 'today') {
      setNav('today');
    } else if (nextTab === 'projects' || nextTab === 'gantt') {
      if (!activeProjectId && projects.length > 0) {
        const first = activeProjects[0] || projects[0];
        selectProject(first.id);
      }
      setProjView(nextTab === 'gantt' ? 'gantt' : 'list');
    }
  };

  return (
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', bgcolor: 'background.default' }}>
      <Box sx={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
        {/* PC Left Navigation Drawer */}
        {!isMobile && (
          <Box
            component="aside"
            sx={{
              width: 256,
              bgcolor: '#f0f4f9',
              borderRight: '1px solid',
              borderColor: 'divider',
              display: 'flex',
              flexDirection: 'column',
              p: 1.5,
              flexShrink: 0,
              overflowY: 'auto',
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, px: 1, py: 0.8, mb: 1 }}>
              <Box
                sx={{
                  width: 34,
                  height: 34,
                  borderRadius: 2.2,
                  bgcolor: 'primary.main',
                  color: '#fff',
                  display: 'grid',
                  placeItems: 'center',
                  fontWeight: 700,
                  fontSize: 16,
                }}
              >
                咚
              </Box>
              <Box>
                <Typography variant="subtitle1" fontWeight={700} lineHeight={1.2}>
                  咚咚清单
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  多迭代 · 需求 · 甘特协同
                </Typography>
              </Box>
            </Box>

            <List dense disablePadding>
              {[
                { key: 'inbox' as NavKey, label: '📥 个人收集箱 (私密)' },
                { key: 'today' as NavKey, label: '📅 今天 & 逾期预警' },
                { key: 'next7days' as NavKey, label: '🗓 最近 7 天排期' },
                { key: 'my' as NavKey, label: '👤 我负责的任务/Bug' },
                { key: 'weekly' as NavKey, label: '📝 本周工作周报' },
                { key: 'history' as NavKey, label: '🏛 已完成历史台账' },
              ].map((item) => (
                <ListItemButton
                  key={item.key}
                  selected={nav === item.key}
                  onClick={() => setNav(item.key)}
                  sx={{
                    borderRadius: 99,
                    mb: 0.3,
                    '&.Mui-selected': { bgcolor: '#c2e7ff', color: '#001d35', fontWeight: 700 },
                  }}
                >
                  <ListItemText primary={item.label} primaryTypographyProps={{ fontSize: 13.5, fontWeight: nav === item.key ? 700 : 500 }} />
                </ListItemButton>
              ))}
            </List>

            <Divider sx={{ my: 1.2 }} />
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 1, mb: 0.6 }}>
              <Typography variant="caption" fontWeight={700} color="text.secondary">
                进行中项目（全员透明）
              </Typography>
              {(user?.isSystemAdmin || user?.canCreateProject) && (
                <Button size="small" sx={{ minWidth: 0, px: 1, py: 0.1, fontSize: 11.5 }} onClick={() => setNewProjOpen(true)}>
                  + 新建
                </Button>
              )}
            </Box>

            <List dense disablePadding>
              {activeProjects.map((p) => {
                const selected = nav === `proj:${p.id}`;
                return (
                  <ListItemButton
                    key={p.id}
                    selected={selected}
                    onClick={() => selectProject(p.id)}
                    sx={{
                      borderRadius: 99,
                      mb: 0.3,
                      '&.Mui-selected': { bgcolor: '#c2e7ff', color: '#001d35' },
                    }}
                  >
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        bgcolor: p.type === 'CONTRACT' ? 'primary.main' : '#7b1fa2',
                        mr: 1,
                        flexShrink: 0,
                      }}
                    />
                    <ListItemText
                      primary={p.name}
                      primaryTypographyProps={{ noWrap: true, fontSize: 13, fontWeight: selected ? 700 : 500 }}
                    />
                    <Chip
                      size="small"
                      label={p.type === 'CONTRACT' ? '合同' : '非合同'}
                      sx={{ height: 18, fontSize: 10, bgcolor: '#fff' }}
                    />
                  </ListItemButton>
                );
              })}
            </List>

            {archivedProjects.length > 0 && (
              <Box sx={{ mt: 1 }}>
                <Button
                  size="small"
                  color="inherit"
                  onClick={() => setShowArchivedNav((s) => !s)}
                  sx={{ fontSize: 11.5, color: 'text.secondary', justifyContent: 'flex-start', width: '100%' }}
                >
                  {showArchivedNav ? '▼' : '▸'} 📦 历史结项归档项目 ({archivedProjects.length})
                </Button>
                {showArchivedNav && (
                  <List dense disablePadding>
                    {archivedProjects.map((p) => (
                      <ListItemButton
                        key={p.id}
                        selected={nav === `proj:${p.id}`}
                        onClick={() => selectProject(p.id)}
                        sx={{ borderRadius: 99, pl: 2.5 }}
                      >
                        <ListItemText
                          primary={p.name}
                          primaryTypographyProps={{ noWrap: true, fontSize: 12.5, color: 'text.secondary' }}
                        />
                      </ListItemButton>
                    ))}
                  </List>
                )}
              </Box>
            )}

            <Box sx={{ mt: 'auto', pt: 1.5, borderTop: '1px solid', borderColor: 'divider', display: 'flex', flexDirection: 'column', gap: 0.8 }}>
              {user?.isSystemAdmin && (
                <Button
                  variant="outlined"
                  size="small"
                  onClick={() => setAdminOpen(true)}
                  sx={{ bgcolor: '#fff', justifyContent: 'flex-start' }}
                >
                  🛡 用户注册审核 & 邀请码
                </Button>
              )}
              <Box
                onClick={() => {
                  setProfName(user?.displayName || '');
                  setProfileOpen(true);
                }}
                sx={{
                  p: 1,
                  borderRadius: 2.5,
                  bgcolor: '#fff',
                  border: '1px solid',
                  borderColor: 'divider',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  cursor: 'pointer',
                }}
              >
                <Avatar sx={{ width: 30, height: 30, fontSize: 13, bgcolor: 'primary.light', color: 'primary.dark', fontWeight: 700 }}>
                  {user?.displayName?.[0]}
                </Avatar>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="body2" fontWeight={700} noWrap>
                    {user?.displayName}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap display="block">
                    {activeProject
                      ? perms.roles.map((r) => ROLE_LABELS[r]).join(' + ') || '项目只读查看'
                      : `@${user?.username}`}
                  </Typography>
                </Box>
              </Box>
            </Box>
          </Box>
        )}

        {/* Center Main Workspace */}
        <Box
          component="main"
          sx={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
            overflow: { xs: 'auto', md: 'hidden' },
          }}
        >
          {/* Mobile Profile View */}
          {isMobile && mobileTab === 'profile' ? (
            <Box sx={{ p: 2, overflowY: 'auto', pb: 10, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Typography variant="h6" fontWeight={700}>
                我的工作台
              </Typography>
              <Box sx={{ p: 2, bgcolor: '#fff', borderRadius: 3, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Avatar sx={{ width: 44, height: 44, bgcolor: 'primary.main' }}>{user?.displayName?.[0]}</Avatar>
                <Box>
                  <Typography fontWeight={700}>{user?.displayName}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    @{user?.username} · {user?.email}
                  </Typography>
                </Box>
              </Box>
              <Button variant="outlined" sx={{ bgcolor: '#fff' }} onClick={() => { setNav('weekly'); setMobileTab('today'); }}>
                📝 一键生成本周工作周报
              </Button>
              <Button variant="outlined" sx={{ bgcolor: '#fff' }} onClick={() => { setNav('inbox'); setMobileTab('today'); }}>
                📥 查看个人收集箱（私密待办）
              </Button>
              <Button variant="outlined" sx={{ bgcolor: '#fff' }} onClick={() => { setNav('history'); setMobileTab('today'); }}>
                🏛 查看全部已完成历史任务台账
              </Button>
              {(user?.isSystemAdmin || user?.canCreateProject) && (
                <Button variant="outlined" sx={{ bgcolor: '#fff' }} onClick={() => setNewProjOpen(true)}>
                  + 新建项目
                </Button>
              )}
              {user?.isSystemAdmin && (
                <Button variant="outlined" color="warning" sx={{ bgcolor: '#fff' }} onClick={() => setAdminOpen(true)}>
                  🛡 用户注册审核 & 邀请码
                </Button>
              )}
              <Button variant="outlined" color="error" sx={{ bgcolor: '#fff' }} onClick={logout}>
                退出登录
              </Button>
            </Box>
          ) : (
            <>
              {/* Workspace Top Header */}
              <Box
                sx={{
                  bgcolor: '#fff',
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                  px: { xs: 1.5, md: 2.5 },
                  py: headerExpanded ? 1.3 : 0.9,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: headerExpanded ? 1.1 : 0.7,
                  flexShrink: 0,
                }}
              >
                {/* Mobile Project Switcher Pills (only shown when expanded or when switching projects) */}
                {isMobile && headerExpanded && (mobileTab === 'projects' || mobileTab === 'gantt') && (
                  <Box sx={{ display: 'flex', gap: 0.8, overflowX: 'auto', pb: 0.3 }}>
                    {projects.map((p) => (
                      <Chip
                        key={p.id}
                        size="small"
                        label={`${p.name}${p.status === 'ARCHIVED' ? '(归档)' : ''}`}
                        color={activeProjectId === p.id ? 'primary' : 'default'}
                        variant={activeProjectId === p.id ? 'filled' : 'outlined'}
                        onClick={() => selectProject(p.id)}
                      />
                    ))}
                  </Box>
                )}

                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 0.8 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap', minWidth: 0, flex: 1 }}>
                    <Typography variant={isMobile ? 'subtitle1' : 'h6'} fontWeight={700} noWrap sx={{ maxWidth: isMobile ? 190 : 'none' }}>
                      {activeProject
                        ? activeProject.name
                        : {
                            inbox: '📥 个人收集箱（仅自己可见）',
                            today: '📅 今天 & 逾期预警',
                            next7days: '🗓 最近 7 天排期',
                            my: '👤 我负责的任务与 Bug',
                            weekly: '📝 工作周报一键总结（个人 / 团队）',
                            history: '🏛 已完成历史数据台账',
                          }[nav as string]}
                    </Typography>

                    {/* Compact Hours Pill when header is collapsed so user still sees Total & My hours at a glance */}
                    {activeProject && !headerExpanded && hoursSummary && (
                      <Chip
                        size="small"
                        className="tnum"
                        label={`总 ${hoursSummary.total.estimatedHours}/${hoursSummary.total.actualHours}h · 我 ${hoursSummary.mine.estimatedHours}/${hoursSummary.mine.actualHours}h`}
                        onClick={() => setHeaderExpanded(true)}
                        sx={{ height: 22, fontSize: 11, bgcolor: '#e8f0fe', color: '#041e49' }}
                      />
                    )}

                    {activeProject && headerExpanded && (
                      <>
                        <Chip
                          size="small"
                          label={activeProject.type === 'CONTRACT' ? '合同项目 · 5阶段' : '非合同 · 时间节点'}
                          sx={{
                            bgcolor: activeProject.type === 'CONTRACT' ? 'primary.light' : '#e8def8',
                            color: activeProject.type === 'CONTRACT' ? '#041e49' : '#1d192b',
                          }}
                        />
                        <Chip
                          size="small"
                          className="tnum"
                          variant="outlined"
                          label={`${activeProject.startDate} ~ ${activeProject.endDate}`}
                        />
                        {activeProject.status === 'ARCHIVED' && (
                          <Chip size="small" color="warning" label="📦 历史归档只读保护中" />
                        )}
                        <Chip
                          size="small"
                          variant="outlined"
                          color="primary"
                          label={`我的角色: ${perms.roles.map((r) => ROLE_LABELS[r]).join('+') || '只读查看'}`}
                          onClick={() => setMembersOpen(true)}
                        />
                      </>
                    )}
                  </Box>

                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
                    <Button
                      size="small"
                      variant={headerExpanded ? 'outlined' : 'contained'}
                      color={headerExpanded ? 'inherit' : 'primary'}
                      onClick={() => setHeaderExpanded((v) => !v)}
                      sx={{
                        py: 0.25,
                        px: 1.2,
                        fontSize: 11.5,
                        minWidth: 'auto',
                        bgcolor: headerExpanded ? '#f0f4f9' : 'primary.light',
                        color: headerExpanded ? 'text.secondary' : '#041e49',
                        '&:hover': { bgcolor: headerExpanded ? '#e2e8f0' : '#c2e7ff' },
                      }}
                    >
                      {headerExpanded ? '收起顶部 ▲' : '展开筛选/工时 ▼'}
                    </Button>

                    {activeProject && !isMobile && (
                      <ToggleButtonGroup
                        size="small"
                        exclusive
                        value={projView}
                        onChange={(_, v) => v && setProjView(v)}
                        sx={{
                          '& .MuiToggleButton-root': {
                            px: 1.8,
                            py: 0.5,
                            fontSize: 13,
                          },
                        }}
                      >
                        <ToggleButton value="reqs">需求池</ToggleButton>
                        <ToggleButton value="list">任务清单</ToggleButton>
                        <ToggleButton value="gantt">甘特图</ToggleButton>
                        <ToggleButton value="bugs">Bug({onlyBugs.length})</ToggleButton>
                        <ToggleButton value="stats">工时统计</ToggleButton>
                      </ToggleButtonGroup>
                    )}
                  </Box>
                </Box>

                {/* Mobile Compact View Switcher Row (Always visible even when header is collapsed) */}
                {activeProject && isMobile && (
                  <ToggleButtonGroup
                    fullWidth
                    size="small"
                    exclusive
                    value={projView}
                    onChange={(_, v) => v && setProjView(v)}
                    sx={{
                      '& .MuiToggleButton-root': {
                        px: 0.6,
                        py: 0.4,
                        fontSize: 11.5,
                      },
                    }}
                  >
                    <ToggleButton value="reqs">需求池</ToggleButton>
                    <ToggleButton value="list">清单</ToggleButton>
                    <ToggleButton value="gantt">甘特图</ToggleButton>
                    <ToggleButton value="bugs">Bug({onlyBugs.length})</ToggleButton>
                    <ToggleButton value="stats">工时</ToggleButton>
                  </ToggleButtonGroup>
                )}

                {/* Collapsible Section: Iteration Selector, Hours Summary Strip & Filter Toolbar */}
                {headerExpanded && (
                  <>
                    {activeProject && (
                      <IterationSelector
                        projectId={activeProject.id}
                        iterations={activeProject.iterations}
                        selectedIterationId={selectedIterationId}
                        canManage={perms.canManageIterations}
                        onSelect={setSelectedIterationId}
                        onChanged={loadWorkspaceData}
                      />
                    )}

                    {activeProject && user && (
                      <HoursSummaryStrip
                        summary={hoursSummary}
                        currentUserId={user.id}
                        selectedAssigneeId={assigneeFilter}
                        selectedDomain={domainFilter}
                        onToggleAssignee={(uid) =>
                          setAssigneeFilter((cur) => (cur === uid ? 'ALL' : uid))
                        }
                        onToggleDomain={(dom) => setDomainFilter(dom)}
                      />
                    )}

                    {(!activeProject && nav !== 'weekly' || (activeProject && projView !== 'reqs' && projView !== 'stats')) && (
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7, flexWrap: 'wrap' }}>
                          {(['ALL', 'PRODUCT', 'UI', 'FRONTEND', 'BACKEND', 'INTEGRATION', 'GENERAL'] as const).map(
                            (d) => (
                              <Chip
                                key={d}
                                size="small"
                                label={d === 'ALL' ? '全部领域' : DOMAIN_STYLE[d].label}
                                color={domainFilter === d ? 'primary' : 'default'}
                                variant={domainFilter === d ? 'filled' : 'outlined'}
                                onClick={() => setDomainFilter(d)}
                              />
                            ),
                          )}
                          {assigneeFilter !== 'ALL' && (
                            <Chip
                              size="small"
                              color="primary"
                              label={`人员筛选 ✕`}
                              onClick={() => setAssigneeFilter('ALL')}
                            />
                          )}
                          {reqFilter !== 'ALL' && (
                            <Chip
                              size="small"
                              color="secondary"
                              label={`需求筛选 ✕`}
                              onClick={() => setReqFilter('ALL')}
                            />
                          )}
                          <TextField
                            size="small"
                            placeholder="搜索任务/历史记录..."
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                            sx={{ width: 170, '& .MuiInputBase-input': { py: 0.4, fontSize: 12 } }}
                          />
                          {nav !== 'history' && (
                            <TextField
                              select
                              size="small"
                              value={statusFilter}
                              onChange={(e) => setStatusFilter(e.target.value as any)}
                              sx={{ width: 135, '& .MuiSelect-select': { py: 0.4, fontSize: 12 } }}
                            >
                              <MenuItem value="ALL">含已完成历史</MenuItem>
                              <MenuItem value="ACTIVE_ONLY">仅看未完成</MenuItem>
                              <MenuItem value="DONE">仅看已完成历史</MenuItem>
                            </TextField>
                          )}
                        </Box>

                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                          {activeProject && (
                            <>
                              <Button size="small" variant="outlined" onClick={() => setMembersOpen(true)}>
                                成员与角色 ({activeProject.members.length})
                              </Button>
                              <Button size="small" variant="outlined" onClick={handleExportCsv}>
                                导出 CSV
                              </Button>
                            </>
                          )}
                          {!isMobile && (
                            <Button
                              size="small"
                              variant="contained"
                              disabled={Boolean(activeProject && perms.creatableDomains.length === 0)}
                              onClick={() => openNewTaskDialog()}
                            >
                              + 新建任务
                            </Button>
                          )}
                        </Box>
                      </Box>
                    )}
                  </>
                )}
              </Box>

              {/* Scrollable Main View Content */}
              <Box sx={{ flex: { xs: 'none', md: 1 }, overflow: { xs: 'visible', md: 'auto' }, p: { xs: 1.2, md: 2.2 }, pb: { xs: 12, md: 4 } }}>
                {nav === 'weekly' ? (
                  <WeeklyReportPanel projects={projects} onNotify={setToastMsg} />
                ) : !activeProject ? (
                  <TaskListBoard
                    project={null}
                    tasks={devAndBugTasks}
                    selectedTaskId={selectedTaskId}
                    canEditPhases={false}
                    canCheckTask={(t) =>
                      !t.projectId
                        ? t.creatorId === user?.id
                        : t.assigneeId === user?.id || Boolean(user?.isSystemAdmin)
                    }
                    canDirectCloseBug={() => Boolean(user?.isSystemAdmin)}
                    onSelectTask={(t) => setSelectedTaskId(t.id)}
                    onChanged={loadWorkspaceData}
                    onNotify={setToastMsg}
                  />
                ) : projView === 'reqs' ? (
                  <RequirementsBoard
                    project={activeProject}
                    requirements={requirements}
                    tasks={devAndBugTasks}
                    selectedIterationId={selectedIterationId}
                    canManageRequirements={perms.canManageRequirements}
                    canCreateTask={perms.creatableDomains.length > 0}
                    statusScope={reqStatusScope}
                    searchQuery={reqKeyword}
                    onStatusScopeChange={setReqStatusScope}
                    onSearchChange={setReqKeyword}
                    onSelectTask={(t) => setSelectedTaskId(t.id)}
                    onDecomposeTask={(req) => openNewTaskDialog(req)}
                    onFocusInGantt={(reqId) => {
                      setReqFilter(reqId);
                      setProjView('gantt');
                    }}
                    onChanged={loadWorkspaceData}
                  />
                ) : projView === 'list' ? (
                  <TaskListBoard
                    project={activeProject}
                    tasks={devAndBugTasks}
                    selectedTaskId={selectedTaskId}
                    canEditPhases={perms.canEditPhases}
                    canCheckTask={perms.canUpdateExecution}
                    canDirectCloseBug={perms.canVerifyOrCloseBug}
                    onSelectTask={(t) => setSelectedTaskId(t.id)}
                    onFilterRequirement={(rid) => setReqFilter(rid)}
                    onChanged={loadWorkspaceData}
                    onNotify={setToastMsg}
                  />
                ) : projView === 'gantt' ? (
                  isMobile ? (
                    <MobileDualGantt
                      project={activeProject}
                      tasks={devAndBugTasks}
                      onSelectTask={(t) => setSelectedTaskId(t.id)}
                    />
                  ) : (
                    <LongSpanGantt
                      project={activeProject}
                      tasks={devAndBugTasks}
                      requirements={requirements}
                      selectedTaskId={selectedTaskId}
                      canDragDomain={perms.canManageDomain}
                      onSelectTask={(t) => setSelectedTaskId(t.id)}
                      onChanged={loadWorkspaceData}
                      onNotify={setToastMsg}
                    />
                  )
                ) : projView === 'bugs' ? (
                  <BugTrackerBoard
                    project={activeProject}
                    bugs={onlyBugs}
                    allDevTasks={devAndBugTasks.filter((t) => t.kind === 'TASK')}
                    requirements={requirements}
                    users={directory}
                    selectedIterationId={selectedIterationId}
                    canSubmitBug={perms.canSubmitBug}
                    canVerifyOrCloseBug={perms.canVerifyOrCloseBug}
                    canUpdateBugExec={perms.canUpdateExecution}
                    onSelectBug={(b) => setSelectedTaskId(b.id)}
                    onChanged={loadWorkspaceData}
                    onNotify={setToastMsg}
                  />
                ) : (
                  <ProjectStatsPanel
                    summary={hoursSummary}
                    tasks={devAndBugTasks}
                    currentUserId={user?.id || ''}
                  />
                )}
              </Box>
            </>
          )}
        </Box>
      </Box>

      {/* Mobile FAB & Bottom Navigation Bar (M3) */}
      {isMobile && (
        <>
          {mobileTab !== 'profile' && (
            <Fab
              size="medium"
              color="primary"
              onClick={() => openNewTaskDialog()}
              sx={{ position: 'fixed', right: 14, bottom: 72, borderRadius: 3.5, zIndex: 20 }}
            >
              +
            </Fab>
          )}
          <BottomNavigation
            showLabels
            value={mobileTab}
            onChange={(_, v) => handleMobileTabChange(v)}
            sx={{ borderTop: '1px solid', borderColor: 'divider', bgcolor: '#f0f4f9', flexShrink: 0 }}
          >
            <BottomNavigationAction value="today" label="今日" icon={<span>📅</span>} />
            <BottomNavigationAction value="projects" label="项目" icon={<span>📁</span>} />
            <BottomNavigationAction value="gantt" label="甘特" icon={<span>📊</span>} />
            <BottomNavigationAction value="profile" label="我的" icon={<span>👤</span>} />
          </BottomNavigation>
        </>
      )}

      {/* Task / Bug Detail Drawer (PC Right Drawer / Mobile Bottom Sheet) */}
      <TaskDetailDrawer
        task={selectedTask}
        project={
          activeProject ||
          (selectedTask?.projectId ? projects.find((p) => p.id === selectedTask.projectId) || null : null)
        }
        allProjectTasks={devAndBugTasks}
        requirements={requirements}
        users={directory}
        canFullEdit={
          selectedTask
            ? !selectedTask.projectId
              ? selectedTask.creatorId === user?.id
              : perms.canManageDomain(selectedTask.domain)
            : false
        }
        canExecEdit={selectedTask ? perms.canUpdateExecution(selectedTask) : false}
        canVerifyBug={selectedTask ? perms.canVerifyOrCloseBug(selectedTask) : false}
        onClose={() => setSelectedTaskId(null)}
        onUpdated={loadWorkspaceData}
        onNotify={setToastMsg}
      />

      {/* Admin Users Approval & Invites Dialog */}
      <AdminUsersDialog open={adminOpen} onClose={() => setAdminOpen(false)} />

      {/* Project Members Multi-Role & Archive Dialog */}
      {activeProject && (
        <ProjectMembersDialog
          open={membersOpen}
          project={activeProject}
          allUsers={directory}
          canManage={perms.canManageProject}
          onClose={() => setMembersOpen(false)}
          onUpdated={async () => {
            await loadProjectsAndUsers();
            await loadWorkspaceData();
          }}
        />
      )}

      {/* New Project Dialog */}
      <Dialog open={newProjOpen} onClose={() => setNewProjOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>新建项目</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.8, pt: '12px !important' }}>
          <TextField label="项目名称" size="small" required fullWidth value={npName} onChange={(e) => setNpName(e.target.value)} />
          <TextField
            select
            label="项目类型"
            size="small"
            value={npType}
            onChange={(e) => setNpType(e.target.value as ProjectType)}
          >
            <MenuItem value="CONTRACT">合同项目（自动生成 5 大标准阶段：前期准备~终验）</MenuItem>
            <MenuItem value="NON_CONTRACT">非合同项目（自定义项目时间节点与任务节点）</MenuItem>
          </TextField>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.2 }}>
            <TextField
              label="开始日期"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              value={npStart}
              onChange={(e) => setNpStart(e.target.value)}
            />
            <TextField
              label="结束日期（支持跨年长周期）"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              value={npEnd}
              onChange={(e) => setNpEnd(e.target.value)}
            />
          </Box>
          <TextField
            label="项目简介（选填）"
            size="small"
            multiline
            minRows={2}
            value={npDesc}
            onChange={(e) => setNpDesc(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNewProjOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleCreateProject}>
            创建项目
          </Button>
        </DialogActions>
      </Dialog>

      {/* New Task Dialog */}
      <Dialog open={newTaskOpen} onClose={() => setNewTaskOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>
          {activeProject ? `新建研发任务 · ${activeProject.name}` : '新建个人收集箱待办'}
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.8, pt: '12px !important' }}>
          <TextField
            label="任务标题"
            size="small"
            required
            fullWidth
            value={ntTitle}
            onChange={(e) => setNtTitle(e.target.value)}
          />
          {activeProject && (
            <>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                <TextField
                  select
                  label="所属领域（受当前角色权限约束）"
                  size="small"
                  value={ntDomain}
                  onChange={(e) => setNtDomain(e.target.value as TaskDomain)}
                >
                  {perms.creatableDomains.map((d) => (
                    <MenuItem key={d} value={d}>
                      {DOMAIN_STYLE[d].label}
                    </MenuItem>
                  ))}
                </TextField>

                <TextField
                  select
                  label="所属迭代"
                  size="small"
                  value={ntIterationId}
                  onChange={(e) => setNtIterationId(e.target.value)}
                >
                  <MenuItem value="">未分配迭代</MenuItem>
                  {activeProject.iterations.map((it) => (
                    <MenuItem key={it.id} value={it.id}>
                      {it.name}
                    </MenuItem>
                  ))}
                </TextField>

                <TextField
                  select
                  label="关联业务需求（选填）"
                  size="small"
                  value={ntReqId}
                  onChange={(e) => setNtReqId(e.target.value)}
                >
                  <MenuItem value="">无关联需求</MenuItem>
                  {requirements.map((r) => (
                    <MenuItem key={r.id} value={r.id}>
                      [{r.code}] {r.title}
                    </MenuItem>
                  ))}
                </TextField>

                {activeProject.type === 'CONTRACT' ? (
                  <TextField
                    select
                    label="所属项目阶段"
                    size="small"
                    value={ntPhaseId}
                    onChange={(e) => setNtPhaseId(e.target.value)}
                  >
                    {activeProject.phases.map((ph) => (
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
                    value={ntMilestoneId}
                    onChange={(e) => setNtMilestoneId(e.target.value)}
                  >
                    <MenuItem value="">无</MenuItem>
                    {activeProject.milestones.map((ms) => (
                      <MenuItem key={ms.id} value={ms.id}>
                        {ms.name}
                      </MenuItem>
                    ))}
                  </TextField>
                )}

                <TextField
                  select
                  label="指派执行人"
                  size="small"
                  value={ntAssigneeId}
                  onChange={(e) => setNtAssigneeId(e.target.value)}
                >
                  <MenuItem value="">暂不指派</MenuItem>
                  {directory.map((u) => (
                    <MenuItem key={u.id} value={u.id}>
                      {u.displayName} (@{u.username})
                    </MenuItem>
                  ))}
                </TextField>

                <TextField
                  select
                  label="优先级"
                  size="small"
                  value={ntPriority}
                  onChange={(e) => setNtPriority(e.target.value as TaskPriority)}
                >
                  <MenuItem value="HIGH">高优先级</MenuItem>
                  <MenuItem value="MEDIUM">中优先级</MenuItem>
                  <MenuItem value="LOW">低优先级</MenuItem>
                </TextField>
              </Box>
            </>
          )}

          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 1.5 }}>
            <TextField
              label="计划开始"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              value={ntStart}
              onChange={(e) => setNtStart(e.target.value)}
            />
            <TextField
              label="计划截止"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              value={ntEnd}
              onChange={(e) => setNtEnd(e.target.value)}
            />
            <TextField
              label="预计工时 (h)"
              type="number"
              size="small"
              value={ntEst}
              onChange={(e) => setNtEst(Number(e.target.value) || 0)}
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNewTaskOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleCreateTask}>
            确认创建
          </Button>
        </DialogActions>
      </Dialog>

      {/* Personal Profile & Password Dialog */}
      <Dialog open={profileOpen} onClose={() => setProfileOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>个人中心与账号安全</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.8, pt: '12px !important' }}>
          <TextField
            label="显示姓名 / 昵称"
            size="small"
            value={profName}
            onChange={(e) => setProfName(e.target.value)}
          />
          <Button
            variant="outlined"
            size="small"
            onClick={async () => {
              await apiFetch('/auth/profile', {
                method: 'PATCH',
                body: JSON.stringify({ displayName: profName }),
              });
              await refreshMe();
              setToastMsg('昵称已更新');
            }}
          >
            保存昵称
          </Button>
          <Divider />
          <TextField
            label="原密码"
            type="password"
            size="small"
            value={oldPw}
            onChange={(e) => setOldPw(e.target.value)}
          />
          <TextField
            label="新密码（至少 6 位）"
            type="password"
            size="small"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
          />
          <Button
            variant="outlined"
            size="small"
            onClick={async () => {
              try {
                await apiFetch('/auth/password', {
                  method: 'PATCH',
                  body: JSON.stringify({ oldPassword: oldPw, newPassword: newPw }),
                });
                setOldPw('');
                setNewPw('');
                setToastMsg('密码修改成功');
              } catch (e: any) {
                setToastMsg(e.message);
              }
            }}
          >
            修改密码
          </Button>
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'space-between', px: 3 }}>
          <Button color="error" onClick={logout}>
            退出登录
          </Button>
          <Button onClick={() => setProfileOpen(false)}>关闭</Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(toastMsg)}
        autoHideDuration={2800}
        onClose={() => setToastMsg(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity="info" variant="filled" onClose={() => setToastMsg(null)}>
          {toastMsg}
        </Alert>
      </Snackbar>
    </Box>
  );
};
