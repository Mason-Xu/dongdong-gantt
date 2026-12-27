import {
  AttachmentInfo,
  BugSeverity,
  DependencyType,
  HoursSummary,
  IterationStatus,
  PhaseStatus,
  ProjectInfo,
  ProjectIterationInfo,
  ProjectMilestoneInfo,
  ProjectPhaseInfo,
  ProjectRole,
  ProjectStatus,
  ProjectType,
  RequirementInfo,
  RequirementStatus,
  SubtaskInfo,
  TaskAuditLogInfo,
  TaskCategoryInfo,
  TaskCommentInfo,
  TaskDepInfo,
  TaskDomain,
  TaskInfo,
  TaskKind,
  TaskPriority,
  TaskStatus,
  TaskVisibility,
  UserInfo,
} from '../types/models';
import { localTodayStr } from '../utils/date';
import { ApiError } from './client';

const DEMO_STORE_KEY = 'dd_gantt_demo_db_v2';
const DEMO_USER_KEY = 'dd_gantt_demo_user_id';

interface DemoAttachmentRecord extends AttachmentInfo {
  dataUrl?: string;
}

interface DemoDb {
  users: UserInfo[];
  invites: Array<{ id: string; code: string; maxUses: number; usedCount: number }>;
  projects: ProjectInfo[];
  requirements: RequirementInfo[];
  tasks: TaskInfo[];
  comments: TaskCommentInfo[];
  auditLogs: TaskAuditLogInfo[];
  attachments: DemoAttachmentRecord[];
}

const blobStore = new Map<string, Blob>();

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function createSeedDb(): DemoDb {
  const today = localTodayStr(0);
  const nowIso = new Date().toISOString();

  const users: UserInfo[] = [
    {
      id: 'u-leader',
      email: 'linzong@dongdong.demo',
      username: 'linzong',
      displayName: '林总',
      status: 'APPROVED',
      isSystemAdmin: true,
      canCreateProject: true,
      createdAt: nowIso,
    },
    {
      id: 'u-pm',
      email: 'zhaomin@dongdong.demo',
      username: 'zhaomin',
      displayName: '赵敏',
      status: 'APPROVED',
      isSystemAdmin: false,
      canCreateProject: true,
      createdAt: nowIso,
    },
    {
      id: 'u-fe',
      email: 'chenxiao@dongdong.demo',
      username: 'chenxiao',
      displayName: '陈晓',
      status: 'APPROVED',
      isSystemAdmin: false,
      canCreateProject: false,
      createdAt: nowIso,
    },
    {
      id: 'u-be',
      email: 'wangkai@dongdong.demo',
      username: 'wangkai',
      displayName: '王凯',
      status: 'APPROVED',
      isSystemAdmin: false,
      canCreateProject: false,
      createdAt: nowIso,
    },
    {
      id: 'u-ui',
      email: 'zhoumeng@dongdong.demo',
      username: 'zhoumeng',
      displayName: '周萌',
      status: 'APPROVED',
      isSystemAdmin: false,
      canCreateProject: false,
      createdAt: nowIso,
    },
    {
      id: 'u-qa',
      email: 'sunlei@dongdong.demo',
      username: 'sunlei',
      displayName: '孙磊',
      status: 'APPROVED',
      isSystemAdmin: false,
      canCreateProject: false,
      createdAt: nowIso,
    },
    {
      id: 'u-pending',
      email: 'xinren@dongdong.demo',
      username: 'xinren',
      displayName: '李新（待审核）',
      status: 'PENDING',
      isSystemAdmin: false,
      canCreateProject: false,
      createdAt: nowIso,
    },
  ];

  const userBrief = (id: string) => {
    const u = users.find((x) => x.id === id)!;
    return {
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      email: u.email,
      avatarUrl: u.avatarUrl ?? null,
    };
  };

  const p1Phases: ProjectPhaseInfo[] = [
    { id: 'ph-1', projectId: 'p-1', stepOrder: 1, name: '项目前期准备', startDate: localTodayStr(-35), endDate: localTodayStr(-25), status: 'COMPLETED' },
    { id: 'ph-2', projectId: 'p-1', stepOrder: 2, name: '项目评审', startDate: localTodayStr(-24), endDate: localTodayStr(-15), status: 'COMPLETED' },
    { id: 'ph-3', projectId: 'p-1', stepOrder: 3, name: '项目开发中', startDate: localTodayStr(-14), endDate: localTodayStr(25), status: 'IN_PROGRESS' },
    { id: 'ph-4', projectId: 'p-1', stepOrder: 4, name: '项目中期验收', startDate: localTodayStr(26), endDate: localTodayStr(42), status: 'NOT_STARTED' },
    { id: 'ph-5', projectId: 'p-1', stepOrder: 5, name: '项目终验', startDate: localTodayStr(43), endDate: localTodayStr(60), status: 'NOT_STARTED' },
  ];

  const p1Iters: ProjectIterationInfo[] = [
    { id: 'it-1', projectId: 'p-1', seqNo: 1, name: '第 1 次迭代 (V1.0 基础底座)', goal: '完成权限、门禁设备接入与基础大屏', startDate: localTodayStr(-20), endDate: localTodayStr(-4), status: 'COMPLETED' },
    { id: 'it-2', projectId: 'p-1', seqNo: 2, name: '第 2 次迭代 (V1.1 告警与访客)', goal: '实时告警推送、访客审批流与能耗报表', startDate: localTodayStr(-3), endDate: localTodayStr(18), status: 'ACTIVE' },
    { id: 'it-3', projectId: 'p-1', seqNo: 3, name: '第 3 次迭代 (V1.2 验收调优)', goal: '全链路压测与交付文档收口', startDate: localTodayStr(19), endDate: localTodayStr(45), status: 'PLANNING' },
  ];

  const p1Cats: TaskCategoryInfo[] = [
    { id: 'cat-1', projectId: 'p-1', parentId: null, name: '智慧门禁与告警', color: '#1a73e8', sortOrder: 0, createdById: 'u-leader', depth: 0, fullPath: '智慧门禁与告警' },
    { id: 'cat-1-1', projectId: 'p-1', parentId: 'cat-1', name: '实时告警大屏', color: '#0284c7', sortOrder: 0, createdById: 'u-fe', depth: 1, fullPath: '智慧门禁与告警 / 实时告警大屏' },
    { id: 'cat-2', projectId: 'p-1', parentId: null, name: '访客通行与审批', color: '#15803d', sortOrder: 1, createdById: 'u-be', depth: 0, fullPath: '访客通行与审批' },
    { id: 'cat-3', projectId: 'p-1', parentId: null, name: '能耗数据看板', color: '#7e22ce', sortOrder: 2, createdById: 'u-ui', depth: 0, fullPath: '能耗数据看板' },
  ];

  const p2Milestones: ProjectMilestoneInfo[] = [
    { id: 'ms-1', projectId: 'p-2', name: '设计 Token 规范冻结', targetDate: localTodayStr(5), status: 'IN_PROGRESS', sortOrder: 0 },
    { id: 'ms-2', projectId: 'p-2', name: '组件库 2.0 内部灰度', targetDate: localTodayStr(22), status: 'NOT_STARTED', sortOrder: 1 },
  ];

  const p2Iters: ProjectIterationInfo[] = [
    { id: 'it-2-1', projectId: 'p-2', seqNo: 1, name: '第 1 次迭代 (暗黑模式与组件升级)', goal: '统一 M3 主题与移动端交互组件', startDate: localTodayStr(-5), endDate: localTodayStr(22), status: 'ACTIVE' },
  ];

  const projects: ProjectInfo[] = [
    {
      id: 'p-1',
      name: '智慧园区二期交付',
      description: '合同制重点交付项目，包含门禁告警、访客预约审批流与能耗分析大屏。',
      type: 'CONTRACT',
      status: 'ACTIVE',
      startDate: localTodayStr(-35),
      endDate: localTodayStr(60),
      createdById: 'u-leader',
      members: [
        { id: 'pm-1', projectId: 'p-1', userId: 'u-leader', roles: ['PM'], user: userBrief('u-leader') },
        { id: 'pm-2', projectId: 'p-1', userId: 'u-pm', roles: ['PRODUCT'], user: userBrief('u-pm') },
        { id: 'pm-3', projectId: 'p-1', userId: 'u-fe', roles: ['FRONTEND'], user: userBrief('u-fe') },
        { id: 'pm-4', projectId: 'p-1', userId: 'u-be', roles: ['BACKEND'], user: userBrief('u-be') },
        { id: 'pm-5', projectId: 'p-1', userId: 'u-ui', roles: ['UI'], user: userBrief('u-ui') },
        { id: 'pm-6', projectId: 'p-1', userId: 'u-qa', roles: ['MEMBER'], user: userBrief('u-qa') },
      ],
      phases: p1Phases,
      milestones: [],
      iterations: p1Iters,
      categories: p1Cats,
    },
    {
      id: 'p-2',
      name: '内部设计系统升级',
      description: '非合同内部技术专项，沉淀统一设计 Token 与移动端甘特组件。',
      type: 'NON_CONTRACT',
      status: 'ACTIVE',
      startDate: localTodayStr(-10),
      endDate: localTodayStr(30),
      createdById: 'u-pm',
      members: [
        { id: 'pm-21', projectId: 'p-2', userId: 'u-leader', roles: ['PM'], user: userBrief('u-leader') },
        { id: 'pm-22', projectId: 'p-2', userId: 'u-pm', roles: ['PRODUCT'], user: userBrief('u-pm') },
        { id: 'pm-23', projectId: 'p-2', userId: 'u-ui', roles: ['UI'], user: userBrief('u-ui') },
        { id: 'pm-24', projectId: 'p-2', userId: 'u-fe', roles: ['FRONTEND'], user: userBrief('u-fe') },
      ],
      phases: [],
      milestones: p2Milestones,
      iterations: p2Iters,
      categories: [],
    },
  ];

  const requirements: RequirementInfo[] = [
    {
      id: 'req-1',
      projectId: 'p-1',
      iterationId: 'it-2',
      code: 'REQ-01',
      title: '门禁异常告警秒级大屏推送与声光提醒',
      description: '支持 500 路闸机同时上报异常事件，前端大屏 1 秒内高亮定位并弹出处置卡片。',
      externalUrl: 'https://antigravity.google',
      priority: 'HIGH',
      status: 'IN_DEV',
      phaseId: 'ph-3',
      targetDate: localTodayStr(8),
      creator: { id: 'u-pm', displayName: '赵敏', username: 'zhaomin' },
      attachments: [],
      taskCount: 0,
      doneTaskCount: 0,
      avgProgress: 0,
      estimatedHours: 0,
      actualHours: 0,
    },
    {
      id: 'req-2',
      projectId: 'p-1',
      iterationId: 'it-2',
      code: 'REQ-02',
      title: '访客预约多级审批与二维码核销',
      description: '支持受访人手机端一键审批并下发时效通行码。',
      priority: 'HIGH',
      status: 'IN_DEV',
      phaseId: 'ph-3',
      targetDate: localTodayStr(12),
      creator: { id: 'u-pm', displayName: '赵敏', username: 'zhaomin' },
      attachments: [],
      taskCount: 0,
      doneTaskCount: 0,
      avgProgress: 0,
      estimatedHours: 0,
      actualHours: 0,
    },
    {
      id: 'req-3',
      projectId: 'p-2',
      iterationId: 'it-2-1',
      code: 'REQ-01',
      title: '暗黑模式色板与移动端双视图组件规范',
      description: '梳理中性色与语义色阶映射，统一手机/PC 响应式体验。',
      priority: 'MEDIUM',
      status: 'APPROVED',
      milestoneId: 'ms-1',
      targetDate: localTodayStr(10),
      creator: { id: 'u-pm', displayName: '赵敏', username: 'zhaomin' },
      attachments: [],
      taskCount: 0,
      doneTaskCount: 0,
      avgProgress: 0,
      estimatedHours: 0,
      actualHours: 0,
    },
  ];

  const tasks: TaskInfo[] = [
    {
      id: 't-1',
      projectId: 'p-1',
      visibility: 'TEAM',
      iterationId: 'it-2',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      requirementId: 'req-1',
      phaseId: 'ph-3',
      categoryId: 'cat-1-1',
      title: '门禁告警大屏实时推送联调',
      description: '对接 WebSocket 告警通道，处理断线自动重连、告警弹窗与声光闪烁动画。',
      domain: 'FRONTEND',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      progress: 65,
      startDate: localTodayStr(-2),
      endDate: localTodayStr(3),
      estimatedHours: 12,
      actualHours: 8,
      assigneeId: 'u-fe',
      creatorId: 'u-leader',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [
        { id: 'st-1', taskId: 't-1', title: '完成 WebSocket 心跳与断线重连封装', isDone: true, sortOrder: 0 },
        { id: 'st-2', taskId: 't-1', title: '联调批量告警推送与音频提示', isDone: false, sortOrder: 1 },
      ],
      predecessors: [],
      attachments: [],
    },
    {
      id: 't-2',
      projectId: 'p-1',
      visibility: 'TEAM',
      iterationId: 'it-2',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      requirementId: 'req-2',
      phaseId: 'ph-3',
      categoryId: 'cat-2',
      title: '访客预约审批流接口性能优化',
      description: '优化审批列表索引与关联查询，将 P95 耗时从 850ms 降至 150ms 以内。',
      domain: 'BACKEND',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      progress: 50,
      startDate: localTodayStr(-1),
      endDate: localTodayStr(4),
      estimatedHours: 10,
      actualHours: 5.5,
      assigneeId: 'u-be',
      creatorId: 'u-leader',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [
        { id: 'st-3', taskId: 't-2', title: '补充审批状态复合索引', isDone: true, sortOrder: 0 },
        { id: 'st-4', taskId: 't-2', title: '压测 1000 并发核销接口', isDone: false, sortOrder: 1 },
      ],
      predecessors: [],
      attachments: [],
    },
    {
      id: 't-3',
      projectId: 'p-1',
      visibility: 'TEAM',
      iterationId: 'it-2',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      requirementId: 'req-1',
      phaseId: 'ph-3',
      categoryId: 'cat-3',
      title: '园区能耗报表页面视觉终稿',
      description: '已输出 Figma 标注及 SVG 图标切图。',
      domain: 'UI',
      priority: 'MEDIUM',
      status: 'DONE',
      progress: 100,
      startDate: localTodayStr(-4),
      endDate: today,
      estimatedHours: 6,
      actualHours: 5.5,
      assigneeId: 'u-ui',
      creatorId: 'u-pm',
      completedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
      predecessors: [],
      attachments: [],
    },
    {
      id: 't-4',
      projectId: 'p-1',
      visibility: 'TEAM',
      iterationId: 'it-2',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      requirementId: 'req-2',
      phaseId: 'ph-3',
      categoryId: 'cat-2',
      title: '前后端联调：访客码核销与闸机回调',
      description: '串行依赖后端审批接口就绪后开始全链路联调。',
      domain: 'INTEGRATION',
      priority: 'HIGH',
      status: 'TODO',
      progress: 0,
      startDate: localTodayStr(5),
      endDate: localTodayStr(10),
      estimatedHours: 8,
      actualHours: 0,
      assigneeId: 'u-fe',
      creatorId: 'u-leader',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
      predecessors: [{ id: 'dep-1', predecessorId: 't-2', successorId: 't-4', type: 'FS', lagDays: 0 }],
      attachments: [],
    },
    {
      id: 't-bug-1',
      projectId: 'p-1',
      visibility: 'TEAM',
      iterationId: 'it-2',
      kind: 'BUG',
      severity: 'P1',
      reopenCount: 1,
      requirementId: 'req-2',
      relatedTaskId: 't-2',
      phaseId: 'ph-3',
      categoryId: 'cat-2',
      title: '闸机扫码超时偶发返回 500 错误',
      description: '复现步骤：弱网环境下连续扫描两次过期二维码，后端未捕获空指针异常。',
      domain: 'BACKEND',
      priority: 'HIGH',
      status: 'PENDING_VERIFY',
      progress: 90,
      startDate: localTodayStr(-1),
      endDate: localTodayStr(1),
      estimatedHours: 3,
      actualHours: 2.5,
      assigneeId: 'u-be',
      creatorId: 'u-qa',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
      predecessors: [],
      attachments: [],
    },
    {
      id: 't-5',
      projectId: 'p-2',
      visibility: 'TEAM',
      iterationId: 'it-2-1',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      requirementId: 'req-3',
      milestoneId: 'ms-1',
      title: '梳理暗黑模式 Token 规范文档',
      description: '整理中性色与语义色阶映射表，覆盖桌面端与移动端。',
      domain: 'UI',
      priority: 'MEDIUM',
      status: 'IN_PROGRESS',
      progress: 45,
      startDate: localTodayStr(-1),
      endDate: localTodayStr(5),
      estimatedHours: 8,
      actualHours: 3.5,
      assigneeId: 'u-ui',
      creatorId: 'u-ui',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
      predecessors: [],
      attachments: [],
    },
    {
      id: 't-6',
      projectId: 'p-2',
      visibility: 'TEAM',
      iterationId: 'it-2-1',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      requirementId: 'req-3',
      milestoneId: 'ms-1',
      title: '二期验收需求清单评审确认',
      description: '等待客户方反馈最终验收标准附件。',
      domain: 'PRODUCT',
      priority: 'HIGH',
      status: 'BLOCKED',
      progress: 30,
      startDate: localTodayStr(-5),
      endDate: localTodayStr(-1),
      estimatedHours: 4,
      actualHours: 2.5,
      assigneeId: 'u-pm',
      creatorId: 'u-leader',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
      predecessors: [],
      attachments: [],
    },

    // ===== TEAM DAILY TASKS (projectId: null, visibility: 'TEAM', NOT in Gantt, visible to leader!) =====
    {
      id: 't-daily-1',
      projectId: null,
      visibility: 'TEAM',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      title: '协助售后排查老客户 CSV 导出中文乱码问题',
      description: '临时支持事项，不归属在研项目，已定位为 Excel 缺少 UTF-8 BOM 头。',
      domain: 'FRONTEND',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      progress: 80,
      startDate: today,
      endDate: today,
      estimatedHours: 2,
      actualHours: 1.5,
      assigneeId: 'u-fe',
      creatorId: 'u-fe',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
      predecessors: [],
      attachments: [],
    },
    {
      id: 't-daily-2',
      projectId: null,
      visibility: 'TEAM',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      title: '测试环境 PostgreSQL 磁盘清理与慢查询巡检',
      description: '释放 42GB 归档日志空间，整理了 3 条慢 SQL 优化建议。',
      domain: 'BACKEND',
      priority: 'MEDIUM',
      status: 'DONE',
      progress: 100,
      startDate: today,
      endDate: today,
      estimatedHours: 1.5,
      actualHours: 1.5,
      assigneeId: 'u-be',
      creatorId: 'u-be',
      completedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
      predecessors: [],
      attachments: [],
    },
    {
      id: 't-daily-3',
      projectId: null,
      visibility: 'TEAM',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      title: '配合市场部制作节日通知海报与公众号头图',
      description: '林总临时安排的跨部门支持事项，不进研发甘特图。',
      domain: 'UI',
      priority: 'MEDIUM',
      status: 'TODO',
      progress: 0,
      startDate: today,
      endDate: today,
      estimatedHours: 2,
      actualHours: 0,
      assigneeId: 'u-ui',
      creatorId: 'u-leader',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
      predecessors: [],
      attachments: [],
    },
    {
      id: 't-daily-4',
      projectId: null,
      visibility: 'TEAM',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      title: '参加售前方案评审会（华东制造客户）',
      description: '输出售前评估意见，不计入正式交付项目。',
      domain: 'PRODUCT',
      priority: 'MEDIUM',
      status: 'IN_PROGRESS',
      progress: 50,
      startDate: today,
      endDate: today,
      estimatedHours: 2.5,
      actualHours: 1,
      assigneeId: 'u-pm',
      creatorId: 'u-pm',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
      predecessors: [],
      attachments: [],
    },

    // ===== PRIVATE INBOX TASKS (projectId: null, visibility: 'PRIVATE', creator ONLY) =====
    {
      id: 't-priv-1',
      projectId: null,
      visibility: 'PRIVATE',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      title: '整理年底个人晋升述职 PPT 大纲（仅陈晓私密）',
      description: '个人收集箱草稿，领导和其他同事不可见。',
      domain: 'GENERAL',
      priority: 'LOW',
      status: 'TODO',
      progress: 20,
      startDate: today,
      endDate: localTodayStr(5),
      estimatedHours: 2,
      actualHours: 0.5,
      assigneeId: 'u-fe',
      creatorId: 'u-fe',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
      predecessors: [],
      attachments: [],
    },
    {
      id: 't-priv-2',
      projectId: null,
      visibility: 'PRIVATE',
      kind: 'TASK',
      severity: null,
      reopenCount: 0,
      title: '记录下季度团队绩效评估思路草稿（林总私密）',
      description: '个人备忘，仅林总本人可见。',
      domain: 'GENERAL',
      priority: 'MEDIUM',
      status: 'IN_PROGRESS',
      progress: 30,
      startDate: today,
      endDate: localTodayStr(3),
      estimatedHours: 1,
      actualHours: 0.5,
      assigneeId: 'u-leader',
      creatorId: 'u-leader',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
      predecessors: [],
      attachments: [],
    },
  ];

  const comments: TaskCommentInfo[] = [
    {
      id: 'c-1',
      taskId: 't-1',
      content: 'WebSocket 心跳已完成，下午和王凯联调批量告警推送。',
      createdAt: nowIso,
      author: { id: 'u-fe', displayName: '陈晓', username: 'chenxiao', avatarUrl: null },
      attachments: [],
    },
    {
      id: 'c-2',
      taskId: 't-daily-1',
      content: '已确认是 Excel 缺少 UTF-8 BOM 头，正在给售后出热修补丁。',
      createdAt: nowIso,
      author: { id: 'u-fe', displayName: '陈晓', username: 'chenxiao', avatarUrl: null },
      attachments: [],
    },
  ];

  const auditLogs: TaskAuditLogInfo[] = [
    {
      id: 'log-1',
      taskId: 't-1',
      action: 'CREATED',
      summary: '林总 创建了任务「门禁告警大屏实时推送联调」',
      changes: {},
      createdAt: nowIso,
      actor: { id: 'u-leader', displayName: '林总', username: 'linzong' },
    },
    {
      id: 'log-2',
      taskId: 't-daily-1',
      action: 'CREATED',
      summary: '陈晓 创建了团队日常事务「协助售后排查老客户 CSV 导出中文乱码问题」',
      changes: {},
      createdAt: nowIso,
      actor: { id: 'u-fe', displayName: '陈晓', username: 'chenxiao' },
    },
  ];

  return {
    users,
    invites: [{ id: 'inv-1', code: 'DD-DEMO-2026', maxUses: 10, usedCount: 2 }],
    projects,
    requirements,
    tasks,
    comments,
    auditLogs,
    attachments: [],
  };
}

function loadDb(): DemoDb {
  try {
    const raw = localStorage.getItem(DEMO_STORE_KEY);
    if (raw) return JSON.parse(raw) as DemoDb;
  } catch {
    // ignore corrupted storage
  }
  const seed = createSeedDb();
  saveDb(seed);
  return seed;
}

function saveDb(db: DemoDb) {
  try {
    localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(db));
  } catch {
    // ignore quota exceeded
  }
}

export function resetDemoData(): void {
  localStorage.removeItem(DEMO_STORE_KEY);
  blobStore.clear();
  const seed = createSeedDb();
  saveDb(seed);
}

export function getDemoUserId(): string {
  return localStorage.getItem(DEMO_USER_KEY) || 'u-leader';
}

export function setDemoUserId(userId: string): void {
  localStorage.setItem(DEMO_USER_KEY, userId);
}

export function getDemoUsersList(): UserInfo[] {
  return loadDb().users.filter((u) => u.status === 'APPROVED');
}

function getCurrentUser(db: DemoDb): UserInfo {
  const id = getDemoUserId();
  return db.users.find((u) => u.id === id) || db.users[0];
}

function hydrateTask(db: DemoDb, t: TaskInfo): TaskInfo {
  const assignee = t.assigneeId ? db.users.find((u) => u.id === t.assigneeId) : null;
  const creator = db.users.find((u) => u.id === t.creatorId);
  const project = t.projectId ? db.projects.find((p) => p.id === t.projectId) : null;
  const req = t.requirementId ? db.requirements.find((r) => r.id === t.requirementId) : null;
  const iter = project && t.iterationId ? project.iterations.find((i) => i.id === t.iterationId) : null;
  const cat = project && t.categoryId ? project.categories.find((c) => c.id === t.categoryId) : null;

  const predecessors: TaskDepInfo[] = (t.predecessors || []).map((d) => {
    const pred = db.tasks.find((x) => x.id === d.predecessorId);
    return {
      ...d,
      predecessor: pred
        ? { id: pred.id, title: pred.title, domain: pred.domain, startDate: pred.startDate, endDate: pred.endDate }
        : undefined,
    };
  });

  return {
    ...t,
    visibility: t.visibility ?? (t.projectId ? 'TEAM' : 'PRIVATE'),
    assignee: assignee
      ? { id: assignee.id, displayName: assignee.displayName, username: assignee.username, avatarUrl: assignee.avatarUrl ?? null }
      : null,
    creator: creator ? { id: creator.id, displayName: creator.displayName, username: creator.username } : undefined,
    project: project ? { id: project.id, name: project.name, type: project.type, status: project.status } : null,
    requirement: req ? { id: req.id, code: req.code, title: req.title } : null,
    iteration: iter ? { id: iter.id, seqNo: iter.seqNo, name: iter.name } : null,
    category: cat ? { id: cat.id, name: cat.name, parentId: cat.parentId, color: cat.color } : null,
    predecessors,
    subtasks: t.subtasks || [],
    attachments: t.attachments || [],
  };
}

function hydrateProject(db: DemoDb, p: ProjectInfo): ProjectInfo {
  const projTasks = db.tasks.filter((t) => t.projectId === p.id);
  const iterations = p.iterations.map((it) => {
    const itTasks = projTasks.filter((t) => t.iterationId === it.id);
    const avgProgress = itTasks.length
      ? Math.round(itTasks.reduce((s, x) => s + x.progress, 0) / itTasks.length)
      : 0;
    return {
      ...it,
      taskCount: itTasks.length,
      requirementCount: db.requirements.filter((r) => r.projectId === p.id && r.iterationId === it.id).length,
      estimatedHours: +itTasks.reduce((s, x) => s + x.estimatedHours, 0).toFixed(1),
      actualHours: +itTasks.reduce((s, x) => s + x.actualHours, 0).toFixed(1),
      avgProgress,
    };
  });

  // Rebuild category tree depth/fullPath cleanly
  const catMap = new Map(p.categories.map((c) => [c.id, c]));
  const categories = p.categories.map((c) => {
    const chain: string[] = [c.name];
    let cur = c.parentId ? catMap.get(c.parentId) : undefined;
    let guard = 0;
    while (cur && guard++ < 5) {
      chain.unshift(cur.name);
      cur = cur.parentId ? catMap.get(cur.parentId) : undefined;
    }
    const directTasks = projTasks.filter((t) => t.categoryId === c.id);
    return {
      ...c,
      depth: chain.length - 1,
      fullPath: chain.join(' / '),
      directTaskCount: directTasks.length,
    };
  });

  return { ...p, iterations, categories };
}

function collectCatDescendants(cats: TaskCategoryInfo[], rootId: string): string[] {
  const out = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of cats) {
      if (c.parentId && out.has(c.parentId) && !out.has(c.id)) {
        out.add(c.id);
        changed = true;
      }
    }
  }
  return Array.from(out);
}

function computeHoursSummary(db: DemoDb, project: ProjectInfo, user: UserInfo, iterationId?: string): HoursSummary {
  const today = localTodayStr(0);
  let pTasks = db.tasks.filter((t) => t.projectId === project.id);
  if (iterationId && iterationId !== 'ALL') {
    pTasks = pTasks.filter((t) => (iterationId === 'UNASSIGNED' ? !t.iterationId : t.iterationId === iterationId));
  }

  const totalEst = +pTasks.reduce((s, t) => s + t.estimatedHours, 0).toFixed(1);
  const totalAct = +pTasks.reduce((s, t) => s + t.actualHours, 0).toFixed(1);
  const overdueCount = pTasks.filter((t) => t.status !== 'DONE' && Boolean(t.endDate && t.endDate < today)).length;

  const myTasks = pTasks.filter((t) => t.assigneeId === user.id);
  const myEst = +myTasks.reduce((s, t) => s + t.estimatedHours, 0).toFixed(1);
  const myAct = +myTasks.reduce((s, t) => s + t.actualHours, 0).toFixed(1);

  const memberIds = new Set<string>([
    ...project.members.map((m) => m.userId),
    ...pTasks.map((t) => t.assigneeId).filter((x): x is string => Boolean(x)),
  ]);
  const byMember = Array.from(memberIds)
    .map((uid) => {
      const mInfo = project.members.find((m) => m.userId === uid);
      const uInfo = db.users.find((u) => u.id === uid);
      const mt = pTasks.filter((t) => t.assigneeId === uid);
      const est = +mt.reduce((s, t) => s + t.estimatedHours, 0).toFixed(1);
      const act = +mt.reduce((s, t) => s + t.actualHours, 0).toFixed(1);
      return {
        userId: uid,
        displayName: uInfo?.displayName || mInfo?.user.displayName || '成员',
        roles: mInfo?.roles || (['MEMBER'] as ProjectRole[]),
        domains: Array.from(new Set(mt.map((t) => t.domain))),
        estimatedHours: est,
        actualHours: act,
        varianceHours: +(act - est).toFixed(1),
        taskCount: mt.length,
      };
    })
    .filter((m) => m.taskCount > 0 || m.userId === user.id);

  const domains: TaskDomain[] = ['PRODUCT', 'UI', 'FRONTEND', 'BACKEND', 'INTEGRATION', 'GENERAL'];
  const byDomain = domains
    .map((d) => {
      const dt = pTasks.filter((t) => t.domain === d);
      const est = +dt.reduce((s, t) => s + t.estimatedHours, 0).toFixed(1);
      const act = +dt.reduce((s, t) => s + t.actualHours, 0).toFixed(1);
      return {
        domain: d,
        estimatedHours: est,
        actualHours: act,
        varianceHours: +(act - est).toFixed(1),
        taskCount: dt.length,
      };
    })
    .filter((d) => d.taskCount > 0);

  return {
    total: {
      estimatedHours: totalEst,
      actualHours: totalAct,
      varianceHours: +(totalAct - totalEst).toFixed(1),
      taskCount: pTasks.length,
      overdueCount,
    },
    mine: {
      userId: user.id,
      displayName: user.displayName,
      estimatedHours: myEst,
      actualHours: myAct,
      varianceHours: +(myAct - myEst).toFixed(1),
      taskCount: myTasks.length,
      sharePercent: totalEst > 0 ? Math.round((myEst / totalEst) * 100) : 0,
    },
    byMember,
    byDomain,
  };
}

function buildWeeklyReport(db: DemoDb, user: UserInfo, sp: URLSearchParams) {
  const startDate = sp.get('startDate') || localTodayStr(-6);
  const endDate = sp.get('endDate') || localTodayStr(0);
  const projectId = sp.get('projectId') || '';
  const scope = sp.get('scope') === 'project' && projectId && projectId !== 'ALL' ? 'project' : 'me';

  const DOMAIN_ZH: Record<string, string> = {
    PRODUCT: '产品', UI: 'UI设计', FRONTEND: '前端', BACKEND: '后端', INTEGRATION: '联调', GENERAL: '通用',
  };
  const STATUS_ZH: Record<string, string> = {
    TODO: '待开始', IN_PROGRESS: '进行中', PENDING_VERIFY: '待回归验证', DONE: '已完成', BLOCKED: '已阻塞',
  };

  let list = db.tasks.map((t) => hydrateTask(db, t));
  if (scope === 'project') {
    list = list.filter((t) => t.projectId === projectId);
  } else {
    list = list.filter((t) =>
      t.projectId
        ? t.assigneeId === user.id && (!projectId || projectId === 'ALL' || t.projectId === projectId)
        : t.visibility === 'TEAM'
          ? t.assigneeId === user.id && (!projectId || projectId === 'ALL')
          : t.creatorId === user.id && (!projectId || projectId === 'ALL'),
    );
  }

  const fmt = (t: TaskInfo) => ({
    id: t.id,
    projectId: t.projectId,
    projectName: t.project?.name || (t.visibility === 'TEAM' ? '日常事务（无项目）' : '个人收集箱'),
    kind: t.kind,
    severity: t.severity,
    domain: t.domain,
    domainLabel: DOMAIN_ZH[t.domain] || t.domain,
    requirementCode: t.requirement?.code || null,
    title: t.title,
    status: t.status,
    statusLabel: STATUS_ZH[t.status] || t.status,
    progress: t.progress,
    assigneeName: t.assignee?.displayName || '未指派',
    endDate: t.endDate,
    estimatedHours: t.estimatedHours,
    actualHours: t.actualHours,
    weekLogs: db.auditLogs.filter((l) => l.taskId === t.id).slice(0, 2).map((l) => l.summary),
  });

  const completed = list.filter((t) => t.status === 'DONE').map(fmt);
  const inProgress = list.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'PENDING_VERIFY').map(fmt);
  const blockedOrOverdue = list
    .filter((t) => t.status !== 'DONE' && (t.status === 'BLOCKED' || Boolean(t.endDate && t.endDate < localTodayStr(0))))
    .map(fmt);
  const nextWeekPlan = list.filter((t) => t.status !== 'DONE').slice(0, 8).map(fmt);

  const active = [...completed, ...inProgress];
  const totalEstimatedHours = +active.reduce((s, x) => s + x.estimatedHours, 0).toFixed(1);
  const totalActualHours = +active.reduce((s, x) => s + x.actualHours, 0).toFixed(1);
  const projObj = scope === 'project' ? db.projects.find((p) => p.id === projectId) || null : null;

  const lines = [
    `# ${scope === 'project' ? `项目工作周报（${startDate} ~ ${endDate}）— ${projObj?.name || '项目'}` : `个人工作周报（${startDate} ~ ${endDate}）— ${user.displayName}`}`,
    '',
    '## 一、本周工作概览',
    `- 已完成：${completed.length} 项 ｜ 推进中：${inProgress.length} 项 ｜ 阻塞/逾期：${blockedOrOverdue.length} 项`,
    `- 工时统计：预计 ${totalEstimatedHours}h / 实际投入 ${totalActualHours}h`,
    '',
    '## 二、本周已完成',
    ...(completed.length
      ? completed.map((x) => `- [${x.projectName}][${x.domainLabel}] ${x.title}（实 ${x.actualHours}h / 估 ${x.estimatedHours}h）`)
      : ['- 暂无已完成项']),
    '',
    '## 三、本周推进中',
    ...(inProgress.length
      ? inProgress.map((x) => `- [${x.projectName}][${x.domainLabel}] ${x.title} — ${x.statusLabel} ${x.progress}%`)
      : ['- 暂无推进中项']),
    '',
    '## 四、下周计划',
    ...(nextWeekPlan.length
      ? nextWeekPlan.map((x) => `- [${x.projectName}] ${x.title}（计划截止：${x.endDate || '待定'}）`)
      : ['- 暂未排期']),
  ];

  return {
    range: { startDate, endDate, nextWeekStart: localTodayStr(1), nextWeekEnd: localTodayStr(7) },
    scope,
    author: { id: user.id, displayName: user.displayName },
    project: projObj ? { id: projObj.id, name: projObj.name } : null,
    stats: {
      completedCount: completed.length,
      inProgressCount: inProgress.length,
      blockedCount: blockedOrOverdue.length,
      bugsFixedCount: completed.filter((x) => x.kind === 'BUG').length + inProgress.filter((x) => x.kind === 'BUG' && x.status === 'PENDING_VERIFY').length,
      bugsReportedCount: list.filter((x) => x.kind === 'BUG').length,
      commentsCount: db.comments.length,
      totalEstimatedHours,
      totalActualHours,
      projectCount: new Set(list.map((t) => t.projectId).filter(Boolean)).size,
    },
    completed,
    inProgress,
    blockedOrOverdue,
    nextWeekPlan,
    markdown: lines.join('\n'),
  };
}

export async function demoUploadFile(file: File): Promise<AttachmentInfo> {
  const db = loadDb();
  const id = uid('att');
  const storedPath = `/demo-uploads/${id}/${encodeURIComponent(file.name)}`;
  blobStore.set(storedPath, file);
  const isImage = file.type.startsWith('image/');
  const rec: DemoAttachmentRecord = {
    id,
    originalName: file.name,
    storedPath,
    url: storedPath,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    isImage,
    createdAt: new Date().toISOString(),
  };
  db.attachments.push(rec);
  saveDb(db);
  return rec;
}

export async function demoFetchAttachmentBlob(path: string): Promise<Blob> {
  const existing = blobStore.get(path);
  if (existing) return existing;
  return new Blob(['Demo attachment placeholder'], { type: 'text/plain' });
}

export async function demoDownloadCsv(path: string, fallbackFilename: string): Promise<void> {
  const db = loadDb();
  const match = /^\/projects\/([^/?]+)\/export\/csv/.exec(path);
  const projectId = match?.[1];
  const tasks = db.tasks.filter((t) => t.projectId === projectId).map((t) => hydrateTask(db, t));
  const header = ['标题', '类型', '领域', '状态', '进度%', '执行人', '开始日期', '截止日期', '预计工时', '实际工时'];
  const rows = tasks.map((t) => [
    t.title,
    t.kind,
    t.domain,
    t.status,
    String(t.progress),
    t.assignee?.displayName || '未指派',
    t.startDate || '',
    t.endDate || '',
    String(t.estimatedHours),
    String(t.actualHours),
  ]);
  const csv = '\uFEFF' + [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function demoApiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const [pathname, queryStr = ''] = path.split('?');
  const sp = new URLSearchParams(queryStr);
  const body =
    options.body && typeof options.body === 'string' ? JSON.parse(options.body) : {};
  const db = loadDb();
  const user = getCurrentUser(db);
  const today = localTodayStr(0);

  // ===== AUTH =====
  if (pathname === '/auth/me' && method === 'GET') {
    return user as T;
  }
  if (pathname === '/auth/login' && method === 'POST') {
    const account = String(body.account || '').trim().toLowerCase();
    const found =
      db.users.find(
        (u) => u.username.toLowerCase() === account || u.email.toLowerCase() === account,
      ) || db.users[0];
    setDemoUserId(found.id);
    return { accessToken: `demo-token-${found.id}`, user: found } as T;
  }
  if (pathname === '/auth/register' && method === 'POST') {
    const newUser: UserInfo = {
      id: uid('u'),
      email: body.email || `demo${Date.now()}@dongdong.demo`,
      username: body.username || `user${Date.now()}`,
      displayName: body.displayName || '演示体验用户',
      status: 'APPROVED',
      isSystemAdmin: false,
      canCreateProject: true,
      createdAt: new Date().toISOString(),
    };
    db.users.push(newUser);
    saveDb(db);
    setDemoUserId(newUser.id);
    return { accessToken: `demo-token-${newUser.id}`, user: newUser, message: '演示环境已自动审核通过' } as T;
  }
  if (pathname === '/auth/logout' && method === 'POST') {
    return { ok: true } as T;
  }
  if (pathname === '/auth/profile' && method === 'PATCH') {
    user.displayName = String(body.displayName || user.displayName).trim();
    saveDb(db);
    return user as T;
  }
  if (pathname === '/auth/password' && method === 'PATCH') {
    return { message: '演示环境密码已模拟更新', accessToken: `demo-token-${user.id}` } as T;
  }

  // ===== USERS & ADMIN =====
  if (pathname === '/users' && method === 'GET') {
    return db.users.filter((u) => u.status === 'APPROVED') as T;
  }
  if (pathname === '/admin/users' && method === 'GET') {
    return db.users as T;
  }
  const adminUserMatch = /^\/admin\/users\/([^/]+)$/.exec(pathname);
  if (adminUserMatch && method === 'PATCH') {
    const target = db.users.find((u) => u.id === adminUserMatch[1]);
    if (!target) throw new ApiError('用户不存在', 404);
    Object.assign(target, body);
    saveDb(db);
    return target as T;
  }
  if (pathname === '/admin/invites' && method === 'GET') {
    return db.invites as T;
  }
  if (pathname === '/admin/invites' && method === 'POST') {
    const code = `DD-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const inv = { id: uid('inv'), code, maxUses: body.maxUses || 10, usedCount: 0 };
    db.invites.unshift(inv);
    saveDb(db);
    return inv as T;
  }

  // ===== PROJECTS =====
  if (pathname === '/projects' && method === 'GET') {
    const incArch = sp.get('includeArchived') === 'true';
    return db.projects
      .filter((p) => incArch || p.status !== 'ARCHIVED')
      .map((p) => hydrateProject(db, p)) as T;
  }
  if (pathname === '/projects' && method === 'POST') {
    const pid = uid('p');
    const type: ProjectType = body.type || 'CONTRACT';
    const startDate = body.startDate || today;
    const endDate = body.endDate || localTodayStr(90);
    const phases: ProjectPhaseInfo[] =
      type === 'CONTRACT'
        ? [
            { id: uid('ph'), projectId: pid, stepOrder: 1, name: '项目前期准备', startDate, endDate: localTodayStr(10), status: 'IN_PROGRESS' },
            { id: uid('ph'), projectId: pid, stepOrder: 2, name: '项目评审', startDate: localTodayStr(11), endDate: localTodayStr(20), status: 'NOT_STARTED' },
            { id: uid('ph'), projectId: pid, stepOrder: 3, name: '项目开发中', startDate: localTodayStr(21), endDate: localTodayStr(60), status: 'NOT_STARTED' },
            { id: uid('ph'), projectId: pid, stepOrder: 4, name: '项目中期验收', startDate: localTodayStr(61), endDate: localTodayStr(75), status: 'NOT_STARTED' },
            { id: uid('ph'), projectId: pid, stepOrder: 5, name: '项目终验', startDate: localTodayStr(76), endDate, status: 'NOT_STARTED' },
          ]
        : [];
    const proj: ProjectInfo = {
      id: pid,
      name: String(body.name || '新项目').trim(),
      description: body.description || '',
      type,
      status: 'ACTIVE',
      startDate,
      endDate,
      createdById: user.id,
      members: [
        {
          id: uid('pm'),
          projectId: pid,
          userId: user.id,
          roles: ['PM'],
          user: { id: user.id, username: user.username, displayName: user.displayName, email: user.email, avatarUrl: null },
        },
      ],
      phases,
      milestones: type === 'NON_CONTRACT' ? [{ id: uid('ms'), projectId: pid, name: '首批里程碑交付', targetDate: localTodayStr(30), status: 'IN_PROGRESS', sortOrder: 0 }] : [],
      iterations: [{ id: uid('it'), projectId: pid, seqNo: 1, name: '第 1 次迭代 (V1.0)', goal: '首批核心目标', startDate, endDate: localTodayStr(30), status: 'ACTIVE' }],
      categories: [],
    };
    db.projects.push(proj);
    saveDb(db);
    return hydrateProject(db, proj) as T;
  }

  const projSingleMatch = /^\/projects\/([^/]+)$/.exec(pathname);
  if (projSingleMatch) {
    const proj = db.projects.find((p) => p.id === projSingleMatch[1]);
    if (!proj) throw new ApiError('项目不存在', 404);
    if (method === 'GET') return hydrateProject(db, proj) as T;
    if (method === 'PATCH') {
      if (body.name !== undefined) proj.name = body.name;
      if (body.description !== undefined) proj.description = body.description;
      if (body.status !== undefined) proj.status = body.status as ProjectStatus;
      if (body.startDate !== undefined) proj.startDate = body.startDate;
      if (body.endDate !== undefined) proj.endDate = body.endDate;
      saveDb(db);
      return hydrateProject(db, proj) as T;
    }
  }

  const projSubMatch = /^\/projects\/([^/]+)\/(members|phases|milestones|iterations|categories|hours-summary|requirements)(?:\/([^/]+))?$/.exec(pathname);
  if (projSubMatch) {
    const [, pid, sub, itemId] = projSubMatch;
    const proj = db.projects.find((p) => p.id === pid);
    if (!proj) throw new ApiError('项目不存在', 404);

    if (sub === 'members' && method === 'PUT') {
      const nextRows: Array<{ userId: string; roles: ProjectRole[] }> = body.members || [];
      proj.members = nextRows
        .map((r) => {
          const u = db.users.find((x) => x.id === r.userId);
          if (!u) return null;
          return {
            id: uid('pm'),
            projectId: pid,
            userId: u.id,
            roles: r.roles.length ? r.roles : (['MEMBER'] as ProjectRole[]),
            user: { id: u.id, username: u.username, displayName: u.displayName, email: u.email, avatarUrl: null },
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
      saveDb(db);
      return hydrateProject(db, proj) as T;
    }

    if (sub === 'phases' && itemId && method === 'PATCH') {
      const ph = proj.phases.find((x) => x.id === itemId);
      if (ph) {
        if (body.startDate) ph.startDate = body.startDate;
        if (body.endDate) ph.endDate = body.endDate;
        if (body.status) ph.status = body.status as PhaseStatus;
        saveDb(db);
      }
      return ph as T;
    }

    if (sub === 'milestones') {
      if (method === 'POST') {
        const ms: ProjectMilestoneInfo = {
          id: uid('ms'),
          projectId: pid,
          name: body.name || '新节点',
          targetDate: body.targetDate || today,
          status: (body.status as PhaseStatus) || 'NOT_STARTED',
          sortOrder: proj.milestones.length,
        };
        proj.milestones.push(ms);
        saveDb(db);
        return ms as T;
      }
      if (method === 'PATCH' && itemId) {
        const ms = proj.milestones.find((x) => x.id === itemId);
        if (ms) Object.assign(ms, body);
        saveDb(db);
        return ms as T;
      }
      if (method === 'DELETE' && itemId) {
        proj.milestones = proj.milestones.filter((x) => x.id !== itemId);
        db.tasks.forEach((t) => { if (t.milestoneId === itemId) t.milestoneId = null; });
        saveDb(db);
        return { deleted: true } as T;
      }
    }

    if (sub === 'iterations') {
      if (method === 'GET') return hydrateProject(db, proj).iterations as T;
      if (method === 'POST') {
        const it: ProjectIterationInfo = {
          id: uid('it'),
          projectId: pid,
          seqNo: proj.iterations.length + 1,
          name: body.name || `第 ${proj.iterations.length + 1} 次迭代`,
          goal: body.goal || '',
          startDate: body.startDate || today,
          endDate: body.endDate || localTodayStr(30),
          status: (body.status as IterationStatus) || 'PLANNING',
        };
        proj.iterations.push(it);
        saveDb(db);
        return it as T;
      }
      if (method === 'PATCH' && itemId) {
        const it = proj.iterations.find((x) => x.id === itemId);
        if (it) Object.assign(it, body);
        saveDb(db);
        return it as T;
      }
      if (method === 'DELETE' && itemId) {
        proj.iterations = proj.iterations.filter((x) => x.id !== itemId);
        db.tasks.forEach((t) => { if (t.iterationId === itemId) t.iterationId = null; });
        db.requirements.forEach((r) => { if (r.iterationId === itemId) r.iterationId = null; });
        saveDb(db);
        return { deleted: true } as T;
      }
    }

    if (sub === 'categories') {
      if (method === 'POST') {
        const cat: TaskCategoryInfo = {
          id: uid('cat'),
          projectId: pid,
          parentId: body.parentId || null,
          name: body.name || '新分类',
          color: body.color || '#1a73e8',
          sortOrder: proj.categories.length,
          createdById: user.id,
          depth: 0,
          fullPath: body.name || '新分类',
        };
        proj.categories.push(cat);
        saveDb(db);
        return cat as T;
      }
      if (method === 'PATCH' && itemId) {
        const cat = proj.categories.find((x) => x.id === itemId);
        if (cat) Object.assign(cat, body);
        saveDb(db);
        return cat as T;
      }
      if (method === 'DELETE' && itemId) {
        proj.categories = proj.categories.filter((x) => x.id !== itemId);
        proj.categories.forEach((c) => { if (c.parentId === itemId) c.parentId = null; });
        db.tasks.forEach((t) => { if (t.categoryId === itemId) t.categoryId = null; });
        saveDb(db);
        return { deleted: true } as T;
      }
    }

    if (sub === 'hours-summary' && method === 'GET') {
      return computeHoursSummary(db, proj, user, sp.get('iterationId') || undefined) as T;
    }

    if (sub === 'requirements') {
      if (method === 'GET') {
        const iterFilter = sp.get('iterationId');
        const statusScope = sp.get('statusScope') || 'ALL';
        const q = (sp.get('q') || '').trim().toLowerCase();
        let reqs = db.requirements.filter((r) => r.projectId === pid);
        if (iterFilter && iterFilter !== 'ALL') {
          reqs = reqs.filter((r) => (iterFilter === 'UNASSIGNED' ? !r.iterationId : r.iterationId === iterFilter));
        }
        if (statusScope === 'ACTIVE') reqs = reqs.filter((r) => r.status !== 'DONE' && r.status !== 'REJECTED');
        if (statusScope === 'HISTORY') reqs = reqs.filter((r) => r.status === 'DONE' || r.status === 'REJECTED');
        if (q) {
          reqs = reqs.filter((r) => r.code.toLowerCase().includes(q) || r.title.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q));
        }
        return reqs.map((r) => {
          const linked = db.tasks.filter((t) => t.requirementId === r.id);
          const doneCnt = linked.filter((t) => t.status === 'DONE').length;
          return {
            ...r,
            taskCount: linked.length,
            doneTaskCount: doneCnt,
            avgProgress: linked.length ? Math.round(linked.reduce((s, x) => s + x.progress, 0) / linked.length) : 0,
            estimatedHours: +linked.reduce((s, x) => s + x.estimatedHours, 0).toFixed(1),
            actualHours: +linked.reduce((s, x) => s + x.actualHours, 0).toFixed(1),
          };
        }) as T;
      }
      if (method === 'POST') {
        const count = db.requirements.filter((r) => r.projectId === pid).length + 1;
        const req: RequirementInfo = {
          id: uid('req'),
          projectId: pid,
          iterationId: body.iterationId || null,
          code: `REQ-${String(count).padStart(2, '0')}`,
          title: String(body.title || '').trim(),
          description: body.description || '',
          externalUrl: body.externalUrl || null,
          priority: (body.priority as TaskPriority) || 'HIGH',
          status: (body.status as RequirementStatus) || 'APPROVED',
          phaseId: body.phaseId || null,
          milestoneId: body.milestoneId || null,
          targetDate: body.targetDate || null,
          creator: { id: user.id, displayName: user.displayName, username: user.username },
          attachments: db.attachments.filter((a) => (body.attachmentIds || []).includes(a.id)),
          taskCount: 0,
          doneTaskCount: 0,
          avgProgress: 0,
          estimatedHours: 0,
          actualHours: 0,
        };
        db.requirements.unshift(req);
        saveDb(db);
        return req as T;
      }
    }
  }

  const reqSingleMatch = /^\/requirements\/([^/]+)$/.exec(pathname);
  if (reqSingleMatch) {
    const req = db.requirements.find((r) => r.id === reqSingleMatch[1]);
    if (!req) throw new ApiError('需求不存在', 404);
    if (method === 'PATCH') {
      Object.assign(req, {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.externalUrl !== undefined ? { externalUrl: body.externalUrl } : {}),
        ...(body.iterationId !== undefined ? { iterationId: body.iterationId } : {}),
        ...(body.priority !== undefined ? { priority: body.priority } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.targetDate !== undefined ? { targetDate: body.targetDate } : {}),
      });
      saveDb(db);
      return req as T;
    }
    if (method === 'DELETE') {
      db.requirements = db.requirements.filter((r) => r.id !== reqSingleMatch[1]);
      db.tasks.forEach((t) => { if (t.requirementId === reqSingleMatch[1]) t.requirementId = null; });
      saveDb(db);
      return { deleted: true } as T;
    }
  }

  // ===== TASKS =====
  if (pathname === '/tasks' && method === 'GET') {
    const scope = sp.get('scope') || 'project';
    const source = sp.get('source') || 'ALL';
    const projectId = sp.get('projectId') || '';
    const iterationId = sp.get('iterationId') || 'ALL';
    const categoryId = sp.get('categoryId') || 'ALL';
    const requirementId = sp.get('requirementId') || 'ALL';
    const domain = sp.get('domain') || 'ALL';
    const assigneeId = sp.get('assigneeId') || 'ALL';
    const status = sp.get('status') || 'ALL';
    const q = (sp.get('q') || '').trim().toLowerCase();
    const next7 = localTodayStr(7);

    const isArchivedProj = (pid?: string | null) =>
      Boolean(pid && db.projects.find((p) => p.id === pid)?.status === 'ARCHIVED');

    const isProjToday = (t: TaskInfo) => {
      if (!t.projectId || isArchivedProj(t.projectId)) return false;
      if (t.startDate && t.endDate && t.startDate <= today && t.endDate >= today) return true;
      if (t.endDate && t.endDate < today && t.status !== 'DONE') return true;
      if (t.status === 'DONE' && t.completedAt?.slice(0, 10) === today) return true;
      return false;
    };

    const isDailyToday = (t: TaskInfo) => {
      if (t.projectId || t.visibility !== 'TEAM') return false;
      if (t.startDate && t.endDate && t.startDate <= today && t.endDate >= today) return true;
      if (!t.startDate && !t.endDate && t.status !== 'DONE') return true;
      if (!t.startDate && t.endDate && t.endDate >= today) return true;
      if (t.startDate && t.startDate <= today && !t.endDate && t.status !== 'DONE') return true;
      if (t.endDate && t.endDate < today && t.status !== 'DONE') return true;
      if (t.status === 'DONE' && t.completedAt?.slice(0, 10) === today) return true;
      return false;
    };

    let list = db.tasks.filter((t) => {
      if (scope === 'inbox') {
        return !t.projectId && t.visibility !== 'TEAM' && t.creatorId === user.id;
      }
      if (scope === 'team_today') {
        if (source === 'PROJECT') return isProjToday(t);
        if (source === 'TEAM') return isDailyToday(t);
        return isProjToday(t) || isDailyToday(t);
      }
      if (scope === 'today') {
        if (source === 'PROJECT') return isProjToday(t);
        if (source === 'TEAM') return isDailyToday(t);
        const isPriv = !t.projectId && t.visibility !== 'TEAM' && t.creatorId === user.id && t.status !== 'DONE';
        return isPriv || isDailyToday(t) || isProjToday(t);
      }
      if (scope === 'next7days') {
        const pub = Boolean(t.projectId) || t.visibility === 'TEAM';
        return pub && Boolean(t.startDate && t.startDate <= next7) && (Boolean(t.endDate && t.endDate >= today) || t.status !== 'DONE');
      }
      if (scope === 'my') {
        if (t.projectId) return t.assigneeId === user.id;
        if (t.visibility === 'TEAM') return t.assigneeId === user.id;
        return t.creatorId === user.id;
      }
      if (scope === 'history') {
        if (t.status !== 'DONE') return false;
        return Boolean(t.projectId) || t.visibility === 'TEAM' || t.creatorId === user.id;
      }
      if (projectId) return t.projectId === projectId;
      return Boolean(t.projectId);
    });

    if (iterationId !== 'ALL') {
      list = list.filter((t) => (iterationId === 'UNASSIGNED' ? !t.iterationId : t.iterationId === iterationId));
    }
    if (categoryId !== 'ALL') {
      if (categoryId === 'UNASSIGNED') {
        list = list.filter((t) => !t.categoryId);
      } else if (projectId) {
        const proj = db.projects.find((p) => p.id === projectId);
        const ids = proj ? collectCatDescendants(proj.categories, categoryId) : [categoryId];
        list = list.filter((t) => Boolean(t.categoryId && ids.includes(t.categoryId)));
      } else {
        list = list.filter((t) => t.categoryId === categoryId);
      }
    }
    if (requirementId !== 'ALL') {
      list = list.filter((t) => (requirementId === 'UNASSIGNED' ? !t.requirementId : t.requirementId === requirementId));
    }
    if (domain !== 'ALL') list = list.filter((t) => t.domain === domain);
    if (assigneeId !== 'ALL') list = list.filter((t) => t.assigneeId === assigneeId);
    if (scope !== 'history' && status !== 'ALL') {
      list = status === 'ACTIVE_ONLY' ? list.filter((t) => t.status !== 'DONE') : list.filter((t) => t.status === status);
    }
    if (q) {
      list = list.filter((t) => t.title.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q));
    }

    return list.map((t) => hydrateTask(db, t)) as T;
  }

  if (pathname === '/tasks' && method === 'POST') {
    const projectId: string | null = body.projectId || null;
    const visibility: TaskVisibility = projectId ? 'TEAM' : (body.visibility || 'PRIVATE');
    const status: TaskStatus = body.status || 'TODO';
    const kind: TaskKind = body.kind || 'TASK';
    const now = new Date().toISOString();
    const newTask: TaskInfo = {
      id: uid('t'),
      projectId,
      visibility,
      iterationId: projectId ? body.iterationId || null : null,
      kind,
      severity: kind === 'BUG' ? ((body.severity as BugSeverity) || 'P2') : null,
      reopenCount: 0,
      requirementId: projectId ? body.requirementId || null : null,
      relatedTaskId: projectId ? body.relatedTaskId || null : null,
      phaseId: projectId ? body.phaseId || null : null,
      milestoneId: projectId ? body.milestoneId || null : null,
      categoryId: projectId ? body.categoryId || null : null,
      title: String(body.title || '').trim(),
      description: body.description ?? null,
      domain: (body.domain as TaskDomain) || 'GENERAL',
      priority: (body.priority as TaskPriority) || 'MEDIUM',
      status,
      progress: status === 'DONE' ? 100 : status === 'IN_PROGRESS' ? 25 : 0,
      startDate: body.startDate || null,
      endDate: body.endDate || null,
      estimatedHours: Number(body.estimatedHours) || 0,
      actualHours: Number(body.actualHours) || 0,
      assigneeId: projectId
        ? body.assigneeId || null
        : visibility === 'TEAM'
          ? body.assigneeId || user.id
          : user.id,
      creatorId: user.id,
      completedAt: status === 'DONE' ? now : null,
      createdAt: now,
      updatedAt: now,
      subtasks: [],
      predecessors: [],
      attachments: db.attachments.filter((a) => (body.attachmentIds || []).includes(a.id)),
    };
    db.tasks.unshift(newTask);
    const label = kind === 'BUG' ? 'Bug' : !projectId && visibility === 'TEAM' ? '团队日常事务' : !projectId ? '个人待办' : '任务';
    db.auditLogs.unshift({
      id: uid('log'),
      taskId: newTask.id,
      action: 'CREATED',
      changes: {},
      summary: `${user.displayName} 创建了${label}「${newTask.title}」`,
      createdAt: now,
      actor: { id: user.id, displayName: user.displayName, username: user.username },
    });
    saveDb(db);
    return hydrateTask(db, newTask) as T;
  }

  const taskSingleMatch = /^\/tasks\/([^/]+)$/.exec(pathname);
  if (taskSingleMatch) {
    const task = db.tasks.find((t) => t.id === taskSingleMatch[1]);
    if (!task) throw new ApiError('任务不存在', 404);
    if (method === 'GET') {
      if (!task.projectId && task.visibility !== 'TEAM' && task.creatorId !== user.id) {
        throw new ApiError('个人收集箱任务仅创建者本人可见', 403);
      }
      return hydrateTask(db, task) as T;
    }
    if (method === 'PATCH') {
      const now = new Date().toISOString();
      if (body.projectId !== undefined) {
        task.projectId = body.projectId || null;
        if (task.projectId) task.visibility = 'TEAM';
      }
      if (body.visibility !== undefined && !task.projectId) {
        task.visibility = body.visibility;
        if (task.visibility === 'PRIVATE') task.assigneeId = task.creatorId;
      }
      if (body.title !== undefined) task.title = String(body.title).trim();
      if (body.description !== undefined) task.description = body.description;
      if (body.domain !== undefined) task.domain = body.domain;
      if (body.priority !== undefined) task.priority = body.priority;
      if (body.severity !== undefined) task.severity = body.severity;
      if (body.assigneeId !== undefined) task.assigneeId = body.assigneeId || null;
      if (body.startDate !== undefined) task.startDate = body.startDate || null;
      if (body.endDate !== undefined) task.endDate = body.endDate || null;
      if (body.estimatedHours !== undefined) task.estimatedHours = Number(body.estimatedHours) || 0;
      if (body.actualHours !== undefined) task.actualHours = Number(body.actualHours) || 0;
      if (body.iterationId !== undefined) task.iterationId = body.iterationId || null;
      if (body.categoryId !== undefined) task.categoryId = body.categoryId || null;
      if (body.requirementId !== undefined) task.requirementId = body.requirementId || null;
      if (body.phaseId !== undefined) task.phaseId = body.phaseId || null;
      if (body.milestoneId !== undefined) task.milestoneId = body.milestoneId || null;
      if (body.progress !== undefined) task.progress = Number(body.progress) || 0;
      if (body.status !== undefined) {
        if (task.kind === 'BUG' && (task.status === 'DONE' || task.status === 'PENDING_VERIFY') && (body.status === 'IN_PROGRESS' || body.status === 'TODO')) {
          task.reopenCount = (task.reopenCount || 0) + 1;
        }
        task.status = body.status;
        if (body.status === 'DONE') {
          task.progress = 100;
          task.completedAt = now;
        } else if (body.progress === undefined && task.progress === 100) {
          task.progress = body.status === 'TODO' ? 0 : 50;
          task.completedAt = null;
        }
      }
      task.updatedAt = now;
      db.auditLogs.unshift({
        id: uid('log'),
        taskId: task.id,
        action: 'UPDATED',
        changes: body,
        summary: `${user.displayName} 更新了任务字段 (${Object.keys(body).join(', ')})`,
        createdAt: now,
        actor: { id: user.id, displayName: user.displayName, username: user.username },
      });
      saveDb(db);
      return hydrateTask(db, task) as T;
    }
    if (method === 'DELETE') {
      db.tasks = db.tasks.filter((t) => t.id !== taskSingleMatch[1]);
      saveDb(db);
      return { deleted: true } as T;
    }
  }

  const taskSubMatch = /^\/tasks\/([^/]+)\/(comments|audit-logs|subtasks|dependencies)$/.exec(pathname);
  if (taskSubMatch) {
    const [, tid, sub] = taskSubMatch;
    const task = db.tasks.find((t) => t.id === tid);
    if (!task) throw new ApiError('任务不存在', 404);

    if (sub === 'comments') {
      if (method === 'GET') return db.comments.filter((c) => c.taskId === tid) as T;
      if (method === 'POST') {
        const c: TaskCommentInfo = {
          id: uid('c'),
          taskId: tid,
          content: String(body.content || '').trim(),
          createdAt: new Date().toISOString(),
          author: { id: user.id, displayName: user.displayName, username: user.username, avatarUrl: null },
          attachments: db.attachments.filter((a) => (body.attachmentIds || []).includes(a.id)),
        };
        db.comments.push(c);
        saveDb(db);
        return c as T;
      }
    }
    if (sub === 'audit-logs' && method === 'GET') {
      return db.auditLogs.filter((l) => l.taskId === tid) as T;
    }
    if (sub === 'subtasks' && method === 'POST') {
      const st: SubtaskInfo = {
        id: uid('st'),
        taskId: tid,
        title: String(body.title || '').trim(),
        isDone: false,
        sortOrder: task.subtasks.length,
      };
      task.subtasks.push(st);
      saveDb(db);
      return st as T;
    }
    if (sub === 'dependencies' && method === 'PUT') {
      const preds: Array<{ predecessorId: string; type?: DependencyType; lagDays?: number }> = body.predecessors || [];
      task.predecessors = preds.map((p) => ({
        id: uid('dep'),
        predecessorId: p.predecessorId,
        successorId: tid,
        type: p.type || 'FS',
        lagDays: p.lagDays || 0,
      }));
      saveDb(db);
      return hydrateTask(db, task) as T;
    }
  }

  const subMatch = /^\/subtasks\/([^/]+)$/.exec(pathname);
  if (subMatch) {
    for (const t of db.tasks) {
      const idx = t.subtasks.findIndex((s) => s.id === subMatch[1]);
      if (idx >= 0) {
        if (method === 'PATCH') {
          Object.assign(t.subtasks[idx], body);
          saveDb(db);
          return t.subtasks[idx] as T;
        }
        if (method === 'DELETE') {
          t.subtasks.splice(idx, 1);
          saveDb(db);
          return { deleted: true } as T;
        }
      }
    }
    throw new ApiError('子任务不存在', 404);
  }

  // ===== REPORTS =====
  if (pathname === '/reports/weekly' && method === 'GET') {
    return buildWeeklyReport(db, user, sp) as T;
  }

  throw new ApiError(`演示环境暂未实现的接口: ${method} ${pathname}`, 404);
}
