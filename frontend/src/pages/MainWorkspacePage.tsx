import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { apiFetch, downloadWithAuth, IS_DEMO_MODE } from '../api/client';
import { getDemoUsersList, resetDemoData } from '../api/demoBackend';
import { AdminUsersDialog } from '../components/admin/AdminUsersDialog';
import { LongSpanGantt } from '../components/gantt/LongSpanGantt';
import { MobileDualGantt } from '../components/gantt/MobileDualGantt';
import { BugTrackerBoard } from '../components/project/BugTrackerBoard';
import { CategoryManagerDialog } from '../components/project/CategoryManagerDialog';
import { HoursSummaryStrip } from '../components/project/HoursSummaryStrip';
import { IterationSelector } from '../components/project/IterationSelector';
import { ProjectMembersDialog } from '../components/project/ProjectMembersDialog';
import { ProjectStatsPanel } from '../components/project/ProjectStatsPanel';
import { RequirementsBoard } from '../components/project/RequirementsBoard';
import { TaskListBoard } from '../components/project/TaskListBoard';
import { WeeklyReportPanel } from '../components/report/WeeklyReportPanel';
import { NewTaskDialog, NewTaskMode } from '../components/task/NewTaskDialog';
import { TaskDetailDrawer } from '../components/task/TaskDetailDrawer';
import { TeamDailyBoard } from '../components/workspace/TeamDailyBoard';
import { useAuth } from '../context/AuthContext';
import {
  computeProjectPermissions,
  useProjectPermissions,
} from '../hooks/useProjectPermissions';
import { DOMAIN_STYLE, ROLE_LABELS } from '../theme/m3Theme';
import {
  HoursSummary,
  ProjectInfo,
  ProjectType,
  RequirementInfo,
  TaskDomain,
  TaskInfo,
  UserInfo,
} from '../types/models';
import { formatIndentedCategoryLabel } from '../utils/categoryTree';
import { localTodayStr } from '../utils/date';

type NavKey = 'team_today' | 'inbox' | 'today' | 'next7days' | 'my' | 'history' | 'weekly' | `proj:${string}`;
type ProjectViewTab = 'reqs' | 'list' | 'gantt' | 'bugs' | 'stats';

const NAV_STORAGE_KEY = 'dd_gantt_last_nav';
const VALID_SMART_NAVS = new Set(['team_today', 'inbox', 'today', 'next7days', 'my', 'history', 'weekly']);
const VALID_PROJ_VIEWS = new Set<ProjectViewTab>(['reqs', 'list', 'gantt', 'bugs', 'stats']);

function parseInitialLocation(): { nav: NavKey; view: ProjectViewTab; taskId: string | null; hasUrlNav: boolean } {
  const sp = new URLSearchParams(window.location.search);
  const urlNav = sp.get('nav');
  const urlView = sp.get('view') as ProjectViewTab | null;
  const urlTask = sp.get('task');

  let nav: NavKey = 'team_today';
  let hasUrlNav = false;
  if (urlNav && (VALID_SMART_NAVS.has(urlNav) || urlNav.startsWith('proj:'))) {
    nav = urlNav as NavKey;
    hasUrlNav = true;
  } else {
    try {
      const saved = localStorage.getItem(NAV_STORAGE_KEY);
      if (saved && (VALID_SMART_NAVS.has(saved) || saved.startsWith('proj:'))) {
        nav = saved as NavKey;
      }
    } catch {
      // ignore storage error
    }
  }

  const view: ProjectViewTab = urlView && VALID_PROJ_VIEWS.has(urlView) ? urlView : 'gantt';
  return { nav, view, taskId: urlTask || null, hasUrlNav };
}

export const MainWorkspacePage: React.FC = () => {
  const { user, logout, refreshMe, loginWithToken, switchDemoUser } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const initialLoc = useMemo(() => parseInitialLocation(), []);

  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [directory, setDirectory] = useState<UserInfo[]>([]);
  const [nav, setNav] = useState<NavKey>(initialLoc.nav);
  const [mobileTab, setMobileTab] = useState<'team' | 'today' | 'projects' | 'gantt' | 'profile'>(() =>
    initialLoc.nav === 'team_today'
      ? 'team'
      : initialLoc.nav.startsWith('proj:')
        ? initialLoc.view === 'gantt'
          ? 'gantt'
          : 'projects'
        : 'today',
  );
  const [projView, setProjView] = useState<ProjectViewTab>(initialLoc.view);
  const [showArchivedNav, setShowArchivedNav] = useState(false);
  const [headerExpanded, setHeaderExpanded] = useState<boolean>(() => !isMobile);

  useEffect(() => {
    setHeaderExpanded(!isMobile);
  }, [isMobile]);

  const [selectedIterationId, setSelectedIterationId] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [domainFilter, setDomainFilter] = useState<TaskDomain | 'ALL'>('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'TEAM' | 'PROJECT'>('ALL');
  const [reqFilter, setReqFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE_ONLY' | 'DONE'>('ALL');
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [reqStatusScope, setReqStatusScope] = useState<'ALL' | 'ACTIVE' | 'HISTORY'>('ALL');
  const [reqKeyword, setReqKeyword] = useState('');
  const [debouncedReqKeyword, setDebouncedReqKeyword] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedKeyword(keyword), 250);
    return () => clearTimeout(t);
  }, [keyword]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedReqKeyword(reqKeyword), 250);
    return () => clearTimeout(t);
  }, [reqKeyword]);

  const [tasks, setTasks] = useState<TaskInfo[]>([]);
  const [allProjectTasks, setAllProjectTasks] = useState<TaskInfo[]>([]);
  const [requirements, setRequirements] = useState<RequirementInfo[]>([]);
  const [allProjectReqs, setAllProjectReqs] = useState<RequirementInfo[]>([]);
  const [crossProjectReqs, setCrossProjectReqs] = useState<RequirementInfo[]>([]);
  const [hoursSummary, setHoursSummary] = useState<HoursSummary | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(initialLoc.taskId);
  const [selectedTaskFallback, setSelectedTaskFallback] = useState<TaskInfo | null>(null);

  const didInitialNavRef = useRef(false);
  const loadSeqRef = useRef(0);
  const fromPopStateRef = useRef(false);
  const lastNavUrlRef = useRef<string>(`${initialLoc.nav}|${initialLoc.view}`);

  // Dialogs
  const [adminOpen, setAdminOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTaskMode, setNewTaskMode] = useState<NewTaskMode>('TEAM');
  const [newTaskPresetReq, setNewTaskPresetReq] = useState<RequirementInfo | undefined>(undefined);
  const [newTaskPresetCatId, setNewTaskPresetCatId] = useState<string | undefined>(undefined);
  const [newTaskPresetAssigneeId, setNewTaskPresetAssigneeId] = useState<string | undefined>(undefined);
  const [profileOpen, setProfileOpen] = useState(false);
  const [submittingDialog, setSubmittingDialog] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // New Project form
  const [npName, setNpName] = useState('');
  const [npDesc, setNpDesc] = useState('');
  const [npType, setNpType] = useState<ProjectType>('CONTRACT');
  const [npStart, setNpStart] = useState(localTodayStr());
  const [npEnd, setNpEnd] = useState(localTodayStr(180));

  // Profile form
  const [profName, setProfName] = useState(user?.displayName || '');
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');

  // Sync URL query params (pushState on view changes for real Back/Forward, replaceState for task drawer)
  useEffect(() => {
    try {
      localStorage.setItem(NAV_STORAGE_KEY, nav);
    } catch {
      // ignore storage error
    }
    const sp = new URLSearchParams();
    sp.set('nav', nav);
    if (nav.startsWith('proj:')) sp.set('view', projView);
    if (selectedTaskId) sp.set('task', selectedTaskId);
    const nextSearch = `?${sp.toString()}`;
    const nextUrl = `${window.location.pathname}${nextSearch}`;
    const navSignature = `${nav}|${nav.startsWith('proj:') ? projView : ''}`;
    const navChanged = navSignature !== lastNavUrlRef.current;
    lastNavUrlRef.current = navSignature;

    if (window.location.search !== nextSearch) {
      if (navChanged && !fromPopStateRef.current) {
        window.history.pushState(null, '', nextUrl);
      } else {
        window.history.replaceState(null, '', nextUrl);
      }
    }
    fromPopStateRef.current = false;
  }, [nav, projView, selectedTaskId]);

  useEffect(() => {
    const onPopState = () => {
      fromPopStateRef.current = true;
      const loc = parseInitialLocation();
      setNav(loc.nav);
      setProjView(loc.view);
      setSelectedTaskId(loc.taskId);
      setMobileTab(
        loc.nav === 'team_today'
          ? 'team'
          : loc.nav.startsWith('proj:')
            ? loc.view === 'gantt'
              ? 'gantt'
              : 'projects'
            : 'today',
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const activeProjectId = nav.startsWith('proj:') ? nav.slice(5) : null;
  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || null,
    [projects, activeProjectId],
  );

  const perms = useProjectPermissions(activeProject, user);

  const getTaskPerms = useCallback(
    (t: TaskInfo) => {
      const proj = t.projectId ? projects.find((p) => p.id === t.projectId) || null : null;
      return computeProjectPermissions(proj, user);
    },
    [projects, user],
  );

  const loadProjectsAndUsers = useCallback(async () => {
    const [pList, uList] = await Promise.all([
      apiFetch<ProjectInfo[]>('/projects?includeArchived=true'),
      apiFetch<UserInfo[]>('/users'),
    ]);
    setProjects(pList);
    setDirectory(uList);
    if (!didInitialNavRef.current) {
      didInitialNavRef.current = true;
      // If restored nav references a deleted/nonexistent project, safely fall back to team_today
      if (initialLoc.nav.startsWith('proj:')) {
        const pid = initialLoc.nav.slice(5);
        if (!pList.some((p) => p.id === pid)) {
          setNav('team_today');
        }
      }
    }
  }, [initialLoc.nav]);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    const seq = ++loadSeqRef.current;

    if (activeProjectId) {
      const qs = new URLSearchParams({
        scope: 'project',
        projectId: activeProjectId,
        iterationId: selectedIterationId,
        categoryId: categoryFilter,
        domain: domainFilter,
        assigneeId: assigneeFilter,
        requirementId: reqFilter,
        status: statusFilter,
        ...(debouncedKeyword.trim() ? { q: debouncedKeyword.trim() } : {}),
      });
      const allQs = new URLSearchParams({
        scope: 'project',
        projectId: activeProjectId,
        iterationId: selectedIterationId,
      });
      const reqQs = new URLSearchParams({
        iterationId: selectedIterationId,
        statusScope: reqStatusScope,
        ...(debouncedReqKeyword.trim() ? { q: debouncedReqKeyword.trim() } : {}),
      });
      const [tList, allTList, rList, allRList, hSum, freshProj, iters] = await Promise.all([
        apiFetch<TaskInfo[]>(`/tasks?${qs.toString()}`),
        apiFetch<TaskInfo[]>(`/tasks?${allQs.toString()}`),
        apiFetch<RequirementInfo[]>(`/projects/${activeProjectId}/requirements?${reqQs.toString()}`),
        apiFetch<RequirementInfo[]>(`/projects/${activeProjectId}/requirements`),
        apiFetch<HoursSummary>(
          `/projects/${activeProjectId}/hours-summary?iterationId=${selectedIterationId}`,
        ),
        apiFetch<ProjectInfo>(`/projects/${activeProjectId}`),
        apiFetch<any[]>(`/projects/${activeProjectId}/iterations`),
      ]);
      if (seq !== loadSeqRef.current) return;
      setTasks(tList);
      setAllProjectTasks(allTList);
      setRequirements(rList);
      setAllProjectReqs(allRList);
      setHoursSummary(hSum);
      setProjects((prev) =>
        prev.map((p) => (p.id === activeProjectId ? { ...freshProj, iterations: iters } : p)),
      );
    } else if (nav === 'weekly') {
      if (seq !== loadSeqRef.current) return;
      setTasks([]);
      setAllProjectTasks([]);
      setRequirements([]);
      setAllProjectReqs([]);
      setHoursSummary(null);
    } else {
      const qs = new URLSearchParams({
        scope: nav,
        domain: domainFilter,
        assigneeId: assigneeFilter,
        status: nav === 'history' ? 'DONE' : statusFilter,
        ...((nav === 'team_today' || nav === 'today') && sourceFilter !== 'ALL'
          ? { source: sourceFilter }
          : {}),
        ...(debouncedKeyword.trim() ? { q: debouncedKeyword.trim() } : {}),
      });
      const tList = await apiFetch<TaskInfo[]>(`/tasks?${qs.toString()}`);
      if (seq !== loadSeqRef.current) return;
      setTasks(tList);
      setAllProjectTasks([]);
      setRequirements([]);
      setAllProjectReqs([]);
      setHoursSummary(null);
    }
  }, [
    user,
    nav,
    activeProjectId,
    selectedIterationId,
    categoryFilter,
    domainFilter,
    assigneeFilter,
    sourceFilter,
    reqFilter,
    statusFilter,
    debouncedKeyword,
    reqStatusScope,
    debouncedReqKeyword,
  ]);

  useEffect(() => {
    loadProjectsAndUsers().catch((e) => setToastMsg(e.message));
  }, [loadProjectsAndUsers]);

  useEffect(() => {
    loadWorkspaceData().catch((e) => setToastMsg(e.message));
  }, [loadWorkspaceData]);

  // If URL opens a direct ?task=<id> link not in the current list, fetch it directly
  useEffect(() => {
    if (!selectedTaskId || !user) return;
    const inList =
      tasks.some((t) => t.id === selectedTaskId) ||
      allProjectTasks.some((t) => t.id === selectedTaskId) ||
      selectedTaskFallback?.id === selectedTaskId;
    if (inList) return;
    let cancelled = false;
    apiFetch<TaskInfo>(`/tasks/${selectedTaskId}`)
      .then((t) => {
        if (!cancelled) setSelectedTaskFallback(t);
      })
      .catch(() => {
        if (!cancelled) setSelectedTaskId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTaskId, user, tasks, allProjectTasks, selectedTaskFallback]);

  const selectedTask = useMemo(() => {
    if (!selectedTaskId) return null;
    const found =
      tasks.find((t) => t.id === selectedTaskId) ||
      allProjectTasks.find((t) => t.id === selectedTaskId);
    if (found) return found;
    return selectedTaskFallback?.id === selectedTaskId ? selectedTaskFallback : null;
  }, [tasks, allProjectTasks, selectedTaskId, selectedTaskFallback]);

  const selectedTaskProject = useMemo(
    () =>
      activeProject ||
      (selectedTask?.projectId ? projects.find((p) => p.id === selectedTask.projectId) || null : null),
    [activeProject, selectedTask?.projectId, projects],
  );

  const selectedTaskPerms = useMemo(
    () => computeProjectPermissions(selectedTaskProject, user),
    [selectedTaskProject, user],
  );

  // Load requirements for cross-project drawer view so linked requirement dropdown isn't empty
  useEffect(() => {
    if (!activeProject && selectedTaskProject) {
      let cancelled = false;
      apiFetch<RequirementInfo[]>(`/projects/${selectedTaskProject.id}/requirements`)
        .then((list) => {
          if (!cancelled) setCrossProjectReqs(list);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }
    setCrossProjectReqs([]);
  }, [activeProject, selectedTaskProject]);

  const handleSelectTask = (t: TaskInfo) => {
    setSelectedTaskId(t.id);
    setSelectedTaskFallback(t);
  };

  const switchNav = (nextNav: NavKey) => {
    setNav(nextNav);
    setSelectedTaskId(null);
    setSelectedTaskFallback(null);
    setDomainFilter('ALL');
    setAssigneeFilter('ALL');
    setSourceFilter('ALL');
    setReqFilter('ALL');
    setKeyword('');
    setStatusFilter('ALL');
  };

  const selectProject = (projId: string) => {
    setNav(`proj:${projId}`);
    setSelectedTaskId(null);
    setSelectedTaskFallback(null);
    setSelectedIterationId('ALL');
    setCategoryFilter('ALL');
    setDomainFilter('ALL');
    setAssigneeFilter('ALL');
    setSourceFilter('ALL');
    setReqFilter('ALL');
    setKeyword('');
    setReqKeyword('');
  };

  const openNewTaskDialog = (opts?: {
    mode?: NewTaskMode;
    presetReq?: RequirementInfo;
    presetCategoryId?: string;
    presetAssigneeId?: string;
  }) => {
    const fallbackMode: NewTaskMode =
      activeProject && activeProject.status !== 'ARCHIVED' && perms.creatableDomains.length > 0
        ? 'PROJECT'
        : nav === 'inbox'
          ? 'PRIVATE'
          : 'TEAM';
    setNewTaskMode(opts?.mode ?? fallbackMode);
    setNewTaskPresetReq(opts?.presetReq);
    setNewTaskPresetCatId(opts?.presetCategoryId);
    setNewTaskPresetAssigneeId(opts?.presetAssigneeId);
    setNewTaskOpen(true);
  };

  const handleCreateProject = async () => {
    if (submittingDialog || !npName.trim()) return;
    setSubmittingDialog(true);
    try {
      const created = await apiFetch<ProjectInfo>('/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: npName.trim(),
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
    } finally {
      setSubmittingDialog(false);
    }
  };

  const handleExportCsv = async () => {
    if (!activeProject) return;
    try {
      await downloadWithAuth(
        `/projects/${activeProject.id}/export/csv?iterationId=${encodeURIComponent(selectedIterationId)}`,
        `${activeProject.name}_任务与工时台账.csv`,
      );
      setToastMsg('项目任务与工时 CSV 台账已导出');
    } catch (e: any) {
      setToastMsg(e.message || '导出 CSV 失败');
    }
  };

  const activeProjects = projects.filter((p) => p.status !== 'ARCHIVED');
  const archivedProjects = projects.filter((p) => p.status === 'ARCHIVED');
  const allProjectBugs = allProjectTasks.filter((t) => t.kind === 'BUG');
  const filteredBugs = tasks.filter((t) => t.kind === 'BUG');

  // Mobile Tab Routing Helper
  const handleMobileTabChange = (nextTab: 'team' | 'today' | 'projects' | 'gantt' | 'profile') => {
    setMobileTab(nextTab);
    if (nextTab === 'team') {
      switchNav('team_today');
    } else if (nextTab === 'today') {
      switchNav('today');
    } else if (nextTab === 'projects' || nextTab === 'gantt') {
      if (!activeProjectId && projects.length > 0) {
        const first = activeProjects[0] || projects[0];
        selectProject(first.id);
      }
      setProjView(nextTab === 'gantt' ? 'gantt' : 'list');
    }
  };

  const showMobileFab =
    isMobile &&
    mobileTab !== 'profile' &&
    nav !== 'weekly' &&
    nav !== 'history';

  return (
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', bgcolor: 'background.default' }}>
      {/* Zero-DB Interactive Demo Banner (PC & Mobile) */}
      {IS_DEMO_MODE && (
        <Box
          sx={{
            bgcolor: '#0b57d0',
            color: '#fff',
            px: { xs: 1.2, md: 2 },
            py: 0.65,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            flexShrink: 0,
            overflowX: 'auto',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7, flexShrink: 0 }}>
            <Chip
              size="small"
              label={isMobile ? '演示模式' : '无数据库演示版 · PC/手机全功能'}
              sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: '#fff', height: 22, fontSize: 11, fontWeight: 700 }}
            />
            {!isMobile && (
              <Typography variant="caption" sx={{ opacity: 0.9, whiteSpace: 'nowrap' }}>
                切换体验视角：
              </Typography>
            )}
            {getDemoUsersList().map((du) => {
              const active = user?.id === du.id;
              return (
                <Chip
                  key={du.id}
                  size="small"
                  label={`${du.isSystemAdmin ? '👔' : '👤'} ${du.displayName}`}
                  onClick={async () => {
                    await switchDemoUser(du.id);
                    setSelectedTaskId(null);
                    setSelectedTaskFallback(null);
                    setToastMsg(`已切换为「${du.displayName}」视角`);
                  }}
                  sx={{
                    height: 22,
                    fontSize: 11,
                    cursor: 'pointer',
                    bgcolor: active ? '#fff' : 'rgba(255,255,255,0.14)',
                    color: active ? '#0b57d0' : '#fff',
                    fontWeight: active ? 700 : 500,
                    '&:hover': { bgcolor: active ? '#fff' : 'rgba(255,255,255,0.26)' },
                  }}
                />
              );
            })}
          </Box>
          <Button
            size="small"
            onClick={async () => {
              resetDemoData();
              await loadProjectsAndUsers();
              await loadWorkspaceData();
              setSelectedTaskId(null);
              setSelectedTaskFallback(null);
              setToastMsg('演示数据已重置为初始状态');
            }}
            sx={{
              color: '#fff',
              borderColor: 'rgba(255,255,255,0.45)',
              fontSize: 11,
              py: 0.15,
              px: 1,
              minWidth: 'auto',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
            variant="outlined"
          >
            重置数据
          </Button>
        </Box>
      )}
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
                { key: 'team_today' as NavKey, label: '👥 团队今日动态' },
                { key: 'today' as NavKey, label: '📅 今天 & 逾期预警' },
                { key: 'my' as NavKey, label: '👤 我负责的任务/Bug' },
                { key: 'next7days' as NavKey, label: '🗓 最近 7 天排期' },
                { key: 'inbox' as NavKey, label: '📥 个人收集箱 (私密)' },
                { key: 'weekly' as NavKey, label: '📝 本周工作周报' },
                { key: 'history' as NavKey, label: '🏛 已完成历史台账' },
              ].map((item) => (
                <ListItemButton
                  key={item.key}
                  selected={nav === item.key}
                  onClick={() => switchNav(item.key)}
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
              <Button
                variant="outlined"
                sx={{ bgcolor: '#fff' }}
                onClick={() => {
                  setProfName(user?.displayName || '');
                  setProfileOpen(true);
                }}
              >
                🔐 修改个人昵称与登录密码
              </Button>
              <Button variant="outlined" sx={{ bgcolor: '#fff' }} onClick={() => { switchNav('weekly'); setMobileTab('today'); }}>
                📝 一键生成本周工作周报
              </Button>
              <Button variant="outlined" sx={{ bgcolor: '#fff' }} onClick={() => { switchNav('inbox'); setMobileTab('today'); }}>
                📥 查看个人收集箱（私密待办）
              </Button>
              <Button variant="outlined" sx={{ bgcolor: '#fff' }} onClick={() => { switchNav('history'); setMobileTab('today'); }}>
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
                {/* Mobile Project Switcher Pills when expanded */}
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
                    {/* Compact project dropdown on mobile even when header is collapsed */}
                    {isMobile && !headerExpanded && activeProject ? (
                      <TextField
                        select
                        size="small"
                        value={activeProject.id}
                        onChange={(e) => selectProject(e.target.value)}
                        sx={{
                          maxWidth: 195,
                          '& .MuiSelect-select': { py: 0.35, fontSize: 13, fontWeight: 700 },
                        }}
                      >
                        {projects.map((p) => (
                          <MenuItem key={p.id} value={p.id}>
                            {p.name}
                            {p.status === 'ARCHIVED' ? ' (归档)' : ''}
                          </MenuItem>
                        ))}
                      </TextField>
                    ) : (
                      <Typography variant={isMobile ? 'subtitle1' : 'h6'} fontWeight={700} noWrap sx={{ maxWidth: isMobile ? 190 : 'none' }}>
                        {activeProject
                          ? activeProject.name
                          : {
                              team_today: '👥 团队今日动态（项目 + 无项目日常）',
                              inbox: '📥 个人收集箱（仅自己可见）',
                              today: '📅 今天 & 逾期预警',
                              next7days: '🗓 最近 7 天排期',
                              my: '👤 我负责的任务与 Bug',
                              weekly: '📝 工作周报一键总结（个人 / 团队）',
                              history: '🏛 已完成历史数据台账',
                            }[nav as string]}
                      </Typography>
                    )}

                    {/* Compact Hours Pill when header is collapsed */}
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
                    {activeProject && !isMobile && (
                      <>
                        <Button size="small" variant="outlined" onClick={() => setCatManagerOpen(true)}>
                          🗂 分类 ({(activeProject.categories || []).length})
                        </Button>
                        <Button size="small" variant="outlined" onClick={() => setMembersOpen(true)}>
                          成员 ({activeProject.members.length})
                        </Button>
                        <Button size="small" variant="outlined" onClick={handleExportCsv}>
                          导出 CSV
                        </Button>
                      </>
                    )}
                    {!isMobile && nav === 'team_today' && (
                      <Button
                        size="small"
                        variant="contained"
                        sx={{ bgcolor: '#00695c', '&:hover': { bgcolor: '#004d40' } }}
                        onClick={() => openNewTaskDialog({ mode: 'TEAM' })}
                      >
                        + 记日常事务
                      </Button>
                    )}
                    {!isMobile && nav !== 'weekly' && nav !== 'history' && (
                      <Button
                        size="small"
                        variant="contained"
                        onClick={() => openNewTaskDialog()}
                      >
                        + 新建任务
                      </Button>
                    )}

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
                            px: 1.6,
                            py: 0.45,
                            fontSize: 12.5,
                          },
                        }}
                      >
                        <ToggleButton value="reqs">需求池</ToggleButton>
                        <ToggleButton value="list">任务清单</ToggleButton>
                        <ToggleButton value="gantt">甘特图</ToggleButton>
                        <ToggleButton value="bugs">Bug({allProjectBugs.length})</ToggleButton>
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
                    onChange={(_, v) => {
                      if (!v) return;
                      setProjView(v);
                      setMobileTab(v === 'gantt' ? 'gantt' : 'projects');
                    }}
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
                    <ToggleButton value="bugs">Bug({allProjectBugs.length})</ToggleButton>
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
                        onNotify={setToastMsg}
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

                    {((!activeProject && nav !== 'weekly') ||
                      (activeProject && projView !== 'reqs' && projView !== 'stats')) && (
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
                          {(nav === 'team_today' || nav === 'today') && (
                            <ToggleButtonGroup
                              size="small"
                              exclusive
                              value={sourceFilter}
                              onChange={(_, v) => v && setSourceFilter(v)}
                              sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.25, px: 1.1, fontSize: 11.5 } }}
                            >
                              <ToggleButton value="ALL">全部事项</ToggleButton>
                              <ToggleButton value="TEAM">🏢 仅日常事务</ToggleButton>
                              <ToggleButton value="PROJECT">📁 仅项目任务</ToggleButton>
                            </ToggleButtonGroup>
                          )}

                          <TextField
                            select
                            size="small"
                            value={domainFilter}
                            onChange={(e) => setDomainFilter(e.target.value as TaskDomain | 'ALL')}
                            sx={{ minWidth: 115, '& .MuiSelect-select': { py: 0.4, fontSize: 12 } }}
                          >
                            <MenuItem value="ALL">全部领域</MenuItem>
                            {(['PRODUCT', 'UI', 'FRONTEND', 'BACKEND', 'INTEGRATION', 'GENERAL'] as const).map((d) => (
                              <MenuItem key={d} value={d}>
                                {DOMAIN_STYLE[d].label}
                              </MenuItem>
                            ))}
                          </TextField>

                          {nav !== 'inbox' && nav !== 'my' && (
                            <TextField
                              select
                              size="small"
                              value={assigneeFilter}
                              onChange={(e) => setAssigneeFilter(e.target.value)}
                              sx={{ minWidth: 125, '& .MuiSelect-select': { py: 0.4, fontSize: 12 } }}
                            >
                              <MenuItem value="ALL">👤 全部成员</MenuItem>
                              {directory.map((u) => (
                                <MenuItem key={u.id} value={u.id}>
                                  {u.displayName}
                                </MenuItem>
                              ))}
                            </TextField>
                          )}

                          {reqFilter !== 'ALL' && (
                            <Chip
                              size="small"
                              color="secondary"
                              label="需求筛选 ✕"
                              onClick={() => setReqFilter('ALL')}
                            />
                          )}
                          {activeProject && (activeProject.categories || []).length > 0 && (
                            <TextField
                              select
                              size="small"
                              value={categoryFilter}
                              onChange={(e) => setCategoryFilter(e.target.value)}
                              sx={{ minWidth: 150, '& .MuiSelect-select': { py: 0.4, fontSize: 12 } }}
                            >
                              <MenuItem value="ALL">🗂 全部分类</MenuItem>
                              {(activeProject.categories || []).map((c) => (
                                <MenuItem key={c.id} value={c.id}>
                                  {formatIndentedCategoryLabel(c)}
                                </MenuItem>
                              ))}
                              <MenuItem value="UNASSIGNED">未分类任务</MenuItem>
                            </TextField>
                          )}
                          <TextField
                            size="small"
                            placeholder="搜索任务/日常事务..."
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

                        {isMobile && activeProject && (
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
                            <Button size="small" variant="outlined" onClick={() => setCatManagerOpen(true)}>
                              🗂 分类 ({(activeProject.categories || []).length})
                            </Button>
                            <Button size="small" variant="outlined" onClick={() => setMembersOpen(true)}>
                              成员与角色 ({activeProject.members.length})
                            </Button>
                            <Button size="small" variant="outlined" onClick={handleExportCsv}>
                              导出 CSV
                            </Button>
                          </Box>
                        )}
                      </Box>
                    )}
                  </>
                )}
              </Box>

              {/* Scrollable Main View Content */}
              <Box sx={{ flex: { xs: 'none', md: 1 }, overflow: { xs: 'visible', md: 'auto' }, p: { xs: 1.2, md: 2.2 }, pb: { xs: 12, md: 4 } }}>
                {nav === 'weekly' ? (
                  <WeeklyReportPanel projects={projects} onNotify={setToastMsg} />
                ) : nav === 'team_today' ? (
                  <TeamDailyBoard
                    tasks={tasks}
                    users={directory}
                    selectedTaskId={selectedTaskId}
                    selectedAssigneeId={assigneeFilter}
                    canCheckTask={(t) => getTaskPerms(t).canUpdateExecution(t)}
                    canDirectCloseBug={(t) => getTaskPerms(t).canVerifyOrCloseBug(t)}
                    onSelectTask={handleSelectTask}
                    onQuickCreateDaily={(uid) =>
                      openNewTaskDialog({ mode: 'TEAM', presetAssigneeId: uid })
                    }
                    onChanged={loadWorkspaceData}
                    onNotify={setToastMsg}
                  />
                ) : !activeProject ? (
                  <TaskListBoard
                    project={null}
                    tasks={tasks}
                    selectedTaskId={selectedTaskId}
                    isHistoryView={nav === 'history'}
                    canEditPhases={false}
                    canCheckTask={(t) => getTaskPerms(t).canUpdateExecution(t)}
                    canDirectCloseBug={(t) => getTaskPerms(t).canVerifyOrCloseBug(t)}
                    onSelectTask={handleSelectTask}
                    onChanged={loadWorkspaceData}
                    onNotify={setToastMsg}
                  />
                ) : projView === 'reqs' ? (
                  <RequirementsBoard
                    project={activeProject}
                    requirements={requirements}
                    tasks={allProjectTasks}
                    selectedIterationId={selectedIterationId}
                    canManageRequirements={perms.canManageRequirements}
                    canCreateTask={perms.creatableDomains.length > 0}
                    statusScope={reqStatusScope}
                    searchQuery={reqKeyword}
                    onStatusScopeChange={setReqStatusScope}
                    onSearchChange={setReqKeyword}
                    onSelectTask={handleSelectTask}
                    onDecomposeTask={(req) => openNewTaskDialog({ mode: 'PROJECT', presetReq: req })}
                    onFocusInGantt={(reqId) => {
                      setReqFilter(reqId);
                      setProjView('gantt');
                    }}
                    onChanged={loadWorkspaceData}
                    onNotify={setToastMsg}
                  />
                ) : projView === 'list' ? (
                  <TaskListBoard
                    project={activeProject}
                    tasks={tasks}
                    selectedTaskId={selectedTaskId}
                    canEditPhases={perms.canEditPhases}
                    canCheckTask={perms.canUpdateExecution}
                    canDirectCloseBug={perms.canVerifyOrCloseBug}
                    onSelectTask={handleSelectTask}
                    onFilterRequirement={(rid) => setReqFilter(rid)}
                    onFilterCategory={(cid) => setCategoryFilter(cid)}
                    onChanged={loadWorkspaceData}
                    onNotify={setToastMsg}
                  />
                ) : projView === 'gantt' ? (
                  isMobile ? (
                    <MobileDualGantt
                      project={activeProject}
                      tasks={tasks}
                      onSelectTask={handleSelectTask}
                    />
                  ) : (
                    <LongSpanGantt
                      project={activeProject}
                      tasks={tasks}
                      requirements={allProjectReqs}
                      selectedTaskId={selectedTaskId}
                      canDragDomain={perms.canManageDomain}
                      onSelectTask={handleSelectTask}
                      onChanged={loadWorkspaceData}
                      onNotify={setToastMsg}
                    />
                  )
                ) : projView === 'bugs' ? (
                  <BugTrackerBoard
                    project={activeProject}
                    bugs={filteredBugs}
                    allDevTasks={allProjectTasks.filter((t) => t.kind === 'TASK')}
                    requirements={allProjectReqs}
                    users={directory}
                    selectedIterationId={selectedIterationId}
                    canSubmitBug={perms.canSubmitBug}
                    canVerifyOrCloseBug={perms.canVerifyOrCloseBug}
                    canUpdateBugExec={perms.canUpdateExecution}
                    onSelectBug={handleSelectTask}
                    onChanged={loadWorkspaceData}
                    onNotify={setToastMsg}
                  />
                ) : (
                  <ProjectStatsPanel
                    summary={hoursSummary}
                    tasks={allProjectTasks}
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
          {showMobileFab && (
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
            <BottomNavigationAction value="team" label="团队" icon={<span>👥</span>} />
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
        project={selectedTaskProject}
        projects={projects}
        currentUser={user}
        allProjectTasks={activeProject ? allProjectTasks : []}
        requirements={activeProject ? allProjectReqs : crossProjectReqs}
        users={directory}
        creatableDomains={selectedTaskPerms.creatableDomains}
        canFullEdit={
          selectedTask
            ? !selectedTask.projectId
              ? selectedTask.visibility === 'TEAM'
                ? Boolean(user?.isSystemAdmin) ||
                  selectedTask.creatorId === user?.id ||
                  selectedTask.assigneeId === user?.id
                : selectedTask.creatorId === user?.id
              : selectedTaskPerms.canManageDomain(selectedTask.domain)
            : false
        }
        canTriageBug={selectedTask ? selectedTaskPerms.canTriageBug(selectedTask) : false}
        canExecEdit={selectedTask ? selectedTaskPerms.canUpdateExecution(selectedTask) : false}
        canVerifyBug={selectedTask ? selectedTaskPerms.canVerifyOrCloseBug(selectedTask) : false}
        canDelete={selectedTask ? selectedTaskPerms.canDeleteTask(selectedTask) : false}
        onClose={() => {
          setSelectedTaskId(null);
          setSelectedTaskFallback(null);
        }}
        onUpdated={(updatedTask) => {
          if (updatedTask) {
            setSelectedTaskFallback(updatedTask);
          }
          void loadWorkspaceData();
        }}
        onNotify={setToastMsg}
      />

      {/* Admin Users Approval & Invites Dialog */}
      <AdminUsersDialog open={adminOpen} onClose={() => setAdminOpen(false)} />

      {/* Project Task Category Tree Manager Dialog */}
      {activeProject && (
        <CategoryManagerDialog
          open={catManagerOpen}
          project={activeProject}
          tasks={allProjectTasks}
          canManage={perms.canManageCategories}
          canCreateTask={perms.creatableDomains.length > 0}
          canDeleteCategory={perms.canDeleteCategory}
          onClose={() => setCatManagerOpen(false)}
          onChanged={loadWorkspaceData}
          onCreateTaskInCategory={(catId) =>
            openNewTaskDialog({ mode: 'PROJECT', presetCategoryId: catId })
          }
          onNotify={setToastMsg}
        />
      )}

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
          <Button variant="contained" disabled={submittingDialog} onClick={handleCreateProject}>
            {submittingDialog ? '创建中...' : '创建项目'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* New Task / Daily Work Dialog (3-in-1 Ownership Selector) */}
      <NewTaskDialog
        open={newTaskOpen}
        initialMode={newTaskMode}
        activeProject={activeProject}
        activeProjectReqs={allProjectReqs}
        projects={projects}
        users={directory}
        currentUser={user}
        presetReq={newTaskPresetReq}
        presetCategoryId={newTaskPresetCatId}
        presetIterationId={selectedIterationId}
        presetAssigneeId={newTaskPresetAssigneeId}
        onClose={() => setNewTaskOpen(false)}
        onCreated={async (created) => {
          await loadWorkspaceData();
          handleSelectTask(created);
        }}
        onNotify={setToastMsg}
      />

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
            disabled={submittingDialog}
            onClick={async () => {
              if (!profName.trim()) return;
              setSubmittingDialog(true);
              try {
                await apiFetch('/auth/profile', {
                  method: 'PATCH',
                  body: JSON.stringify({ displayName: profName.trim() }),
                });
                await refreshMe();
                setToastMsg('昵称已更新');
              } catch (e: any) {
                setToastMsg(e.message);
              } finally {
                setSubmittingDialog(false);
              }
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
            label="新密码（8~72位，需同时包含字母与数字）"
            type="password"
            size="small"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
          />
          <Button
            variant="outlined"
            size="small"
            disabled={submittingDialog}
            onClick={async () => {
              setSubmittingDialog(true);
              try {
                const res = await apiFetch<{ message: string; accessToken?: string }>('/auth/password', {
                  method: 'PATCH',
                  body: JSON.stringify({ oldPassword: oldPw, newPassword: newPw }),
                });
                if (res.accessToken && user) {
                  loginWithToken(res.accessToken, user);
                }
                setOldPw('');
                setNewPw('');
                setToastMsg(res.message || '密码修改成功，旧设备登录态已自动失效');
              } catch (e: any) {
                setToastMsg(e.message);
              } finally {
                setSubmittingDialog(false);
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
        autoHideDuration={3000}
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
